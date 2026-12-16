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

const defaultTempo = 72;
const ticksPerQuarter = 480;
const ticksPerEighth = ticksPerQuarter / 2;
const eighthsPerBar = 6;
const ticksPerBar = ticksPerEighth * eighthsPerBar;
const microsPerMinute = 60_000_000;
const maxTempoMicros = 0xffffff;
const maxDelta = 0x0fffffff;
const dataBits = 7;
const dataMask = (1 << dataBits) - 1;
const continuationBit = 0x80;
const highestDeltaShift = 21;
const byteBits = 8;
const byteMask = 0xff;
const lengthBytes = 4;
const noteOff = 0x80;
const noteOn = 0x90;
const programChange = 0xc0;
const meta = 0xff;
const trackName = 0x03;
const endOfTrack = 0x2f;
const tempo = 0x51;
const meter = 0x58;
const tempoBytes = 3;
const headerSize = 6;
// 6/8, one dotted-quarter click (36 MIDI clocks), 8 notated 32nds per quarter.
const timeSignature = [eighthsPerBar, 3, 36, 8];
const textEncoder = new TextEncoder();

type Part = Map<number, MidiNote>;

function tempoMicros(bpm: number, name: string) {
  const micros = Math.round(microsPerMinute / bpm);
  if (!Number.isFinite(bpm) || micros < 1 || micros > maxTempoMicros || typeof name !== 'string')
    throw Error('Invalid MIDI tempo or name');
  return micros;
}

function validTiming({ at, len }: Note) {
  return Number.isFinite(at) && at >= 0 && at < eighthsPerBar && Number.isFinite(len) && len > 0;
}

function validNote(note: Note) {
  const { voice, midi, velocity } = note;
  return (
    midiParts.has(voice) &&
    Number.isInteger(midi) &&
    midi >= 0 &&
    midi <= dataMask &&
    validTiming(note) &&
    Number.isFinite(velocity) &&
    velocity >= 0 &&
    velocity <= 1
  );
}

function addNote(part: Part, { at, len, midi, velocity }: Note, barStart: number) {
  const start = barStart + Math.min(ticksPerBar - 1, Math.round(at * ticksPerEighth));
  const end = Math.max(start + 1, barStart + Math.round((at + len) * ticksPerEighth));
  if (end > maxDelta) throw Error('MIDI note is too long');

  // Collapse unisons at the same tick before handling later retriggers.
  const key = start * (dataMask + 1) + midi;
  const old = part.get(key);
  part.set(key, {
    midi,
    start,
    end: Math.max(old?.end ?? 0, end),
    level: Math.max(old?.level ?? 1, Math.round(velocity * dataMask)),
  });
}

function collectBar(parts: Map<Voice, Part>, bar: readonly Note[], index: number) {
  if (!isList(bar)) throw Error('Expected an array of notes in bar ' + (index + 1));
  for (const note of bar) {
    if (!validNote(note)) throw Error('Invalid MIDI note in bar ' + (index + 1));
    if (!note.velocity) continue; // Velocity zero would send a note-off.
    const part = parts.get(note.voice) ?? new Map<number, MidiNote>();
    addNote(part, note, index * ticksPerBar);
    parts.set(note.voice, part);
  }
}

function eventsFor(part: Part) {
  const held = new Map<number, MidiEvent>();
  const events: MidiEvent[] = [];
  const notes = [...part.values()].sort((a, b) => a.start - b.start || a.midi - b.midi);
  for (const { start, end, midi, level } of notes) {
    const previous = held.get(midi);
    if (previous && previous.tick > start) previous.tick = start;
    const release = { tick: end, midi, level: 0 };
    events.push({ tick: start, midi, level }, release);
    held.set(midi, release);
  }
  // Release the old attack before any fresh attack at the same tick.
  return events.sort((a, b) => a.tick - b.tick || a.level - b.level);
}

function bigEndian(value: number, width: 2 | typeof tempoBytes | typeof lengthBytes) {
  return Array.from(
    { length: width },
    (_, i) => (value >>> ((width - i - 1) * byteBits)) & byteMask,
  );
}

// Variable-length quantity, most significant group first.
function delta(bytes: number[], ticks: number) {
  let shift = highestDeltaShift;
  while (shift && !(ticks >> shift)) shift -= dataBits;
  for (; shift; shift -= dataBits) bytes.push(continuationBit | ((ticks >> shift) & dataMask));
  bytes.push(ticks & dataMask);
}

function writePart(bytes: number[], part: Part, channel: number, program: number | null) {
  if (program !== null) bytes.push(0, programChange | channel, program);
  let last = 0;
  for (const { tick, midi, level } of eventsFor(part)) {
    delta(bytes, tick - last);
    bytes.push((level ? noteOn : noteOff) | channel, midi, level);
    last = tick;
  }
  return last;
}

function writeTrack(bytes: number[], label: string, duration: number, write: () => number) {
  bytes.push(...textEncoder.encode('MTrk'), ...bigEndian(0, lengthBytes));
  const offset = bytes.length;
  const text = textEncoder.encode(label);
  bytes.push(0, meta, trackName);
  delta(bytes, text.length);
  for (const byte of text) bytes.push(byte);
  const last = write();
  delta(bytes, Math.max(0, duration - last));
  bytes.push(meta, endOfTrack, 0);
  bytes.splice(offset - lengthBytes, lengthBytes, ...bigEndian(bytes.length - offset, lengthBytes));
}

// Inputs use eighth notes in 6/8 and quarter-note BPM. Durations may cross bar lines.
export function encodeMidi(
  bars: readonly (readonly Note[])[],
  { bpm = defaultTempo, name = 'Tides' } = {},
) {
  const micros = tempoMicros(bpm, name);
  if (!isList(bars) || !bars.length || bars.length * ticksPerBar > maxDelta)
    throw Error('Invalid MIDI bar count');

  const parts = new Map<Voice, Part>();
  for (const [i, bar] of bars.entries()) collectBar(parts, bar, i);

  const duration = bars.length * ticksPerBar;
  const bytes = [
    ...textEncoder.encode('MThd'),
    ...bigEndian(headerSize, lengthBytes),
    0,
    1,
    ...bigEndian(parts.size + 1, 2),
    ...bigEndian(ticksPerQuarter, 2),
  ];
  writeTrack(bytes, name, duration, () => {
    bytes.push(0, meta, tempo, tempoBytes, ...bigEndian(micros, tempoBytes));
    bytes.push(0, meta, meter, timeSignature.length, ...timeSignature);
    return 0;
  });
  for (const [voice, [channel, program, label]] of midiParts) {
    const part = parts.get(voice);
    if (part) writeTrack(bytes, label, duration, () => writePart(bytes, part, channel, program));
  }
  return Uint8Array.from(bytes);
}
