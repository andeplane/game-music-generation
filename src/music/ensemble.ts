import type { Bar } from './director';
import { voices, unit, pivotNotes, type Voice, type Note } from './score';

export type Role = Voice | 'short' | 'wood';
export interface Sample {
  /** Fractional MIDI pitch of this recording before transposition. */
  root: number;
  buffer: AudioBuffer;
}
export type Bank = Record<Role, Sample[]>;

type Patch = [level: number, pan: number, attack: number, release: number, cutoff: number];

const patches: Record<Role, Patch> = {
  piano: [0.84, -0.12, 0.004, 1.12, 5500],
  harp: [0.74, 0.26, 0.005, 1.35, 5200],
  strings: [0.37, -0.22, 0.19, 1.24, 3600],
  cello: [0.49, 0.14, 0.085, 1.1, 3100],
  short: [0.55, 0.14, 0.009, 0.39, 3700],
  bells: [0.19, 0.2, 0.019, 1.75, 3500],
  wood: [0.54, 0.22, 0.012, 1.44, 3700],
  bass: [0.54, 0, 0.085, 0.55, 1600],
  drums: [0.83, 0, 0.005, 0.38, 3600],
};

interface Recording {
  voice: Role;
  root: number;
  file: string;
}

function isRecording(value: unknown): value is Recording {
  return (
    typeof value === 'object' &&
    value !== null &&
    'voice' in value &&
    typeof value.voice === 'string' &&
    Object.hasOwn(patches, value.voice) &&
    'root' in value &&
    typeof value.root === 'number' &&
    Number.isFinite(value.root) &&
    'file' in value &&
    typeof value.file === 'string' &&
    /^[\w-]+\.\w+$/.test(value.file)
  );
}

function recordings(index: unknown): Recording[] {
  if (
    typeof index !== 'object' ||
    index === null ||
    !('samples' in index) ||
    !Array.isArray(index.samples) ||
    !index.samples.every(isRecording)
  ) {
    throw Error('Invalid recording index');
  }
  return index.samples;
}

type Pitch = Pick<Recording, 'voice' | 'root'>;

// The Pages build supplies this pack. Standalone games can keep serving
// their own index.json and files without any build plugin.
declare const __TIDES_PACK__: {
  starter: (Pitch & { data: string })[];
  rest: (Pitch & { offset: number; size: number })[];
  fileName: string;
};

/** Decode at most four recordings at a time. Existing sources keep their
 * original buffer when a closer pitch becomes available for future notes. */
export async function loadBank(
  ctx: BaseAudioContext,
  signal?: AbortSignal,
  baseUrl?: string,
): Promise<Bank> {
  const bank: Bank = {
    piano: [],
    harp: [],
    strings: [],
    cello: [],
    bells: [],
    bass: [],
    drums: [],
    short: [],
    wood: [],
  };
  async function add<T extends Pitch>(
    samples: T[],
    read: (item: T) => ArrayBuffer | Promise<ArrayBuffer>,
  ) {
    let cursor = 0;
    async function decode() {
      while (cursor < samples.length) {
        signal?.throwIfAborted();
        const item = samples[cursor++];
        const buffer = await ctx.decodeAudioData(await read(item));
        signal?.throwIfAborted();
        if (!buffer.length) throw Error('Empty recording for ' + item.voice);
        const notes = bank[item.voice];
        notes.push({ root: item.root, buffer });
        notes.sort((a, b) => a.root - b.root);
      }
    }
    await Promise.all(Array.from({ length: 4 }, decode));
    for (const [role, notes] of Object.entries(bank)) {
      if (!notes.length) throw Error('Missing instrument ' + role);
    }
  }

  if (baseUrl === undefined && typeof __TIDES_PACK__ !== 'undefined') {
    const { starter, rest, fileName } = __TIDES_PACK__;
    await add(starter, ({ data }) => Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer);
    async function expand() {
      const response = await fetch(fileName, { signal });
      if (!response.ok) throw Error('Could not fetch ' + fileName);
      const bytes = await response.arrayBuffer();
      await add(rest, ({ offset, size }) => bytes.slice(offset, offset + size));
    }
    void expand().catch((error) => {
      if (!signal?.aborted) console.warn('Keeping the starter instruments', error);
    });
  } else {
    const prefix = (baseUrl ?? './recordings/').replace(/\/?$/, '/');
    async function local(file: string) {
      const response = await fetch(prefix + file, { signal });
      if (!response.ok) throw Error('Missing recording ' + file);
      return response;
    }
    const samples = recordings(await (await local('index.json')).json());
    await add(samples, async ({ file }) => (await local(file)).arrayBuffer());
  }
  return bank;
}

interface Entry {
  start: number;
  duration: number;
  end: number;
  silence: boolean;
}

interface Bridge extends Entry {
  nodes: Set<GainNode>;
}

const clamp = (x: number) => Math.max(0, Math.min(1, x));

export function ensemble(ctx: BaseAudioContext, output: AudioNode, bank: Bank) {
  if (!bank) throw Error('Load the recordings before creating the ensemble');

  function gain(value: number, dest?: AudioNode) {
    const node = ctx.createGain();
    node.gain.value = value;
    if (dest) node.connect(dest);
    return node;
  }

  const master = gain(1, output),
    dry = gain(1);
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -13;
  compressor.ratio.value = 4;
  compressor.knee.value = 10;
  compressor.attack.value = 0.005;
  compressor.release.value = 0.21;
  compressor.connect(master);
  dry.connect(compressor);

  // Deterministic, diffuse stereo return with a short pre-delay.
  let state = 107;
  function noise() {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 2147483648 - 1;
  }
  const space = ctx.createConvolver();
  const impulse = ctx.createBuffer(2, Math.ceil(ctx.sampleRate * 3.25), ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let low = 0;
    for (let i = Math.round(0.021 * ctx.sampleRate); i < data.length; i++) {
      low = 0.62 * low + 0.38 * noise();
      data[i] = low * (1 - i / data.length) ** 3.4;
    }
  }
  space.buffer = impulse;
  const wet = gain(0.42, compressor);
  space.connect(wet);

  const parts = new Map<Voice, GainNode>();
  const active = new Set<AudioBufferSourceNode>();
  let entry: Entry | undefined, bridge: Bridge | undefined;
  for (const role of voices) {
    const mix = gain(1),
      place = ctx.createStereoPanner();
    place.pan.value = patches[role][1];
    mix.connect(place);
    place.connect(dry);
    place.connect(gain(['bass', 'drums'].includes(role) ? 0.17 : role === 'bells' ? 1.48 : 1, space));
    parts.set(role, mix);
  }

  // Struck samples include their own decay. Sustains release without looping.
  function sound(note: Note, origin: number, cue: boolean, role: Role, weight: number, carry?: Bridge) {
    const { voice, at, len, midi, velocity } = note;
    const [level, , attack, release, cutoff] = patches[role];
    const t = origin + at * unit;
    const sample = bank[role].reduce((a, b) =>
      Math.abs(b.root - midi) < Math.abs(a.root - midi) ? b : a,
    );
    const rate = role === 'drums' ? 1 : 2 ** ((midi - sample.root) / 12);
    const src = ctx.createBufferSource();
    src.buffer = sample.buffer;
    src.playbackRate.value = rate;
    const duration = Math.min(len * unit, (src.buffer.duration / rate) * 0.89);
    const end = Math.min(t + src.buffer.duration / rate - 0.008, t + duration + release);
    const sustained = ['strings', 'cello', 'bass'].includes(role);
    const strength = level * velocity * weight * (cue ? 1.13 : 1);
    const env = gain(0, parts.get(voice));
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = cutoff * (0.64 + 0.48 * velocity);
    tone.Q.value = 0.1;
    src.connect(tone);
    const expression = gain(1, env);
    tone.connect(expression);
    if (note.bend) {
      src.detune.setValueAtTime(0, t);
      src.detune.linearRampToValueAtTime(note.bend * 0.43, t + duration);
    }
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

    if (carry) {
      // A held pitch from the outgoing harmony releases under the new phrase.
      expression.gain.setValueAtTime(1, t);
      expression.gain.setValueAtTime(1, t + carry.duration * 0.14);
      expression.gain.linearRampToValueAtTime(0, t + carry.duration);
      carry.nodes.add(expression);
    } else if (!cue && entry && t < entry.end) {
      // Let the common tone lead, then bring back rhythm and low frequencies.
      const delayed = role === 'drums' || role === 'short';
      const floor = entry.silence ? 0.015 : delayed ? 0.04 : sustained ? 0.22 : 0.4;
      const begin = entry.start + (delayed ? entry.duration * 0.26 : 0);
      const finish = entry.end;
      const amount = (at: number) =>
        floor + (1 - floor) * Math.sin((Math.PI / 2) * clamp((at - begin) / (finish - begin)));
      expression.gain.setValueAtTime(amount(t), t);
      for (let i = 1; i <= 12; i++) {
        const at = t + ((finish - t) * i) / 12;
        expression.gain.linearRampToValueAtTime(amount(at), at);
      }
    }
    active.add(src);
    src.onended = () => {
      active.delete(src);
      carry?.nodes.delete(expression);
      src.disconnect();
      tone.disconnect();
      expression.disconnect();
      env.disconnect();
    };
    src.start(t);
    src.stop(end + 0.004);
  }

  function play(note: Note, origin: number, cue = false) {
    const { voice, len, midi } = note;
    if (voice === 'bells') {
      sound(note, origin, cue, 'wood', 0.9);
      if (midi >= 69) sound(note, origin, cue, 'bells', 0.47);
    } else if (voice === 'drums' && midi === 76) {
      sound(note, origin, cue, 'wood', 0.53);
    } else {
      const role = voice === 'cello' && len < 1.12 ? 'short' : voice;
      sound(note, origin, cue, role, 1);
    }
  }

  function transition(from: Bar, to: Bar, duration: number) {
    const start = to.start;
    if (bridge && bridge.end > start) {
      for (const node of bridge.nodes) {
        const a = node.gain;
        const progress = clamp(((start - bridge.start) / bridge.duration - 0.14) / 0.86);
        a.cancelScheduledValues(start);
        a.setValueAtTime(1 - progress, start);
        a.linearRampToValueAtTime(0, start + 0.28);
      }
    }
    entry = { start, duration, end: start + duration, silence: from.id === 'quiet' };
    bridge = { ...entry, nodes: new Set() };
    if (entry.silence) return;
    for (const note of pivotNotes(from, to, duration)) {
      sound(note, start, false, note.voice, 1, bridge);
    }
  }

  function mix(energy = 0.5, solo: Voice | null = null, volume = 0.8) {
    if (
      ![energy, volume].every((x) => Number.isFinite(x) && x >= 0 && x <= 1) ||
      (solo !== null && !voices.includes(solo))
    )
      throw Error('Invalid mix');
    const e = energy;
    const levels: Record<Voice, number> = {
      piano: 1.15 - 0.37 * e,
      harp: 0.98 - 0.28 * e,
      strings: 0.44 + e * 0.85,
      cello: 0.48 + e * 0.78,
      bells: 0.52 + 1.44 * e * (1 - e),
      bass: 0.46 + e * 0.77,
      drums: 0.12 + e * 1.05,
    };
    for (const [role, mix] of parts) {
      mix.gain.setTargetAtTime(solo ? Number(solo === role) : levels[role], ctx.currentTime, 0.086);
    }
    master.gain.setTargetAtTime(volume * 1.4, ctx.currentTime, 0.028);
  }

  function dispose() {
    for (const source of active) {
      source.stop();
      source.disconnect();
    }
    active.clear();
    master.disconnect();
    space.disconnect();
    space.buffer = null;
  }

  return { play, mix, transition, dispose };
}

export type Ensemble = ReturnType<typeof ensemble>;
