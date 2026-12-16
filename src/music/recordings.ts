import type { Voice } from './score';

export type Role = Voice | 'short' | 'wood';
export interface Sample {
  /** Fractional MIDI pitch of this recording before transposition. */
  root: number;
  buffer: AudioBuffer;
}
export type Bank = Record<Role, Sample[]>;

type Patch = [level: number, pan: number, attack: number, release: number, cutoff: number];

export const patches: Record<Role, Patch> = {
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

function isPitch(value: object): value is Pitch {
  return (
    'voice' in value &&
    typeof value.voice === 'string' &&
    Object.hasOwn(patches, value.voice) &&
    'root' in value &&
    typeof value.root === 'number' &&
    Number.isFinite(value.root)
  );
}

function isRecording(value: unknown): value is Recording {
  return (
    typeof value === 'object' &&
    value !== null &&
    isPitch(value) &&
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

const concurrentDecodes = 4;

function sampleLoader(ctx: BaseAudioContext, bank: Bank, signal?: AbortSignal) {
  return async function add<T extends Pitch>(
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
    await Promise.all(Array.from({ length: concurrentDecodes }, decode));
    for (const [role, notes] of Object.entries(bank)) {
      if (!notes.length) throw Error('Missing instrument ' + role);
    }
  };
}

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
  const add = sampleLoader(ctx, bank, signal);
  if (baseUrl === undefined && typeof __TIDES_PACK__ !== 'undefined') {
    await loadPack(add, signal);
  } else {
    await loadRecordings(add, signal, baseUrl);
  }
  return bank;
}

type AddSamples = ReturnType<typeof sampleLoader>;

async function loadPack(add: AddSamples, signal?: AbortSignal) {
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
}

async function loadRecordings(add: AddSamples, signal?: AbortSignal, baseUrl?: string) {
  const prefix = (baseUrl ?? './recordings/').replace(/\/?$/, '/');
  async function local(file: string) {
    const response = await fetch(prefix + file, { signal });
    if (!response.ok) throw Error('Missing recording ' + file);
    return response;
  }
  const samples = recordings(await (await local('index.json')).json());
  await add(samples, async ({ file }) => (await local(file)).arrayBuffer());
}
