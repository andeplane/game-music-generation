import { director, type Director } from './director';
import { ensemble, loadBank, type Bank, type Ensemble } from './ensemble';
import { pieceFor, tracks, type Track } from './pieces';
import { drawTrack, rememberTrack } from './playlist';
import { cues, events, moods, type Cue, type GameEvent, type Mood } from './score';

export { cues, events, moods, type Cue, type GameEvent, type Mood } from './score';
export { pieces, tracks, type Track } from './pieces';

export interface GameMusicState {
  mood: Mood;
  track: Track;
}

export interface GameMusicOptions {
  /** Directory with index.json and the corresponding recordings. */
  baseUrl?: string;
  /** Master level, from zero to one. Defaults to 0.8. */
  volume?: number;
  /** Called on the first live bar and changes of mood or piece. */
  onChange?: (state: GameMusicState) => void;
}

type Level = number & { readonly __level: unique symbol };

function level(n: number): Level {
  if (!Number.isFinite(n) || n < 0 || n > 1) throw RangeError('Expected a level from 0 to 1');
  return n as Level;
}

function isCue(id: Mood | Cue): id is Cue {
  return Object.hasOwn(cues, id);
}

const maxVersion = 999999;
const defaultVolume = 0.8;
const defaultIntensity = 0.5;
const rotationBars = 32;
const pollMs = 25;
const startupTimeoutMs = 5000;
const runningState: AudioContextState = 'running';
const closedState: AudioContextState = 'closed';
const variant = () => 1 + Math.floor(Math.random() * maxVersion);

// A session owns its audio graph and invalidates pending starts on pause or disposal.
class GameSession {
  private volume: Level;
  private intensity = level(defaultIntensity);
  private mood: Mood = 'calm';
  private history: Track[] = [];
  private track: Track;
  private live: GameMusicState | undefined;

  private ctx: AudioContext | undefined;
  private loading: AbortController | undefined;
  private bank: Promise<Bank> | undefined;
  private band: Ensemble | undefined;
  private music: Director | undefined;
  private timer: ReturnType<typeof setInterval> | undefined;
  private starting: Promise<void> | undefined;
  private finishStart: (() => void) | undefined;
  private retryUnlock: (() => void) | undefined;
  private resumedAt = 0;
  private suspending: Promise<void> | undefined;
  private generation = 0;
  private disposed = false;
  private readonly options: GameMusicOptions;

  constructor(options: GameMusicOptions) {
    this.options = options;
    this.volume = level(options.volume ?? defaultVolume);
    this.track = drawTrack(tracks).id;
  }

  private tick() {
    if (!this.music || this.ctx?.state !== runningState || this.timer === undefined) return;
    this.music.pump();
    // Scheduling happens ahead of playback. Publish only once the audio clock
    // has crossed the bar boundary, including when resuming a pending change.
    const bar = this.music.state().live;
    if (!bar) return;
    if (this.ctx.currentTime > this.resumedAt) this.finishStart?.();
    if (this.live?.mood === bar.id && this.live.track === bar.track) return;
    if (this.live?.track !== bar.track)
      this.history = rememberTrack(tracks, this.history, bar.track);
    this.live = { mood: bar.id, track: bar.track };
    this.options.onChange?.({ ...this.live });
  }

  private stopTimer() {
    clearInterval(this.timer);
    this.timer = undefined;
  }

  private async release() {
    this.stopTimer();
    this.loading?.abort();
    this.loading = undefined;
    this.bank = undefined;
    this.music?.dispose();
    this.music = undefined;
    this.band?.dispose();
    this.band = undefined;
    this.live = undefined;
    const audio = this.ctx;
    this.ctx = undefined;
    this.suspending = undefined;
    if (audio && audio.state !== closedState) await audio.close();
  }

  private async activate(ticket: number) {
    const audio = (this.ctx ??= new AudioContext());
    // A later, permitted gesture can unlock a still-pending resume request.
    const unlock = () => {
      return new Promise<void>((resolve, reject) => {
        this.retryUnlock = () => {
          void audio.resume().then(resolve, reject);
        };
        this.retryUnlock();
      });
    };
    const unlocking = unlock();
    if (!this.bank) {
      const request = new AbortController();
      this.loading = request;
      this.bank = loadBank(audio, request.signal, this.options.baseUrl).catch((error) => {
        // A failed download during pause must be retryable on the next gesture.
        if (this.loading === request) this.bank = undefined;
        throw error;
      });
    }
    const [samples] = await Promise.all([this.bank, unlocking, this.suspending]);
    if (ticket !== this.generation) return;
    // Some browsers ignore resume() while suspend() is still pending.
    if (audio.state !== runningState) await unlock();
    if (ticket !== this.generation) return;
    if (audio.state !== runningState) throw Error('Audio is suspended. Start from a user gesture.');
    if (!this.music) this.beginPerformance(audio, samples);
    this.resumedAt = audio.currentTime;
    this.timer = setInterval(() => this.tick(), pollMs);
  }

  private beginPerformance(audio: AudioContext, samples: Bank) {
    this.band = ensemble(audio, audio.destination, samples);
    this.band.mix(this.intensity, null, this.volume);
    this.music = director(audio, this.band.play, {
      track: this.track,
      mood: this.mood,
      seed: variant(),
      trackBars: rotationBars,
      onTransition: this.band.transition,
      nextTrack: () => {
        this.track = drawTrack(tracks, this.history).id;
        return { track: this.track, seed: variant() };
      },
    });
    this.music.start();
  }

  private cancelStart() {
    this.generation++;
    this.finishStart?.();
    this.finishStart = undefined;
    this.retryUnlock = undefined;
    this.starting = undefined;
  }

  start(): Promise<void> {
    if (this.disposed) return Promise.reject(Error('Music has been disposed'));
    if (this.starting) {
      if (this.ctx?.state !== runningState) this.retryUnlock?.();
      return this.starting;
    }
    if (this.timer !== undefined && this.ctx?.state === runningState) return Promise.resolve();
    this.stopTimer();
    const ticket = ++this.generation;
    let deadline: ReturnType<typeof setTimeout>;
    // Count the first live bar (or resumed clock) as success. A successful
    // resume() alone does not guarantee that the device is rendering audio.
    this.starting = new Promise<void>((resolve, reject) => {
      this.finishStart = resolve;
      deadline = setTimeout(() => reject(Error('Audio startup timed out')), startupTimeoutMs);
      this.activate(ticket).catch(reject);
    })
      .catch((error) => {
        if (ticket !== this.generation) return;
        this.cancelStart();
        // Release synchronously detaches the graph. Never block a retry on
        // close() from a stalled audio device.
        void this.release().catch(() => {});
        throw error;
      })
      .finally(() => {
        clearTimeout(deadline);
        if (ticket === this.generation) this.cancelStart();
      });
    return this.starting;
  }

  pause(): Promise<void> {
    // A pending download may finish while paused. Keep its samples for resume
    // and invalidate the old start request so it cannot start the director.
    this.cancelStart();
    this.stopTimer();
    if (!this.ctx || this.ctx.state === closedState) return Promise.resolve();
    const audio = this.ctx;
    this.suspending = audio.suspend().catch(async (error) => {
      if (audio !== this.ctx) return;
      await this.release();
      throw error;
    });
    return this.suspending;
  }

  setMood(id: Mood) {
    if (!Object.hasOwn(moods, id)) throw Error('Unknown mood');
    this.mood = id;
    this.music?.setMood(id);
  }

  setTrack(id: Track) {
    pieceFor(id);
    if (this.track === id) return;
    this.track = id;
    this.music?.setTrack(this.track, variant());
  }

  /** One-shot accents are dropped when paused, loading or on cooldown. */
  react(key: Cue): boolean {
    if (!Object.hasOwn(cues, key)) throw Error('Unknown cue');
    return this.timer !== undefined && !!this.music?.react(key);
  }

  handle(event: GameEvent): boolean {
    if (!Object.hasOwn(events, event)) throw Error('Unknown game event');
    const value = events[event];
    if (isCue(value)) return this.react(value);
    this.setMood(value);
    return true;
  }

  setVolume(n: number) {
    this.volume = level(n);
    this.band?.mix(this.intensity, null, this.volume);
  }

  setIntensity(n: number) {
    this.intensity = level(n);
    this.band?.mix(this.intensity, null, this.volume);
  }

  dispose(): Promise<void> {
    this.disposed = true;
    this.cancelStart();
    return this.release();
  }
}

/** Create one score per game. Call start from a user gesture to unlock Web Audio. */
export function createGameMusic(options: GameMusicOptions = {}) {
  const session = new GameSession(options);
  return {
    start: session.start.bind(session),
    setMood: session.setMood.bind(session),
    handle: session.handle.bind(session),
    react: session.react.bind(session),
    setVolume: session.setVolume.bind(session),
    setIntensity: session.setIntensity.bind(session),
    setTrack: session.setTrack.bind(session),
    pause: session.pause.bind(session),
    dispose: session.dispose.bind(session),
  };
}

export type GameMusic = ReturnType<typeof createGameMusic>;
