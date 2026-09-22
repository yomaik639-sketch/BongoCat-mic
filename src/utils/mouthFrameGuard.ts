export interface MouthSample {
  x: number
  y: number
  scaleX: number
  scaleY: number
  rotation: number
}

function distance(a: MouthSample, b: MouthSample) {
  const angle = Math.abs(Math.atan2(Math.sin(a.rotation - b.rotation), Math.cos(a.rotation - b.rotation)))
  return {
    position: Math.hypot(a.x - b.x, a.y - b.y),
    scale: Math.max(a.scaleX / b.scaleX, b.scaleX / a.scaleX, a.scaleY / b.scaleY, b.scaleY / a.scaleY),
    angle,
  }
}

/** Drop isolated corrupt frames; permit a new stable pose after two consistent frames. */
export class MouthFrameGuard {
  private accepted: MouthSample | undefined
  private pending: MouthSample | undefined

  check(sample: MouthSample): 'accept' | 'jump' | 'invalid' {
    if (!Object.values(sample).every(Number.isFinite) || sample.scaleX < 0.001 || sample.scaleY < 0.001
      || sample.scaleX > 20 || sample.scaleY > 20) {
      return 'invalid'
    }
    if (this.accepted) {
      const delta = distance(sample, this.accepted)
      if (delta.position > 0.06 || delta.scale > 1.35 || delta.angle > Math.PI / 6) {
        const stable = this.pending && distance(sample, this.pending)
        if (!stable || stable.position > 0.015 || stable.scale > 1.1 || stable.angle > 0.1) {
          this.pending = sample
          return 'jump'
        }
      }
    }
    this.accepted = sample
    this.pending = undefined
    return 'accept'
  }
}
