import { pieceFor, type Track } from './pieces';
import {
  moods,
  cues,
  events,
  tour,
  compose,
  barTime,
  accent,
  type Mood,
  type Cue,
  type GameEvent,
  type Note,
} from './score';

export type Clock = Pick<BaseAudioContext, 'currentTime' | 'state'>;
export type PlayNote = (note: Note, originSeconds: number, isAccent: boolean) => void;

export interface Timing {
  tourBars: number;
  transitionSeconds: number;
  cueSeconds: number;
}

export const defaults: Timing = { tourBars: 8, transitionSeconds: 2.5, cueSeconds: 2.5 };

export interface Bar {
  track: Track;
  id: Mood;
  seed: number;
  /** Zero-based bar in the current piece and seed, continuous across moods. */
  bar: number;
  /** Zero-based visit to this mood within the same piece and seed. */
  visit: number;
  /** Time on the audio clock, in seconds. */
  start: number;
  /** Zero-based index since the director started. */
  position: number;
}

export interface DirectorOptions {
  mood?: Mood;
  seed?: number;
  track?: Track;
  /** Bars between pieces. Zero disables automatic rotation. */
  trackBars?: number;
  timing?: Partial<Timing>;
  initialVisit?: number;
  onBar?: (bar: Bar & { notes: Note[] }) => void;
  onLate?: (event: { missed: number }) => void;
  onTransition?: (from: Bar, to: Bar, seconds: number) => void;
  nextTrack?: (current: Track, seed: number) => { track: Track; seed?: number } | undefined | null;
}

export interface DirectorState {
  live: Bar | undefined;
  pending: Bar | undefined;
  target: Mood;
  seed: number;
  track: Track;
  trackStart: number;
  trackBars: number;
  tour: boolean;
  routeStart: number;
  timing: Timing;
  next: number | undefined;
}

function isCue(value: Cue | Mood): value is Cue {
  return Object.hasOwn(cues, value);
}

/** Use a running AudioContext as the clock. The host owns suspension and voice disposal. */
export function director(clock: Clock, play: PlayNote, options: DirectorOptions = {}) {
  const { mood = 'calm', seed = 1, initialVisit = 0, onBar, onLate, onTransition } = options;
  if (!Object.hasOwn(moods, mood) || !Number.isSafeInteger(seed)) throw Error('Invalid score');

  let track: Track = options.track ?? 'lantern';
  pieceFor(track);
  let trackStart = 0,
    trackBars = 0;
  let want: Mood = mood;
  let desired = seed,
    visit = 0;
  let current: Bar | undefined, pending: Bar | undefined;
  let next: number | undefined;
  let running = false,
    closed = false;
  let route = false,
    routeStart = 0,
    position = 0,
    lastCue = -Infinity;
  let timing = defaults;
  const fired = new Map<Cue, number>();
  const visits = new Map<Mood, number>();

  function setTrack(id: Track, n = desired) {
    pieceFor(id);
    setSeed(n);
    track = id;
  }

  function setRotation(bars: number) {
    if (!Number.isSafeInteger(bars) || bars < 0 || (bars && bars < 4)) throw Error('Invalid rotation');
    trackBars = bars;
  }

  function setTiming(changes: Partial<Timing> = {}) {
    const proposed = { ...timing, ...changes };
    if (
      !Number.isInteger(proposed.tourBars) ||
      proposed.tourBars < 4 ||
      proposed.tourBars > 64 ||
      ![proposed.transitionSeconds, proposed.cueSeconds].every(
        (x) => Number.isFinite(x) && x >= 1.25 && x <= 5,
      )
    ) {
      throw Error('Invalid phrase, transition or cue duration');
    }
    timing = proposed;
  }

  setRotation(options.trackBars ?? 0);
  setTiming(options.timing);

  function now() {
    if (pending && pending.start <= clock.currentTime) {
      current = pending;
      pending = undefined;
    }
    return current;
  }

  function pump() {
    if (!running || clock.state !== 'running' || next === undefined) return;
    const time = clock.currentTime;
    const live = now();
    if (pending || next > time + 0.13) return;
    if (next < time + 0.018) {
      onLate?.({ missed: Math.max(0, time - next) });
      next = time + 0.055;
    }
    if (route && position - routeStart >= timing.tourBars) {
      want = tour[(tour.indexOf(want) + 1) % tour.length];
    }
    // A tour compares moods of one composition. Ordinary play can change
    // pieces while staying in the same mood, without rewinding the clock.
    if (
      !route &&
      want !== 'quiet' &&
      live?.id === want &&
      live.track === track &&
      live.seed === desired &&
      trackBars &&
      position - trackStart >= trackBars
    ) {
      const nextPiece = options.nextTrack?.(track, desired);
      if (nextPiece) setTrack(nextPiece.track, nextPiece.seed);
      trackStart = position;
    }
    const newPiece = !live || live.seed !== desired || live.track !== track;
    const changed = newPiece || live?.id !== want;
    if (changed) {
      routeStart = position;
      // Coming out of Quiet gets a full rotation interval for audible music.
      // Its rests count toward the composition, so keep the variation history.
      if (newPiece || live?.id === 'quiet') trackStart = position;
      if (newPiece) visits.clear();
      visit =
        !live && Number.isSafeInteger(initialVisit) && initialVisit > 0
          ? initialVisit
          : (visits.get(want) ?? 0);
      visits.set(want, visit + 1);
    }
    // Tour steps and manual changes share one phrase clock. The composer
    // handles repeating forms and their variations using this absolute bar.
    const bar = newPiece ? 0 : live.bar + 1;
    const notes = compose(want, desired, bar, visit, track);
    pending = { track, id: want, seed: desired, bar, visit, start: next, position };
    if (changed && live) onTransition?.({ ...live }, { ...pending }, timing.transitionSeconds);
    for (const note of notes) play(note, next, false);
    next += barTime;
    position++;
    onBar?.({ ...pending, notes });
  }

  function start() {
    if (running || closed || clock.state !== 'running') throw Error('Start once after unlocking audio');
    running = true;
    next = clock.currentTime + 0.065;
    pump();
  }

  function setMood(id: Mood) {
    if (!Object.hasOwn(moods, id)) throw Error('Unknown mood');
    route = false;
    want = id;
  }

  function setSeed(n: number) {
    if (!Number.isSafeInteger(n)) throw Error('Invalid theme number');
    desired = n;
  }

  function setTour(enabled: boolean) {
    route = Boolean(enabled);
    routeStart = Math.max(0, position - 1);
    if (route && want === 'quiet') want = tour[0];
  }

  function react(key: Cue) {
    if (!Object.hasOwn(cues, key)) throw Error('Unknown cue');
    const t = clock.currentTime,
      state = now() ?? pending;
    if (
      !running ||
      !state ||
      clock.state !== 'running' ||
      t - lastCue < 0.42 ||
      t < (fired.get(key) ?? -Infinity)
    )
      return false;
    const onset = Math.max(t + 0.015, state.start);
    for (const note of accent(
      key,
      state.id,
      state.seed,
      state.bar,
      state.visit,
      timing.cueSeconds,
      state.track,
    )) {
      play(note, onset, true);
    }
    fired.set(key, t + timing.cueSeconds * 0.72);
    lastCue = t;
    return true;
  }

  function handle(event: GameEvent) {
    if (!Object.hasOwn(events, event)) throw Error('Unknown game event');
    const value = events[event];
    if (isCue(value)) return react(value);
    setMood(value);
    return true;
  }

  function state(): DirectorState {
    const live = now();
    return {
      live: live && { ...live },
      pending: pending && { ...pending },
      target: want,
      seed: desired,
      track,
      trackStart,
      trackBars,
      tour: route,
      routeStart,
      timing: { ...timing },
      next,
    };
  }

  function dispose() {
    closed = true;
    running = false;
    pending = undefined;
    current = undefined;
  }

  return {
    start,
    pump,
    setTrack,
    setRotation,
    setTiming,
    setMood,
    setSeed,
    setTour,
    react,
    handle,
    state,
    dispose,
  };
}

export type Director = ReturnType<typeof director>;
