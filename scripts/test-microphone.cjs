const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const code = ts.transpileModule(fs.readFileSync(__dirname + '/../src/composables/useMicrophone.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
let deviceList = [{ kind: 'audioinput', deviceId: 'default', label: 'Default' }, { kind: 'audioinput', deviceId: 'usb', label: 'USB microphone' }];
let deviceChanged, constraints, unmount;
const timers = new Set();
const saved = new Map([['bongocat-mouth-device', 'usb']]);
let sample = 0, timer, permission, contexts = [], streams = [];
function makeStream() {
  const track = { stopped: false, muted: false, stop() { this.stopped = true }, addEventListener(name, cb) { this.ended = cb } };
  const stream = { getTracks: () => [track], getAudioTracks: () => [track] };
  streams.push(stream);
  return stream;
}
class AudioContext {
  constructor() { this.state = 'running'; contexts.push(this); }
  async resume() {}
  async close() { this.closed = true }
  createAnalyser() { return { fftSize: 2048, getFloatTimeDomainData(a) { a.fill(sample) } } }
  createMediaStreamSource() { return { connect() {}, disconnect() {} } }
}
const sandbox = {
  exports: {}, Error, localStorage: { getItem: k => saved.get(k), setItem: (k, v) => saved.set(k, v) }, AudioContext, navigator: { mediaDevices: { enumerateDevices: async () => deviceList, addEventListener: (_, cb) => { deviceChanged = cb }, removeEventListener(name, cb) { assert.equal(name, 'devicechange'); assert.equal(cb, deviceChanged); deviceChanged = undefined }, getUserMedia: options => { constraints = options; return permission ? permission() : Promise.resolve(makeStream()) } } },
  require: () => ({ ref: value => ({ value }), onUnmounted(fn) { unmount = fn } }),
  setInterval: fn => { timer = fn; timers.add(fn); assert.equal(timers.size, 1); return fn }, clearInterval: id => { timers.delete(id); timer = undefined },
};
vm.runInNewContext(code, sandbox);
(async () => {
  const mic = sandbox.exports.useMicrophone();
  assert.equal(mic.active.value, false);
  assert.equal(mic.threshold.value, 0.018);
  await mic.start();
  sample = 0; timer(); assert.equal(mic.talking.value, false);
  sample = 0.1; timer(); assert.equal(mic.talking.value, true);
  mic.threshold.value = 0.2; timer(); assert.equal(mic.talking.value, false);
  mic.threshold.value = 0.01; timer(); assert.equal(mic.talking.value, true);
  contexts.at(-1).state = 'suspended'; timer(); assert.equal(mic.talking.value, false);
  contexts.at(-1).state = 'running'; sample = 0; timer(); assert.equal(mic.talking.value, false);
  mic.stop(); assert.equal(streams.at(-1).getTracks()[0].stopped, true); assert.equal(contexts.at(-1).closed, true);
  let resolve;
  permission = () => new Promise(r => { resolve = r });
  const pending = mic.start(); await new Promise(setImmediate);
  mic.stop(); const late = makeStream(); resolve(late); await pending;
  assert.equal(late.getTracks()[0].stopped, true); assert.equal(mic.active.value, false);
  permission = () => Promise.reject(new Error('Permission denied'));
  await mic.start(); assert.match(mic.error.value, /Permission denied/); assert.equal(mic.pending.value, false);
  permission = undefined; await mic.start(); streams.at(-1).getTracks()[0].ended();
  assert.equal(mic.active.value, false); assert.equal(mic.talking.value, false);
  assert.equal(mic.selectedDevice.value, 'usb', 'Restore remembered device');
  await mic.setEnabled(true);
  assert.equal(constraints.audio.deviceId.exact, 'usb');
  const previous = streams.at(-1);
  await mic.selectDevice('default');
  assert.equal(previous.getTracks()[0].stopped, true);
  assert.equal(constraints.audio.deviceId, undefined, 'Default uses system routing');
  assert.equal(saved.get('bongocat-mouth-device'), 'default');
  await mic.selectDevice('usb');
  deviceList = [{ kind: 'audioinput', deviceId: 'default', label: 'Default' }];
  await deviceChanged();
  assert.equal(mic.selectedDevice.value, 'default');
  assert.equal(constraints.audio.deviceId, undefined);
  await mic.setEnabled(false);
  assert.equal(mic.enabled.value, false);
  assert.equal(mic.active.value, false);
  assert.equal(timer, undefined);
  assert.ok(streams.every(stream => stream.getTracks()[0].stopped));
  const count = streams.length;
  await deviceChanged();
  assert.equal(streams.length, count, 'Device changes cannot capture while off');
  deviceList = [];
  await mic.refreshDevices();
  assert.equal(mic.devices.value.length, 0);
  permission = () => Promise.reject(Object.assign(new Error('gone'), { name: 'NotFoundError' }));
  await mic.selectDevice('missing');
  let attempts = 0;
  permission = () => ++attempts === 1 ? Promise.reject(Object.assign(new Error('gone'), { name: 'NotFoundError' })) : Promise.resolve(makeStream());
  await mic.setEnabled(true);
  assert.equal(mic.selectedDevice.value, 'default');
  assert.equal(mic.active.value, true);
  await mic.setEnabled(false);
  permission = () => new Promise(r => { resolve = r });
  const switching = mic.setEnabled(true); await new Promise(setImmediate);
  await mic.setEnabled(false);
  const cancelled = makeStream(); resolve(cancelled); await switching;
  assert.equal(cancelled.getTracks()[0].stopped, true);
  assert.equal(mic.enabled.value, false);
  permission = undefined;
  await mic.setEnabled(true);
  unmount();
  assert.equal(deviceChanged, undefined);
  assert.equal(timers.size, 0);
  assert.ok(contexts.every(context => context.closed));
  assert.ok(streams.every(stream => stream.getTracks()[0].stopped));
  assert.equal(mic.active.value, false);
  console.log('PASS: unmount releases all contexts, tracks, timers and device listener; no overlapping analysis timers');
  console.log('PASS: device restore, selection, system-default fallback, hotplug, empty list, master off cleanup, late permission cancellation');
  console.log('PASS: silence, speech, adjustable threshold, suspended context, stop cleanup, late permission cancellation, denied permission, disconnected device');
})().catch(error => { console.error(error); process.exitCode = 1 });
