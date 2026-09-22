<script setup lang="ts">
import { emitTo } from '@tauri-apps/api/event'
import { Flex, Progress, Select, Slider, Switch } from 'antdv-next'
import { computed, onMounted, onUnmounted, watch } from 'vue'

import { useMicrophone } from '@/composables/useMicrophone'
import { useModelStore } from '@/stores/model'
import { mouthProfileKey } from '@/utils/mouthProfiles'

const { enabled, devices, selectedDevice, setEnabled, selectDevice, active, pending, volume, threshold, talking, error } = useMicrophone()
const modelStore = useModelStore()
const supported = computed(() => mouthProfileKey(modelStore.currentModel) !== null)
const deviceOptions = computed(() => [
  { value: 'default', label: '系统默认麦克风' },
  ...devices.value.filter(device => device.deviceId && device.deviceId !== 'default').map((device, index) => ({
    value: device.deviceId,
    label: device.label || `麦克风 ${index + 1}`,
  })),
])
let heartbeat: ReturnType<typeof setInterval> | undefined

function toggleMouth(value: boolean) {
  if (value && !supported.value) {
    enabled.value = true
    return
  }
  void setEnabled(value)
  publish()
}

function publish() {
  void emitTo('main', 'microphone-mouth', {
    talking: supported.value && active.value && talking.value,
    active: supported.value && active.value,
    volume: volume.value,
    threshold: threshold.value,
    modelId: modelStore.currentModel?.id,
  }).catch(() => {
    void setEnabled(false)
    error.value = '无法连接猫咪窗口，麦克风测试已停止。'
  })
}

watch(supported, (value) => {
  if (!value) {
    void setEnabled(false)
    publish()
  } else if (enabled.value) {
    void setEnabled(true)
  }
})

onMounted(() => {
  heartbeat = setInterval(publish, 50)
})
onUnmounted(() => {
  clearInterval(heartbeat)
  publish()
})
</script>

<template>
  <Flex
    class="b-1 b-solid p-4 bg-elevated b-border-sec rounded-lg"
    gap="middle"
    vertical
  >
    <Flex
      align="center"
      gap="large"
      justify="space-between"
    >
      <Flex
        align="center"
        gap="small"
        wrap
      >
        <span class="text-3.5 font-medium">开启口型</span>
        <span class="text-2.5 text-error">*仅限默认的三个模型和有嘴部部件的模型</span>
      </Flex>
      <Switch
        :checked="enabled"
        @change="value => toggleMouth(Boolean(value))"
      />
    </Flex>
    <Flex
      v-if="enabled"
      gap="middle"
      vertical
    >
      <Flex
        gap="small"
        vertical
      >
        <div class="text-3.5 font-medium">
          麦克风
        </div>
        <Select
          class="max-w-full w-48"
          :disabled="!supported || pending"
          :loading="pending"
          :options="deviceOptions"
          :value="selectedDevice"
          @change="value => selectDevice(String(value))"
        />
        <div
          v-if="!devices.length && !pending"
          class="text-3 color-text-tertiary"
        >
          未检测到可用麦克风
        </div>
        <div
          v-if="error"
          class="text-3 text-error"
          role="alert"
        >
          {{ error }}
        </div>
      </Flex>
      <Flex
        gap="small"
        vertical
      >
        <div class="text-3.5 font-medium">
          麦克风测试
        </div>
        <div class="max-w-full w-48">
          <Progress
            :percent="Math.min(100, volume * 100)"
            :show-info="false"
            status="normal"
          />
        </div>
      </Flex>
      <Flex
        gap="small"
        vertical
      >
        <div class="text-3.5 font-medium">
          音量阈值
        </div>
        <div class="max-w-full w-48">
          <Slider
            v-model:value="threshold"
            class="m-0!"
            :max="0.3"
            :min="0.001"
            :step="0.001"
          />
        </div>
        <Flex
          class="text-3 color-text-tertiary"
          gap="small"
          vertical
        >
          <div>音量高于阈值时会触发口型。数值越低越灵敏，也越容易受到环境噪声影响。</div>
          <div>默认值为 0.018。一般可从 0.01～0.05 范围尝试；低于 0.01 时较容易被环境噪声触发，0.1 以上通常需要较大的输入音量。</div>
        </Flex>
      </Flex>
    </Flex>
  </Flex>
</template>
