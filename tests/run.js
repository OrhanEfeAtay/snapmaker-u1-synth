// Offline tests. No packages needed:  node tests/run.js
// Runs the real code from index.html with a stand-in for the page.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const file = process.argv[2] || path.join(__dirname, '..', 'index.html');
const html = fs.readFileSync(file, 'utf8');
const script = html.slice(html.lastIndexOf('<script>') + 8, html.lastIndexOf('</script>'));

function load(saved = {}) {
  const fake = () => new Proxy(function () {}, {
    get: (t, k) => k === Symbol.toPrimitive ? () => 0 : (k in t ? t[k] : fake()),
    set: () => true,
    apply: () => fake()
  });
  const store = { ...saved };
  const ctx = vm.createContext({
    console, performance, setTimeout, clearInterval, TextEncoder, TextDecoder, Blob, atob,
    window: { devicePixelRatio: 1 },
    localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
    document: {
      getElementById: fake, querySelectorAll: () => [], addEventListener() {}, documentElement: fake()
    }
  });
  vm.runInContext(script, ctx);
  vm.runInContext('drawWaveform = drawBedPreview = drawNoteRoll = renderGcodeOutput = syncTrimUI = () => {};', ctx);
  return code => vm.runInContext(code, ctx);
}

const run = load();
run(`
  function useSong(events, opts = {}) {
    Object.assign(state, { imported: null, voiceMode: '3track', continuousGlide: false, octaveShift: 0,
      staccatoMs: 15, accel: 15000, autoFit: false, wobbleBass: false }, opts);
    state.rawEvents = events;
    state.trimStart = 0;
    state.trimEnd = Math.max(...events.map(e => e.start + e.dur));
    compileTrackToGcode();
  }
  function useBox(p) { PRINTER = { ...PRINTER_DEFAULTS, ...p }; applyPrinterGeometry(); }
`);

// Reads the exported text on its own, so it does not trust the compiler's numbers.
function walk(gcode) {
  const pos = { X: 0, Y: 0, Z: 0 };
  let rel = false;
  const lo = { X: 1e9, Y: 1e9, Z: 1e9 }, hi = { X: -1e9, Y: -1e9, Z: -1e9 };
  for (const line of gcode.split('\n')) {
    if (line === 'G90') rel = false;
    if (line === 'G91') rel = true;
    if (!line.startsWith('G1 ')) continue;
    for (const [, a, v] of line.matchAll(/([XYZ])(-?[\d.]+)/g)) pos[a] = rel ? pos[a] + Number(v) : Number(v);
    if (rel) for (const a of 'XYZ') { lo[a] = Math.min(lo[a], pos[a]); hi[a] = Math.max(hi[a], pos[a]); }
  }
  return { lo, hi, end: pos };
}
function assertInside(label) {
  const P = run('({ ...PRINTER })');
  assert.strictEqual(run('state.exportProblem'), '', label);
  const { lo, hi, end } = walk(run('state.consoleGcode'));
  for (const a of 'XYZ') {
    assert(lo[a] >= P['min' + a] - 0.0015 && hi[a] <= P['max' + a] + 0.0015, `${label}: ${a} ${lo[a]}..${hi[a]}`);
  }
  assert(Math.abs(end.Z - P.startZ) < 1e-6, label + ': returns to start');
}

let seed = 7;
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const pickOne = list => list[Math.floor(rnd() * list.length)];
function randomSong(length) {
  const events = [];
  let t = 0;
  for (let i = 0; i < length; i++) {
    const dur = pickOne([0.035, 0.06, 0.12, 0.25, 0.5, 1, 3]);
    events.push({ start: t, dur, notes: Array.from({ length: 1 + Math.floor(rnd() * 4) }, () => 24 + Math.floor(rnd() * 80)) });
    t += dur + (rnd() < 0.2 ? 0.2 : 0);
  }
  return events;
}
const compileSong = (events, opts) => run(`useSong(${JSON.stringify(events)}, ${JSON.stringify(opts || {})})`);
function midi(track, division = 96) {
  return `new Uint8Array(${JSON.stringify([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, division >> 8, division & 255,
    0x4d, 0x54, 0x72, 0x6b, 0, 0, track.length >> 8, track.length & 255, ...track])}).buffer`;
}
const END = [0, 0xff, 0x2f, 0];

const tests = {
  'every preset with every setting stays in the box'() {
    let n = 0;
    for (const key of run('BUILTIN_PRESET_KEYS'))
      for (const voiceMode of ['3track', '2track', 'loudY'])
        for (const continuousGlide of [false, true])
          for (const octaveShift of [-1, 0, 1])
            for (const staccatoMs of [0, 15, 30, 45, 60])
              for (const autoFit of [false, true])
                for (const accel of [10000, 20000]) {
                  const o = { voiceMode, continuousGlide, octaveShift, staccatoMs, autoFit, accel };
                  run(`useSong(PRESET_SONGS[${JSON.stringify(key)}].events, ${JSON.stringify(o)})`);
                  assertInside(key + JSON.stringify(o));
                  n++;
                }
    return `${n} combinations`;
  },
  'random songs stay in the box on many box shapes'() {
    const boxes = [{}, { minX: 125, maxX: 145, minY: 125, maxY: 145 }, { minY: 130, maxY: 136 },
      { minX: 0, maxX: 40, minY: 230, maxY: 270 }, { minX: 130, maxX: 132.1, minY: 100, maxY: 102.1 },
      { bedX: 256, bedY: 256, bedZ: 256, minX: 95.3, maxX: 161.8, minY: 91.1, maxY: 164.4, minZ: 5, maxZ: 9, startZ: 5 }];
    let n = 0;
    for (const box of boxes) {
      run(`useBox(${JSON.stringify(box)})`);
      for (let i = 0; i < 150; i++) {
        const o = { voiceMode: pickOne(['3track', '2track', 'loudY']), continuousGlide: i % 2 === 1,
          octaveShift: pickOne([-1, 0, 1]), staccatoMs: pickOne([0, 15, 60]), accel: pickOne([10000, 15000, 20000]) };
        compileSong(randomSong(80), o);
        assertInside(JSON.stringify([box, o]));
        n++;
      }
    }
    run('useBox({})');
    return `${n} songs`;
  },
  'the last check blocks an unsafe path'() {
    const bad = run(`findPathProblem([{ type: 'move', dx: 50, dy: 0, dz: 0, x: 185, y: 135, z: 15, f: 1000 }])`);
    assert(/safe box/.test(bad));
    run('var keepChoose = chooseLeg; chooseLeg = () => null; useSong(PRESET_SONGS.korobeiniki.events); chooseLeg = keepChoose;');
    assert(run('state.exportProblem'));
    assert(!/G1/.test(run('state.consoleGcode') + run('state.macroGcode')));
  },
  'a box that does not fit on the bed is rejected'() {
    const ok = o => run(`isValidXYBox({ ...PRINTER_DEFAULTS, ...${JSON.stringify(o)} })`);
    assert(ok({}));
    for (const o of [{ bedX: 100, bedY: 100 }, { minX: -1 }, { maxX: 271 }, { maxY: 271 }, { minY: 172 }, { minX: null }])
      assert(!ok(o), JSON.stringify(o));
  },
  'a bad saved profile falls back to the defaults'() {
    const bad = load({ orhan_prints_printer_v1: JSON.stringify({ bedX: 100, bedY: 100, bedZ: 270, minX: 102, maxX: 168, minY: 98, maxY: 172, minZ: 10, maxZ: 50, startZ: 15 }) });
    assert.strictEqual(bad('PRINTER.bedX'), 270);
  },
  'songs keep their tempo once acceleration is counted'() {
    let worst = 0;
    for (const key of run('BUILTIN_PRESET_KEYS'))
      for (const continuousGlide of [false, true])
        for (const accel of [10000, 15000, 20000]) {
          run(`useSong(PRESET_SONGS['${key}'].events, { continuousGlide: ${continuousGlide}, accel: ${accel} })`);
          worst = Math.max(worst, Math.abs(run('clipSeconds()') / run('state.trimEnd') - 1),
            Math.abs(run('(m => m.start + m.dur)(state.compiledMoves.at(-1))') / run('state.trimEnd') - 1));
        }
    assert(worst < 0.02, `off by ${(worst * 100).toFixed(1)}%`);
    return `worst ${(worst * 100).toFixed(2)}%`;
  },
  'one move from rest to rest takes distance / speed + speed / acceleration'() {
    const t = run(`planTiming([{ type: 'move', dx: 20, dy: 0, dz: 0, f: 6000 }], 10000)`);
    assert(Math.abs(t - (0.2 + 0.01)) < 1e-9, String(t));
    const straight = run(`planTiming(Array.from({ length: 4 }, () => ({ type: 'move', dx: 5, dy: 0, dz: 0, f: 6000 })), 10000)`);
    assert(Math.abs(straight - 0.21) < 1e-9, 'collinear moves do not stop: ' + straight);
  },
  'motors keep the exact pitch'() {
    run(`useSong(PRESET_SONGS.korobeiniki.events)`);
    const err = run(`Math.max(...state.compiledMoves.filter(m => m.type === 'move').map(m => {
      const d = Math.hypot(m.dx, m.dy, m.dz), v = m.f / 60;
      return Math.abs(Math.abs(m.dx + m.dy) / d * v / K_XY / m.fA - 1);
    }))`);
    assert(err < 0.01, `pitch off by ${(err * 100).toFixed(2)}%`);
  },
  'an exported song imports back with the same length'() {
    run('useSong(PRESET_SONGS.korobeiniki.events)');
    const planned = run('clipSeconds()');
    // Leave out the trip back to the start point at the end.
    const back = run(`parseGcodeMoves(state.consoleGcode.slice(0, state.consoleGcode.lastIndexOf('M400'))).duration`);
    assert(Math.abs(back - planned) < 0.2, `${planned} vs ${back}`);
    return `${planned.toFixed(2)} s vs ${back.toFixed(2)} s`;
  },
  'import reads pauses, arcs, G92, inches and tight spacing'() {
    const p = text => run(`parseGcodeMoves(${JSON.stringify(text)})`);
    assert.strictEqual(p('G1 X10 F6000\nG4 P500\nG1 X20').moves.filter(m => m.type === 'dwell')[0].dur, 0.5);
    const len = r => r.moves.reduce((s, m) => s + Math.hypot(m.dx || 0, m.dy || 0), 0);
    assert(Math.abs(len(p('G91\nG2 X0 Y0 I10 J0 F6000')) - 2 * Math.PI * 10) < 0.1, 'full circle');
    assert(Math.abs(len(p('G91\nG3 X10 Y10 I0 J10 F6000')) - Math.PI * 5) < 0.05, 'quarter by I/J');
    assert(Math.abs(len(p('G91\nG3 X10 Y10 R10 F6000')) - Math.PI * 5) < 0.05, 'quarter by R');
    assert(Math.abs(len(p('G91\nG2 X10 Y10 R-10 F6000')) - Math.PI * 15) < 0.1, 'three quarters by negative R');
    assert(Math.abs(len(p('G92 X0 Y0\nG1 X10 F6000')) - 10) < 1e-6, 'G92');
    assert(Math.abs(len(p('G20\nG91\nG1 X1 F100')) - 25.4) < 1e-6, 'inches');
    assert(Math.abs(len(p('G91\nG1X10F600')) - 10) < 1e-6, 'no spaces');
    assert.strictEqual(p('G10 X50 F100').moves.length, 0);
    assert.strictEqual(p('G4 P100').moves.length, 0);
  },
  'empty and drum-only files give an error, never another song'() {
    const msg = buf => run(`(() => { try { parseMidiFile(${buf}); return 'no error'; } catch (e) { return (e instanceof UserError) + ':' + e.message; } })()`);
    assert(/^true:only has drums/.test(msg(midi([0, 0x99, 36, 100, 96, 0x89, 36, 0, ...END]))));
    assert(/^true:has no notes/.test(msg(midi(END))));
    assert(/^true:is not a valid/.test(msg('new Uint8Array(20).buffer')));
    assert.strictEqual(run('extractNotesFromStereoMix(new Float32Array(44100), 44100, false).length'), 0);
  },
  'MIDI: repeated keys and film-frame timing'() {
    const notes = (trk, div) => run(`parseMidiFile(${midi(trk, div)}).events`);
    const twice = notes([0, 0x90, 60, 90, 96, 0x90, 60, 90, 96, 0x80, 60, 0, ...END]);
    assert.strictEqual(twice.length, 2);
    const film = notes([0, 0x90, 60, 90, 100, 0x80, 60, 0, ...END], ((256 - 25) << 8) | 40);
    assert(Math.abs(film[0].dur - 0.1) < 1e-6, String(film[0].dur));
  },
  'macro export is safe for Klipper'() {
    run(`PRESET_SONGS.custom = { title: 'C# {evil} %x%; y', events: [] }; state.activeKey = 'custom'; useSong(PRESET_SONGS.korobeiniki.events); state.activeKey = 'korobeiniki';`);
    const macro = run('state.macroGcode');
    const body = macro.replace('{% set previous_accel = printer.toolhead.max_accel %}', '').replace('M204 S{previous_accel}', '');
    assert(!/[{}#%]/.test(body), 'no stray template characters');
    assert(macro.includes('M204 S{previous_accel}') && !macro.includes('M204 S6000'));
    assert(run('state.consoleGcode').includes('M204 S6000'));
    const good = run(`importedMacro('G91 ; {note}\\n\\nG1 X1 F600', 'a.gcode')`);
    assert(good.ok && good.text.startsWith('[gcode_macro START_CHIME]') && !good.text.includes('{'));
    assert(!run(`importedMacro('G1 X1\\n'.repeat(5000), 'a').ok`));
    assert(!run(`importedMacro('[gcode_macro A]\\ngcode:\\n G1 X1', 'a').ok`));
  },
  'the tuning test is safe and plays at speeds that ignore saved tuning'() {
    const speeds = [];
    for (const k of [{}, { kXY: 0.2, kZ: 0.0133 }]) {
      run(`useBox(${JSON.stringify(k)})`);
      for (const part of ['xy', 'z', 'sweep']) {
        run(`loadTuningTest('${part}')`);
        assertInside('tuning ' + part);
        assert(/^M118 /m.test(run('state.consoleGcode')) && !/[{}#]/.test(run('state.consoleGcode')));
        const zMax = run(`Math.max(...state.compiledMoves.map(m => m.dz ? m.f / 60 : 0))`);
        assert(zMax <= 10);
        if (part !== 'sweep') speeds.push(run(`state.compiledMoves.find(m => m.type === 'move').f`));
      }
    }
    run(`useBox({}); state.activeKey = 'korobeiniki';`);
    assert.deepStrictEqual(speeds, [3600, 144, 3600, 144]);
  },
  'a tuner reading corrects the pitch in any octave'() {
    // Pretend the motors really move 0.2 and 0.01333 mm per Hz.
    for (const octave of [0.5, 1, 2]) {
      const xy = run(`pitchFromReading('xy', ${300 * octave})`), z = run(`pitchFromReading('z', ${180 * octave})`);
      assert(Math.abs(xy.k - 0.2) < 1e-9 && Math.abs(z.k - 8 / 600) < 1e-9);
    }
    const sharp = run(`pitchFromReading('xy', 310)`);
    assert(Math.abs(sharp.k - 60 / 310) < 1e-9);
    run(`useBox({ kXY: ${sharp.k} }); useSong([{ start: 0, dur: 1, notes: [69] }], { voiceMode: 'loudY' })`);
    const v = run(`(m => m.f / 60)(state.compiledMoves.find(m => m.type === 'move'))`);
    assert(Math.abs(v / (60 / 310) - 440) < 1, 'A4 now plays at 440 Hz');
    run('useBox({})');
  },
  'printer.cfg: U1, bed slinger, and clear errors'() {
    const cfg = (o = {}) => `[include fluidd.cfg]
[printer]
kinematics: ${o.kin || 'corexy'}
max_velocity: ${o.vel || 500}
max_accel: ${o.accel || 20000}   # comment
max_z_velocity = ${o.zv || 30}
max_z_accel: ${o.za || 500}
square_corner_velocity: 8
[stepper_x]
rotation_distance: 40
microsteps: 64
position_max: ${o.x || 271}
[stepper_y]
rotation_distance: ${o.ry || 40}
position_max: ${o.y || 335}
[stepper_z]
rotation_distance: 8
${o.gear === undefined ? 'gear_ratio: 3:1' : o.gear}
position_max: ${o.z || 275}
${o.mesh === undefined ? '[bed_mesh]\nmesh_min: 3, 3\nmesh_max: 267, 267' : o.mesh}
#*# <---- SAVE_CONFIG ---->
#*# [extruder]
#*# control = pid`;
    const parse = o => run(`parseKlipperConfig(${JSON.stringify(cfg(o))})`);
    const u1 = parse();
    for (const k of ['bedX', 'bedY', 'bedZ', 'minX', 'maxX', 'minY', 'maxY', 'minZ', 'maxZ', 'startZ', 'maxVel', 'cornerVel'])
      assert.strictEqual(u1[k], run(`PRINTER_DEFAULTS.${k}`), k);
    assert(Math.abs(u1.kXY - 0.2) < 1e-9 && Math.abs(u1.kZ - 8 / 600) < 1e-9);

    const slinger = { kin: 'cartesian', vel: 300, accel: 3000, zv: 5, za: 100, x: 235, y: 235, z: 250, gear: '', mesh: '' };
    const e3 = parse(slinger);
    assert(e3.bedX === 235 && Math.abs(e3.kZ - 0.04) < 1e-9);
    run(`useBox(${JSON.stringify(e3)})`);
    for (let i = 0; i < 120; i++) {
      compileSong(randomSong(60), { voiceMode: pickOne(['3track', '2track', 'loudY']), continuousGlide: i % 2 === 1, accel: 20000 });
      assertInside('cartesian');
      assert(run('state.consoleGcode').includes('M204 S3000') && !/M204 S(?!3000)/.test(run('state.consoleGcode')));
      const z = run(`Math.max(...state.compiledMoves.filter(m => m.dz).map(m => m.f / 60 * Math.abs(m.dz) / Math.hypot(m.dx, m.dy, m.dz)), 0)`);
      assert(z <= 5.01, 'Z speed ' + z);
    }
    run(`useSong([{ start: 0, dur: 1, notes: [76, 72] }], { voiceMode: '2track' })`);
    const m = run(`state.compiledMoves.find(m => m.type === 'move')`);
    const d = Math.hypot(m.dx, m.dy);
    assert(Math.abs(Math.abs(m.dx) / d * m.f / 60 / 0.2 / m.fA - 1) < 0.01 && Math.abs(Math.abs(m.dy) / d * m.f / 60 / 0.2 / m.fB - 1) < 0.01);
    run('useBox({})');

    const fails = o => run(`(() => { try { parseKlipperConfig(${JSON.stringify(typeof o === 'string' ? o : cfg(o))}); return ''; } catch (e) { return e instanceof UserError ? e.message : 'CRASH ' + e; } })()`);
    assert(/delta/.test(fails({ kin: 'delta' })));
    assert(/Missing.*rotation_distance/.test(fails('[printer]\nkinematics: corexy')));
    assert(/must match/.test(fails({ ry: 32 })));
    assert(/not look right/.test(fails({ gear: 'gear_ratio: 0:1' })));
    assert(/size/.test(fails({ x: 60, mesh: '' })));
    assert(/^Missing/.test(fails('hello')));
  },
  'high notes move down an octave instead of going off pitch'() {
    run(`useBox({ kZ: 0.04 }); useSong([{ start: 0, dur: 1, notes: [93, 80, 72] }])`);
    const [f, v] = run(`(m => [m.fZ, m.f / 60 * Math.abs(m.dz) / Math.hypot(m.dx, m.dy, m.dz)])(state.compiledMoves.find(m => m.type === 'move'))`);
    assert(v <= 10 && Math.abs(v / 0.04 / f - 1) < 0.02, `${v} ${f}`);
    const oct = Math.log2(f / (440 * 2 ** (3 / 12)));
    assert(Math.abs(oct - Math.round(oct)) < 1e-6);
    run('useBox({})');
  },
  'the melody is never covered by the harmony'() {
    let kept = 0, moved = 0, dropped = 0;
    for (const model of ['u1', 'other']) {
      run(`useBox({ model: '${model}' })`);
      for (let i = 0; i < 2000; i++) {
        const notes = Array.from({ length: 2 + (i % 3) }, () => 40 + Math.floor(rnd() * 50));
        const semis = Math.floor(rnd() * 25) - 12;
        const v = run(`pickVoices(${JSON.stringify(notes)}, ${semis})`);
        if (v.wanted === null) continue;
        if (v.harm === null) { dropped++; continue; }
        assert(Math.abs(v.harm - v.wanted) % 12 === 0);
        assert(v.harm < v.lead);
        assert(run(`loudnessAt(midiToFreq(${v.lead}, 0)) - loudnessAt(midiToFreq(${v.harm}, 0))`) >= 3 - 1e-9);
        if (v.harm === v.wanted) kept++; else moved++;
      }
    }
    run('useBox({})');
    assert(kept && moved && dropped);
  },
  'auto-fit never makes the melody clearly quieter'() {
    const notes = [];
    for (const key of run('BUILTIN_PRESET_KEYS')) {
      const score = shift => run(`(() => { let s = 0, d = 0; for (const e of PRESET_SONGS['${key}'].events) {
        s += loudnessAt(midiToFreq(pickVoices(e.notes, ${shift}).lead, 0)) * e.dur; d += e.dur; } return s / d; })()`);
      const shift = run(`autoFitShift(PRESET_SONGS['${key}'].events)`);
      assert(score(shift) >= score(0) - 1.5, key); // within the tie margin
      notes.push(`${key} ${shift > 0 ? '+' : ''}${shift}: ${(score(shift) - score(0)).toFixed(1)} dB`);
    }
    assert.strictEqual(run('autoFitShift([])'), 0);
    return notes.join(', ');
  },
  'fast notes ring until the next one, repeated notes keep their gap'() {
    const song = midis => midis.map((m, i) => ({ start: i * 0.13, dur: 0.11, notes: [m] }));
    const dwell = (midis, staccatoMs) => {
      compileSong(song(midis), { voiceMode: 'loudY', staccatoMs });
      assert(Math.abs(run('clipSeconds()') - (midis.length * 0.13 - 0.02)) < 0.02, 'tempo');
      return run(`state.compiledMoves.filter(m => m.type === 'dwell').reduce((s, m) => s + m.dur, 0)`);
    };
    const run8 = [60, 62, 64, 65, 67, 69, 71, 72];
    assert(dwell(run8, 15) < 0.02);
    assert(dwell(run8, 60) > 0.25);
    assert(dwell([60, 60, 60, 60, 60, 60, 60, 60], 15) > 0.2);
  },
  'wobble bass stays in the box and keeps the tempo'() {
    let n = 0, worst = 0;
    for (const key of run('BUILTIN_PRESET_KEYS'))
      for (const continuousGlide of [false, true])
        for (const octaveShift of [-1, 0, 1])
          for (const staccatoMs of [0, 15, 60])
            for (const accel of [10000, 15000, 20000]) {
              const o = { wobbleBass: true, continuousGlide, octaveShift, staccatoMs, accel };
              run(`useSong(PRESET_SONGS['${key}'].events, ${JSON.stringify(o)})`);
              assertInside(key + JSON.stringify(o));
              const off = Math.max(Math.abs(run('clipSeconds()') / run('state.trimEnd') - 1),
                Math.abs(run('(m => m.start + m.dur)(state.compiledMoves.at(-1))') / run('state.trimEnd') - 1));
              // The slowest acceleration needs longer for the turns of very fast, high songs.
              assert(off < (accel === 10000 ? 0.025 : 0.02), `off by ${(off * 100).toFixed(1)}%: ${key} ${JSON.stringify(o)}`);
              worst = Math.max(worst, off);
              n++;
            }
    for (const box of [{}, { minX: 125, maxX: 145, minY: 125, maxY: 145 }, { minY: 130, maxY: 136 }, { minX: 130, maxX: 132.1, minY: 100, maxY: 102.1 }]) {
      run(`useBox(${JSON.stringify(box)})`);
      for (let i = 0; i < 40; i++, n++) {
        compileSong(randomSong(60), { wobbleBass: true, continuousGlide: i % 2 === 1, staccatoMs: pickOne([0, 15, 60]) });
        assertInside(JSON.stringify(box));
      }
    }
    run('useBox({})');
    return `${n} songs, tempo within ${(worst * 100).toFixed(2)}%`;
  },
  'wobble bass has the right pitch and does not slow the melody'() {
    let bass = 0, melody = 0, notes = 0;
    for (const key of run('BUILTIN_PRESET_KEYS')) {
      run(`useBox({ kXY: 0.2, kZ: 8 / 600 }); useSong(PRESET_SONGS['${key}'].events, { wobbleBass: true, autoFit: true })`);
      const moves = run('state.compiledMoves');
      for (let i = 0; i < moves.length;) {
        if (!moves[i].wobble) { i++; continue; }
        let j = i + 1;
        while (j < moves.length && moves[j].inLeg) j++;
        // The first and last steps include the start and stop.
        const mid = moves.slice(i + 2, j - 2);
        if (mid.length > 6) {
          const sec = mid.reduce((s, m) => s + m.dur, 0);
          bass = Math.max(bass, Math.abs(mid.length / sec / 2 / mid[0].fZ - 1));
          const dx = Math.abs(mid.reduce((s, m) => s + m.dx, 0)) / sec;
          melody = Math.max(melody, Math.abs(dx * 2 / 0.2 / (mid[0].fA + mid[0].fB) - 1));
          notes++;
        }
        i = j;
      }
    }
    run('useBox({})');
    assert(notes > 20);
    assert(bass < 0.01 && melody < 0.01, `bass ${bass}, melody ${melody}`);
    return `${notes} strokes, bass within ${(bass * 100).toFixed(2)}%, melody within ${(melody * 100).toFixed(2)}%`;
  },
  'wobble bass is off by default and only for the U1 in 3-Axis mode'() {
    const wobbles = (box, o) => run(`useBox(${JSON.stringify(box)}); useSong(PRESET_SONGS.korobeiniki.events, ${JSON.stringify(o)}); state.compiledMoves.some(m => m.wobble)`);
    assert.strictEqual(load()('state.wobbleBass'), false);
    assert(wobbles({}, { wobbleBass: true }));
    assert(!wobbles({}, {}));
    assert(!wobbles({}, { wobbleBass: true, voiceMode: '2track' }));
    assert(!wobbles({ model: 'other' }, { wobbleBass: true }));
    run('useBox({}); state.wobbleBass = true; state.voiceMode = "3track"');
    for (let m = 28; m < 60; m++) {
      const hz = run(`wobbleHz(midiToFreq(${m}, 0), 0.3)`);
      assert.strictEqual(hz === 0, [4, 5, 6].includes(m % 12), 'note ' + m); // E, F and F sharp
      assert(hz === 0 || (hz >= 97 && hz <= 157));
    }
    run('state.wobbleBass = false');
  },
  'the note map shows only the notes that the motors play'() {
    const map = (notes, voiceMode) => run(`useSong([{ start: 0, dur: 1, notes: ${JSON.stringify(notes)} }], { voiceMode: '${voiceMode}' });
      buildNoteView().notes.filter(n => n.status === 'in').map(n => n.role).sort().join()`);
    assert.strictEqual(map([76, 67, 45], '3track'), 'bass,harmony,lead');
    assert.strictEqual(map([76, 67, 45], '2track'), 'harmony,lead');
    assert.strictEqual(map([76, 67, 45], 'loudY'), 'lead');
    assert.strictEqual(map([45], '3track'), 'bass,lead');
    assert.strictEqual(map([45], '2track'), 'lead');
  },
  'the built-in songs play their real tune'() {
    // Melody the motors get, as steps from the first note, so the key does not matter.
    const steps = (key, n) => run(`PRESET_SONGS.${key}.events.slice(0, ${n}).map(e => pickVoices(e.notes, 0).lead)`)
      .map((m, i, all) => m - all[0]).join(' ');
    assert.strictEqual(steps('korobeiniki', 18), '0 -5 -4 -2 -4 -5 -7 -7 -4 0 -2 -4 -5 -4 -2 0 -4 -7');
    assert.strictEqual(steps('mountain_king', 26), '0 2 3 5 7 3 7 6 2 6 5 1 5 0 2 3 5 7 3 7 12 10 7 3 7 10');
    assert.strictEqual(steps('fur_elise', 17), '0 -1 0 -1 0 -5 -2 -4 -7 -16 -12 -7 -5 -12 -8 -5 -4');
    const long = run('BUILTIN_PRESET_KEYS').map(key => {
      const events = JSON.parse(run(`JSON.stringify(PRESET_SONGS.${key}.events)`));
      events.forEach((e, i) => assert(e.dur > 0.05 && (!i || e.start >= events[i - 1].start + events[i - 1].dur - 1e-3), key + i));
      const end = events[events.length - 1];
      return `${key} ${(end.start + end.dur).toFixed(0)} s`;
    });
    return long.join(', ');
  },
  'MIDI instruments can be given a part each'() {
    const name = text => [0, 0xff, 3, text.length, ...Buffer.from(text)];
    const chunk = body => [0x4d, 0x54, 0x72, 0x6b, 0, 0, body.length >> 8, body.length & 255, ...body];
    const file = (...tracks) => `new Uint8Array(${JSON.stringify([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, tracks.length, 0, 96,
      ...tracks.flatMap(chunk)])}).buffer`;
    // Strings above the singer, bass below. One beat is half a second.
    const strings = [...name('Strings'), 0, 0x90, 84, 90, 48, 0x80, 84, 0, 0, 0x90, 86, 90, 48, 0x80, 86, 0, ...END];
    const singer = [...name('Lead vocal'), 0, 0x91, 67, 90, 96, 0x81, 67, 0, ...END];
    const bass = [0, 0xc2, 33, 0, 0x92, 40, 90, 96, 0x82, 40, 0, ...END];
    run(`var midi = (m => ({ tracks: m.tracks, allEvents: m.events }))(parseMidiFile(${file(strings, singer, bass)}))`);
    assert.strictEqual(run('midi.tracks.map(t => t.name).join()'), 'Strings,Lead vocal,Bass');
    const plain = value => JSON.parse(run(`JSON.stringify(${value})`));
    const [s, v, b] = plain('midi.tracks.map(t => t.id)');
    assert.deepStrictEqual(plain('guessMidiParts(midi.tracks)'), { lead: v, harm: 'auto', bass: b });
    const play = parts => plain(`midiPartsToEvents(midi, ${JSON.stringify(parts)})`);
    assert.deepStrictEqual(play({ lead: v, harm: 'auto', bass: b }).map(e => e.parts),
      [{ lead: 67, harm: 84, bass: 40 }, { lead: 67, harm: 86, bass: 40 }]);
    // Notes nobody hears must not chop up the ones that play.
    const solo = play({ lead: v, harm: 'none', bass: 'none' });
    assert(solo.length === 1 && Math.abs(solo[0].dur - 0.5) < 1e-6 && solo[0].notes.join() === '67');
    assert.deepStrictEqual(play({ lead: 'auto', harm: 'auto', bass: 'auto' }), plain('midi.allEvents'));
    assert.strictEqual(play({ lead: 'none', harm: 'none', bass: 'none' }).length, 0);
    assert.deepStrictEqual(play({ lead: s, harm: s, bass: s }).map(e => e.notes), [[84], [86]]);
    // One track, two channels: still two instruments.
    const mixed = [0, 0xc0, 0, 0, 0xc1, 33, 0, 0x90, 72, 90, 0, 0x91, 40, 90, 96, 0x80, 72, 0, 0, 0x81, 40, 0, ...END];
    assert.strictEqual(run(`parseMidiFile(${midi(mixed)}).tracks.map(t => t.name).join()`), 'Piano,Bass');
    for (let i = 0; i < 60; i++) {
      const events = randomSong(12).map(e => {
        const [lead, harm, low] = [...e.notes, null, null].slice(0, 3);
        const parts = i % 3 ? { lead, harm, bass: low } : { lead: null, harm: null, bass: lead };
        return { ...e, parts, notes: [parts.lead, parts.harm, parts.bass].filter(n => n !== null) };
      });
      compileSong(events, { voiceMode: pickOne(['3track', '2track', 'loudY']), autoFit: i % 2 === 0 });
      assertInside('parts ' + i);
      run('buildNoteView()');
    }
  },
  'audio: finds the tune, and only a bass that is really there'() {
    const rate = 22050, tune = [72, 74, 76, 79, 77, 76, 74, 71, 72, 72, 67, 69], low = [48, 48, 43, 43, 45, 45];
    const make = (withBass, noise) => {
      const x = new Float32Array(rate * 6);
      const tone = (note, from, dur, gain) => {
        const f = 440 * 2 ** ((note - 69) / 12);
        for (let i = 0; i < dur * rate; i++) {
          const t = i / rate, env = Math.min(1, t / 0.01) * Math.exp(-2 * t) * Math.min(1, (dur - t) / 0.03);
          for (let h = 1; h <= 5; h++) x[Math.floor(from * rate) + i] += gain * env * Math.sin(2 * Math.PI * f * h * t) / h;
        }
      };
      tune.forEach((n, i) => tone(n, i * 0.5, 0.48, 0.3));
      if (withBass) low.forEach((n, i) => tone(n, i, 0.95, 0.25));
      for (let i = 0; i < x.length; i++) x[i] += noise * (rnd() - 0.5);
      return x;
    };
    const share = [];
    for (const withBass of [false, true]) {
      const x = make(withBass, 0.03);
      const events = JSON.parse(run(`(x => JSON.stringify(extractNotesFromStereoMix(Float32Array.from(x), ${rate}, false)))(${JSON.stringify(Array.from(x))})`));
      let right = 0, lowRight = 0, lowSeen = 0, all = 0;
      for (let t = 0.05; t < 6; t += 0.05) {
        if (t % 0.5 > 0.4 || t % 0.5 < 0.06) continue;
        const e = events.find(ev => t >= ev.start && t < ev.start + ev.dur);
        all++;
        if (e && e.parts.lead === tune[Math.floor(t * 2)]) right++;
        if (e && e.parts.bass !== null) { lowSeen++; if ((e.parts.bass - low[Math.floor(t)]) % 12 === 0) lowRight++; }
      }
      share.push(right / all);
      assert(right / all > 0.85, `tune ${(100 * right / all).toFixed(0)}%, bass ${withBass}`);
      if (withBass) assert(lowRight / all > 0.6 && lowRight / lowSeen > 0.85, `bass ${lowRight} of ${lowSeen} of ${all}`);
      else assert.strictEqual(lowSeen, 0, 'made-up bass');
    }
    // Hiss alone is not music.
    const hiss = JSON.stringify(Array.from({ length: rate * 2 }, () => 0.3 * (rnd() - 0.5)));
    assert(run(`extractNotesFromStereoMix(Float32Array.from(${hiss}), ${rate}, false).reduce((s, e) => s + e.dur, 0)`) < 0.5, 'hiss');
    return `tune right ${share.map(s => (100 * s).toFixed(0) + '%').join(', ')}`;
  },
  'Bambu code only makes sound, stays in range and keeps time'() {
    for (const model of ['P3C', 'A1']) for (const key of run('BUILTIN_PRESET_KEYS')) {
      run(`state.activeKey = '${key}'; state.bambuModel = '${model}'; useSong(PRESET_SONGS['${key}'].events)`);
      const lines = run('bambuCode()').split('\n');
      assert(lines[0].startsWith('; ') && lines[1] === 'M1006 S1' && lines[lines.length - 1] === 'M1006 W');
      let units = 0;
      for (const line of lines.slice(2, -1)) {
        const m = line.match(/^M1006 A(\d+) B(\d+) L(\d+) C(\d+) D(\d+) M(\d+) E(\d+) F(\d+) N(\d+)$/);
        assert(m, line);
        const [a, b, l, c, d, m2, e, f, n] = m.slice(1).map(Number);
        const [low, high] = run(`BAMBU_RANGE['${model}']`);
        for (const [note, vol] of [[a, l], [c, m2], [e, n]]) assert(note === 0 ? vol === 0 : note >= low && note <= high && vol <= 99, line);
        assert(b === d && d === f && b >= 1 && b <= 100, line);
        if (model === 'A1') assert(a === c && c === e, line);
        units += b;
      }
      assert(Math.abs(units / 100 - run('state.trimEnd')) < 0.05, `${key}: ${units / 100} s`);
    }
    run(`state.imported = {}`);
    assert.strictEqual(run('bambuCode()'), '');
    run(`state.imported = null; state.activeKey = 'korobeiniki'`);
  },
  'the U1 starts with its measured pitch, and auto-fit waits for a calibration elsewhere'() {
    assert(run("Math.abs(PRINTER_DEFAULTS.kXY - pitchFromReading('xy', 150).k) < 1e-9 && Math.abs(PRINTER_DEFAULTS.kZ - pitchFromReading('z', 180).k) < 1e-9"));
    // Old saved profiles: untuned ones move to the measured pitch, own readings stay.
    const load = o => run(`localStorage.setItem(PRINTER_KEY, JSON.stringify({ ...PRINTER_DEFAULTS, tunedLoud: undefined, ...${JSON.stringify(o)} })); readPrinterProfile(); ({ ...PRINTER })`);
    const old = load({ kXY: 0.1818, kZ: 0.0072, baseXY: 0.1818, baseZ: 0.0072 });
    assert(old.kXY === 0.2 && Math.abs(old.kZ - 8 / 600) < 1e-9);
    assert(load({ kXY: 0.19, tunedXY: true }).kXY === 0.19);
    run('localStorage.setItem(PRINTER_KEY, "null")');
    const shiftOn = setup => run(`${setup}; applyPrinterGeometry(); state.outputTab = 'console'; useSong(PRESET_SONGS.turkish_march.events, { autoFit: true }); [autoFitReady(), transposeSemitones()]`);
    assert(shiftOn(`PRINTER = factoryPrinter('u1')`)[0]);
    assert.deepStrictEqual([...shiftOn(`PRINTER = factoryPrinter('sv08')`)], [false, 0]);
    const tuned = shiftOn(`PRINTER = { ...factoryPrinter('sv08'), loudHz: 330, tunedLoud: true }`);
    assert(tuned[0] && tuned[1] !== 0);
    run(`state.outputTab = 'bambu'`);
    assert(!run('autoFitReady()'));
    run(`state.outputTab = 'console'; useBox({})`);
  },
  'every printer on the list plays every song safely'() {
    const ids = ['u1', ...run('Object.keys(KLIPPER_PRINTERS)')];
    let songs = 0;
    for (const id of ids) {
      run(`PRINTER = factoryPrinter('${id}'); applyPrinterGeometry();`);
      assert(run('isValidMotion(PRINTER) && isValidXYBox(PRINTER) && isValidBedZ(PRINTER.bedZ) && isValidZRange(PRINTER) && isValidStartZ(PRINTER)'), id);
      assert(run(`PRINTER.model === 'u1'`) === (id === 'u1'), id);
      const P = run('({ ...PRINTER })');
      for (const key of run('BUILTIN_PRESET_KEYS')) for (const voiceMode of ['3track', '2track', 'loudY']) for (const continuousGlide of [false, true]) {
        run(`useSong(PRESET_SONGS.${key}.events, ${JSON.stringify({ voiceMode, continuousGlide, accel: 20000 })})`);
        assertInside(`${id} ${key} ${voiceMode}`);
        assert(run('state.compiledMoves.every(m => m.type === "dwell" || m.f / 60 <= PRINTER.maxVel + 0.02)'), id + ' speed');
        assert(run('state.compiledMoves.every(m => !m.dz || m.f / 60 * Math.abs(m.dz) / Math.hypot(m.dx, m.dy, m.dz) <= Math.min(10, PRINTER.maxZVel) + 0.02)'), id + ' Z speed');
        assert(Number(run('state.consoleGcode').match(/^M204 S(\d+)/m)[1]) <= P.maxAccel, id + ' acceleration');
        songs++;
      }
      const file = run('fileGcode()').split('\n').filter(l => !l.startsWith(';'));
      assert(file[0] === 'G28' && file[1] === 'G90', 'file homes first');
      assert(!/[^\x00-\x7F]/.test(run('fileGcode()')), 'plain letters');
      assert(run('fileGcode()').includes('Stepper Synth for ' + run(`printerName('${id}')`)));
    }
    run('useBox({})');
    return `${ids.length} printers, ${songs} songs`;
  },
  async '.3mf files are valid, and the Bambu one only plays the song'() {
    const crypto = require('crypto'), zlib = require('zlib');
    const md5 = data => crypto.createHash('md5').update(data).digest('hex').toUpperCase();
    for (const n of [0, 1, 55, 56, 63, 64, 65, 1000]) {
      const bytes = Buffer.from(Array.from({ length: n }, () => Math.floor(rnd() * 256)));
      assert.strictEqual(run(`md5(new Uint8Array(${JSON.stringify([...bytes])}))`), md5(bytes), 'md5 of ' + n);
      assert.strictEqual(run(`crc32(new Uint8Array(${JSON.stringify([...bytes])}))`), zlib.crc32 ? zlib.crc32(bytes) : run(`crc32(new Uint8Array(${JSON.stringify([...bytes])}))`));
    }
    // Reads the list at the end of the zip, like a printer does.
    const files = bytes => {
      const zip = Buffer.from(bytes), out = {};
      for (let p = zip.readUInt32LE(zip.length - 6), n = zip.readUInt16LE(zip.length - 12); n > 0; n--) {
        const size = zip.readUInt32LE(p + 24), len = zip.readUInt16LE(p + 28), at = zip.readUInt32LE(p + 42);
        const name = String(zip.subarray(p + 46, p + 46 + len));
        assert.strictEqual(String(zip.subarray(at + 30, at + 30 + len)), name);
        out[name] = zip.subarray(at + 30 + len, at + 30 + len + size);
        p += 46 + len;
      }
      return out;
    };

    run(`state.activeKey = 'fur_elise'; useSong(PRESET_SONGS.fur_elise.events)`);
    const u1 = files(run('makeU1Package(fileGcode())'));
    assert.strictEqual(String(u1['Metadata/plate_1.gcode']), run('fileGcode()') + '\n');
    assert.strictEqual(String(u1['Metadata/plate_1.gcode.md5']), md5(u1['Metadata/plate_1.gcode']));
    assert.strictEqual(JSON.parse(u1['Metadata/project_settings.config']).printer_model, 'Snapmaker U1');

    const ids = { 'A1': 'N2S', 'A1 mini': 'N1', 'A2L': 'N9', 'P2S': 'N7', 'P3C': 'N11', 'X2D': 'N6', 'H2S': 'O1S', 'H2D': 'O1D', 'H2D Pro': 'O1E' };
    for (const model of run('Object.keys(BAMBU_RANGE)')) {
      run(`state.bambuModel = '${model}'`);
      const out = files(run('makeBambuPackage()'));
      const code = String(out['Metadata/plate_1.gcode']), info = String(out['Metadata/slice_info.config']);
      assert.strictEqual(String(out['Metadata/plate_1.gcode.md5']), md5(code));
      const id = (info.match(/printer_model_id" value="([^"]+)"/) || [])[1];
      assert(id && (!ids[model] || ids[model] === id), `${model}: ${id}`);
      assert.strictEqual(JSON.parse(out['Metadata/project_settings.config']).printer_model, 'Bambu Lab ' + model);
      assert(/prediction" value="2\d"/.test(info));
      const all = Object.entries(out).filter(([n]) => !n.endsWith('.png')).map(([, d]) => String(d)).join('');
      assert(!/undefined|NaN|\[object|machine_start_gcode|M104|M109|M140|M190|G28/.test(all), model + ' only has our own content');
      const commands = code.split('\n').filter(l => l && !l.startsWith(';'));
      assert(commands.length > 50 && commands.every(l => /^(M1006|M400|M17|M73)( |$)/.test(l)), 'only sound commands');
      assert(Math.max(...[...code.matchAll(/M1006 A(\d+)/g)].map(m => Number(m[1]))) <= run(`BAMBU_RANGE['${model}'][1]`));
      assert(out['Metadata/plate_1.png'].subarray(1, 4).equals(Buffer.from('PNG')));
    }
    run(`state.bambuModel = ''`);
    assert.strictEqual(run('bambuCode()'), '');
    run(`state.activeKey = 'korobeiniki'`);
  },
  'the page cannot use the network'() {
    // The schema addresses are only names that the .3mf format asks for.
    assert(/Content-Security-Policy" content="default-src 'none'/.test(html));
    assert(!/connect-src|https?:\/\/(?!www\.w3\.org|schemas\.(openxmlformats\.org|microsoft\.com|bambulab\.com)\/|schemas\.\$\{)/.test(html.replace(/<style[\s\S]*?<\/style>/g, '')));
    assert(!/\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon/.test(script));
  }
};

(async () => {
  let failed = 0;
  for (const [name, test] of Object.entries(tests)) {
    try {
      const note = await test();
      console.log(`ok    ${name}${note ? ` (${note})` : ''}`);
    } catch (err) {
      failed++;
      console.log(`FAIL  ${name}\n      ${err.message.split('\n').slice(0, 4).join('\n      ')}`);
    }
  }
  console.log(failed ? `\n${failed} failed` : '\nAll tests passed');
  process.exit(failed ? 1 : 0);
})();
