const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
function compile(name) {
  return ts.transpileModule(fs.readFileSync(__dirname + '/../src/' + name, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
}
const geometry = { exports: {} };
vm.runInNewContext(compile('utils/mouthGeometry.ts'), geometry);
const profiles = { exports: {}, require: () => geometry.exports };
vm.runInNewContext(compile('utils/mouthProfiles.ts'), profiles);
const guardModule = { exports: {} };
vm.runInNewContext(compile('utils/mouthFrameGuard.ts'), guardModule);
let frameMissing = false, meshOffset = 0, frameNumber = 0;
const identityByModel = new Map();
function frameSnapshot() {
  if (frameMissing) return null;
  const id = store.currentModel.id;
  if (!identityByModel.has(id)) identityByModel.set(id, {});
  return { identity: identityByModel.get(id), frameId: ++frameNumber, dpr: 1, bounds: { ...bounds },
    meshes: { ids: ['cat3'], vertexPositions: [new Float32Array([meshOffset, 0, 1 + meshOffset, 0, meshOffset, 1])], indices: [new Uint16Array([0, 1, 2])], opacities: new Float32Array([1]) }, project: (x, y) => ({ x, y }) };
}
let callback, update, now = 10, range = { min: 0, max: 1 }, lastValue;
const store = { currentModel: { id: 'standard', isPreset: true, mode: 'standard' }, mouthProfiles: profiles.exports.createMouthProfiles() };
const bounds = { x: 10, y: 20, width: 500, height: 300 };
const sandbox = { exports: {}, performance: { now: () => now }, require(name) {
  if (name === 'vue') return { ref: value => ({ value }), shallowRef: value => ({ value }), reactive: v => v, computed: fn => ({ get value() { return fn() } }), onMounted: fn => fn(), onUnmounted() {} };
  if (name === 'pixi.js') return { Ticker: { shared: { add(fn) { update = fn }, remove() {} } } };
  if (name.includes('stores/model')) return { useModelStore: () => store };
  if (name.includes('mouthFrameGuard')) return guardModule.exports;
  if (name.includes('mouthProfiles')) return profiles.exports;
  if (name.includes('mouthGeometry')) return geometry.exports;
  if (name.includes('utils/live2d')) return { default: { onAfterRender: fn => { update = fn; return () => {} }, reportMouthJump() {}, getOverlayFrame: frameSnapshot, getParameterValueRange: () => range, setParameterValue: (_, value) => { lastValue = value } } };
  return { useTauriListen: (_, fn) => { callback = fn } };
} };
vm.runInNewContext(compile('composables/useMicrophoneMouth.ts'), sandbox);
const mouth = sandbox.exports.useMicrophoneMouth();
function tick(count = 1) { for (let i = 0; i < count; i++) { now += 16; update({ deltaMS: 16 }); } }
function send(state) { callback({ payload: { active: true, talking: true, volume: 0.06, threshold: 0.035, x: 48, y: 43, size: 9, ...state } }); tick(); }
tick();
assert.equal(mouth.overlayStyle.value.opacity, '1');
assert.equal(mouth.mouthPose.value, 'closed');
const nativeWidth = bounds.width * 67 / 612;
assert.ok(Math.abs(parseFloat(mouth.overlayStyle.value.width) - nativeWidth) < 1e-9, 'Default reference width preserves source pixel scale');
assert.ok(Math.abs(parseFloat(mouth.overlayStyle.value.width) * 612 / 67 - bounds.width) < 1e-9, 'Full PNG canvas receives model scale exactly once');
// Existing saved width values retain their meaning.
store.mouthProfiles.standard.size = 9;
send({ active: false });
const initialStyle = JSON.stringify(mouth.overlayStyle.value);
send({}); tick(20);
assert.equal(mouth.mouthPose.value, 'small');

assert.equal(JSON.stringify(mouth.overlayStyle.value), initialStyle);
send({ volume: 0.075 }); tick(25);
assert.equal(mouth.mouthPose.value, 'mid');
send({ volume: 0.3 }); tick(25);
assert.equal(mouth.mouthPose.value, 'large');
assert.equal(JSON.stringify(mouth.overlayStyle.value), initialStyle);
send({ talking: false });
assert.equal(mouth.mouthPose.value, 'large', 'Release does not instantly close a held mouth');
tick(80);
assert.equal(mouth.mouthPose.value, 'closed');
assert.equal(mouth.overlayStyle.value.opacity, '1');
assert.equal(JSON.stringify(mouth.overlayStyle.value), initialStyle);
send({}); tick(20); send({ active: false }); tick(80);
assert.equal(mouth.mouthPose.value, 'closed');
assert.equal(mouth.overlayStyle.value.opacity, '1');
send({}); tick(20); now += 1600; tick(80);
assert.equal(mouth.mouthPose.value, 'closed');
assert.equal(mouth.overlayStyle.value.opacity, '1');
bounds.width = 1000; bounds.height = 600; tick();
assert.equal(mouth.overlayStyle.value.width, '90px');
assert.equal(mouth.overlayStyle.value.left, '490px');
assert.equal(lastValue, undefined, 'Never drive the original model mouth');
console.log('PASS: closed at startup, four states, smooth closing, stable anchor, permanent opacity, microphone off/timeout stays closed, scaling, no original-mouth switching');
store.mouthProfiles.standard.angle = 12; store.mouthProfiles.standard.heightScale = 1.25;
send({ angle: 12, heightScale: 1.25, active: false }); tick(80);
assert.ok(mouth.overlayStyle.value.transform.endsWith('rotate(12deg) scaleY(1.25) translate(-50%, -50%)'));
assert.equal(mouth.overlayStyle.value.left, '490px');
assert.equal(mouth.mouthPose.value, 'closed');
assert.equal(mouth.overlayStyle.value.opacity, '1');

// Pose selection follows the continuous envelope; no instantaneous large/closed jump.
send({ active: false, angle: 0, heightScale: 1 }); tick(80);
send({ volume: 0.3 });
assert.notEqual(mouth.mouthPose.value, 'large');
assert.ok(mouth.mouthOpen.value > 0 && mouth.mouthOpen.value < 1);
const squash = Number(mouth.mouthMotionStyle.value.transform.match(/scaleY\(([^)]+)\)/)[1]);
assert.ok(squash > 1 && squash < 1.16);
tick(35);
assert.equal(mouth.mouthMotionStyle.value.transform, 'scaleY(1.16)');
send({ volume: 0.06 });
assert.notEqual(mouth.mouthPose.value, 'closed');
assert.ok(Number(mouth.mouthMotionStyle.value.transform.match(/scaleY\(([^)]+)\)/)[1]) > 1);
send({ active: false });
assert.notEqual(mouth.mouthPose.value, 'closed');
assert.equal(mouth.overlayStyle.value.opacity, '1');
tick(80);
assert.equal(mouth.mouthMotionStyle.value.transform, 'scaleY(1)');
const component = fs.readFileSync(__dirname + '/../src/components/mouth-overlay/index.vue', 'utf8');
const template = component.split('<template>')[1].split('</template>')[0];
assert.equal((template.match(/<img\b/g) || []).length, 1, 'Exactly one mouth pose and no cover image in the DOM');
assert.ok(!component.includes('background: white'));
assert.ok(!/v-for|v-if|v-show|<Transition|opacity: blend/.test(template.match(/<img\b[^>]*>/)[0]));
assert.ok(template.includes(':src="mouths[pose]"'));
console.log('PASS: native reference scale, single-image envelope-driven switching, transform-only easing, permanent opacity');

// Profiles stay independent and are selected without microphone events.
const standard = JSON.stringify(store.mouthProfiles.standard);
store.currentModel = { id: 'keyboard', isPreset: true, mode: 'keyboard' };
store.mouthProfiles.keyboard.x = 51;
store.mouthProfiles.keyboard.y = 45;
store.mouthProfiles.keyboard.size = 12;
store.mouthProfiles.keyboard.angle = 4;
store.mouthProfiles.keyboard.heightScale = 1.2;
tick();
assert.equal(mouth.overlayStyle.value.left, '520px');
assert.equal(mouth.overlayStyle.value.width, '120px');
assert.ok(mouth.overlayStyle.value.transform.includes('rotate(4deg) scaleY(1.2)'));
const keyboardStyle = JSON.stringify(mouth.overlayStyle.value);
send({ modelId: 'standard', x: 12, size: 2, active: false });
assert.equal(JSON.stringify(mouth.overlayStyle.value), keyboardStyle, 'late geometry events cannot overwrite a profile');
store.currentModel = { id: 'gamepad', isPreset: true, mode: 'gamepad' }; tick();
store.currentModel = { id: 'standard', isPreset: true, mode: 'standard' }; tick();
assert.equal(JSON.stringify(store.mouthProfiles.standard), standard);
// Simulate saved JSON reloading into the synchronized model store.
store.mouthProfiles = JSON.parse(JSON.stringify(store.mouthProfiles));
store.currentModel = { id: 'keyboard', isPreset: true, mode: 'keyboard' }; tick();
assert.equal(JSON.stringify(mouth.overlayStyle.value), keyboardStyle);
store.currentModel = { id: 'custom', isPreset: false, mode: 'keyboard' }; tick();
send({ modelId: 'custom', x: 37, size: 8, active: false });
assert.equal(mouth.overlayStyle.value.left, '380px');
assert.equal(mouth.overlayStyle.value.width, '80px');
assert.equal(store.mouthProfiles.keyboard.x, 51);
console.log('PASS: five independent profile fields, automatic model switching, saved JSON reload, stale event isolation, unchanged custom model controls');

assert.equal(mouth.showMouth.value, false, 'Custom models never mount PNG mouths');
send({ modelId: 'custom', talking: true, volume: 0.3 }); tick(20);
assert.equal(mouth.mouthPose.value, 'closed', 'Custom models cannot be driven by microphone events');
store.currentModel = { id: 'standard', isPreset: true, mode: 'standard' }; tick();
assert.equal(mouth.showMouth.value, true);
const main = fs.readFileSync(__dirname + '/../src/pages/main/index.vue', 'utf8');
assert.ok(/<MouthOverlay\s+v-if="showMouth"/.test(main));
console.log('PASS: custom-model PNG gate and builtin profile restoration');

// A missing frame while the head moves must never discard its barycentric attachment.
meshOffset = 0.02; tick();
const validStyle = JSON.stringify(mouth.overlayStyle.value);
frameMissing = true; tick(3);
assert.equal(JSON.stringify(mouth.overlayStyle.value), validStyle);
frameMissing = false; tick();
assert.equal(JSON.stringify(mouth.overlayStyle.value), validStyle, 'Recovery retains the original binding');
meshOffset = 0.5; tick();
assert.equal(JSON.stringify(mouth.overlayStyle.value), validStyle, 'Reject a one-frame position spike');
meshOffset = 0.02; tick();
assert.equal(JSON.stringify(mouth.overlayStyle.value), validStyle);
meshOffset = NaN; tick();
assert.equal(JSON.stringify(mouth.overlayStyle.value), validStyle, 'Invalid vertices never replace the last transform');
meshOffset = 0.02; tick();
assert.equal(JSON.stringify(mouth.overlayStyle.value), validStyle);
console.log('PASS: missing frame recovery without rebinding, one-frame jump rejection, non-finite mesh protection');
