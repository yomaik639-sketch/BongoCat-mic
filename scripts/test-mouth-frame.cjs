const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const code = ts.transpileModule(fs.readFileSync(__dirname + '/../src/utils/live2d.ts', 'utf8').replaceAll('import.meta.env.DEV', 'false'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
const box = { exports: {}, performance, console, require: name => name === 'easy-live2d' ? { Config: {} } : {} };
vm.runInNewContext(code, box);
const bridge = box.exports.default;
let mvp = new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
const vertices = new Float32Array([0,0,1,0,0,1]);
const core = { ids:['cat3'], vertexPositions:[vertices], indices:[new Uint16Array([0,1,2])], opacities:new Float32Array([1]) };
const internal = { draw() {}, getRenderer: () => ({ getMvpMatrix: () => ({ getArray: () => mvp }) }), getModel: () => ({ getModel: () => ({ drawables: core }) }) };
const sprite = { _model: internal };
bridge.model = sprite;
bridge.app = { renderer: { resolution: 2 }, canvas: { height: 800 } };
const originalDraw = internal.draw;
bridge.captureOverlayDraw(sprite);
internal.draw(null,null,{x:20,y:100,width:1000,height:600});
const captured = bridge.getOverlayFrame();
assert.equal(captured.bounds.x,10);
assert.equal(captured.bounds.y,50);
assert.equal(captured.bounds.width,500);
assert.equal(captured.bounds.height,300);
vertices[0] = 99; mvp[0] = 3;
assert.equal(captured.meshes.vertexPositions[0][0],0, 'No mutable Core array alias');
assert.equal(captured.project(1,0).x,1, 'MVP snapshot cannot mutate later');
bridge.renderEpoch++;
assert.equal(bridge.getOverlayFrame(),null, 'Previous draw is invalid in the next render cycle');
bridge.app.renderer.resolution = 1;
bridge.app.canvas.height = 400;
internal.draw(null,null,{x:10,y:50,width:500,height:300});
assert.equal(bridge.getOverlayFrame().bounds.y,50);
assert.equal(bridge.getOverlayFrame().bounds.width,500, 'DPI preserves logical geometry');
bridge.model = {};
assert.equal(bridge.getOverlayFrame(),null, 'Old model packet rejected');
console.log('PASS: exact draw snapshot, GL viewport to CSS, immutable mesh/MVP, frame freshness, DPI and model identity');

let destroyed = 0;
sprite.destroy = () => destroyed++;
bridge.model = sprite;
bridge.destroy();
assert.equal(internal.draw, originalDraw, 'Destroy restores the original draw hook');
assert.equal(destroyed, 1);
assert.equal(bridge.getOverlayFrame(), null);
const listener = () => {};
const unsubscribe = bridge.onAfterRender(listener);
unsubscribe();
assert.equal(bridge.overlayListeners.size, 0);

const listenCode = ts.transpileModule(fs.readFileSync(__dirname + '/../src/composables/useTauriListen.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
(async () => {
  for (const earlyUnmount of [false, true]) {
    let mount, unmount, resolveListen, cleaned = 0;
    const scope = { exports: {}, require: name => name === '@tauri-apps/api/event'
      ? { listen: () => new Promise(resolve => { resolveListen = resolve }) }
      : { onMounted: fn => { mount = fn }, onUnmounted: fn => { unmount = fn } } };
    vm.runInNewContext(listenCode, scope);
    scope.exports.useTauriListen('microphone-mouth', () => {});
    const pending = mount();
    if (earlyUnmount) unmount();
    resolveListen(() => cleaned++);
    await pending;
    if (!earlyUnmount) unmount();
    assert.equal(cleaned, 1, 'Listener released exactly once, even when registration finishes after unmount');
  }
  console.log('PASS: normal/late event cleanup, draw hook restoration and overlay listener removal');
})().catch(error => { console.error(error); process.exitCode = 1 });
