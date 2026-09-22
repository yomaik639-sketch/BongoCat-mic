const fs = require('node:fs');
const source = fs.readFileSync(__dirname + '/test-mouth.cjs', 'utf8');
const stress = `
const started = performance.now();
let steps = 0, dropped = 0, spikes = 0, switches = 0;
const savedProfiles = JSON.stringify(store.mouthProfiles);
const interval = setInterval(() => {
  try {
    steps++;
    if (steps % 300 === 1) {
      const mode = ['standard', 'keyboard', 'gamepad'][Math.floor(steps / 300) % 3];
      store.currentModel = { id: mode, isPreset: true, mode }; switches++;
      meshOffset = 0; frameMissing = false; tick();
    }
    const width = 500 + 100 * Math.sin(steps / 100);
    bounds.width = width; bounds.height = width * 0.6;
    meshOffset = 0.01 * Math.sin(steps / 20);
    const missing = steps % 97 < 2;
    const spike = !missing && steps % 199 === 0;
    const invalid = !missing && !spike && steps % 211 === 0;
    frameMissing = missing;
    if (spike) meshOffset = 0.8;
    if (invalid) meshOffset = NaN;
    const before = JSON.stringify(mouth.overlayStyle.value);
    const enabled = steps % 240 < 180;
    // Preference close / heartbeat loss plus repeated microphone on/off and four-state input.
    if (steps % 400 < 300) callback({ payload: { active: enabled, talking: enabled && steps % 80 < 60, volume: [0, .055, .078, .2][Math.floor(steps / 5) % 4], threshold: .035 } });
    tick();
    if (missing || spike || invalid) {
      assert.equal(JSON.stringify(mouth.overlayStyle.value), before, 'Bad frame must retain the last valid style');
      if (missing) dropped++; else spikes++;
    }
    assert.ok(!/NaN|Infinity/.test(JSON.stringify(mouth.overlayStyle.value)));
    assert.equal(mouth.overlayStyle.value.opacity, '1');
    assert.equal(JSON.stringify(store.mouthProfiles), savedProfiles);
    if (performance.now() - started >= 300000) {
      clearInterval(interval);
      console.log('PASS: 5-minute realtime synthetic frame regression ' + JSON.stringify({ elapsedMS: performance.now() - started, steps, dropped, spikes, modelSwitches: switches }));
    }
  } catch (error) { clearInterval(interval); console.error(error); process.exitCode = 1; }
}, 16);
`;
new Function('require', '__dirname', source + stress)(require, __dirname);
