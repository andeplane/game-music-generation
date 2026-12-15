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

const mode = (
  name: string,
  hint: string,
  scale: Scale,
  chords: string[],
  rhythm: string,
  line: Voice,
  register: number,
  arc: string,
  color: string,
) => ({ name, hint, scale, chords, rhythm, line, register, arc, color });

// Diatonic roots before transposition, relative to D. Two approaches to each cadence.
// The rhythm digits choose a chord tone in each eighth-note slot.
// A dot is a rest. The arc is the melodic density across eight bars.
export const moods = {
  calm: mode(
    'Calm',
    'Safe waters',
    'major',
    ['04535040', '02541340'],
    '0.2.1.',
    'piano',
    0,
    '32103020',
    '#75e3cf',
  ),
  wonder: mode(
    'Wonder',
    'A new world',
    'lydian',
    ['01350140', '03145010'],
    '0.213.',
    'bells',
    7,
    '33023210',
    '#90cbff',
  ),
  playful: mode(
    'Playful',
    'A little mischief',
    'major',
    ['01240540', '50430140'],
    '0.1.21',
    'harp',
    0,
    '24234321',
    '#fbc980',
  ),
  adventure: mode(
    'Adventure',
    'Setting out',
    'open',
    ['06340140', '03546430'],
    '012.21',
    'piano',
    0,
    '34232431',
    '#fea977',
  ),
  mystery: mode(
    'Mystery',
    'Something hidden',
    'dorian',
    ['02560310', '06145260'],
    '..2.0.',
    'bells',
    0,
    '20301203',
    '#c1adef',
  ),
  suspense: mode(
    'Suspense',
    'Being watched',
    'minor',
    ['05452410', '01354540'],
    '0..1..',
    'harp',
    -7,
    '10202012',
    '#efaa83',
  ),
  scary: mode(
    'Scary',
    'Something lurking',
    'dark',
    ['01051010', '05103110'],
    '...0..',
    'piano',
    -7,
    '01200201',
    '#fa8499',
  ),
  chase: mode(
    'Chase',
    'Race to safety',
    'dorian',
    ['06540360', '03562010'],
    '012102',
    'harp',
    0,
    '24322431',
    '#ff916c',
  ),
  battle: mode(
    'Battle',
    'Hold your ground',
    'minor',
    ['05365040', '06534340'],
    '0.1021',
    'piano',
    -7,
    '33243042',
    '#f57779',
  ),
  sorrow: mode(
    'Sorrow',
    'A loss',
    'minor',
    ['06532540', '05236530'],
    '0..1..',
    'piano',
    0,
    '21023100',
    '#8dace1',
  ),
  relief: mode(
    'Relief',
    'Safe again',
    'major',
    ['35041540', '54023140'],
    '0.12..',
    'harp',
    0,
    '23102010',
    '#a3d6ac',
  ),
  triumph: mode(
    'Triumph',
    'The summit',
    'major',
    ['03405340', '50403140'],
    '012321',
    'piano',
    0,
    '43423231',
    '#f6d786',
  ),
  quiet: mode(
    'Quiet',
    'Space for the world',
    'major',
    ['00000000'],
    '......',
    'piano',
    0,
    '00000000',
    '#a4bcca',
  ),
};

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
const mod = (x: number, n: number) => ((x % n) + n) % n;
const degree = (scale: Scale, n: number) => 62 + 12 * Math.floor(n / 7) + scales[scale][mod(n, 7)];
const fold = (n: number, bottom: number, top: number) => {
  while (n < bottom) n += 12;
  while (n > top) n -= 12;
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
export const transpose = (seed: number) => [0, -2, 3, -3, 2, 1, 4, -4][mod(seed - 71, 8)];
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
  at: number,
  len: number,
  midi: number,
  amp: number,
  articulation?: Note['articulation'],
) => void;

// A phrase leans forward in bar three and settles back for the cadence.
// Move the players together within the bar, keeping the conductor's grid
// intact. Recompute durations from the performed entries, including grace notes.
function playReturn(
  measure: ReturnBar,
  id: Mood,
  scale: Scale,
  seed: number,
  bar: number,
  visit: number,
  put: Play,
) {
  const step = bar % 4;
  const lap = Math.floor(bar / 32);
  const phrasing = random(seed, 'return', visit, Math.floor(bar / 4));
  const touch = random(seed, 'bow', bar, visit);
  const lean = [0, 0.04, -0.03, 0.105][step] + (phrasing() - 0.5) * 0.05;
  const entry = (at: number) => Math.max(0, at + lean + (touch() - 0.5) * 0.06);
  const cadence = step === 3;
  const release = cadence ? (bar % 8 === 7 ? 3.04 : 3.85) : 5.84;
  const hush = id === 'mystery' || id === 'suspense' || id === 'scary';
  const strength = measure.level * (hush ? 0.77 : id === 'sorrow' ? 0.87 : 1);
  // Revisit the first phrase with the other written answer. Further on,
  // decide independently for each phrase so successive laps diverge.
  const alternate = bar % 32 < 4 ? (seed + visit + lap) % 2 === 0 : phrasing() < 0.5;
  const line = alternate && measure.answer ? measure.answer : measure.cello;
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
      at,
      end - at,
      degree(scale, pitch - 7),
      strength * weight,
      fresh ? 'sustain' : 'legato',
    );
  }

  if (measure.bass !== null) {
    const at = entry(0.06);
    const low = degree(scale, measure.bass - 14);
    if (id === 'battle' || id === 'chase') {
      // Keep the sung line intact. Let the low strings drive the pursuit.
      const beat = id === 'battle' ? 3 : 2.5;
      const fifth = fold(degree(scale, measure.root + 4), 32, 43);
      put('bass', at, beat - 0.4, low, strength * 0.85, 'detached');
      put('bass', entry(beat), 1.7, fifth, strength * 0.68, 'detached');
    } else {
      const end = release - (cadence ? 0.35 : 0.56 + 0.48 * touch());
      put('bass', at, end - at, low, strength * 0.54, 'sustain');
    }
  }
  if (measure.viola !== undefined && !hush) {
    const at = entry(0.28 + 0.3 * touch());
    put('strings', at, release - at - 0.15, degree(scale, measure.viola), strength * 0.41, 'sustain');
  }

  // During the interlude the piano takes the opening phrase in the foreground.
  // Otherwise leave the upper octave to ring behind the cello's answer.
  const solo = bar % 32 >= 16 && bar % 32 <= 20;
  for (const [i, [beat, pitch]] of measure.piano.entries()) {
    if (hush && i > 0 && !(solo && id === 'mystery')) break;
    const at = entry(beat);
    const weight = solo ? (hush ? 0.72 : 0.82) : 0.51;
    const len = Math.min(release - at, solo ? 1.62 : 2.7 + touch() * 0.68);
    put('piano', at, len, degree(scale, pitch), strength * weight * (1 - 0.09 * i));
  }
  if (id === 'wonder' && !cadence) {
    put('bells', entry(0.43), 1.8, degree(scale, measure.root + 7), 0.21);
  }
}

// Arrange one of the through-written themes in the requested mood. The same
// accompaniment, register and rhythmic signature survive changes of harmony.
function arrangePiece(
  piece: WrittenPiece | { lead: 'cello'; score: ReturnBar[] },
  track: Track,
  id: Mood,
  seed: number,
  bar: number,
  visit: number,
  root: number,
  scale: Scale,
): Note[] {
  const notes: Note[] = [],
    step = bar % 8,
    cycle = Math.floor(bar / 8);
  const rng = random(seed, track, id, visit, bar, 'players');
  const pitch = (offset: number, lo: number) =>
    fold(degree(scale, (root > 3 ? root - 7 : root) + offset), lo, lo + 19);
  const night = ['mystery', 'suspense', 'scary'].includes(id);
  const fast = ['chase', 'battle', 'triumph', 'adventure'].includes(id);
  const thin = cycle % 4 === 2 && step % 2;
  const rest = step === 7 && !fast;
  const put: Play = (voice, at, len, midi, amp, articulation) => {
    const key = voice === 'drums' ? midi : midi + transpose(seed);
    const note = { voice, at, len, midi: key, velocity: Math.min(0.97, amp * (0.95 + rng() * 0.1)) };
    notes.push(articulation ? { ...note, articulation } : note);
  };
  const lead = piece.lead;
  if ('score' in piece) {
    playReturn(piece.score[bar % piece.score.length], id, scale, seed, bar, visit, put);
  } else {
    const low = fold(degree(scale, root), 31, 42);
    const pedal = night && step % 4 !== 3 ? 38 : low;
    if (track !== 'north' || step % 2 === 0 || fast || night) {
      for (const t of piece.bass) {
        if (t && (rest || night)) continue;
        if (track === 'shoals')
          put('cello', t, 0.79, t ? pitch(4, 38) : fold(pedal, 36, 48), t ? 0.41 : 0.62, 'spiccato');
        else put('bass', t, fast ? 2.68 : 5.68, pedal, night ? 0.65 : 0.42);
      }
    }
    if (!thin && (!rest || track === 'north')) {
      for (const [i, n] of piece.bed.entries()) {
        if (track === 'reef' && step < 2 && !night && !fast) continue;
        put('strings', 0.04 * i, 5.95, pitch(n, i === 2 ? 61 : 50), track === 'north' ? 0.4 : 0.24);
      }
    }
    if (!thin && (!night || step % 2 === 0)) {
      for (const [at, offset] of piece.figures) {
        if ((rest && at > 1) || (track === 'north' && step % 2 === 0)) continue;
        put(
          piece.accompaniment,
          at + 0.018 * rng(),
          track === 'harbor' ? 0.96 : 1.9,
          pitch(offset, track === 'north' ? 65 : 49),
          night ? 0.2 : track === 'harbor' ? 0.36 : 0.32,
        );
      }
    }
    const row = motif(piece, seed, bar, visit);
    const short = id === 'playful' || id === 'chase';
    const tail = cycle % 4 === 3 && step >= 4;
    const count = rest ? 1 : thin || (night && step % 2 === 1) ? Math.ceil(row.length / 2) : row.length;
    for (let i = 0; i < count; i++) {
      const [at, offset] = row[i];
      const next = i === count - 1 ? 5.97 : row[i + 1][0];
      const len = short ? Math.min(lead === 'strings' ? 1.2 : 0.69, next - at) : next - at;
      const lo = piece.low + (night && lead !== 'cello' ? -8 : 0);
      const key = pitch(offset, lo);
      put(
        lead,
        at + 0.019 * rng(),
        len,
        key,
        (night ? 0.47 : lead === 'strings' ? 0.77 : 0.65) * (1 - (0.2 * i) / count),
      );
      if ((tail || id === 'wonder') && i === 0 && lead !== 'bells')
        put('bells', at + 0.095, 1.6, fold(key, 66, 82), 0.26);
    }
  }
  if (fast || id === 'playful') {
    const pulses =
      id === 'chase' ? [0, 1, 1.5, 3, 4, 5] : id === 'battle' ? [0, 1.5, 2, 3, 4.5] : [0, 3];
    for (const t of pulses) {
      const strong = t % 3 === 0;
      put('drums', t, 0.7, id === 'playful' ? 76 : strong ? 36 : t % 1 ? 42 : 45, strong ? 0.6 : 0.33);
      if (lead !== 'cello' && track !== 'shoals' && id !== 'playful')
        put('cello', t, 0.69, pitch(strong ? 0 : 4, 37), strong ? 0.51 : 0.34, 'spiccato');
    }
    if (id === 'triumph' || id === 'adventure') put('harp', 2.52, 1.85, pitch(7, 60), 0.42);
  }
  if (night) {
    if (id === 'mystery') {
      // Leave space for the piano's answer. Chimes belong in its rests.
      if (track !== 'return') put('bells', 3.44, 1.7, pitch(8, 65), 0.31);
      else if (step === 2 || step === 5) put('bells', step === 2 ? 4.1 : 2.72, 1.7, pitch(8, 65), 0.155);
    } else
      for (const t of id === 'scary' ? [0, 0.72, 3, 3.72] : [0, 0.88])
        put('drums', t, 0.83, t % 1 ? 43 : 41, t % 1 ? 0.39 : 0.75);
    if (id === 'scary') {
      put('strings', 0.56, 5.3, 63, 0.4);
      put('strings', 1.72, 3.97, 69, 0.35);
      notes[notes.length - 1].bend = -90;
    }
  }
  if (id === 'sorrow' || id === 'relief')
    put('strings', 0.37, 5.44, pitch(id === 'sorrow' ? 2 : 4, 51), 0.35);
  if (id === 'relief' && (track !== 'return' || step % 2 === 1))
    put('harp', 3.1, 2.36, pitch(7, 62), track === 'return' ? 0.24 : 0.4);
  if (rest && track !== 'return') put('strings', 0.02, 6.14, pitch(4, 53), 0.34);
  return notes.sort((a, b) => a.at - b.at);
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
  if (track !== 'lantern')
    return arrangePiece(pieceFor(track), track, id, seed, bar, visit, root, scale);
  const m = moods[id],
    notes: Note[] = [],
    step = bar % 8,
    phrase = Math.floor(bar / 4);
  const rng = random(seed, id, visit, bar, 'performance');
  const lineRng = random(seed, id, visit, phrase, 'melody');
  const put: Play = (voice, at, len, midi, velocity, articulation) => {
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
  const bass = fold(chord(0), 31, 42);

  // A bass pedal unifies the darkest passages. Change articulation and register
  // to separate steady exploration from pursuit, even at the same tempo.
  if (!light || step % 2 === 0)
    put(
      'bass',
      0,
      pulse ? 2.3 : 5.5,
      night && step % 4 !== 3 ? 38 : bass,
      (night ? 0.75 : soft ? 0.42 : 0.62) * dyn,
    );
  if (pulse || light) {
    const pattern =
      id === 'chase'
        ? [0, 1, 1.5, 3, 4, 5]
        : id === 'battle'
          ? [0, 1.5, 2, 3, 4.5]
          : id === 'suspense'
            ? [0, 0.75, 3, 3.75]
            : [0, 3, 5];
    for (const t of pattern) {
      const accent = t % 3 === 0;
      const key = id === 'suspense' ? 38 : fold(chord(accent ? 0 : 4), 38, 53);
      put('cello', t, accent ? 0.84 : 0.37, key, (accent ? 0.7 : 0.36) * dyn, 'spiccato');
    }
  } else if (!breath) {
    put(
      'cello',
      0,
      step % 3 === 1 ? 3.74 : 5.65,
      fold(chord(0), 38, 49),
      night ? 0.68 : 0.43,
      'sustain',
    );
    if (step % 3 === 1) put('cello', 4, 1.9, fold(chord(4), 43, 56), 0.41, 'legato');
  }

  if (!light && (!breath || tension) && !(form === 2 && step % 4 === 2)) {
    const shape = tension ? [0, 1, 4] : night ? [0, 4, 8] : soft ? [2, 4, 8] : [0, 2, 4];
    for (let i = 0; i < shape.length; i++) {
      const key = fold(chord(shape[i]), i === 2 ? 60 : 52, i === 2 ? 75 : 65);
      put('strings', 0.034 * i, 5.78, key, (tension ? 0.54 : night ? 0.33 : soft ? 0.37 : 0.43) * dyn);
    }
    if (tension) {
      // Rise into a tritone above the pedal. The upper shadow slides into it.
      put('strings', 0.8, 4.94, 80, 0.37);
      put('strings', 1.6, 4.14, 81, 0.32);
    }
  }

  // A breathing space with a quiet cadence. Hold the fifth into the next bar.
  if (breath && !tension) {
    put('strings', 0.03, 6.38, fold(chord(4), 55, 66), 0.45);
    put('strings', 0.15, 5.86, fold(chord(0), 58, 69), 0.33);
    put('harp', 0.13, 3.82, fold(chord(0), 56, 67), 0.43);
    put('piano', 2.88, 3.42, fold(chord(4), 62, 73), 0.34);
  }

  const figures = form === 1 ? [0, 7, 4, 11] : form === 3 ? [0, 2, 7, 4] : [0, 4, 7, 9];
  const turn = rng() < 0.5;
  for (let t = 0; t < 6; t++) {
    if (
      m.rhythm[t] === '.' ||
      breath ||
      (form === 2 && step % 2 === 1) ||
      (soft && t > 0 && rng() < 0.23)
    )
      continue;
    let n = Number(m.rhythm[t]);
    if (turn && n > 0) n = n === 2 ? 1 : 2;
    const key = fold(chord(figures[n]), night ? 46 : 54, night ? 65 : 73);
    if (id === 'chase' || light) {
      put('piano', t + 0.025, 0.53, key, t % 3 === 0 ? 0.47 : 0.28);
      if (id === 'chase' && t % 3 === 1) put('piano', t + 0.52, 0.39, key + 12, 0.23);
    } else {
      put(
        m.line === 'harp' ? 'piano' : 'harp',
        t + 0.024 * rng(),
        pulse ? 0.84 : 1.76,
        key,
        (0.29 + (t % 3 === 0 ? 0.13 : 0)) * dyn,
      );
    }
  }

  // A phrase has a call, a varied reply and room for the resonance to decay.
  // The scale changes across moods. The intervals that identify the theme stay.
  const density = Math.max(0, Number(m.arc[step]) - (form === 2 ? 1 : 0));
  const [call, reply] = theme(seed);
  const cell = step % 4 < 2 !== (form === 1 && step < 4) ? call : reply;
  const mirror = lineRng() < 0.32 && phrase > 0 ? -1 : 1;
  const rhythm = pick(
    lineRng,
    light || id === 'chase' ? [2, 5, 1] : soft || night ? [0, 4, 3, 1] : [0, 1, 2, 5],
  );
  const shape = rhythms[step % 2 && density > 2 ? (rhythm + 1) % rhythms.length : rhythm];
  const count = Math.min(shape.length, density + (density > 1 ? 1 : 0));
  const base = root > 3 ? root - 7 : root;
  for (let i = 0; i < count; i++) {
    let [at, len] = shape[i];
    if (i === count - 1 && !light) len = Math.max(len, 5.72 - at);
    const offset =
      i === 0 ? (step % 4 < 2 ? 0 : 4) : i === count - 1 ? (step >= 6 ? 0 : 2) : cell[i] * mirror;
    const key = degree(scale, base + offset + m.register);
    put(
      m.line,
      at + 0.018 * rng(),
      light ? Math.min(0.53, len) : len,
      fold(key, m.line === 'bells' ? 65 : 46, m.line === 'bells' ? 88 : 82),
      (0.66 - 0.045 * i) * dyn,
    );
  }
  if ((form === 1 || form === 3) && !breath && step % 2 === 1) {
    const answer = pick(rng, [
      [4, 2, 0],
      [0, 4, 7],
      [7, 4, 2],
    ]);
    for (const [i, n] of answer.entries()) {
      const at = 3 + i * 0.85;
      put(m.line === 'bells' ? 'piano' : 'bells', at, 0.79, fold(chord(n), 65, 81), 0.29);
    }
  }
  if (tension) {
    const t = pick(rng, [1, 2.5, 3, 4]);
    put('bells', t, 0.7, pick(rng, [63, 75, 81, 87]), 0.29);
    for (const t of step % 3 === 2 ? [0, 0.67, 2.5, 3.2, 5] : [0, 0.76, 3, 3.76])
      put('drums', t, 0.94, t % 1 ? 43 : 41, t % 1 ? 0.54 : 0.96);
  }
  if (pulse || light) {
    const beat =
      id === 'battle'
        ? [0, 1.5, 2, 3, 4, 4.5, 5]
        : id === 'chase'
          ? [0, 1, 2.5, 3, 4, 5.5]
          : id === 'suspense'
            ? [0, 0.75]
            : [0, 3];
    for (const t of beat) {
      const down = t % 3 === 0;
      const midi = light ? 76 : down ? 36 : t % 1 === 0 ? 45 : 42;
      put('drums', t, 0.65, midi, (down ? 0.74 : 0.39) * (light || id === 'suspense' ? 0.5 : 1));
    }
  }
  if ((id === 'triumph' || id === 'wonder' || id === 'relief') && step % 4 === 0)
    put('bells', 0.07, 2, fold(chord(4), 77, 88), 0.38);
  if (tension || id === 'suspense') {
    for (const note of notes)
      if (note.voice === 'strings') {
        note.bend = tension ? (note.midi >= 79 + transpose(seed) ? -96 : 29) : -14;
      }
  }
  return notes.sort((a, b) => a.at - b.at);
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
    return [0, 4, 2].map((delta) => mod(degree(scale, root + delta) + transpose(seed), 12));
  };
  const a = chord(from);
  const b = to.id === 'quiet' ? a : chord(to);
  const shared = a.filter((x) => b.includes(x));
  const distance = (x: number, y: number) => Math.min(mod(x - y, 12), mod(y - x, 12));
  const nearest = Math.min(...b.flatMap((x) => a.map((y) => distance(x, y))));
  const keys = shared.length
    ? shared
    : b.filter((x) => a.some((y) => distance(x, y) === nearest)).slice(0, 1);
  // The cello has fallen silent by the end of a four-bar phrase. Bring
  // the common tone in underneath the next voice after that rest.
  const breath =
    from.track === 'return' &&
    from.bar % 4 === 3 &&
    !['battle', 'chase', 'scary', 'suspense'].includes(from.id);
  return keys.slice(0, 2).map((pitch, i) => ({
    voice: i ? 'cello' : 'strings',
    articulation: 'sustain',
    midi: fold(48 + pitch, i ? 43 : 55, i ? 54 : 66),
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
  const d = (n: number) => fold(degree(scale, root + n), 58, 86);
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
    velocity: (i === 0 ? 0.86 : i === pitches.length - 1 ? 0.76 : 0.61) * (key === 'loss' ? 0.78 : 1),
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
