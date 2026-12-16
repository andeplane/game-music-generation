import type { Scale, Voice } from './score';

interface PieceInfo {
  name: string;
  description: string;
}

type Figure = [entry: number, degree: number][];

// Four of the pieces vary written motifs against a pair of harmonic paths.
export interface WrittenPiece extends PieceInfo {
  lead: Voice;
  low: number;
  scale: Scale;
  harmony: [string, string];
  motifs: [Figure, Figure, Figure, Figure];
  accompaniment: Voice;
  figures: Figure;
  bed: number[];
  bass: number[];
}

// Each line is one bar in 6/8. Pitches are scale degrees above the tonic,
// so a change of mode at a bar line preserves the contour and inversions.
// The reference octaves are D2 (bass), D3 (cello) and D4 (right hand and viola).
export interface ReturnBar {
  root: number;
  bass: number | null;
  level: number;
  cello: Figure;
  piano: Figure;
  viola?: number;
  answer?: Figure;
}

// Each row is a bar of the written score. Keep the three header fields
// together so the optional viola and alternate line stay visually aligned.
type BarHeader = [root: number, bass: number | null, level: number];

const measure = (
  [root, bass, level]: BarHeader,
  cello: Figure,
  piano: Figure,
  viola?: number,
  answer?: Figure,
): ReturnBar => ({ root, bass, level, cello, piano, viola, answer });

// Keep each bar on a line so the voice leading is readable down the page.
// prettier-ignore
const longReturn = [
  // A. A–B flat–A, then a falling third filled in by step. The first
  // cadence stays open on Am. The reply walks the bass F–E–B flat–D.
  measure([0,  0, .64], [[.26,4],[3.68,5],[4.6,4]],       [[.05,2],[1.72,6]]),
  measure([5, -2, .58], [[.08,2],[2.2,1],[3.23,0]],       [[.5,0],[3.85,4]], 2),
  measure([3, -4, .69], [[.1,3],[1.55,4],[3,5],[4.82,3]],[[.34,-2],[2.1,0]], 2, [[.08,3],[2.72,5],[4.15,4],[5.02,3]]),
  measure([4, -3, .50], [[.2,1]],                         [[.48,-1]]),
  measure([0,  2, .63], [[.07,2],[1.62,3],[3,4],[5,3]],  [[.5,0],[2.25,4],[4.24,8]]),
  measure([6,  1, .66], [[.03,1],[2.86,3]],              [[.45,-1],[3.64,0]], 3, [[.1,1],[1.7,0],[2.74,1],[3.91,3]]),
  measure([5, -2, .61], [[.12,0],[1.75,2],[3.76,1]],     [[.25,4],[2.83,0]], 2),
  measure([0,  0, .46], [[.24,0]],                        [[.68,2]]),

  // B. Turn the sigh upward into the relative major and reach high D.
  // The descending sequence that follows leaves the cello alone to resolve.
  measure([2,  2, .68], [[.18,4],[2.96,5],[4.1,6]],       [[.06,-1],[1.75,3]], 4),
  measure([6,  1, .64], [[.15,3],[1.88,4],[3.12,3],[5,6]], [[.24,1],[3.74,6]], undefined, [[.16,3],[2.89,4],[4.32,6]]),
  measure([0,  0, .79], [[.04,4],[1.64,6],[3.16,7],[5,6]], [[.2,2],[1.96,4],[4.48,8]], 2),
  measure([5, -2, .59], [[.06,5],[1.84,4]],              [[.32,2]]),
  measure([3, -4, .68], [[.18,3],[1.54,4],[3.02,5],[4.82,4]], [[.02,2],[2.34,0]], 5),
  measure([0,  2, .61], [[.17,2],[2.25,1],[3.26,0]],     [[.32,4],[4.23,0]], -1, [[.09,2],[1.32,3],[2.23,2],[3.2,0]]),
  measure([4, -3, .55], [[.53,-1],[2.18,0],[3.04,1]],    [[.13,3],[2.8,-1]]),
  measure([0, null,.45], [[.16,0]],                       []),

  // C. Pass the opening two bars to the piano, an octave higher. Cello
  // fragments underneath pull the line back down into the lower register.
  measure([0,  0, .52], [],                               [[.26,4],[3.68,5],[4.6,4]]),
  measure([5, null,.47], [[.64,2]],                       [[.08,2],[2.2,1],[3.23,0]], -2),
  measure([3,  0, .54], [[.61,3],[2.92,2],[4.26,0]],      [[1.4,-2]], undefined, [[.7,3],[3.35,0]]),
  measure([4, null,.42], [[.13,1]],                       [], -1),
  measure([5, -2, .53], [],                               [[.42,0],[2.75,1],[3.94,2]]),
  measure([2, -3, .51], [[1.06,-1],[3.35,0]],            [[.27,2],[4.21,3]], undefined, [[.47,-1],[2.05,-2],[3.41,0]]),
  measure([3, -4, .61], [[.19,0],[1.87,2],[3.08,3]],      [[.29,-2],[3.86,0]], 2),
  measure([4, -3, .52], [[.1,1]],                         [[.47,-1]]),

  // A'. The opening sigh returns over a fuller accompaniment. Save the
  // broad high D for the peak, then unwind to a bare octave and silence.
  measure([0,  0, .71], [[.26,4],[3.68,5],[4.6,4]],       [[.03,2],[1.6,6],[3.3,8]], 0),
  measure([5, -2, .76], [[.08,2],[1.8,4],[3.34,6]],       [[.38,0],[2.83,2]], 4, [[.12,2],[1.43,3],[2.46,4],[3.82,6]]),
  measure([2, -3, .85], [[.08,7],[3.2,6],[4.97,4]],       [[.3,2],[2.75,6]], 4),
  measure([6, -4, .60], [[.13,3]],                        [[.53,1]]),
  measure([3, -4, .68], [[.1,5],[2.51,4],[3.58,3]],       [[.21,2],[1.23,4]], 0),
  measure([0,  2, .63], [[.16,2],[1.6,3],[2.94,4],[4.65,2]], [[.14,0],[3.83,8]], -1, [[.3,2],[2.07,4],[4.56,2]]),
  measure([4, -3, .55], [[.04,1],[1.86,0],[3.06,-1],[4.62,1]], [[.23,3],[2.16,-1]]),
  measure([0,  0, .45], [[.24,0]],                        []),
];

// The compositions share a six-eighth bar so a game can change pieces on
// the existing clock. Notes are [entry in eighths, degree above chord root].
// The timing of a motif and its answers stays recognizable across moods.
export const pieces = {
  lantern: { name: 'Lantern Bay', description: 'Piano and sweeping strings' },
  reef: {
    name: 'Glass Reef',
    description: 'Rippling harp and light bells',
    lead: 'harp',
    low: 62,
    scale: 'lydian',
    harmony: ['01350240', '03104310'],
    motifs: [
      [
        [0, 0],
        [0.75, 4],
        [1.5, 7],
        [2.5, 9],
        [4, 7],
        [5, 4],
      ],
      [
        [0, 2],
        [1, 4],
        [2, 8],
        [3.5, 7],
        [4.5, 4],
      ],
      [
        [0.5, 7],
        [1.5, 6],
        [2, 4],
        [3, 2],
        [4.5, 4],
      ],
      [
        [0, 7],
        [0.8, 4],
        [1.6, 2],
        [3, 0],
      ],
    ],
    accompaniment: 'piano',
    figures: [
      [0, -7],
      [3.2, 0],
    ],
    bed: [0, 4, 8],
    bass: [0],
  },
  return: {
    name: 'The Long Return',
    description: 'A bowed cello lament',
    lead: 'cello',
    scale: 'minor',
    score: longReturn,
  },
  shoals: {
    name: 'Sunlit Shoals',
    description: 'Syncopated marimba and bouncing bass',
    lead: 'bells',
    low: 61,
    scale: 'open',
    harmony: ['03540340', '04354310'],
    motifs: [
      [
        [0.45, 2],
        [1.25, 4],
        [2.5, 7],
        [3.5, 4],
        [5, 2],
      ],
      [
        [0, 0],
        [0.75, 2],
        [2.25, 4],
        [3, 5],
        [4.25, 4],
        [5, 2],
      ],
      [
        [0.5, 4],
        [1.7, 7],
        [2.5, 4],
        [4, 2],
      ],
      [
        [0, 4],
        [1.5, 2],
        [2.25, 1],
        [3.5, 0],
      ],
    ],
    accompaniment: 'harp',
    figures: [
      [0, 0],
      [1.6, 4],
      [3.1, 7],
      [4.65, 4],
    ],
    bed: [],
    bass: [0, 2.5, 4],
  },
  north: {
    name: 'Northern Lights',
    description: 'High piano over suspended strings',
    lead: 'piano',
    low: 68,
    scale: 'dorian',
    harmony: ['00226630', '00553340'],
    motifs: [
      [
        [1.4, 7],
        [2.2, 6],
        [3.3, 4],
      ],
      [
        [0.1, 2],
        [4, 0],
      ],
      [
        [0.5, 9],
        [2.25, 7],
        [3.15, 6],
        [5, 4],
      ],
      [
        [1.3, 4],
        [2.75, 0],
      ],
    ],
    accompaniment: 'bells',
    figures: [[4.65, 2]],
    bed: [0, 4, 8],
    bass: [0],
  },
  harbor: {
    name: 'Harbor Waltz',
    description: 'Singing violas and three soft beats',
    lead: 'strings',
    low: 56,
    scale: 'major',
    harmony: ['05403140', '02450340'],
    motifs: [
      [
        [0, 0],
        [2, 2],
        [3, 4],
        [4, 5],
      ],
      [
        [0, 4],
        [2, 2],
        [4, 0],
      ],
      [
        [0, 2],
        [1, 3],
        [2, 4],
        [4, 7],
      ],
      [
        [0, 4],
        [2, 1],
        [4, 0],
      ],
    ],
    accompaniment: 'piano',
    figures: [
      [0, -7],
      [2, 2],
      [2.05, 4],
      [4, 2],
      [4.06, 7],
    ],
    bed: [],
    bass: [0],
  },
} satisfies Record<
  string,
  PieceInfo | WrittenPiece | (PieceInfo & { lead: 'cello'; scale: Scale; score: ReturnBar[] })
>;

export type Track = keyof typeof pieces;
export const tracks = Object.keys(pieces) as Track[];

export function pieceFor<T extends Track>(track: T): (typeof pieces)[T] {
  if (!Object.hasOwn(pieces, track)) throw Error('Unknown piece');
  return pieces[track];
}

// Keep the head of the motif, vary an interior interval and the answer.
// Hold each choice through a whole phrase so the variation has a direction.
const cycleBars = 8;
const phraseBars = 4;
const repeatCycles = 4;
const visitStride = 11;
const cycleStride = 13;
const reorderedSteps = [2, 0, 1];
const pitchChanges = [0, 1, -1, 2, 0, -2];
const choicesPerPitch = 3;

export function motif(piece: WrittenPiece, seed: number, bar: number, visit: number): Figure {
  const cycle = Math.floor(bar / cycleBars);
  const n = (seed + visit * visitStride + cycle * cycleStride) >>> 0;
  const step = bar % phraseBars;
  const index = cycle % repeatCycles === 1 ? (reorderedSteps[step] ?? step) : step;
  const row = piece.motifs[index];
  const change = 1 + (n % Math.max(1, row.length - 2));
  const delta = pitchChanges[Math.floor(n / choicesPerPitch) % pitchChanges.length];
  return row.map(([at, pitch], i) => {
    const answer = bar % cycleBars >= phraseBars && step !== phraseBars - 1;
    const extra = answer && i > 0 && i < row.length - 1 ? (n % 2 ? -2 : 2) : 0;
    return [at, pitch + (i === change && i < row.length - 1 ? delta : 0) + extra];
  });
}
