import type { Scale, Voice } from './score';

interface PieceInfo {
  name: string;
  description: string;
}

type Figure = [entry: number, degree: number][];

// Lantern Bay generates its phrases from the seed. Each other piece carries
// four written motifs and two harmonic paths, then varies them as it plays.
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
    low: 39,
    scale: 'minor',
    harmony: ['05532040', '00325540'],
    motifs: [
      [
        [0, 4],
        [3.8, 5],
        [4.65, 4],
      ],
      [
        [0, 2],
        [2, 1],
        [3, 0],
      ],
      [
        [0, 0],
        [1.5, 2],
        [3, 4],
        [5, 3],
      ],
      [
        [0, 2],
        [3, 0],
      ],
    ],
    accompaniment: 'piano',
    figures: [
      [0.4, 4],
      [1.85, 7],
      [4.6, 9],
    ],
    bed: [2, 4],
    bass: [0],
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
} satisfies Record<string, PieceInfo | WrittenPiece>;

export type Track = keyof typeof pieces;
export const tracks = Object.keys(pieces) as Track[];

export function pieceFor<T extends Track>(track: T): (typeof pieces)[T] {
  if (!Object.hasOwn(pieces, track)) throw Error('Unknown piece');
  return pieces[track];
}

// Keep the head of the motif, vary an interior interval and the answer.
// Hold each choice through a whole phrase so the variation has a direction.
export function motif(piece: WrittenPiece, seed: number, bar: number, visit: number): Figure {
  const cycle = Math.floor(bar / 8);
  const n = (seed + visit * 11 + cycle * 13) >>> 0;
  const step = bar % 4;
  const index = cycle % 4 === 1 && step < 3 ? [2, 0, 1][step] : step;
  const row = piece.motifs[index];
  const change = 1 + (n % Math.max(1, row.length - 2));
  const delta = [0, 1, -1, 2, 0, -2][Math.floor(n / 3) % 6];
  return row.map(([at, pitch], i) => {
    const answer = bar % 8 >= 4 && step !== 3;
    const extra = answer && i > 0 && i < row.length - 1 ? (n % 2 ? -2 : 2) : 0;
    return [at, pitch + (i === change && i < row.length - 1 ? delta : 0) + extra];
  });
}
