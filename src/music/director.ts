import { pieceFor, type Track } from './pieces';
import * as score from './score';
import type { Mood, Cue, GameEvent, Note } from './score';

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
  return Object.hasOwn(score.cues, value);
}

const minPhraseBars = 4;
const maxTourBars = 64;
const minDuration = 1.25;
const maxDuration = 5;
const lookAhead = 0.13;
const minLead = 0.018;
const recoveryLead = 0.055;
const startLead = 0.065;
const cueGap = 0.42;
const cueLead = 0.015;
const cueCooldown = 0.72;
const runningState: AudioContextState = 'running';
const restMood: Mood = 'quiet';
const isAccent = { bar: false, reaction: true };

class Scheduler {
  private readonly clock: Clock;
  private readonly play: PlayNote;
  private readonly options: DirectorOptions;
  private readonly initialVisit: number;
  private readonly callbacks: Pick<DirectorOptions, 'onBar' | 'onLate' | 'onTransition'>;
  private track: Track;
  private trackStart = 0;
  private trackBars = 0;
  private want: Mood;
  private desired: number;
  private visit = 0;
  private current: Bar | undefined;
  private pending: Bar | undefined;
  private next: number | undefined;
  private running = false;
  private closed = false;
  private route = false;
  private routeStart = 0;
  private position = 0;
  private lastCue = -Infinity;
  private timing = defaults;
  private readonly fired = new Map<Cue, number>();
  private readonly visits = new Map<Mood, number>();

  constructor(clock: Clock, play: PlayNote, options: DirectorOptions) {
    const { mood = 'calm', seed = 1, initialVisit = 0 } = options;
    if (!Object.hasOwn(score.moods, mood) || !Number.isSafeInteger(seed))
      throw Error('Invalid score');
    this.clock = clock;
    this.play = play;
    this.options = options;
    this.initialVisit = initialVisit;
    const { onBar, onLate, onTransition } = options;
    this.callbacks = { onBar, onLate, onTransition };
    this.track = options.track ?? 'lantern';
    pieceFor(this.track);
    this.want = mood;
    this.desired = seed;
    this.setRotation(options.trackBars ?? 0);
    this.setTiming(options.timing);
  }

  setTrack(id: Track, n = this.desired) {
    pieceFor(id);
    this.setSeed(n);
    this.track = id;
  }

  setRotation(bars: number) {
    if (!Number.isSafeInteger(bars) || bars < 0 || (bars && bars < minPhraseBars))
      throw Error('Invalid rotation');
    this.trackBars = bars;
  }

  setTiming(changes: Partial<Timing> = {}) {
    const proposed = { ...this.timing, ...changes };
    if (
      !Number.isInteger(proposed.tourBars) ||
      proposed.tourBars < minPhraseBars ||
      proposed.tourBars > maxTourBars ||
      ![proposed.transitionSeconds, proposed.cueSeconds].every(
        (x) => Number.isFinite(x) && x >= minDuration && x <= maxDuration,
      )
    ) {
      throw Error('Invalid phrase, transition or cue duration');
    }
    this.timing = proposed;
  }

  private now() {
    if (this.pending && this.pending.start <= this.clock.currentTime) {
      this.current = this.pending;
      this.pending = undefined;
    }
    return this.current;
  }

  pump() {
    if (!this.running || this.clock.state !== runningState || this.next === undefined) return;
    const time = this.clock.currentTime;
    const live = this.now();
    if (this.pending || this.next > time + lookAhead) return;
    if (this.next < time + minLead) {
      const { onLate } = this.callbacks;
      onLate?.({ missed: Math.max(0, time - this.next) });
      this.next = time + recoveryLead;
    }
    this.advanceRoute(live);
    this.schedule(live, this.next);
  }

  private advanceRoute(live: Bar | undefined) {
    if (this.route) {
      if (this.position - this.routeStart >= this.timing.tourBars) {
        this.want = score.tour[(score.tour.indexOf(this.want) + 1) % score.tour.length];
      }
      return;
    }
    // A tour compares moods of one composition. Ordinary play can change
    // pieces while staying in the same mood, without rewinding the clock.
    if (
      this.want !== restMood &&
      live?.id === this.want &&
      live.track === this.track &&
      live.seed === this.desired &&
      this.trackBars &&
      this.position - this.trackStart >= this.trackBars
    ) {
      const nextPiece = this.options.nextTrack?.(this.track, this.desired);
      if (nextPiece) this.setTrack(nextPiece.track, nextPiece.seed);
      this.trackStart = this.position;
    }
  }

  private beginVisit(live: Bar | undefined, change: 'piece' | 'mood') {
    this.routeStart = this.position;
    // Coming out of Quiet gets a full rotation interval for audible music.
    // Its rests count toward the composition, so keep the variation history.
    if (change === 'piece' || live?.id === restMood) this.trackStart = this.position;
    if (change === 'piece') this.visits.clear();
    this.visit =
      !live && Number.isSafeInteger(this.initialVisit) && this.initialVisit > 0
        ? this.initialVisit
        : (this.visits.get(this.want) ?? 0);
    this.visits.set(this.want, this.visit + 1);
  }

  private schedule(live: Bar | undefined, startTime: number) {
    const newPiece = !live || live.seed !== this.desired || live.track !== this.track;
    const changed = newPiece || live?.id !== this.want;
    if (changed) this.beginVisit(live, newPiece ? 'piece' : 'mood');
    // Tour steps and manual changes share one phrase clock. The composer
    // handles repeating forms and their variations using this absolute bar.
    const bar = newPiece ? 0 : live.bar + 1;
    const notes = score.compose(this.want, this.desired, bar, this.visit, this.track);
    this.pending = {
      track: this.track,
      id: this.want,
      seed: this.desired,
      bar,
      visit: this.visit,
      start: startTime,
      position: this.position,
    };
    const { onTransition, onBar } = this.callbacks;
    const { play } = this;
    if (changed && live)
      onTransition?.({ ...live }, { ...this.pending }, this.timing.transitionSeconds);
    for (const note of notes) play(note, startTime, isAccent.bar);
    this.next = startTime + score.barTime;
    this.position++;
    onBar?.({ ...this.pending, notes });
  }

  start() {
    if (this.running || this.closed || this.clock.state !== runningState)
      throw Error('Start once after unlocking audio');
    this.running = true;
    this.next = this.clock.currentTime + startLead;
    this.pump();
  }

  setMood(id: Mood) {
    if (!Object.hasOwn(score.moods, id)) throw Error('Unknown mood');
    this.route = false;
    this.want = id;
  }

  setSeed(n: number) {
    if (!Number.isSafeInteger(n)) throw Error('Invalid theme number');
    this.desired = n;
  }

  setTour(enabled: boolean) {
    this.route = Boolean(enabled);
    this.routeStart = Math.max(0, this.position - 1);
    if (this.route && this.want === restMood) this.want = score.tour[0];
  }

  react(key: Cue) {
    if (!Object.hasOwn(score.cues, key)) throw Error('Unknown cue');
    const t = this.clock.currentTime,
      state = this.now() ?? this.pending;
    if (
      !this.running ||
      !state ||
      this.clock.state !== runningState ||
      t - this.lastCue < cueGap ||
      t < (this.fired.get(key) ?? -Infinity)
    )
      return false;
    const onset = Math.max(t + cueLead, state.start);
    const { play } = this;
    for (const note of score.accent(
      key,
      state.id,
      state.seed,
      state.bar,
      state.visit,
      this.timing.cueSeconds,
      state.track,
    )) {
      play(note, onset, isAccent.reaction);
    }
    this.fired.set(key, t + this.timing.cueSeconds * cueCooldown);
    this.lastCue = t;
    return true;
  }

  handle(event: GameEvent) {
    if (!Object.hasOwn(score.events, event)) throw Error('Unknown game event');
    const value = score.events[event];
    if (isCue(value)) return this.react(value);
    this.setMood(value);
    return true;
  }

  state(): DirectorState {
    const live = this.now();
    return {
      live: live && { ...live },
      pending: this.pending && { ...this.pending },
      target: this.want,
      seed: this.desired,
      track: this.track,
      trackStart: this.trackStart,
      trackBars: this.trackBars,
      tour: this.route,
      routeStart: this.routeStart,
      timing: { ...this.timing },
      next: this.next,
    };
  }

  dispose() {
    this.closed = true;
    this.running = false;
    this.pending = undefined;
    this.current = undefined;
  }
}

/** Use a running AudioContext as the clock. The host owns suspension and voice disposal. */
export function director(clock: Clock, play: PlayNote, options: DirectorOptions = {}) {
  const scheduler = new Scheduler(clock, play, options);
  return {
    start: scheduler.start.bind(scheduler),
    pump: scheduler.pump.bind(scheduler),
    setTrack: scheduler.setTrack.bind(scheduler),
    setRotation: scheduler.setRotation.bind(scheduler),
    setTiming: scheduler.setTiming.bind(scheduler),
    setMood: scheduler.setMood.bind(scheduler),
    setSeed: scheduler.setSeed.bind(scheduler),
    setTour: scheduler.setTour.bind(scheduler),
    react: scheduler.react.bind(scheduler),
    handle: scheduler.handle.bind(scheduler),
    state: scheduler.state.bind(scheduler),
    dispose: scheduler.dispose.bind(scheduler),
  };
}

export type Director = ReturnType<typeof director>;
