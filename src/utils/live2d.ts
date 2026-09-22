import type { MotionInfo } from 'easy-live2d'

import { convertFileSrc } from '@tauri-apps/api/core'
import { readDir, readTextFile } from '@tauri-apps/plugin-fs'
import { Config, CubismSetting, Live2DSprite, Priority } from 'easy-live2d'
import { groupBy } from 'es-toolkit/compat'
import JSON5 from 'json5'
import { Application, Ticker, UPDATE_PRIORITY } from 'pixi.js'

import type { ModelSize } from '@/composables/useModel'

import { i18n } from '@/locales'

import type { OverlayFrame } from './mouthGeometry'

import { join } from './path'

Config.MouseFollow = false

class Live2d {
  private app: Application | null = null
  private renderEpoch = 0
  private overlayFrame: OverlayFrame | null = null
  private restoreDraw: (() => void) | undefined
  private lastJumpLog = -Infinity

  public reportMouthJump(detail: Record<string, unknown>) {
    const now = performance.now()
    if (import.meta.env.DEV && now - this.lastJumpLog > 5000) {
      this.lastJumpLog = now
      console.warn('[mouth-follow] rejected transform jump', detail)
    }
  }

  public model: Live2DSprite | null = null
  private overlayListeners = new Set<(ticker: Ticker) => void>()

  public onAfterRender(listener: (ticker: Ticker) => void) {
    this.overlayListeners.add(listener)
    return () => this.overlayListeners.delete(listener)
  }

  constructor() { }

  private initApp() {
    if (this.app) return

    const view = document.getElementById('live2dCanvas') as HTMLCanvasElement

    this.app = new Application()

    return this.app.init({
      view,
      resizeTo: window,
      backgroundAlpha: 0,
      autoDensity: true,
      resolution: devicePixelRatio,
    }).then(() => {
      this.app?.ticker.add(() => {
        this.renderEpoch++
        this.overlayFrame = null
        const dpr = window.devicePixelRatio || 1
        if (this.app && this.app.renderer.resolution !== dpr) {
          this.app.renderer.resolution = dpr
          this.app.resize()
        }
      }, undefined, UPDATE_PRIORITY.LOW + 1)
      // Pixi renders at LOW; read the completed Cubism mesh immediately afterwards.
      this.app?.ticker.add((ticker) => {
        this.overlayListeners.forEach(listener => listener(ticker))
      }, undefined, UPDATE_PRIORITY.LOW - 1)
    })
  }

  public async load(path: string) {
    await this.initApp()

    this.destroy()

    const files = await readDir(path)

    const modelFile = files.find(file => file.name.endsWith('.model3.json'))

    if (!modelFile) {
      throw new Error(i18n.global.t('utils.live2d.hints.notFound'))
    }

    const modelPath = join(path, modelFile.name)

    const modelJSON = JSON5.parse(await readTextFile(modelPath))

    const modelSetting = new CubismSetting({
      modelJSON,
    })

    modelSetting.redirectPath(({ file }) => {
      return convertFileSrc(join(path, file))
    })

    this.model = new Live2DSprite({
      modelSetting,
      ticker: Ticker.shared,
    })

    this.app?.stage.addChild(this.model)

    await this.model.ready
    this.captureOverlayDraw(this.model)

    const { width, height } = this.model

    const motions = groupBy(this.model.getMotions(), 'group')
    const expressions = this.model.getExpressions()

    return {
      width,
      height,
      motions,
      expressions,
    }
  }

  public destroy() {
    if (!this.model) return

    this.restoreDraw?.()
    this.restoreDraw = undefined
    this.overlayFrame = null
    this.model?.destroy()

    this.model = null
  }

  public resizeModel(modelSize: ModelSize) {
    if (!this.model) return

    const { width, height } = modelSize

    const scaleX = innerWidth / width
    const scaleY = innerHeight / height
    const scale = Math.min(scaleX, scaleY)

    this.model.scale.set(scale)
    this.model.x = innerWidth / 2
    this.model.y = innerHeight / 2
    this.model.anchor.set(0.5)
  }

  public startMotion(motion: MotionInfo) {
    return this.model?.startMotion({
      ...motion,
      priority: Priority.Normal,
    })
  }

  public setExpression(index: number) {
    return this.model?.setExpression({ index })
  }

  public getParameterValueRange(id: string) {
    return this.model?.getParameterValueRangeById(id)
  }

  public setParameterValue(id: string, value: number | boolean) {
    return this.model?.setParameterValueById(id, Number(value))
  }

  public setMotionSoundEnabled(enabled: boolean) {
    Config.MotionSound = enabled
  }

  public setMaxFPS(fps: number) {
    Ticker.shared.maxFPS = fps
  }

  /** Snapshot the exact mesh/MVP/viewport used by this instance's completed draw. */
  private captureOverlayDraw(sprite: Live2DSprite) {
    interface Viewport { x: number, y: number, width: number, height: number }
    const internal = (sprite as unknown as {
      _model?: {
        draw: (matrix: unknown, buffer: unknown, viewport: Viewport) => void
        getModel: () => { getModel: () => { drawables: OverlayFrame['meshes'] } }
        getRenderer: () => { getMvpMatrix: () => { getArray: () => Float32Array } }
      }
    })._model
    if (!internal) return
    const original = internal.draw
    internal.draw = (matrix, buffer, viewport) => {
      original.call(internal, matrix, buffer, viewport)
      try {
        const app = this.app
        if (!app || this.model !== sprite) return
        const resolution = app.renderer.resolution
        const bounds = {
          x: viewport.x / resolution,
          y: (app.canvas.height - viewport.y - viewport.height) / resolution,
          width: viewport.width / resolution,
          height: viewport.height / resolution,
        }
        const mvp = new Float32Array(internal.getRenderer().getMvpMatrix().getArray())
        const core = internal.getModel().getModel().drawables
        if (mvp.length !== 16 || !mvp.every(Number.isFinite)
          || !Object.values(bounds).every(Number.isFinite) || bounds.width <= 0 || bounds.height <= 0) {
          return
        }
        this.overlayFrame = {
          identity: sprite,
          frameId: this.renderEpoch,
          capturedAt: performance.now(),
          dpr: resolution,
          bounds,
          meshes: {
            ids: core.ids?.slice(),
            vertexPositions: core.vertexPositions.map(value => new Float32Array(value)),
            indices: core.indices.map(value => new Uint16Array(value)),
            opacities: new Float32Array(core.opacities),
          },
          project: (x, y) => ({
            x: (mvp[0] * x + mvp[4] * y + mvp[12] + 1) / 2,
            y: (1 - mvp[1] * x - mvp[5] * y - mvp[13]) / 2,
          }),
        }
      } catch {
        // A missing/incomplete draw must not replace the last accepted UI transform.
        this.overlayFrame = null
      }
    }
    this.restoreDraw = () => {
      internal.draw = original
    }
  }

  public getOverlayFrame(): OverlayFrame | null {
    const frame = this.overlayFrame
    return frame?.identity === this.model && frame.frameId === this.renderEpoch ? frame : null
  }
}

const live2d = new Live2d()

export default live2d
