import type { Bar } from './director';
import { voices, unit, pivotNotes, type Voice, type Note } from './score';

import { patches, type Bank, type Role, type Sample } from './recordings';

export { loadBank, type Bank, type Role, type Sample } from './recordings';

interface Entry {
  start: number;
  duration: number;
  end: number;
  silence: boolean;
}

interface Bow {
  source: AudioBufferSourceNode;
  level: AudioParam;
  color: AudioParam;
  curve: [time: number, level: number][];
  off: number;
  end: number;
  limit: number;
}

interface Bridge extends Entry {
  pivots: Map<number, Bow>;
}

const stopPadding = 0.004;
const bendAmount = 0.43;
const pitchSteps = 12;
const cueBoost = 1.13;
const pivotGrace = 0.12;
const toneQ = 0.1;
const expressionSteps = 12;
const entrance = { window: 0.04, searchFraction: 3, seconds: 1.2, power: 0.002 };

// The sampled sections take different amounts of time to sound, even at
// adjacent pitches. Find the first 40 ms of established tone once per take.
const entrances = new WeakMap<AudioBuffer, number>();
function bowEntrance(buffer: AudioBuffer) {
  const cached = entrances.get(buffer);
  if (cached !== undefined) return cached;
  const samples = buffer.getChannelData(0);
  const frames = Math.max(1, Math.round(buffer.sampleRate * entrance.window));
  const limit = Math.min(
    samples.length / entrance.searchFraction,
    buffer.sampleRate * entrance.seconds,
  );
  let offset = 0;
  for (let i = 0; i + frames <= limit; i += frames) {
    let energy = 0;
    for (let j = i; j < i + frames; j++) energy += samples[j] * samples[j];
    if (energy / frames >= entrance.power) {
      offset = i / buffer.sampleRate;
      break;
    }
  }
  entrances.set(buffer, offset);
  return offset;
}

interface RampPoint {
  time: number;
  value: number;
}

function ramp(bow: Bow, { time, value }: RampPoint) {
  bow.level.linearRampToValueAtTime(value, time);
  bow.curve.push([time, value]);
}

// Reschedule from the level at the *future* join, not the AudioParam's
// current value. This also works when scheduling a whole offline rendition.
function hold(bow: Bow, at: number) {
  let [time, value] = bow.curve[0];
  for (const [next, target] of bow.curve) {
    if (next > at) {
      if (at > time) value += (target - value) * ((at - time) / (next - time));
      break;
    }
    time = next;
    value = target;
  }
  bow.level.cancelScheduledValues(at);
  bow.color.cancelScheduledValues(at);
  bow.curve.length = 0;
  ramp(bow, { time: at, value });
  return value;
}

function releaseBow(bow: Bow, { at, seconds }: { at: number; seconds: number }) {
  if (at >= bow.end) return;
  const level = hold(bow, at);
  bow.off = at;
  const fade = Math.min(seconds, bow.limit - at);
  ramp(bow, { time: at + fade * 0.56, value: level * 0.31 });
  ramp(bow, { time: at + fade, value: 0 });
  bow.end = at + fade;
  bow.source.stop(bow.end + stopPadding);
}

const clamp = (x: number) => Math.max(0, Math.min(1, x));

const room = {
  seed: 107,
  multiplier: 1664525,
  increment: 1013904223,
  halfRange: 2147483648,
  seconds: 3.25,
  preDelay: 0.021,
  feedback: 0.62,
  input: 0.38,
  decay: 3.4,
  wet: 0.42,
};

function reverb(ctx: BaseAudioContext) {
  // Deterministic, diffuse stereo return with a short pre-delay.
  let state = room.seed;
  function noise() {
    state = (Math.imul(room.multiplier, state) + room.increment) >>> 0;
    return state / room.halfRange - 1;
  }
  const space = ctx.createConvolver();
  const impulse = ctx.createBuffer(2, Math.ceil(ctx.sampleRate * room.seconds), ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let low = 0;
    for (let i = Math.round(room.preDelay * ctx.sampleRate); i < data.length; i++) {
      low = room.feedback * low + room.input * noise();
      data[i] = low * (1 - i / data.length) ** room.decay;
    }
  }
  space.buffer = impulse;
  return space;
}

const compression = { threshold: -13, ratio: 4, knee: 10, attack: 0.005, release: 0.21 };
const sends: Partial<Record<Voice, number>> = { bass: 0.17, drums: 0.17, bells: 1.48 };

const mixLevels = {
  piano: { base: 1.15, slope: -0.37 },
  harp: { base: 0.98, slope: -0.28 },
  strings: { base: 0.44, slope: 0.85 },
  cello: { base: 0.48, slope: 0.78 },
  bells: { base: 0.52, slope: 1.44 },
  bass: { base: 0.46, slope: 0.77 },
  drums: { base: 0.12, slope: 1.05 },
};

function instrumentLevels(energy: number) {
  const levels = {} as Record<Voice, number>;
  for (const role of voices) {
    const { base, slope } = mixLevels[role];
    const response = slope * energy;
    levels[role] = base + (role === 'bells' ? response * (1 - energy) : response);
  }
  return levels;
}

function mixer(ctx: BaseAudioContext, output: AudioNode) {
  function gain(value: number, dest?: AudioNode) {
    const node = ctx.createGain();
    node.gain.value = value;
    if (dest) node.connect(dest);
    return node;
  }

  const master = gain(1, output),
    dry = gain(1);
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = compression.threshold;
  compressor.ratio.value = compression.ratio;
  compressor.knee.value = compression.knee;
  compressor.attack.value = compression.attack;
  compressor.release.value = compression.release;
  compressor.connect(master);
  dry.connect(compressor);

  const space = reverb(ctx);
  space.connect(gain(room.wet, compressor));

  const parts = new Map<Voice, GainNode>();
  for (const role of voices) {
    const mix = gain(1),
      place = ctx.createStereoPanner();
    place.pan.value = patches[role][1];
    mix.connect(place);
    place.connect(dry);
    place.connect(gain(sends[role] ?? 1, space));
    parts.set(role, mix);
  }

  function mix(energy = 0.5, solo: Voice | null = null, volume = 0.8) {
    if (
      ![energy, volume].every((x) => Number.isFinite(x) && x >= 0 && x <= 1) ||
      (solo !== null && !voices.includes(solo))
    )
      throw Error('Invalid mix');
    const levels = instrumentLevels(energy);
    for (const [role, mix] of parts) {
      mix.gain.setTargetAtTime(solo ? Number(solo === role) : levels[role], ctx.currentTime, 0.086);
    }
    master.gain.setTargetAtTime(volume * 1.4, ctx.currentTime, 0.028);
  }

  return { gain, parts, mix, master, space };
}

interface Instruments {
  ctx: BaseAudioContext;
  bank: Bank;
  mixer: ReturnType<typeof mixer>;
  active: Set<AudioBufferSourceNode>;
  held: Map<string, Bow>;
  entry?: Entry;
  bridge?: Bridge;
}

interface Attack {
  note: Note;
  t: number;
  kind: 'score' | 'cue' | 'pivot';
}

interface Stroke extends Attack {
  role: 'cello' | 'strings';
  detached: boolean;
  stroke: number;
  carry?: Bridge;
}

function nearest(samples: Sample[], midi: number) {
  return samples.reduce((a, b) => (Math.abs(b.root - midi) < Math.abs(a.root - midi) ? b : a));
}

function beginBow(instruments: Instruments, strokePlan: Stroke) {
  const {
    bank,
    ctx,
    held,
    active,
    mixer: { gain, parts },
  } = instruments;
  const { note, t, role, stroke } = strokePlan;
  const sample = nearest(bank[role], note.midi);
  const rate = 2 ** ((note.midi - sample.root) / pitchSteps);
  // A connected change of pitch starts with the bow already moving.
  // Keep more of the natural attack for a fresh sustained stroke.
  const lead = note.articulation === 'legato' ? 0 : Math.min(stroke * 0.14, 0.16);
  const offset = Math.max(0, bowEntrance(sample.buffer) - lead * rate);
  const source = ctx.createBufferSource();
  source.buffer = sample.buffer;
  source.playbackRate.value = rate;
  const tone = ctx.createBiquadFilter();
  tone.type = 'lowpass';
  tone.Q.value = toneQ;
  tone.frequency.value = patches[role][4] * 0.62;
  const env = gain(0, parts.get(role));
  source.connect(tone);
  tone.connect(env);
  const bow: Bow = {
    source,
    level: env.gain,
    color: tone.frequency,
    curve: [[t, 0]],
    off: t,
    end: t,
    limit: t + (sample.buffer.duration - offset) / rate - 0.012,
  };
  bow.level.setValueAtTime(0, t);
  active.add(source);
  source.onended = () => {
    active.delete(source);
    const key = role + note.midi;
    if (held.get(key) === bow) held.delete(key);
    source.disconnect();
    tone.disconnect();
    env.disconnect();
  };
  source.start(t, offset);
  return bow;
}

function tie(previous: Bow | undefined, plan: Stroke) {
  const { t, stroke, detached, note } = plan;
  if (!previous || detached || note.bend) return;
  if (previous.off + 0.1 < t || previous.end <= t) return;
  if (previous.limit >= t + stroke + 0.08) return previous;
}

// A scored unison takes over the pivot. If it belongs to a different
// section, withdraw the extra attack before it sounds.
function takePivot(bridge: Bridge | undefined, plan: Stroke, prior?: Bow, tied?: Bow) {
  const { note, t, kind } = plan;
  if (kind !== 'score' || !bridge || t >= bridge.end) return;
  const pivot = bridge.pivots.get(note.midi);
  if (!pivot) return;
  if (pivot !== prior && t >= bridge.start + pivotGrace) return pivot;
  bridge.pivots.delete(note.midi);
  if (pivot !== tied) releaseBow(pivot, { at: t, seconds: 0.13 });
  return pivot;
}

function prepareBow(instruments: Instruments, plan: Stroke) {
  const { held, bridge } = instruments;
  const { note, t, role, carry, kind } = plan;
  const key = role + note.midi;
  const prior = kind === 'cue' ? undefined : held.get(key);
  const tied = tie(prior, plan);
  const pivot = takePivot(bridge, plan, prior, tied);
  if (prior && !tied && prior !== pivot && prior.off > t) {
    releaseBow(prior, { at: t, seconds: 0.16 });
  }
  const bow = tied ?? beginBow(instruments, plan);
  if (tied) hold(tied, t);
  rememberBow(held, plan, key, bow);
  carry?.pivots.set(note.midi, bow);
  const unison = bridge && pivot && (pivot === prior || t < bridge.start + pivotGrace);
  return { bow, tied, unison };
}

function rememberBow(held: Map<string, Bow>, plan: Stroke, key: string, bow: Bow) {
  if (plan.kind === 'cue') return;
  if (plan.detached || plan.note.bend) held.delete(key);
  else held.set(key, bow);
}

function expressionCurve(bow: Bow, strength: number, entry?: Entry) {
  return ({ time, amount }: { time: number; amount: number }) => {
    if (entry && time < entry.end) {
      const floor = entry.silence ? 0.015 : 0.22;
      const progress = clamp((time - entry.start) / entry.duration);
      amount *= floor + (1 - floor) * Math.sin((progress * Math.PI) / 2);
    }
    ramp(bow, { time, value: strength * amount });
  };
}

function bowTone(plan: Stroke, bow: Bow, duration: number, tied?: Bow) {
  const { note, t, role, detached, carry } = plan;
  const { velocity } = note;
  const connected = note.articulation === 'legato';
  const [, , attack, , cutoff] = patches[role];
  const off = t + duration;
  if (note.bend) {
    bow.source.detune.setValueAtTime(0, t);
    bow.source.detune.linearRampToValueAtTime(note.bend * bendAmount, off);
  }

  // Bow pressure opens the tone through the middle of the stroke. Leave
  // vibrato and pitch to the player in the recording.
  const rise = Math.min(
    duration * 0.3,
    carry && !tied ? 0.48 : detached ? 0.045 : connected ? 0.074 : attack,
  );
  const brightness = cutoff * (0.58 + 0.62 * velocity);
  bow.color.setTargetAtTime(brightness, t, rise * 0.7);
  bow.color.setTargetAtTime(brightness * 0.76, t + duration * 0.54, duration * 0.24);
  return rise;
}

function envelope(
  plan: Stroke,
  bow: Bow,
  timing: { duration: number; rise: number },
  entry?: Entry,
) {
  const { duration, rise } = timing;
  const { note, t, role, detached, carry, kind } = plan;
  const strength = patches[role][0] * note.velocity * (kind === 'cue' ? cueBoost : 1);
  const shape = expressionCurve(bow, strength, entry);
  const off = t + duration;
  shape({ time: t + rise, amount: detached ? 1 : 0.86 });
  shape({ time: t + duration * 0.44, amount: carry ? 0.68 : detached ? 0.84 : 1 });
  shape({ time: off, amount: carry ? 0 : detached ? 0.5 : 0.8 });
  bow.off = off;
  const fade = carry ? 0 : Math.min(releaseSeconds(plan), bow.limit - off);
  if (fade) {
    shape({ time: off + fade * 0.55, amount: detached ? 0.14 : 0.3 });
    shape({ time: off + fade, amount: 0 });
  }
  // An undecayed take can be tied by moving its scheduled stop later.
  bow.end = off + fade;
  bow.source.stop(bow.end + stopPadding);
}

function releaseSeconds(plan: Stroke) {
  if (plan.detached) return 0.1;
  if (plan.note.articulation === 'legato') return 0.23;
  return plan.role === 'cello' ? 0.34 : 0.62;
}

function bowed(instruments: Instruments, attack: Attack, role: Stroke['role'], carry?: Bridge) {
  const { note, t, kind } = attack;
  const detached = note.articulation === 'detached' || note.articulation === 'spiccato';
  const stroke = note.len * unit * (detached ? 0.76 : 1);
  const plan = { ...attack, role, detached, stroke, carry };
  const { bow, tied, unison } = prepareBow(instruments, plan);
  const available = bow.limit - t;
  const duration = Math.min(stroke, available - Math.min(0.13, available * 0.12));
  const rise = bowTone(plan, bow, duration, tied);
  const entry = kind === 'score' && !unison ? instruments.entry : undefined;
  envelope(plan, bow, { duration, rise }, entry);
}

function fadeIn(expression: GainNode, entry: Entry, t: number, role: Role) {
  const sustained = role === 'bass';
  // Let the common tone lead, then bring back rhythm and low frequencies.
  const delayed = role === 'drums' || role === 'short';
  const floor = entry.silence ? 0.015 : delayed ? 0.04 : sustained ? 0.22 : 0.4;
  const begin = entry.start + (delayed ? entry.duration * 0.26 : 0);
  const finish = entry.end;
  const amount = (at: number) =>
    floor + (1 - floor) * Math.sin((Math.PI / 2) * clamp((at - begin) / (finish - begin)));
  expression.gain.setValueAtTime(amount(t), t);
  for (let i = 1; i <= expressionSteps; i++) {
    const at = t + ((finish - t) * i) / expressionSteps;
    expression.gain.linearRampToValueAtTime(amount(at), at);
  }
}

interface SampleEnvelope {
  t: number;
  attack: number;
  duration: number;
  strength: number;
  sustained: boolean;
  end: number;
}

function shapeSample(env: GainNode, timing: SampleEnvelope) {
  const { t, duration, end, attack, strength, sustained } = timing;
  const peak = t + Math.min(attack, duration * 0.43);
  env.gain.setValueAtTime(0, t);
  env.gain.linearRampToValueAtTime(strength, peak);
  if (sustained) env.gain.linearRampToValueAtTime(strength * 0.86, t + duration * 0.72);
  env.gain.setValueAtTime(strength * (sustained ? 0.86 : 1), t + duration);
  // Keep the early release audible over the next attack, then end at zero.
  const off = t + duration,
    fade = end - off;
  env.gain.linearRampToValueAtTime(strength * (sustained ? 0.5 : 0.57), off + 0.28 * fade);
  env.gain.exponentialRampToValueAtTime(strength * 0.047, off + 0.8 * fade);
  env.gain.linearRampToValueAtTime(0, end);
}

// Struck samples include their own decay.
function sound(instruments: Instruments, event: Attack, role: Role, weight = 1) {
  const {
    ctx,
    bank,
    active,
    entry,
    mixer: { gain, parts },
  } = instruments;
  const { t, note, kind } = event;
  const { voice, len, midi, velocity } = note;
  const [level, , attack, release, cutoff] = patches[role];
  const sample = nearest(bank[role], midi);
  const rate = role === 'drums' ? 1 : 2 ** ((midi - sample.root) / pitchSteps);
  const src = ctx.createBufferSource();
  src.buffer = sample.buffer;
  src.playbackRate.value = rate;
  const duration = Math.min(len * unit, (src.buffer.duration / rate) * 0.89);
  const end = Math.min(t + src.buffer.duration / rate - 0.008, t + duration + release);
  const sustained = role === 'bass';
  const strength = level * velocity * weight * (kind === 'cue' ? cueBoost : 1);
  const env = gain(0, parts.get(voice));
  const tone = ctx.createBiquadFilter();
  tone.type = 'lowpass';
  tone.frequency.value = cutoff * (0.64 + 0.48 * velocity);
  tone.Q.value = toneQ;
  src.connect(tone);
  const expression = gain(1, env);
  tone.connect(expression);
  if (note.bend) {
    src.detune.setValueAtTime(0, t);
    src.detune.linearRampToValueAtTime(note.bend * bendAmount, t + duration);
  }
  shapeSample(env, { t, attack, duration, strength, sustained, end });

  if (kind !== 'cue' && entry && t < entry.end) fadeIn(expression, entry, t, role);
  active.add(src);
  src.onended = () => {
    active.delete(src);
    src.disconnect();
    tone.disconnect();
    expression.disconnect();
    env.disconnect();
  };
  src.start(t);
  src.stop(end + stopPadding);
}

function shortCello(instruments: Instruments, attack: Attack) {
  const { bridge } = instruments;
  const { t, note, kind } = attack;
  if (kind !== 'cue' && bridge && t < bridge.start + pivotGrace) {
    const pivot = bridge.pivots.get(note.midi);
    if (pivot) releaseBow(pivot, { at: t, seconds: 0.1 });
    bridge.pivots.delete(note.midi);
  }
  sound(instruments, attack, 'short');
}

function playVoice(instruments: Instruments, attack: Attack) {
  const { note } = attack;
  const { voice, midi, len } = note;
  switch (voice) {
    case 'bells':
      sound(instruments, attack, 'wood', 0.9);
      if (midi >= 69) sound(instruments, attack, 'bells', 0.47);
      return;
    case 'drums':
      if (midi === 76) return sound(instruments, attack, 'wood', 0.53);
      return sound(instruments, attack, voice);
    case 'cello':
      if (note.articulation === 'spiccato' || (!note.articulation && len < 1.12))
        return shortCello(instruments, attack);
      return bowed(instruments, attack, voice);
    case 'strings':
      return bowed(instruments, attack, voice);
    default:
      return sound(instruments, attack, voice);
  }
}

function changeMood(instruments: Instruments, from: Bar, to: Bar, duration: number) {
  const start = to.start;
  const previous = instruments.bridge;
  if (previous && previous.end > start) {
    for (const bow of previous.pivots.values()) releaseBow(bow, { at: start, seconds: 0.28 });
  }
  const entry = { start, duration, end: start + duration, silence: from.id === 'quiet' };
  instruments.entry = entry;
  const bridge: Bridge = { ...entry, pivots: new Map() };
  instruments.bridge = bridge;
  if (entry.silence) return;
  for (const note of pivotNotes(from, to, duration)) {
    if (note.voice === 'strings' || note.voice === 'cello') {
      bowed(instruments, { note, t: start + note.at * unit, kind: 'pivot' }, note.voice, bridge);
    }
  }
}

export function ensemble(ctx: BaseAudioContext, output: AudioNode, bank: Bank) {
  if (!bank) throw Error('Load the recordings before creating the ensemble');

  const instruments: Instruments = {
    ctx,
    bank,
    mixer: mixer(ctx, output),
    active: new Set(),
    held: new Map(),
  };
  const {
    active,
    held,
    mixer: { master, space, mix },
  } = instruments;

  function play(note: Note, origin: number, cue = false) {
    playVoice(instruments, { note, t: origin + note.at * unit, kind: cue ? 'cue' : 'score' });
  }

  function transition(from: Bar, to: Bar, duration: number) {
    changeMood(instruments, from, to, duration);
  }

  function dispose() {
    for (const source of active) {
      source.stop();
      source.disconnect();
    }
    active.clear();
    held.clear();
    instruments.bridge = undefined;
    master.disconnect();
    space.disconnect();
    space.buffer = null;
  }

  return { play, mix, transition, dispose };
}

export type Ensemble = ReturnType<typeof ensemble>;
