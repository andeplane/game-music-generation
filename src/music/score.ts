import { pieceFor, motif, type Track, type ReturnBar, type WrittenPiece } from './pieces';

// Tides. A bar is six eighth notes. All modes in a theme share a tonic and an audio clock.
// The seed chooses a theme. Bar number, visit and mood choose its treatment.
export const bpm = 72;
export const unit = 30 / bpm;
export const barTime = 6 * unit;
export const voices = ['piano', 'harp', 'strings', 'cello', 'bells', 'bass', 'drums'] as const;
export type Voice = (typeof voices)[number];

/** Timing uses eighth notes. The player scales bend for its instruments. */
export interface Note {
  voice: Voice;
  at: number;
  len: number;
  midi: number;
  velocity: number;
  bend?: number;
  articulation?: 'legato' | 'sustain' | 'detached' | 'spiccato';
}

const scales = {
  major: [0, 2, 4, 5, 7, 9, 11],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  dark: [0, 1, 3, 5, 7, 8, 10],
  open: [0, 2, 4, 5, 7, 9, 10],
};
export type Scale = keyof typeof scales;

interface Mode {
  name: string;
  hint: string;
  scale: Scale;
  chords: string[];
  rhythm: string;
  line: Voice;
  register: number;
  arc: string;
  color: string;
}

// Diatonic roots before transposition, relative to D. Two approaches to each cadence.
// The rhythm digits choose a chord tone in each eighth-note slot.
// A dot is a rest. The arc is the melodic density across eight bars.
export const moods = {
  calm: {
    name: 'Calm',
    hint: 'Safe waters',
    scale: 'major',
    chords: ['04535040', '02541340'],
    rhythm: '0.2.1.',
    line: 'piano',
    register: 0,
    arc: '32103020',
    color: '#75e3cf',
  },
  wonder: {
    name: 'Wonder',
    hint: 'A new world',
    scale: 'lydian',
    chords: ['01350140', '03145010'],
    rhythm: '0.213.',
    line: 'bells',
    register: 7,
    arc: '33023210',
    color: '#90cbff',
  },
  playful: {
    name: 'Playful',
    hint: 'A little mischief',
    scale: 'major',
    chords: ['01240540', '50430140'],
    rhythm: '0.1.21',
    line: 'harp',
    register: 0,
    arc: '24234321',
    color: '#fbc980',
  },
  adventure: {
    name: 'Adventure',
    hint: 'Setting out',
    scale: 'open',
    chords: ['06340140', '03546430'],
    rhythm: '012.21',
    line: 'piano',
    register: 0,
    arc: '34232431',
    color: '#fea977',
  },
  mystery: {
    name: 'Mystery',
    hint: 'Something hidden',
    scale: 'dorian',
    chords: ['02560310', '06145260'],
    rhythm: '..2.0.',
    line: 'bells',
    register: 0,
    arc: '20301203',
    color: '#c1adef',
  },
  suspense: {
    name: 'Suspense',
    hint: 'Being watched',
    scale: 'minor',
    chords: ['05452410', '01354540'],
    rhythm: '0..1..',
    line: 'harp',
    register: -7,
    arc: '10202012',
    color: '#efaa83',
  },
  scary: {
    name: 'Scary',
    hint: 'Something lurking',
    scale: 'dark',
    chords: ['01051010', '05103110'],
    rhythm: '...0..',
    line: 'piano',
    register: -7,
    arc: '01200201',
    color: '#fa8499',
  },
  chase: {
    name: 'Chase',
    hint: 'Race to safety',
    scale: 'dorian',
    chords: ['06540360', '03562010'],
    rhythm: '012102',
    line: 'harp',
    register: 0,
    arc: '24322431',
    color: '#ff916c',
  },
  battle: {
    name: 'Battle',
    hint: 'Hold your ground',
    scale: 'minor',
    chords: ['05365040', '06534340'],
    rhythm: '0.1021',
    line: 'piano',
    register: -7,
    arc: '33243042',
    color: '#f57779',
  },
  sorrow: {
    name: 'Sorrow',
    hint: 'A loss',
    scale: 'minor',
    chords: ['06532540', '05236530'],
    rhythm: '0..1..',
    line: 'piano',
    register: 0,
    arc: '21023100',
    color: '#8dace1',
  },
  relief: {
    name: 'Relief',
    hint: 'Safe again',
    scale: 'major',
    chords: ['35041540', '54023140'],
    rhythm: '0.12..',
    line: 'harp',
    register: 0,
    arc: '23102010',
    color: '#a3d6ac',
  },
  triumph: {
    name: 'Triumph',
    hint: 'The summit',
    scale: 'major',
    chords: ['03405340', '50403140'],
    rhythm: '012321',
    line: 'piano',
    register: 0,
    arc: '43423231',
    color: '#f6d786',
  },
  quiet: {
    name: 'Quiet',
    hint: 'Space for the world',
    scale: 'major',
    chords: ['00000000'],
    rhythm: '......',
    line: 'piano',
    register: 0,
    arc: '00000000',
    color: '#a4bcca',
  },
} satisfies Record<string, Mode>;

export type Mood = keyof typeof moods;

export const cues = {
  discovery: 'Discovery',
  secret: 'Secret',
  reward: 'Reward',
  warning: 'Warning',
  surprise: 'Surprise',
  escape: 'Close call',
  loss: 'Setback',
  success: 'Success',
};

export type Cue = keyof typeof cues;

// Typical events at the game boundary. Choose priorities in the host game.
export const events = {
  safe: 'calm',
  explore: 'adventure',
  vista: 'wonder',
  play: 'playful',
  clueNearby: 'mystery',
  stalked: 'suspense',
  horror: 'scary',
  pursuit: 'chase',
  encounter: 'battle',
  mourn: 'sorrow',
  regroup: 'relief',
  win: 'triumph',
  dialogue: 'quiet',
  found: 'discovery',
  solved: 'secret',
  pickup: 'reward',
  danger: 'warning',
  startled: 'surprise',
  dodged: 'escape',
  failed: 'loss',
  checkpoint: 'success',
} as const satisfies Record<string, Mood | Cue>;
export type GameEvent = keyof typeof events;

export const tour: Mood[] = [
  'calm',
  'wonder',
  'mystery',
  'suspense',
  'scary',
  'chase',
  'battle',
  'sorrow',
  'relief',
  'playful',
  'adventure',
  'triumph',
];

function random(seed: number, ...parts: (number | string)[]) {
  let v = seed >>> 0;
  for (const c of parts.join('/')) v = Math.imul(v ^ c.charCodeAt(0), 16777619);
  return () => {
    v = (v + 0x9e3779b9) >>> 0;
    let x = Math.imul(v ^ (v >>> 16), 0x21f0aaad);
    x = Math.imul(x ^ (x >>> 15), 0x735a2d97);
    return ((x ^ (x >>> 15)) >>> 0) / 4294967296;
  };
}
const pick = <T>(rng: () => number, list: readonly T[]) => list[Math.floor(rng() * list.length)];
const semitones = 12;
const scaleDegrees = 7;
const tonicD = 62;
const transposeOffsets = [0, -2, 3, -3, 2, 1, 4, -4] as const;
const referenceSeed = 71;
const mod = (
  x: number,
  n: typeof semitones | typeof scaleDegrees | typeof transposeOffsets.length,
) => ((x % n) + n) % n;
const degree = (scale: Scale, n: number) =>
  tonicD + semitones * Math.floor(n / scaleDegrees) + scales[scale][mod(n, scaleDegrees)];
type Register = [bottom: number, top: number];
const fold = (n: number, [bottom, top]: Register) => {
  while (n < bottom) n += semitones;
  while (n > top) n -= semitones;
  return n;
};

// Generate a call and its answer in scale degrees. Preserve a leap, a step back
// and a cadence. Reuse these contours across the whole piece, including cues.
export function theme(seed: number, track: Track = 'lantern'): number[][] {
  const piece = pieceFor(track);
  if ('score' in piece)
    return piece.score.slice(0, 2).map(({ cello }) => cello.map(([, pitch]) => pitch));
  if ('motifs' in piece) return [0, 1].map((i) => motif(piece, seed, i, 0).map((n) => n[1]));
  const rng = random(seed, 'theme');
  const leap = pick(rng, [2, 3, 4, 5]);
  const rise = pick(rng, [1, 2, 4]);
  const call = [0, leap, leap - 1, rise, pick(rng, [0, 2, 4])];
  const reply = [4, 4 - rise, 5 - rise, pick(rng, [1, -1, 2]), 0];
  return [call, reply];
}

const rhythms: [at: number, len: number][][] = [
  [
    [0, 2.65],
    [3, 1.85],
    [5, 0.8],
  ],
  [
    [0, 1.45],
    [1.5, 0.45],
    [2, 1],
    [3, 2.75],
  ],
  [
    [0, 1.92],
    [2, 0.83],
    [3, 1.4],
    [4.5, 0.85],
    [5.5, 0.45],
  ],
  [
    [0.5, 1],
    [1.5, 1.36],
    [3, 2.65],
  ],
  [
    [0, 1.65],
    [2, 3.6],
  ],
  [
    [0.5, 0.88],
    [1.5, 0.4],
    [2, 0.75],
    [3.5, 1.3],
    [5, 0.7],
  ],
];

// Keep a single tonic across an entire visit, including overlays.
export const transpose = (seed: number) =>
  transposeOffsets[mod(seed - referenceSeed, transposeOffsets.length)];
export function harmony(id: Mood, seed: number, bar: number, visit = 0, track: Track = 'lantern') {
  if (!Object.hasOwn(moods, id)) throw Error('Unknown mood');
  const m = moods[id],
    section = Math.floor(bar / 8);
  const piece = pieceFor(track);
  if ('score' in piece && id !== 'quiet') {
    const { root } = piece.score[bar % piece.score.length];
    return { root, scale: id === 'calm' ? piece.scale : m.scale };
  }
  if ('harmony' in piece && id !== 'quiet') {
    const calm = id === 'calm';
    const path = piece.harmony[(seed + section + visit) & 1];
    const own = Number(path[bar % 8]);
    // The hook follows its own route. Let the mood steer the response.
    const root = calm || bar % 8 < 4 ? own : Number(m.chords[(section + visit) % 2][bar % 8]);
    return { scale: calm ? piece.scale : m.scale, root };
  }
  const path = pick(random(seed, id, visit, section, 'cadence'), m.chords);
  return { scale: m.scale, root: Number(path[bar % 8]) };
}

type Play = (
  voice: Voice,
  timing: Pick<Note, 'at' | 'len'>,
  midi: number,
  velocity: number,
  articulation?: Note['articulation'],
) => void;

interface Measure extends Required<ScorePosition> {
  root: number;
  scale: Scale;
}

// A phrase leans forward in bar three and settles back for the cadence.
// Move the players together within the bar, keeping the conductor's grid
// intact. Recompute durations from the performed entries, including grace notes.
function returnPerformance(measure: ReturnBar, position: Measure, put: Play) {
  const { id, scale, seed, bar, visit } = position;
  const step = bar % 4;
  const lap = Math.floor(bar / 32);
  const phrasing = random(seed, 'return', visit, Math.floor(bar / 4));
  const touch = random(seed, 'bow', bar, visit);
  const lean = [0, 0.04, -0.03, 0.105][step] + (phrasing() - 0.5) * 0.05;
  const entry = (at: number) => Math.max(0, at + lean + (touch() - 0.5) * 0.06);
  const cadence = step === 3;
  const release = cadence ? (bar % 8 === 7 ? 3.04 : 3.85) : 5.84;
  const hush = ['mystery', 'suspense', 'scary'].includes(id);
  const strength = measure.level * (hush ? 0.77 : id === 'sorrow' ? 0.87 : 1);
  // Revisit the first phrase with the other written answer. Further on,
  // decide independently for each phrase so successive laps diverge.
  const alternate = bar % 32 < 4 ? (seed + visit + lap) % 2 === 0 : phrasing() < 0.5;
  const line = alternate && measure.answer ? measure.answer : measure.cello;
  return {
    measure,
    id,
    scale,
    bar,
    put,
    step,
    entry,
    touch,
    cadence,
    release,
    hush,
    strength,
    line,
  };
}

function playReturn(measure: ReturnBar, position: Measure, put: Play) {
  const performance = returnPerformance(measure, position, put);
  playCelloLine(performance);
  playLowStrings(performance);
  playPianoAnswer(performance);
  const { id, cadence, entry, scale } = performance;
  if (id === 'wonder' && !cadence) {
    put('bells', { at: entry(0.43), len: 1.8 }, degree(scale, measure.root + 7), 0.21);
  }
}

type ReturnPerformance = ReturnType<typeof returnPerformance>;

function playCelloLine(performance: ReturnPerformance) {
  const { entry, release, step, scale, put, strength, line } = performance;
  const starts = line.map(([at]) => entry(at));
  for (const [i, [, pitch]] of line.entries()) {
    const at = starts[i];
    const next = starts[i + 1];
    const end = next === undefined ? release : next - 0.055;
    const arch = Math.sin((Math.PI * at) / 6);
    // Lean into the neighbor and taper the release of a multi-note figure.
    const weight = next === undefined && i > 0 ? 0.85 : 0.94 + 0.13 * arch;
    // Use a fresh bow after a phrase rest or a late pickup. The notes
    // changing pitch under a moving bow enter without another attack.
    const fresh = i === 0 && (step === 0 || at > 0.45);
    put(
      'cello',
      { at, len: end - at },
      degree(scale, pitch - 7),
      strength * weight,
      fresh ? 'sustain' : 'legato',
    );
  }
}

function playLowStrings(performance: ReturnPerformance) {
  const { measure, id, scale, put, entry, touch, cadence, release, hush, strength } = performance;
  if (measure.bass !== null) {
    const at = entry(0.06);
    const low = degree(scale, measure.bass - 14);
    if (id === 'battle' || id === 'chase') {
      // Keep the sung line intact. Let the low strings drive the pursuit.
      const beat = id === 'battle' ? 3 : 2.5;
      const fifth = fold(degree(scale, measure.root + 4), [32, 43]);
      put('bass', { at, len: beat - 0.4 }, low, strength * 0.85, 'detached');
      put('bass', { at: entry(beat), len: 1.7 }, fifth, strength * 0.68, 'detached');
    } else {
      const end = release - (cadence ? 0.35 : 0.56 + 0.48 * touch());
      put('bass', { at, len: end - at }, low, strength * 0.54, 'sustain');
    }
  }
  if (measure.viola !== undefined && !hush) {
    const at = entry(0.28 + 0.3 * touch());
    put(
      'strings',
      { at, len: release - at - 0.15 },
      degree(scale, measure.viola),
      strength * 0.41,
      'sustain',
    );
  }
}

function playPianoAnswer(performance: ReturnPerformance) {
  const { measure, id, scale, bar, put, entry, touch, release, hush, strength } = performance;
  // During the interlude the piano takes the opening phrase in the foreground.
  // Otherwise leave the upper octave to ring behind the cello's answer.
  const solo = bar % 32 >= 16 && bar % 32 <= 20;
  const soloAnswer = solo && id === 'mystery';
  const piano = hush && !soloAnswer ? measure.piano.slice(0, 1) : measure.piano;
  const weight = solo ? (hush ? 0.72 : 0.82) : 0.51;
  for (const [i, [beat, pitch]] of piano.entries()) {
    const at = entry(beat);
    const len = Math.min(release - at, solo ? 1.62 : 2.7 + touch() * 0.68);
    put('piano', { at, len }, degree(scale, pitch), strength * weight * (1 - 0.09 * i));
  }
}

function writtenPerformance(position: Measure) {
  const { track, id, seed, bar, visit, root, scale } = position;
  const notes: Note[] = [],
    step = bar % 8,
    cycle = Math.floor(bar / 8);
  const rng = random(seed, track, id, visit, bar, 'players');
  const pitch = (offset: number, { floor }: { floor: number }) =>
    fold(degree(scale, (root > 3 ? root - 7 : root) + offset), [floor, floor + 19]);
  const night = ['mystery', 'suspense', 'scary'].includes(id);
  const fast = ['chase', 'battle', 'triumph', 'adventure'].includes(id);
  const quietIntro = !night && !fast;
  const thin = cycle % 4 === 2 && step % 2;
  const rest = step === 7 && !fast;
  const put: Play = (voice, { at, len }, midi, amp, articulation) => {
    const key = voice === 'drums' ? midi : midi + transpose(seed);
    const note = {
      voice,
      at,
      len,
      midi: key,
      velocity: Math.min(0.97, amp * (0.95 + rng() * 0.1)),
    };
    notes.push(articulation ? { ...note, articulation } : note);
  };
  return { ...position, notes, step, cycle, rng, pitch, night, fast, quietIntro, thin, rest, put };
}

type WrittenPerformance = ReturnType<typeof writtenPerformance>;

// Arrange one of the through-written themes in the requested mood. The same
// accompaniment, register and rhythmic signature survive changes of harmony.
function arrangePiece(
  piece: WrittenPiece | { lead: 'cello'; score: ReturnBar[] },
  position: Measure,
): Note[] {
  const performance = writtenPerformance(position);
  const { bar, put, notes, fast, id, night } = performance;
  if ('score' in piece) {
    playReturn(piece.score[bar % piece.score.length], position, put);
  } else {
    playBass(piece, performance);
    playStringBed(piece, performance);
    playFigures(piece, performance);
    playMotif(piece, performance);
  }
  if (fast || id === 'playful') playPulse(piece.lead, performance);
  if (night) playNight(performance);
  playCadence(performance);
  return notes.sort((a, b) => a.at - b.at);
}

function playBass(piece: WrittenPiece, performance: WrittenPerformance) {
  const { scale, root, night, step, track, quietIntro, rest } = performance;
  if (track === 'north' && step % 2 && quietIntro) return;
  const pedal = night && step % 4 !== 3 ? 38 : fold(degree(scale, root), [31, 42]);
  for (const t of piece.bass) {
    if (t && (rest || night)) continue;
    playBassBeat(performance, { t, pedal });
  }
}

function playBassBeat(performance: WrittenPerformance, { t, pedal }: { t: number; pedal: number }) {
  const { track, put, pitch, fast, night } = performance;
  if (track === 'shoals')
    put(
      'cello',
      { at: t, len: 0.79 },
      t ? pitch(4, { floor: 38 }) : fold(pedal, [36, 48]),
      t ? 0.41 : 0.62,
      'spiccato',
    );
  else put('bass', { at: t, len: fast ? 2.68 : 5.68 }, pedal, night ? 0.65 : 0.42);
}

function playStringBed(piece: WrittenPiece, performance: WrittenPerformance) {
  const { track, step, quietIntro, pitch, put, thin, rest } = performance;
  if (thin || (rest && track !== 'north')) return;
  if (track === 'reef' && step < 2 && quietIntro) return;
  for (const [i, n] of piece.bed.entries()) {
    put(
      'strings',
      { at: 0.04 * i, len: 5.95 },
      pitch(n, { floor: i === 2 ? 61 : 50 }),
      track === 'north' ? 0.4 : 0.24,
    );
  }
}

function playFigures(piece: WrittenPiece, performance: WrittenPerformance) {
  const { track, step, night, thin, rest } = performance;
  if (thin || (night && step % 2) || (track === 'north' && step % 2 === 0)) return;
  for (const [at, offset] of piece.figures) {
    if (rest && at > 1) continue;
    playWrittenFigure(performance, piece.accompaniment, { at, offset });
  }
}

function playWrittenFigure(
  performance: WrittenPerformance,
  voice: Voice,
  { at, offset }: { at: number; offset: number },
) {
  const { track, pitch, rng, night, put } = performance;
  put(
    voice,
    { at: at + 0.018 * rng(), len: track === 'harbor' ? 0.96 : 1.9 },
    pitch(offset, { floor: track === 'north' ? 65 : 49 }),
    night ? 0.2 : track === 'harbor' ? 0.36 : 0.32,
  );
}

function playMotif(piece: WrittenPiece, performance: WrittenPerformance) {
  const { id, seed, bar, visit, step, cycle, night, thin, rest } = performance;
  const row = motif(piece, seed, bar, visit);
  const short = id === 'playful' || id === 'chase';
  const tail = cycle % 4 === 3 && step >= 4;
  const count = rest
    ? 1
    : thin || (night && step % 2 === 1)
      ? Math.ceil(row.length / 2)
      : row.length;
  const echo = tail || id === 'wonder';
  for (let i = 0; i < count; i++) {
    const [at, offset] = row[i];
    const next = i === count - 1 ? 5.97 : row[i + 1][0];
    playMelodyNote(piece, performance, { i, at, offset, next, count, short, echo });
  }
}

interface MelodyNote {
  i: number;
  at: number;
  offset: number;
  next: number;
  count: number;
  short: boolean;
  echo: boolean;
}

function playMelodyNote(piece: WrittenPiece, performance: WrittenPerformance, note: MelodyNote) {
  const { lead } = piece;
  const { night, pitch, put, rng } = performance;
  const { at, offset, next, count, i, short, echo } = note;
  const len = short ? Math.min(lead === 'strings' ? 1.2 : 0.69, next - at) : next - at;
  const lo = piece.low + (night && lead !== 'cello' ? -8 : 0);
  const key = pitch(offset, { floor: lo });
  put(
    lead,
    { at: at + 0.019 * rng(), len },
    key,
    (night ? 0.47 : lead === 'strings' ? 0.77 : 0.65) * (1 - (0.2 * i) / count),
  );
  if (echo && i === 0 && lead !== 'bells')
    put('bells', { at: at + 0.095, len: 1.6 }, fold(key, [66, 82]), 0.26);
}

const pursuitBeats: Partial<Record<Mood, number[]>> = {
  chase: [0, 1, 1.5, 3, 4, 5],
  battle: [0, 1.5, 2, 3, 4.5],
};
const lanternCelloBeats: Partial<Record<Mood, number[]>> = {
  ...pursuitBeats,
  suspense: [0, 0.75, 3, 3.75],
};
const lanternDrumBeats: Partial<Record<Mood, number[]>> = {
  battle: [0, 1.5, 2, 3, 4, 4.5, 5],
  chase: [0, 1, 2.5, 3, 4, 5.5],
  suspense: [0, 0.75],
};
const downbeats = [0, 3];
const celloBeats = [0, 3, 5];
const drumKeys = { wood: 76, kick: 36, hiHat: 42, tom: 45 };

function drumKey(id: Mood, t: number) {
  if (id === 'playful') return drumKeys.wood;
  if (t % 3 === 0) return drumKeys.kick;
  return t % 1 ? drumKeys.hiHat : drumKeys.tom;
}

function playPulse(lead: Voice, performance: WrittenPerformance) {
  const { id, track, pitch, put } = performance;
  const pulses = pursuitBeats[id] ?? downbeats;
  const support = lead !== 'cello' && track !== 'shoals' && id !== 'playful';
  for (const t of pulses) {
    const strong = t % 3 === 0;
    put('drums', { at: t, len: 0.7 }, drumKey(id, t), strong ? 0.6 : 0.33);
    if (support)
      put(
        'cello',
        { at: t, len: 0.69 },
        pitch(strong ? 0 : 4, { floor: 37 }),
        strong ? 0.51 : 0.34,
        'spiccato',
      );
  }
  if (id === 'triumph' || id === 'adventure')
    put('harp', { at: 2.52, len: 1.85 }, pitch(7, { floor: 60 }), 0.42);
}

function playNight(performance: WrittenPerformance) {
  const { id, put, notes } = performance;
  if (id === 'mystery') return playChimes(performance);
  for (const t of id === 'scary' ? [0, 0.72, 3, 3.72] : [0, 0.88])
    put('drums', { at: t, len: 0.83 }, t % 1 ? 43 : 41, t % 1 ? 0.39 : 0.75);
  if (id === 'scary') {
    put('strings', { at: 0.56, len: 5.3 }, 63, 0.4);
    put('strings', { at: 1.72, len: 3.97 }, 69, 0.35);
    notes[notes.length - 1].bend = -90;
  }
}

// Leave space for the piano's answer. Chimes belong in its rests.
function playChimes(performance: WrittenPerformance) {
  const { track, step, pitch, put } = performance;
  if (track !== 'return') put('bells', { at: 3.44, len: 1.7 }, pitch(8, { floor: 65 }), 0.31);
  else if (step === 2 || step === 5)
    put('bells', { at: step === 2 ? 4.1 : 2.72, len: 1.7 }, pitch(8, { floor: 65 }), 0.155);
}

function playCadence(performance: WrittenPerformance) {
  const { id, track, step, pitch, put, rest } = performance;
  if (id === 'sorrow' || id === 'relief')
    put('strings', { at: 0.37, len: 5.44 }, pitch(id === 'sorrow' ? 2 : 4, { floor: 51 }), 0.35);
  if (id === 'relief' && (track !== 'return' || step % 2 === 1))
    put('harp', { at: 3.1, len: 2.36 }, pitch(7, { floor: 62 }), track === 'return' ? 0.24 : 0.4);
  if (rest && track !== 'return')
    put('strings', { at: 0.02, len: 6.14 }, pitch(4, { floor: 53 }), 0.34);
}

export function compose(
  id: Mood,
  seed: number,
  bar: number,
  visit = 0,
  track: Track = 'lantern',
): Note[] {
  const { root, scale } = harmony(id, seed, bar, visit, track);
  if (id === 'quiet') return [];
  const position = { track, id, seed, bar, visit, root, scale };
  if (track !== 'lantern') return arrangePiece(pieceFor(track), position);

  // Preserve the seeded draws in performance order across all sections.
  const performance = lanternPerformance(position);
  playLanternBass(performance);
  playLanternCello(performance);
  playLanternStrings(performance);
  playLanternCadence(performance);
  playLanternFigures(performance);
  playLanternTheme(performance);
  playLanternAnswer(performance);
  playLanternPercussion(performance);
  finishLantern(performance);
  return performance.notes.sort((a, b) => a.at - b.at);
}

function lanternPerformance(position: Measure) {
  const { id, seed, bar, visit, root, scale } = position;
  const m = moods[id],
    notes: Note[] = [],
    step = bar % 8,
    phrase = Math.floor(bar / 4);
  const rng = random(seed, id, visit, bar, 'performance');
  const lineRng = random(seed, id, visit, phrase, 'melody');
  const put: Play = (voice, { at, len }, midi, velocity, articulation) => {
    notes.push({
      ...(articulation && { articulation }),
      voice,
      at,
      len,
      midi: voice === 'drums' ? midi : midi + transpose(seed),
      velocity: Math.min(1, velocity * (0.94 + 0.12 * rng())),
    });
  };
  const chord = (n: number) => degree(scale, root + n);
  const pulse = ['suspense', 'battle', 'chase', 'triumph', 'adventure'].includes(id);
  const night = ['scary', 'suspense', 'mystery'].includes(id);
  const soft = ['calm', 'wonder', 'relief', 'sorrow'].includes(id);
  const light = id === 'playful';
  const tension = id === 'scary';
  const breath = step === 7 && !pulse;
  const section = Math.floor(bar / 8);
  // Open, develop, thin out, return. A seeded inner voice answers the theme.
  // Keep the first two bars recognizable when comparing different moods.
  const form = section % 4;
  const dyn = (0.86 + 0.14 * Math.sin((Math.PI * step) / 7)) * [1, 1.05, 0.78, 0.96][form];
  return {
    ...position,
    m,
    notes,
    step,
    phrase,
    rng,
    lineRng,
    put,
    chord,
    pulse,
    night,
    soft,
    light,
    tension,
    breath,
    form,
    dyn,
  };
}

type LanternPerformance = ReturnType<typeof lanternPerformance>;

function playLanternBass(performance: LanternPerformance) {
  const { chord, light, step, night, soft, pulse, dyn, put } = performance;
  const bass = fold(chord(0), [31, 42]);

  // A bass pedal unifies the darkest passages. Change articulation and register
  // to separate steady exploration from pursuit, even at the same tempo.
  if (!light || step % 2 === 0)
    put(
      'bass',
      { at: 0, len: pulse ? 2.3 : 5.5 },
      night && step % 4 !== 3 ? 38 : bass,
      (night ? 0.75 : soft ? 0.42 : 0.62) * dyn,
    );
}

function playLanternCello(performance: LanternPerformance) {
  const { pulse, light, chord, step, night, put, breath } = performance;
  if (pulse || light) return playCelloPulse(performance);
  if (breath) return;
  put(
    'cello',
    { at: 0, len: step % 3 === 1 ? 3.74 : 5.65 },
    fold(chord(0), [38, 49]),
    night ? 0.68 : 0.43,
    'sustain',
  );
  if (step % 3 === 1) put('cello', { at: 4, len: 1.9 }, fold(chord(4), [43, 56]), 0.41, 'legato');
}

function playCelloPulse(performance: LanternPerformance) {
  const { id, chord, put, dyn } = performance;
  const pattern = lanternCelloBeats[id] ?? celloBeats;
  for (const t of pattern) {
    const accent = t % 3 === 0;
    const key = id === 'suspense' ? 38 : fold(chord(accent ? 0 : 4), [38, 53]);
    put(
      'cello',
      { at: t, len: accent ? 0.84 : 0.37 },
      key,
      (accent ? 0.7 : 0.36) * dyn,
      'spiccato',
    );
  }
}

function stringVoicing({ tension, night, soft }: LanternPerformance) {
  if (tension) return { shape: [0, 1, 4], level: 0.54 };
  if (night) return { shape: [0, 4, 8], level: 0.33 };
  if (soft) return { shape: [2, 4, 8], level: 0.37 };
  return { shape: [0, 2, 4], level: 0.43 };
}

function playLanternStrings(performance: LanternPerformance) {
  const { chord, light, step, tension, form, dyn, put, breath } = performance;
  if (light || (breath && !tension) || (form === 2 && step % 4 === 2)) return;
  const { shape, level } = stringVoicing(performance);
  for (let i = 0; i < shape.length; i++) {
    const key = fold(chord(shape[i]), [i === 2 ? 60 : 52, i === 2 ? 75 : 65]);
    put('strings', { at: 0.034 * i, len: 5.78 }, key, level * dyn);
  }
  if (tension) {
    // Rise into a tritone above the pedal. The upper shadow slides into it.
    put('strings', { at: 0.8, len: 4.94 }, 80, 0.37);
    put('strings', { at: 1.6, len: 4.14 }, 81, 0.32);
  }
}

function playLanternCadence(performance: LanternPerformance) {
  const { chord, tension, put, breath } = performance;
  // A breathing space with a quiet cadence. Hold the fifth into the next bar.
  if (breath && !tension) {
    put('strings', { at: 0.03, len: 6.38 }, fold(chord(4), [55, 66]), 0.45);
    put('strings', { at: 0.15, len: 5.86 }, fold(chord(0), [58, 69]), 0.33);
    put('harp', { at: 0.13, len: 3.82 }, fold(chord(0), [56, 67]), 0.43);
    put('piano', { at: 2.88, len: 3.42 }, fold(chord(4), [62, 73]), 0.34);
  }
}

const figurePatterns: Partial<Record<number, number[]>> = { 1: [0, 7, 4, 11], 3: [0, 2, 7, 4] };
const defaultFigure = [0, 4, 7, 9];

function playLanternFigures(performance: LanternPerformance) {
  const { form, rng, m, step, soft, breath } = performance;
  const figures = figurePatterns[form] ?? defaultFigure;
  const turn = rng() < 0.5;
  if (breath || (form === 2 && step % 2 === 1)) return;
  for (let t = 0; t < 6; t++) {
    if (m.rhythm[t] === '.' || (soft && t > 0 && rng() < 0.23)) continue;
    const key = figurePitch(performance, { t, turn, figures });
    playFigureBeat(performance, { t, key });
  }
}

function figurePitch(
  { m, chord, night }: LanternPerformance,
  { t, turn, figures }: { t: number; turn: boolean; figures: number[] },
) {
  const n = Number(m.rhythm[t]);
  const index = turn && n > 0 ? (n === 2 ? 1 : 2) : n;
  return fold(chord(figures[index]), [night ? 46 : 54, night ? 65 : 73]);
}

function playFigureBeat(performance: LanternPerformance, { t, key }: { t: number; key: number }) {
  const { id, light, put, m, rng, pulse, dyn } = performance;
  if (id === 'chase' || light) {
    put('piano', { at: t + 0.025, len: 0.53 }, key, t % 3 === 0 ? 0.47 : 0.28);
    if (id === 'chase' && t % 3 === 1) put('piano', { at: t + 0.52, len: 0.39 }, key + 12, 0.23);
  } else {
    put(
      m.line === 'harp' ? 'piano' : 'harp',
      { at: t + 0.024 * rng(), len: pulse ? 0.84 : 1.76 },
      key,
      (0.29 + (t % 3 === 0 ? 0.13 : 0)) * dyn,
    );
  }
}

function lanternMelody(performance: LanternPerformance) {
  const { form, m, step, seed, lineRng, phrase, root } = performance;
  // A phrase has a call, a varied reply and room for the resonance to decay.
  // The scale changes across moods. The intervals that identify the theme stay.
  const density = Math.max(0, Number(m.arc[step]) - (form === 2 ? 1 : 0));
  const [call, reply] = theme(seed);
  const cell = step % 4 < 2 !== (form === 1 && step < 4) ? call : reply;
  const mirror = lineRng() < 0.32 && phrase > 0 ? -1 : 1;
  const shape = phraseRhythm(performance, density);
  const count = Math.min(shape.length, density + (density > 1 ? 1 : 0));
  const base = root > 3 ? root - 7 : root;
  return { shape, count, step, cell, mirror, base };
}

function themeOffset(melody: ReturnType<typeof lanternMelody>, index: number) {
  const { step, count, cell, mirror } = melody;
  if (index === 0) return step % 4 < 2 ? 0 : 4;
  if (index === count - 1) return step >= 6 ? 0 : 2;
  return cell[index] * mirror;
}

function phraseRhythm(performance: LanternPerformance, density: number) {
  const { light, id, soft, night, lineRng, step } = performance;
  const rhythm = pick(
    lineRng,
    light || id === 'chase' ? [2, 5, 1] : soft || night ? [0, 4, 3, 1] : [0, 1, 2, 5],
  );
  return rhythms[step % 2 && density > 2 ? (rhythm + 1) % rhythms.length : rhythm];
}

function playLanternTheme(performance: LanternPerformance) {
  const { put, scale, m, rng, dyn, light } = performance;
  const melody = lanternMelody(performance);
  const { shape, count, base } = melody;
  for (let i = 0; i < count; i++) {
    let [at, len] = shape[i];
    if (i === count - 1 && !light) len = Math.max(len, 5.72 - at);
    const key = degree(scale, base + themeOffset(melody, i) + m.register);
    put(
      m.line,
      { at: at + 0.018 * rng(), len: light ? Math.min(0.53, len) : len },
      fold(key, [m.line === 'bells' ? 65 : 46, m.line === 'bells' ? 88 : 82]),
      (0.66 - 0.045 * i) * dyn,
    );
  }
}

function playLanternAnswer(performance: LanternPerformance) {
  const { form, breath, step, rng, put, m, chord } = performance;
  if ((form === 1 || form === 3) && !breath && step % 2 === 1) {
    const answer = pick(rng, [
      [4, 2, 0],
      [0, 4, 7],
      [7, 4, 2],
    ]);
    for (const [i, n] of answer.entries()) {
      const at = 3 + i * 0.85;
      put(
        m.line === 'bells' ? 'piano' : 'bells',
        { at, len: 0.79 },
        fold(chord(n), [65, 81]),
        0.29,
      );
    }
  }
}

function playLanternPercussion(performance: LanternPerformance) {
  const { tension, put, pulse, light, id } = performance;
  if (tension) playTension(performance);
  if (!pulse && !light) return;
  const beat = lanternDrumBeats[id] ?? downbeats;
  const weight = light || id === 'suspense' ? 0.5 : 1;
  for (const t of beat) {
    put('drums', { at: t, len: 0.65 }, drumKey(id, t), (t % 3 === 0 ? 0.74 : 0.39) * weight);
  }
}

function playTension({ step, rng, put }: LanternPerformance) {
  const t = pick(rng, [1, 2.5, 3, 4]);
  put('bells', { at: t, len: 0.7 }, pick(rng, [63, 75, 81, 87]), 0.29);
  for (const t of step % 3 === 2 ? [0, 0.67, 2.5, 3.2, 5] : [0, 0.76, 3, 3.76])
    put('drums', { at: t, len: 0.94 }, t % 1 ? 43 : 41, t % 1 ? 0.54 : 0.96);
}

function finishLantern(performance: LanternPerformance) {
  const { id, step, put, chord, tension, notes, seed } = performance;
  if (['triumph', 'wonder', 'relief'].includes(id) && step % 4 === 0)
    put('bells', { at: 0.07, len: 2 }, fold(chord(4), [77, 88]), 0.38);
  if (!tension && id !== 'suspense') return;
  const highStrings = 79 + transpose(seed);
  for (const note of notes) {
    if (note.voice !== 'strings') continue;
    note.bend = tension ? (note.midi >= highStrings ? -96 : 29) : -14;
  }
}

export interface ScorePosition {
  id: Mood;
  seed: number;
  bar: number;
  visit?: number;
  track?: Track;
}

// Prefer shared chord tones in a narrow register. Without a common tone,
// resolve the closest voice by step. A key change may need a fresh attack.
export function pivotNotes(from: ScorePosition, to: ScorePosition, seconds: number): Note[] {
  if (from.id === 'quiet') return [];
  const chord = ({ id, seed, bar, visit, track }: ScorePosition) => {
    const { root, scale } = harmony(id, seed, bar, visit, track);
    return [0, 4, 2].map((delta) => mod(degree(scale, root + delta) + transpose(seed), semitones));
  };
  const a = chord(from);
  const b = to.id === 'quiet' ? a : chord(to);
  const shared = a.filter((x) => b.includes(x));
  const distance = (delta: number) => Math.min(mod(delta, semitones), mod(-delta, semitones));
  const nearest = Math.min(...b.flatMap((x) => a.map((y) => distance(x - y))));
  const keys = shared.length
    ? shared
    : b.filter((x) => a.some((y) => distance(x - y) === nearest)).slice(0, 1);
  // The cello has fallen silent by the end of a four-bar phrase. Bring
  // the common tone in underneath the next voice after that rest.
  const breath =
    from.track === 'return' &&
    from.bar % 4 === 3 &&
    !['battle', 'chase', 'scary', 'suspense'].includes(from.id);
  return keys.slice(0, 2).map((pitch, i) => ({
    voice: i ? 'cello' : 'strings',
    articulation: 'sustain',
    midi: fold(48 + pitch, [i ? 43 : 55, i ? 54 : 66]),
    at: 0,
    len: seconds / unit,
    velocity: (i ? 0.29 : 0.52) * (breath ? 0.52 : 1),
  }));
}

// Durations refer to the written cue. The natural release continues beyond it.
// Scale the rhythm while keeping the first note on the event.
export function accent(
  key: Cue,
  id: Mood,
  seed: number,
  bar: number,
  visit = 0,
  seconds = barTime,
  track: Track = 'lantern',
): Note[] {
  if (!Object.hasOwn(cues, key) || !(seconds >= 1.25 && seconds <= 5)) throw Error('Invalid cue');
  const { root, scale } = harmony(id, seed, bar, visit, track);
  const d = (n: number) => fold(degree(scale, root + n), [58, 86]);
  const leap = theme(seed, track)[0][1];
  const gestures: Record<
    Cue,
    [lead: Voice, pitches: number[], times: number[], answer: Voice, reply: number]
  > = {
    discovery: ['harp', [d(0), d(leap), d(4), d(7)], [0, 0.13, 0.29, 0.54], 'bells', d(9)],
    secret: ['harp', [d(9), d(7), d(4), d(8), d(9)], [0, 0.085, 0.22, 0.46, 0.61], 'piano', d(0)],
    reward: ['bells', [d(7), d(11), d(9)], [0, 0.11, 0.48], 'harp', d(4)],
    warning: ['cello', [50, 51, 50], [0, 0.18, 0.39], 'piano', 45],
    surprise: ['piano', [d(0) - 12, d(4), d(7), d(11)], [0, 0.04, 0.11, 0.29], 'strings', d(4)],
    escape: ['harp', [d(7), d(4), d(2), d(0)], [0, 0.1, 0.25, 0.5], 'piano', d(0) - 12],
    loss: ['piano', [d(2), d(0), d(0) - 5, d(0) - 12], [0, 0.19, 0.36, 0.58], 'cello', d(0) - 12],
    success: ['bells', [d(0), d(2), d(4), d(7), d(9)], [0, 0.1, 0.21, 0.38, 0.55], 'harp', d(7)],
  };
  const [voice, pitches, times, answer, reply] = gestures[key];
  const span = seconds / unit;
  const notes: Note[] = pitches.map((midi, i) => ({
    voice,
    ...(voice === 'cello' && { articulation: 'detached' as const }),
    at: times[i] * span,
    len: ((times[i + 1] ?? 1) - times[i]) * span,
    midi: midi + transpose(seed),
    velocity:
      (i === 0 ? 0.86 : i === pitches.length - 1 ? 0.76 : 0.61) * (key === 'loss' ? 0.78 : 1),
  }));
  notes.push({
    voice: answer,
    ...(answer === 'cello' && { articulation: 'sustain' as const }),
    at: span * 0.62,
    len: span * 0.38,
    midi: reply + transpose(seed),
    velocity: 0.48,
  });
  return notes;
}

export function arrangement(
  id: Mood,
  seed: number,
  count = 32,
  visit = 0,
  track: Track = 'lantern',
): Note[][] {
  if (!Number.isInteger(count) || count < 1 || count > 512) throw Error('Choose 1–512 bars');
  return Array.from({ length: count }, (_, bar) => compose(id, seed, bar, visit, track));
}
