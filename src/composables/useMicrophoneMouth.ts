import type { Ticker } from 'pixi.js'

import { computed, onMounted, onUnmounted, reactive, ref, shallowRef } from 'vue'

import type { FaceBinding, MouthPose } from '@/utils/mouthGeometry'

import { useModelStore } from '@/stores/model'
import live2d from '@/utils/live2d'
import { MouthFrameGuard } from '@/utils/mouthFrameGuard'
import { bindFace, DEFAULT_MOUTH_WIDTH, followFace, MOUTH_REFERENCE, mouthShapeScale, mouthTarget, mouthTransform, selectMouthPose, smoothMouth } from '@/utils/mouthGeometry'
import { mouthProfileKey } from '@/utils/mouthProfiles'

import { useTauriListen } from './useTauriListen'

interface MouthState {
  modelId?: string
  active: boolean
  talking: boolean
  volume: number
  threshold: number
  x: number
  y: number
  size: number
  angle: number
  heightScale: number
}

export function useMicrophoneMouth() {
  const state = reactive<MouthState>({ active: false, talking: false, volume: 0, threshold: 0.018, x: 48, y: 43, size: DEFAULT_MOUTH_WIDTH, angle: 0, heightScale: 1 })

  const modelStore = useModelStore()
  const profileKey = computed(() => mouthProfileKey(modelStore.currentModel))
  const showMouth = computed(() => profileKey.value !== null)
  const profile = computed(() => profileKey.value ? modelStore.mouthProfiles[profileKey.value] : state)

  const currentProfileSignature = computed(() => JSON.stringify([profile.value.x, profile.value.y, profile.value.size, profile.value.angle, profile.value.heightScale]))

  const openness = ref(0)
  const mouthPose = ref<MouthPose>('closed')

  const overlayStyle = shallowRef<Record<string, string>>({})
  let lastUpdate = 0
  let lastSpeaking = 0
  let lastAudibleTarget = 0

  let binding: FaceBinding | null = null
  let observedModel: object | undefined
  let guard = new MouthFrameGuard()
  let profileSignature = ''
  let boundModel: object | undefined
  let boundX = Number.NaN
  let boundY = Number.NaN

  useTauriListen<Partial<MouthState>>('microphone-mouth', ({ payload }) => {
    // Audio stays global; preset geometry always comes from the saved profile.
    const { x, y, size, angle, heightScale, ...audio } = payload
    Object.assign(state, audio)
    if (!profileKey.value && (!payload.modelId || payload.modelId === modelStore.currentModel?.id)) {
      const geometry = { x, y, size, angle, heightScale }
      for (const key of Object.keys(geometry) as Array<keyof typeof geometry>) {
        const value = geometry[key]
        if (typeof value === 'number' && Number.isFinite(value)) state[key] = value
      }
    }
    lastUpdate = performance.now()
  })

  function update(ticker: Ticker) {
    const now = performance.now()
    const active = state.active && now - lastUpdate < 1500
    if (active && state.talking) {
      lastSpeaking = now
      lastAudibleTarget = mouthTarget(state.volume, state.threshold, true)
    }
    const hold = active && lastSpeaking > 0 && now - lastSpeaking < 90
    const target = active && (state.talking || hold) ? lastAudibleTarget : 0
    if (!active) {
      lastSpeaking = 0
      lastAudibleTarget = 0
    }
    // elapsedMS is real frame time, unaffected by Pixi speed or its deltaMS cap.
    openness.value = smoothMouth(openness.value, target, ticker.elapsedMS ?? ticker.deltaMS)
    mouthPose.value = selectMouthPose(openness.value, mouthPose.value)

    // Imported models: drive the model's own Live2D mouth instead of the PNG overlay.
    if (!showMouth.value) {
      const max = live2d.getParameterValueRange('ParamMouthOpenY')?.max
      if (typeof max === 'number') live2d.setParameterValue('ParamMouthOpenY', openness.value * max)
      return
    }

    const frame = live2d.getOverlayFrame()
    // A transient missing draw is not a model change. Keep both binding and style.
    if (!frame) return
    const bounds = frame.bounds
    if (observedModel !== frame.identity) {
      observedModel = frame.identity
      binding = null
      boundModel = undefined
      guard = new MouthFrameGuard()
    }
    if (!binding || boundModel !== frame.identity || boundX !== profile.value.x || boundY !== profile.value.y) {
      binding = bindFace(frame, { x: profile.value.x / 100, y: profile.value.y / 100 })
      boundModel = frame.identity
      boundX = profile.value.x
      boundY = profile.value.y
    }
    const tracked = binding ? followFace(frame, binding) : null

    if (!tracked || !binding) return
    const point = tracked.point
    const aspect = bounds.height / bounds.width
    const width = bounds.width * profile.value.size / 100
    const signature = currentProfileSignature.value
    if (signature !== profileSignature) {
      profileSignature = signature
      guard = new MouthFrameGuard()
    }
    const [a, b, c, d] = tracked.transform
    const pixelB = b * aspect
    const pixelC = c / binding.referenceAspect
    const pixelD = d * aspect / binding.referenceAspect
    if (Math.abs(a * pixelD - pixelB * pixelC) < 1e-6) return
    const sample = {
      x: point.x,
      y: point.y,
      scaleX: Math.hypot(a, pixelB),
      scaleY: Math.hypot(pixelC, pixelD),
      rotation: Math.atan2(pixelB, a),
    }
    const verdict = guard.check(sample)
    if (verdict !== 'accept') {
      if (verdict === 'jump') {
        live2d.reportMouthJump({
          modelId: modelStore.currentModel?.id,
          frame: { id: frame.frameId, capturedAt: frame.capturedAt, bounds, mesh: frame.meshes.ids?.[binding.mesh], vertices: binding.vertices, transform: tracked.transform },
          profile: { ...profile.value },
          translateX: bounds.x + point.x * bounds.width,
          translateY: bounds.y + point.y * bounds.height,
          ...sample,
          devicePixelRatio: frame.dpr,
          mouthState: { pose: mouthPose.value, mouthOpen: openness.value, active, volume: state.volume },
        })
      }
      return
    }
    overlayStyle.value = {
      left: `${bounds.x + point.x * bounds.width}px`,
      top: `${bounds.y + point.y * bounds.height}px`,
      width: `${width}px`,
      height: `${width * MOUTH_REFERENCE.height / MOUTH_REFERENCE.width}px`,
      transformOrigin: '0 0',
      transform: mouthTransform(tracked.transform, aspect, binding.referenceAspect, profile.value.angle, profile.value.heightScale),
      opacity: '1',
    }
  }

  let unsubscribe: (() => void) | undefined
  onMounted(() => {
    unsubscribe = live2d.onAfterRender(update)
  })
  onUnmounted(() => {
    unsubscribe?.()
  })

  // The same continuously smoothed envelope drives both the pose and local shape.
  // Keep the registered anchor, horizontal scale and outer following matrix intact.
  const mouthMotionStyle = computed(() => ({
    transform: `scaleY(${mouthShapeScale(openness.value)})`,
  }))
  return { mouthOpen: openness, overlayStyle, mouthPose, mouthMotionStyle, showMouth }
}
