const minTracksToVaryOpener = 3;
const isId = (value: unknown): value is string => typeof value === 'string';

// History contains the current cycle in play order. Keep a completed cycle
// until the next draw so even a page reload can avoid repeating its ending.
function cycle<T extends string>(ids: readonly T[], history: unknown) {
  if (!Array.isArray(ids) || !ids.length || ids.some((id) => !isId(id) || !id))
    throw Error('Expected a nonempty list of track IDs');
  const tracks = new Set<T>(ids);
  const heard = new Set<T>();
  const known: ReadonlySet<string> = tracks;
  const isTrack = (id: unknown): id is T => isId(id) && known.has(id);
  if (Array.isArray(history)) {
    for (const id of history) {
      if (!isTrack(id)) continue;
      heard.delete(id);
      heard.add(id);
    }
  }
  return { tracks, heard };
}

export function drawTrack<T extends string>(
  ids: readonly T[],
  history: unknown = [],
  random = Math.random,
): { id: T; history: T[] } {
  const { tracks, heard } = cycle(ids, history);
  let choices = [...tracks].filter((id) => !heard.has(id));
  if (!choices.length) {
    const last = [...heard].at(-1),
      first = heard.values().next().value;
    // With at least three tracks, also vary the opener between cycles.
    choices = [...tracks].filter(
      (id) =>
        (tracks.size === 1 || id !== last) && (tracks.size < minTracksToVaryOpener || id !== first),
    );
    heard.clear();
  }
  const r = random();
  if (!(r >= 0 && r < 1)) throw Error('Expected a random number in [0, 1)');
  const id = choices[Math.floor(r * choices.length)];
  return { id, history: [...heard, id] };
}

// A manual replay moves that title to the end without refilling a partial bag.
export function rememberTrack<T extends string>(ids: readonly T[], history: unknown, id: T): T[] {
  const { tracks, heard } = cycle(ids, history);
  if (!tracks.has(id)) throw Error('Unknown track');
  if (heard.size === tracks.size) heard.clear();
  heard.delete(id);
  return [...heard, id];
}
