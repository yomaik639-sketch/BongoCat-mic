<script setup lang="ts">
import { onMounted } from 'vue'

import type { MouthPose } from '@/utils/mouthGeometry'

import closedMouth from '@/assets/mouth/mouth_closed.png'
import largeMouth from '@/assets/mouth/mouth_large.png'
import midMouth from '@/assets/mouth/mouth_mid.png'
import smallMouth from '@/assets/mouth/mouth_small.png'
import { MOUTH_REFERENCE } from '@/utils/mouthGeometry'

defineProps<{ pose: MouthPose, motionStyle: Record<string, string> }>()

const mouths = { closed: closedMouth, small: smallMouth, mid: midMouth, large: largeMouth }
const frame = MOUTH_REFERENCE
const imageStyle = {
  width: `${frame.canvasWidth / frame.width * 100}%`,
  height: `${frame.canvasHeight / frame.height * 100}%`,
  left: `${-frame.x / frame.width * 100}%`,
  top: `${-frame.y / frame.height * 100}%`,
}

// Decode all poses early; only one pose is displayed.
onMounted(() => {
  Object.values(mouths).forEach((src) => {
    const image = new Image()
    image.src = src
    void image.decode().catch(() => {})
  })
})
</script>

<template>
  <div
    aria-hidden="true"
    class="mouth-overlay"
  >
    <div class="mouth-shape">
      <div
        class="mouth-motion"
        :style="motionStyle"
      >
        <img
          alt=""
          class="mouth-image"
          draggable="false"
          :src="mouths[pose]"
          :style="imageStyle"
        >
      </div>
    </div>
  </div>
</template>

<style scoped>
.mouth-overlay {
  position: absolute;
  display: block;
  width: 0;
  height: 0;
  min-width: 0;
  min-height: 0;
  overflow: visible;
  contain: size layout style;
  pointer-events: none;
  box-sizing: border-box;
  opacity: 1;
}

.mouth-shape {
  position: absolute;
  inset: 0;
  overflow: clip;
  contain: strict;
}

.mouth-motion {
  position: absolute;
  inset: 0;
  transform-origin: 50% 50%;
  pointer-events: none;
}

.mouth-image {
  position: absolute;
  display: block;
  max-width: none;
  max-height: none;
  margin: 0;
  padding: 0;
  pointer-events: none;
  opacity: 1;
}
</style>
