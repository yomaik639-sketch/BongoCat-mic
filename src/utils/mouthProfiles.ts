import { DEFAULT_MOUTH_WIDTH } from './mouthGeometry'

export interface MouthProfile {
  x: number
  y: number
  size: number
  heightScale: number
  angle: number
}

export function defaultMouthProfile(): MouthProfile {
  return { x: 48, y: 43, size: DEFAULT_MOUTH_WIDTH, heightScale: 1, angle: 0 }
}

export function createMouthProfiles() {
  return {
    standard: defaultMouthProfile(),
    keyboard: defaultMouthProfile(),
    gamepad: defaultMouthProfile(),
  }
}

export function mouthProfileKey(model?: { isPreset: boolean, mode?: string }) {
  if (!model?.isPreset) return null
  const mode = model.mode
  return mode === 'standard' || mode === 'keyboard' || mode === 'gamepad' ? mode : null
}
