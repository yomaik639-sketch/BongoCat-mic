const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const ts = require(root + '/node_modules/typescript');
const exportsBox = { exports: {} };
vm.runInNewContext(ts.transpileModule(fs.readFileSync(root + '/src/utils/mouthGeometry.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, exportsBox);
const { bindFace, followFace, mouthTarget, smoothMouth, mouthTransform, selectMouthPose, mouthShapeScale } = exportsBox.exports;
assert.ok(Math.abs(mouthTarget(0.04, 0.035, true) - (0.04 / 0.035 - 1) / 2.2) < 1e-9);
assert.ok(Math.abs(mouthTarget(0.07, 0.035, true) - 1 / 2.2) < 1e-9);
assert.equal(mouthTarget(0.13, 0.035, true), 1);
assert.equal(mouthTarget(0.13, 0.035, false), 0);
assert.ok(smoothMouth(0, 1, 16) > 0 && smoothMouth(0, 1, 16) < 1);
assert.ok(smoothMouth(1, 0, 16) > 0 && smoothMouth(1, 0, 16) < 1);
const frame = { identity: {}, bounds: { x: 10, y: 20, width: 500, height: 300 }, meshes: { vertexPositions: [new Float32Array([0, 0, 1, 0, 0, 1])], indices: [new Uint16Array([0, 1, 2])], opacities: new Float32Array([1]) }, project: (x, y) => ({ x, y }) };
const binding = bindFace(frame, { x: 0.2, y: 0.3 });
assert.ok(binding);
frame.meshes.vertexPositions[0] = new Float32Array([2, 3, 2, 5, 0, 3]);
const tracked = followFace(frame, binding);
assert.ok(Math.abs(tracked.point.x - 1.4) < 1e-6 && Math.abs(tracked.point.y - 3.4) < 1e-6);
assert.deepEqual(Array.from(tracked.transform), [0, 2, -2, 0]);
frame.meshes.opacities[0] = 0;
assert.equal(followFace(frame, binding), null);
console.log('PASS: continuous volume targets, attack/release smoothing, triangle translation/rotation/scale, invisible mesh fallback');
const sandbox = { atob, console, setTimeout, clearTimeout, WebAssembly, TextDecoder, TextEncoder, performance };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(root + '/public/js/live2dcubismcore.min.js', 'utf8'), sandbox);
setTimeout(() => {
  try {
    for (const mode of ['standard', 'keyboard', 'gamepad']) {
      const folder = root + '/src-tauri/assets/models/' + mode;
      const manifest = JSON.parse(fs.readFileSync(folder + '/cat.model3.json', 'utf8'));
      const bytes = fs.readFileSync(path.join(folder, manifest.FileReferences.Moc));
      const moc = sandbox.Live2DCubismCore.Moc.fromArrayBuffer(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
      const model = sandbox.Live2DCubismCore.Model.fromMoc(moc);
      model.update();
      const canvas = model.canvasinfo;
      const scale = canvas.PixelsPerUnit / Math.max(canvas.CanvasWidth, canvas.CanvasHeight);
      const aspectX = canvas.CanvasWidth > canvas.CanvasHeight ? 1 : canvas.CanvasHeight / canvas.CanvasWidth;
      const aspectY = canvas.CanvasWidth > canvas.CanvasHeight ? canvas.CanvasWidth / canvas.CanvasHeight : 1;
      const snapshot = { identity: model, bounds: { x: 0, y: 0, width: canvas.CanvasWidth, height: canvas.CanvasHeight }, meshes: model.drawables, project: (x, y) => ({ x: 0.5 + x * scale * aspectX, y: 0.5 - y * scale * aspectY }) };
      const anchor = bindFace(snapshot, { x: 0.48, y: 0.43 });
      assert.ok(anchor, mode + ' must bind the default mouth point');
      const initial = followFace(snapshot, anchor);
      const index = model.parameters.ids.indexOf('ParamAngleX');
      model.parameters.values[index] = model.parameters.maximumValues[index];
      model.update();
      const moved = followFace(snapshot, anchor);
      const distance = Math.hypot(moved.point.x - initial.point.x, moved.point.y - initial.point.y);
      console.log(JSON.stringify({ mode, mesh: model.drawables.ids[anchor.mesh], headMovement: distance }));
      assert.ok(distance > 0.0001, mode + ' anchor must move with head');
      model.release(); moc._release();
    }
  } catch (error) { console.error(error); process.exitCode = 1; }
}, 500);


// Project the same animated triangle into two viewport aspect ratios.
const base = { ...frame, bounds: { x: 0, y: 0, width: 500, height: 300 }, meshes: { vertexPositions: [new Float32Array([0, 0, 1, 0, 0, 1])], indices: [new Uint16Array([0, 1, 2])], opacities: new Float32Array([1]) }, project: (x, y) => ({ x, y }) };
const fixed = bindFace(base, { x: 0.2, y: 0.3 });
base.meshes.vertexPositions[0] = new Float32Array([0, 0, 0, 1, -1, 0]);
const before = followFace(base, fixed);
const wider = { ...base, bounds: { x: 0, y: 0, width: 1000, height: 300 }, project: (x, y) => ({ x, y: y * 2 }) };
const after = followFace(wider, fixed);
assert.equal(mouthTransform(before.transform, 0.6, fixed.referenceAspect), mouthTransform(after.transform, 0.3, fixed.referenceAspect), 'resize preserves local rotation and proportions');
assert.ok(Math.abs(after.point.x * 1000 - before.point.x * 500 * 2) < 1e-6);
assert.ok(Math.abs(after.point.y * 300 - before.point.y * 300 * 2) < 1e-6);
const reflected = followFace({ ...base, project: (x, y) => ({ x: -x, y }) }, fixed);
assert.ok(reflected.transform[0] * reflected.transform[3] - reflected.transform[1] * reflected.transform[2] < 0, 'mesh reflection is preserved');
assert.ok(mouthTransform([1, 0, 0, 1], 0.3, 0.6, 12, 1.25).endsWith('rotate(12deg) scaleY(1.25) translate(-50%, -50%)'));
assert.equal(smoothMouth(0.0005, 0, 16), 0);
const headFrame = { ...base, meshes: { ids: ['detail', 'cat3'], vertexPositions: [new Float32Array([0, 0, 1, 0, 0, 1]), new Float32Array([0, 0, 2, 0, 0, 2])], indices: [new Uint16Array([0, 1, 2]), new Uint16Array([0, 1, 2])], opacities: new Float32Array([1, 1]) } };
assert.equal(bindFace(headFrame, { x: 0.2, y: 0.3 }).mesh, 1);
console.log('PASS: non-uniform resize, reflection, fixed anchor adjustments, exact closed endpoint, preferred head binding');

// Equal wall-clock time gives the same envelope at 30, 60, 144 FPS and long frames.
for (const target of [0, 1]) {
  const initial = 1 - target;
  const expected = smoothMouth(initial, target, 150);
  for (const count of [1, 5, 9, 22]) {
    let value = initial;
    for (let i = 0; i < count; i++) value = smoothMouth(value, target, 150 / count);
    assert.ok(Math.abs(value - expected) < 1e-9);
  }
}
assert.ok(smoothMouth(0, 1, 55) > 0.63);
assert.ok(Math.abs(smoothMouth(1, 0, 150) - Math.exp(-1)) < 1e-9);
for (const [lower, upper, edge] of [['closed','small',0.2], ['small','mid',0.45], ['mid','large',0.7]]) {
  assert.equal(selectMouthPose(edge + 0.024, lower), lower);
  assert.equal(selectMouthPose(edge + 0.026, lower), upper);
  assert.equal(selectMouthPose(edge - 0.024, upper), upper);
  assert.equal(selectMouthPose(edge - 0.026, upper), lower);
}
assert.equal(selectMouthPose(0, 'large'), 'closed');
assert.equal(selectMouthPose(1, 'closed'), 'large');
assert.equal(mouthShapeScale(0), 1);
assert.equal(mouthShapeScale(1), 1.16);
assert.ok(Math.abs(mouthShapeScale(.45001) - mouthShapeScale(.44999)) < .00001);
console.log('PASS: continuous volume, frame-independent 55/150ms envelope, three hysteresis bands, continuous transform');
