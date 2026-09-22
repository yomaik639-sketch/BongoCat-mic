import { onUnmounted, ref } from 'vue'

export function useMicrophone() {
  const enabled = ref(false)
  const devices = ref<MediaDeviceInfo[]>([])
  const selectedDevice = ref('default')
  try {
    selectedDevice.value = localStorage.getItem('bongocat-mouth-device') || 'default'
  } catch {}
  function rememberDevice() {
    try {
      localStorage.setItem('bongocat-mouth-device', selectedDevice.value)
    } catch {}
  }
  const active = ref(false)
  const pending = ref(false)
  const volume = ref(0)
  const threshold = ref(0.018)
  const talking = ref(false)
  const error = ref('')
  let context: AudioContext | undefined
  let stream: MediaStream | undefined
  let source: MediaStreamAudioSourceNode | undefined
  let timer: ReturnType<typeof setInterval> | undefined
  let generation = 0
  let deviceRefresh = 0

  function stop() {
    generation++
    if (timer) clearInterval(timer)
    timer = undefined
    source?.disconnect()
    source = undefined
    stream?.getTracks().forEach(track => track.stop())
    stream = undefined
    if (context) void context.close().catch(() => {})
    context = undefined
    active.value = pending.value = talking.value = false
    volume.value = 0
  }

  async function refreshDevices() {
    const revision = ++deviceRefresh
    const selection = selectedDevice.value
    try {
      const inputs = (await navigator.mediaDevices.enumerateDevices()).filter(device => device.kind === 'audioinput')
      if (revision !== deviceRefresh) return false
      const hadDevices = devices.value.some(device => device.deviceId)
      devices.value = inputs
      // Before permission, an anonymous list cannot prove the remembered device is gone.
      if ((active.value || hadDevices || inputs.some(device => device.deviceId)) && selectedDevice.value !== 'default'
        && selection === selectedDevice.value && !inputs.some(device => device.deviceId === selectedDevice.value)) {
        selectedDevice.value = 'default'
        rememberDevice()
        return true
      }
    } catch {
      devices.value = []
    }
    return false
  }

  async function start(fallback = false) {
    stop()
    const token = generation
    error.value = ''
    pending.value = true
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('当前环境不支持麦克风，请在桌面应用中打开。')
      // Create and resume inside the user's click, before permission resolves.
      const audio = new AudioContext()
      context = audio
      await audio.resume()
      if (token !== generation) return
      const input = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: false,
          ...(selectedDevice.value === 'default' ? {} : { deviceId: { exact: selectedDevice.value } }),
        },
      })
      if (token !== generation) {
        input.getTracks().forEach(track => track.stop())
        return
      }
      stream = input
      const analyser = audio.createAnalyser()
      analyser.fftSize = 2048
      source = audio.createMediaStreamSource(input)
      source.connect(analyser) // Never connect to speakers.
      const samples = new Float32Array(analyser.fftSize)
      input.getAudioTracks().forEach(track => track.addEventListener('ended', () => {
        if (token !== generation) return
        stop()
        error.value = '麦克风已断开。'
        if (enabled.value) void handleDeviceChange()
      }, { once: true }))
      active.value = true
      pending.value = false
      void refreshDevices()
      timer = setInterval(() => {
        if (audio.state !== 'running' || input.getAudioTracks().some(track => track.muted)) {
          volume.value = 0
          talking.value = false
          return
        }
        analyser.getFloatTimeDomainData(samples)
        volume.value = Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length)
        talking.value = volume.value > threshold.value
      }, 50)
    } catch (cause) {
      if (token !== generation) return
      stop()
      if (!fallback && selectedDevice.value !== 'default' && cause instanceof Error
        && ['NotFoundError', 'OverconstrainedError'].includes(cause.name)) {
        selectedDevice.value = 'default'
        rememberDevice()
        return start(true)
      }
      error.value = `无法开启麦克风：${cause instanceof Error ? cause.message : String(cause)}。请检查系统及应用的麦克风权限。`
    }
  }

  async function handleDeviceChange() {
    const changed = await refreshDevices()
    if (enabled.value && (changed || !active.value || selectedDevice.value === 'default')) await start()
  }

  async function selectDevice(id: string) {
    deviceRefresh++
    selectedDevice.value = id
    rememberDevice()
    if (enabled.value) await start()
  }

  async function setEnabled(value: boolean) {
    enabled.value = value
    if (value) {
      // Request permission directly from the switch gesture; refresh labels afterwards.
      await start()
    } else {
      stop()
    }
  }

  navigator.mediaDevices?.addEventListener?.('devicechange', handleDeviceChange)
  void refreshDevices()
  onUnmounted(() => {
    enabled.value = false
    stop()
    navigator.mediaDevices?.removeEventListener?.('devicechange', handleDeviceChange)
  })
  return { enabled, devices, selectedDevice, setEnabled, selectDevice, refreshDevices, active, pending, volume, threshold, talking, error, start, stop }
}
