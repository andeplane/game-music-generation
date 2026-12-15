import type { Note, Voice } from './score';

interface MidiNote {
  start: number;
  end: number;
  midi: number;
  level: number;
}

interface MidiEvent {
  tick: number;
  midi: number;
  level: number;
}

// Type 1 Standard MIDI file, one track per active role. GM channels and programs are zero-based.
const midiParts = new Map<Voice, [channel: number, program: number | null, name: string]>([
  ['piano', [0, 0, 'Piano']],
  ['harp', [1, 46, 'Harp']],
  ['strings', [2, 48, 'Strings']],
  ['cello', [3, 42, 'Cello']],
  ['bells', [4, 8, 'Celesta']],
  ['bass', [5, 32, 'Bass']],
  ['drums', [9, null, 'Drums']],
]);

// Keep the declared element type after runtime array checks for JavaScript callers.
const isList = (value: unknown): value is readonly unknown[] => Array.isArray(value);

// Inputs use eighth notes in 6/8 and quarter-note BPM. Durations may cross bar lines.
export function encodeMidi(bars: readonly (readonly Note[])[], { bpm = 72, name = 'Tides' } = {}) {
  const ppq = 480,
    unit = ppq / 2,
    barTicks = unit * 6,
    maxDelta = 0x0fffffff;
  const micros = Math.round(60_000_000 / bpm);
  if (!Number.isFinite(bpm) || micros < 1 || micros > 0xffffff || typeof name !== 'string')
    throw Error('Invalid MIDI tempo or name');
  if (!isList(bars) || !bars.length || bars.length * barTicks > maxDelta)
    throw Error('Invalid MIDI bar count');

  const parts = new Map<Voice, Map<number, MidiNote>>();
  for (const [i, bar] of bars.entries()) {
    if (!isList(bar)) throw Error('Expected an array of notes in bar ' + (i + 1));
    for (const { voice, at, len, midi, velocity } of bar) {
      if (
        !midiParts.has(voice) ||
        !Number.isInteger(midi) ||
        midi < 0 ||
        midi > 127 ||
        !Number.isFinite(at) ||
        at < 0 ||
        at >= 6 ||
        !Number.isFinite(len) ||
        len <= 0 ||
        !Number.isFinite(velocity) ||
        velocity < 0 ||
        velocity > 1
      )
        throw Error('Invalid MIDI note in bar ' + (i + 1));
      if (!velocity) continue; // A note-on with velocity zero is actually a note-off.
      const start = i * barTicks + Math.min(barTicks - 1, Math.round(at * unit));
      const end = Math.max(start + 1, i * barTicks + Math.round((at + len) * unit));
      if (end > maxDelta) throw Error('MIDI note is too long');
      let notes = parts.get(voice);
      if (!notes) {
        notes = new Map<number, MidiNote>();
        parts.set(voice, notes);
      }
      // Collapse unisons at the same tick before handling later retriggers.
      const key = start * 128 + midi,
        old = notes.get(key);
      notes.set(key, {
        midi,
        start,
        end: Math.max(old?.end ?? 0, end),
        level: Math.max(old?.level ?? 1, Math.round(velocity * 127)),
      });
    }
  }

  const count = parts.size + 1;
  const bytes = [77, 84, 104, 100, 0, 0, 0, 6, 0, 1, 0, count, ppq >> 8, ppq & 255]; // MThd
  function delta(ticks: number) {
    // Variable-length quantity, most significant group first.
    let shift = 21;
    while (shift && !(ticks >> shift)) shift -= 7;
    for (; shift; shift -= 7) bytes.push(0x80 | ((ticks >> shift) & 127));
    bytes.push(ticks & 127);
  }
  function track(label: string, write: () => number) {
    bytes.push(77, 84, 114, 107, 0, 0, 0, 0); // MTrk, length filled in below
    const offset = bytes.length;
    const text = new TextEncoder().encode(label);
    bytes.push(0, 0xff, 3);
    delta(text.length);
    for (const byte of text) bytes.push(byte);
    const last = write();
    delta(Math.max(0, bars.length * barTicks - last));
    bytes.push(0xff, 0x2f, 0);
    const size = bytes.length - offset;
    for (let i = 0; i < 4; i++) bytes[offset - i - 1] = (size >>> (8 * i)) & 255;
  }

  track(name, () => {
    bytes.push(0, 0xff, 0x51, 3, micros >> 16, (micros >> 8) & 255, micros & 255);
    bytes.push(0, 0xff, 0x58, 4, 6, 3, 36, 8); // Dotted-quarter click
    return 0;
  });
  for (const [voice, [channel, program, label]] of midiParts) {
    const part = parts.get(voice);
    if (!part) continue;
    track(label, () => {
      if (program !== null) bytes.push(0, 0xc0 | channel, program);
      const held = new Map<number, MidiEvent>(),
        events: MidiEvent[] = [];
      const notes = [...part.values()].sort((a, b) => a.start - b.start || a.midi - b.midi);
      for (const { start, end, midi, level } of notes) {
        const previous = held.get(midi);
        if (previous && previous.tick > start) previous.tick = start;
        const release = { tick: end, midi, level: 0 };
        events.push({ tick: start, midi, level }, release);
        held.set(midi, release);
      }
      // Release the old attack before any fresh attack at the same tick.
      events.sort((a, b) => a.tick - b.tick || a.level - b.level);
      let last = 0;
      for (const { tick, midi, level } of events) {
        delta(tick - last);
        bytes.push((level ? 0x90 : 0x80) | channel, midi, level);
        last = tick;
      }
      return last;
    });
  }
  return Uint8Array.from(bytes);
}
