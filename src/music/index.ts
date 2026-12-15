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

function level(n: number) {
  if (!Number.isFinite(n) || n < 0 || n > 1) throw RangeError('Expected a level from 0 to 1');
  return n;
}

function isCue(id: Mood | Cue): id is Cue {
  return Object.hasOwn(cues, id);
}

const variant = () => 1 + Math.floor(Math.random() * 999999);

/** Create one score per game. Call start from a user gesture to unlock Web Audio. */
export function createGameMusic(options: GameMusicOptions = {}) {
  let volume = level(options.volume ?? 0.8),
    intensity = 0.5;
  let mood: Mood = 'calm';
  let history: Track[] = [];
  let track = drawTrack(tracks).id;
  let live: GameMusicState | undefined;

  let ctx: AudioContext | undefined;
  let loading: AbortController | undefined;
  let bank: Promise<Bank> | undefined;
  let band: Ensemble | undefined;
  let music: Director | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  let starting: Promise<void> | undefined;
  let finishStart: (() => void) | undefined;
  let retryUnlock: (() => void) | undefined;
  let resumedAt = 0;
  let suspending: Promise<void> | undefined;
  let generation = 0,
    disposed = false;

  function tick() {
    if (!music || ctx?.state !== 'running' || timer === undefined) return;
    music.pump();
    // Scheduling happens ahead of playback. Publish only once the audio clock
    // has crossed the bar boundary, including when resuming a pending change.
    const bar = music.state().live;
    if (!bar) return;
    if (ctx.currentTime > resumedAt) finishStart?.();
    if (live?.mood === bar.id && live.track === bar.track) return;
    if (live?.track !== bar.track) history = rememberTrack(tracks, history, bar.track);
    live = { mood: bar.id, track: bar.track };
    options.onChange?.({ ...live });
  }

  function stopTimer() {
    clearInterval(timer);
    timer = undefined;
  }

  async function release() {
    stopTimer();
    loading?.abort();
    loading = undefined;
    bank = undefined;
    music?.dispose();
    music = undefined;
    band?.dispose();
    band = undefined;
    live = undefined;
    const audio = ctx;
    ctx = undefined;
    suspending = undefined;
    if (audio && audio.state !== 'closed') await audio.close();
  }

  async function activate(ticket: number) {
    const audio = (ctx ??= new AudioContext());
    // A later, permitted gesture can unlock a still-pending resume request.
    function unlock() {
      return new Promise<void>((resolve, reject) => {
        retryUnlock = () => {
          void audio.resume().then(resolve, reject);
        };
        retryUnlock();
      });
    }
    const unlocking = unlock();
    if (!bank) {
      const request = new AbortController();
      loading = request;
      bank = loadBank(audio, request.signal, options.baseUrl).catch((error) => {
        // A failed download during pause must be retryable on the next gesture.
        if (loading === request) bank = undefined;
        throw error;
      });
    }
    const [samples] = await Promise.all([bank, unlocking, suspending]);
    if (ticket !== generation) return;
    // Some browsers ignore resume() while suspend() is still pending.
    if (audio.state !== 'running') await unlock();
    if (ticket !== generation) return;
    if (audio.state !== 'running') throw Error('Audio is suspended. Start from a user gesture.');
    if (!music) {
      band = ensemble(audio, audio.destination, samples);
      band.mix(intensity, null, volume);
      music = director(audio, band.play, {
        track,
        mood,
        seed: variant(),
        trackBars: 32,
        onTransition: band.transition,
        nextTrack() {
          track = drawTrack(tracks, history).id;
          return { track, seed: variant() };
        },
      });
      music.start();
    }
    resumedAt = audio.currentTime;
    timer = setInterval(tick, 25);
  }

  function cancelStart() {
    generation++;
    finishStart?.();
    finishStart = undefined;
    retryUnlock = undefined;
    starting = undefined;
  }

  function start(): Promise<void> {
    if (disposed) return Promise.reject(Error('Music has been disposed'));
    if (starting) {
      if (ctx?.state !== 'running') retryUnlock?.();
      return starting;
    }
    if (timer !== undefined && ctx?.state === 'running') return Promise.resolve();
    stopTimer();
    const ticket = ++generation;
    let deadline: ReturnType<typeof setTimeout>;
    // Count the first live bar (or resumed clock) as success. A successful
    // resume() alone does not guarantee that the device is rendering audio.
    starting = new Promise<void>((resolve, reject) => {
      finishStart = resolve;
      deadline = setTimeout(() => reject(Error('Audio startup timed out')), 5000);
      activate(ticket).catch(reject);
    })
      .catch((error) => {
        if (ticket !== generation) return;
        cancelStart();
        // Release synchronously detaches the graph. Never block a retry on
        // close() from a stalled audio device.
        void release().catch(() => {});
        throw error;
      })
      .finally(() => {
        clearTimeout(deadline);
        if (ticket === generation) cancelStart();
      });
    return starting;
  }

  function pause(): Promise<void> {
    // A pending download may finish while paused. Keep its samples for resume
    // and invalidate the old start request so it cannot start the director.
    cancelStart();
    stopTimer();
    if (!ctx || ctx.state === 'closed') return Promise.resolve();
    const audio = ctx;
    suspending = audio.suspend().catch(async (error) => {
      if (audio !== ctx) return;
      await release();
      throw error;
    });
    return suspending;
  }

  function setMood(id: Mood) {
    if (!Object.hasOwn(moods, id)) throw Error('Unknown mood');
    mood = id;
    music?.setMood(id);
  }

  function setTrack(id: Track) {
    pieceFor(id);
    if (track === id) return;
    track = id;
    music?.setTrack(track, variant());
  }

  /** One-shot accents are dropped when paused, loading or on cooldown. */
  function react(key: Cue): boolean {
    if (!Object.hasOwn(cues, key)) throw Error('Unknown cue');
    return timer !== undefined && !!music?.react(key);
  }

  function handle(event: GameEvent): boolean {
    if (!Object.hasOwn(events, event)) throw Error('Unknown game event');
    const value = events[event];
    if (isCue(value)) return react(value);
    setMood(value);
    return true;
  }

  function setVolume(n: number) {
    volume = level(n);
    band?.mix(intensity, null, volume);
  }

  function setIntensity(n: number) {
    intensity = level(n);
    band?.mix(intensity, null, volume);
  }

  function dispose(): Promise<void> {
    disposed = true;
    cancelStart();
    return release();
  }

  return { start, setMood, handle, react, setVolume, setIntensity, setTrack, pause, dispose };
}

export type GameMusic = ReturnType<typeof createGameMusic>;
