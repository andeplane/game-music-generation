import './style.css';
import { pieces, tracks, type Track } from '../music/pieces';
import { drawTrack, rememberTrack } from '../music/playlist';
import * as score from '../music/score';
import type { Cue, GameEvent, Mood, Voice } from '../music/score';
import { ensemble, loadBank, type Ensemble } from '../music/ensemble';
import {
  director,
  type Bar,
  type Director,
  type DirectorState,
  type Timing,
} from '../music/director';
import { encodeMidi } from '../music/midi';
import { sea } from './sea';

function element<T extends HTMLElement>(id: string, type: new () => T): T {
  const node = document.getElementById(id);
  if (!(node instanceof type)) throw new Error('Missing or invalid player element #' + id);
  return node;
}

const button = (id: string) => element(id, HTMLButtonElement);
const select = (id: string) => element(id, HTMLSelectElement);
const view = {
  seed: element('seed', HTMLInputElement),
  piece: select('piece'),
  rotate: select('rotate'),
  volume: element('volume', HTMLInputElement),
  energy: element('energy', HTMLInputElement),
  play: button('play'),
  stop: button('stop'),
  export: button('export'),
  fresh: button('fresh'),
  skip: button('skip'),
  pin: button('pin'),
  tour: button('tour'),
  quiet: button('quiet'),
  sound: element('sound', HTMLLabelElement),
  canvas: element('sea', HTMLCanvasElement),
  title: element('title', HTMLHeadingElement),
  badge: element('badge', HTMLDivElement),
  status: element('status', HTMLDivElement),
  now: element('now', HTMLParagraphElement),
  progress: element('elapsed', HTMLElement),
  toast: element('toast', HTMLDivElement),
};

const shapes = {
  skip: 'M5 5L15 12 5 19ZM19 5V19',
  pin: 'M7 3H17L16 10 20 14H4L8 10ZM12 14V22',
  play: 'M6 4L20 12 6 20Z',
  pause: 'M7 5V19M17 5V19',
  stop: 'M5 5H19V19H5Z',
  fresh: 'M4 6H7C11 6 13 18 17 18H21M18 15L21 18 18 21M4 18H7L10 14M14 9L17 6H21M18 3L21 6 18 9',
  export: 'M12 3V15M7 10L12 15 17 10M4 15V20H20V15',
  tour: 'M3 8H21L17 4M21 16H3L7 20',
  quiet: 'M4 10V14M9 7V17M14 10V14M19 11V13',
  sound: 'M3 10H7L12 5V19L7 14H3ZM16 8Q20 12 16 16M19 5Q25 12 19 19',
  discovery: 'M12 2L15 9 22 12 15 15 12 22 9 15 2 12 9 9Z',
  secret: 'M4 12Q12 0 20 12Q12 24 4 12ZM10 12A2 2 0 1 1 14 12A2 2 0 1 1 10 12',
  reward: 'M3 9L7 4H17L21 9 12 20ZM3 9H21M9 9L12 20 15 9 12 4 9 9',
  warning: 'M12 3L22 20H2ZM12 9V13M12 16V16.5',
  surprise: 'M14 2L4 14H11L10 22 20 9H13Z',
  escape: 'M3 12H20M14 6L20 12 14 18M3 7H8M3 17H8',
  loss: 'M3 5L10 12 14 8 21 18M14 18H21V11',
  success: 'M4 12L10 18 20 6',
};
const strokeWidth = { pause: 4, default: 1.8 };
const maxVersion = 999999;
const fullPercent = 100;
const noticeMs = 1450;
const startupTimeoutMs = 5000;
const refreshMs = 40;
const reactionMs = 460;
const exportBars = 32;
const downloadLifetimeMs = 10000;
const restMood: Mood = 'quiet';
const runningState: AudioContextState = 'running';

const icon = (id: keyof typeof shapes) =>
  '<svg viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" stroke-width="' +
  (id === 'pause' ? strokeWidth.pause : strokeWidth.default) +
  '" stroke-linecap="round" stroke-linejoin="round" fill="' +
  (['play', 'stop'].includes(id) ? 'currentColor' : 'none') +
  '"><path d="' +
  shapes[id] +
  '"/></svg>';

for (const id of ['fresh', 'export', 'stop', 'tour', 'quiet', 'sound', 'skip', 'pin'] as const) {
  view[id].insertAdjacentHTML('afterbegin', icon(id));
}

let ctx: AudioContext | undefined;
let band: Ensemble | undefined;
let music: Director | undefined;
let loading: AbortController | undefined;
let unlocking: Promise<boolean> | undefined;
let ticket = 0;
let timer: number | undefined;
let message: number | undefined;
let touring = false;
let solo: Voice | null = null;
let previous: Mood = 'calm';
let lastArt: Mood | undefined;

function readPref(key: string): unknown {
  try {
    const value = localStorage.getItem('tides-library-' + key);
    return value === null ? null : JSON.parse(value);
  } catch {
    return null;
  }
}

function savePref(key: string, value: unknown) {
  try {
    localStorage.setItem('tides-library-' + key, JSON.stringify(value));
  } catch {
    // Keep playing with in-memory settings if browser storage is unavailable.
  }
}

const isTrack = (id: unknown): id is Track => typeof id === 'string' && Object.hasOwn(pieces, id);
const isMood = (id: unknown): id is Mood =>
  typeof id === 'string' && Object.hasOwn(score.moods, id);
const isCue = (id: unknown): id is Cue => typeof id === 'string' && Object.hasOwn(score.cues, id);
const validVersion = (n: unknown): n is number =>
  typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= maxVersion;
const variant = () => 1 + (crypto.getRandomValues(new Uint32Array(1))[0] % maxVersion);

function savedVisit(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

function readPin() {
  const saved = readPref('pin');
  if (
    !saved ||
    typeof saved !== 'object' ||
    !('track' in saved) ||
    !isTrack(saved.track) ||
    !('seed' in saved) ||
    !validVersion(saved.seed)
  )
    return;
  const mood: Mood = 'mood' in saved && isMood(saved.mood) ? saved.mood : 'calm';
  const visit = 'visit' in saved ? savedVisit(saved.visit) : 0;
  return { track: saved.track, seed: saved.seed, mood, visit };
}

// Draw from a shuffle cycle independent of the musical seed. Only audible
// pieces count as heard, so canceled loads never consume a library choice.
// Audition a linked variation without displacing a pinned favorite.
const query = new URLSearchParams(location.search);
const sharedTrack = query.get('piece');
const sharedSeed = query.get('seed') ?? '';
const linkedVersion =
  isTrack(sharedTrack) && /^\d{1,6}$/.test(sharedSeed)
    ? { track: sharedTrack, seed: Number(sharedSeed) }
    : undefined;
const favorite = linkedVersion ? undefined : readPin();
const savedHistory = readPref('history');
let history: Track[] = Array.isArray(savedHistory) ? savedHistory.filter(isTrack) : [];
let pinned = !!favorite;
let track = linkedVersion?.track ?? favorite?.track ?? drawTrack(tracks, history).id;
let seed = linkedVersion?.seed ?? favorite?.seed ?? variant();
let target: Mood = favorite?.mood ?? 'calm';
let replayVisit = favorite?.visit ?? 0;
let heard = false;
let lastCommit: number | undefined;

function available(control: HTMLSelectElement, value: unknown): value is string {
  return [...control.options].some((option) => option.value === value);
}

for (const id of tracks) view.piece.add(new Option(pieces[id].name, id));
const savedRate = readPref('rate');
if (available(view.rotate, savedRate)) view.rotate.value = savedRate;

function reflectPiece() {
  view.piece.value = track;
  view.seed.value = String(seed);
}
reflectPiece();

let protectFavorite = !!linkedVersion;
function keep(mood = target) {
  if (protectFavorite) return;
  savePref('pin', pinned ? { track, seed, mood, visit: replayVisit } : null);
}

function nextChoice() {
  // Include the displayed choice before first play and during pending jumps.
  const used = history.at(-1) === track ? history : rememberTrack(tracks, history, track);
  return { track: drawTrack(tracks, used).id, seed: variant() };
}

function requestPiece(id: Track, version: number) {
  if (!isTrack(id)) throw new Error('Unknown piece');
  if (!validVersion(version)) throw new Error('Invalid version');
  track = id;
  seed = version;
  heard = false;
  replayVisit = 0;
  reflectPiece();
  keep();
  music?.setTrack(id, version);
  draw();
}

let scheduledMood: Mood | undefined;
function saveBar(bar: Bar) {
  // A new mood can start anywhere within the piece.
  if (bar.bar !== 0 && scheduledMood === bar.id) return;
  scheduledMood = bar.id;
  if (track !== bar.track || seed !== bar.seed) {
    track = bar.track;
    seed = bar.seed;
    reflectPiece();
  }
  replayVisit = bar.visit;
  keep(bar.id);
}

function rememberLive(live?: Bar) {
  if (!live || live.position === lastCommit) return;
  lastCommit = live.position;
  if (live.id === restMood) return;
  if (live.track === track && live.seed === seed) heard = true;
  if (history.at(-1) !== live.track) {
    history = rememberTrack(tracks, history, live.track);
    savePref('history', history);
  }
}

const rotation = () => (pinned ? 0 : Number(view.rotate.value));

view.rotate.onchange = () => {
  savePref('rate', view.rotate.value);
  music?.setRotation(rotation());
};
view.piece.onchange = () => {
  if (!isTrack(view.piece.value)) return;
  requestPiece(view.piece.value, seed);
  void start();
};
view.skip.onclick = () => {
  const pick = nextChoice();
  requestPiece(pick.track, pick.seed);
  void start();
};
view.pin.onclick = () => {
  protectFavorite = false;
  pinned = !pinned;
  music?.setRotation(rotation());
  keep();
  draw();
  notice(pinned ? 'Pinned · ' + pieces[track].name : 'Shuffle on');
};

function addButton(group: 'moods' | 'reactions' | 'parts', html: string, action: () => void) {
  const node = document.createElement('button');
  node.innerHTML = html;
  node.onclick = action;
  element(group, HTMLDivElement).append(node);
  return node;
}

const moodButtons = new Map<Mood, HTMLButtonElement>([['quiet', view.quiet]]);
const voiceButtons = new Map<Voice, HTMLButtonElement>();
const cueButtons = new Map<Cue, HTMLButtonElement>();
for (const [id, mood] of Object.entries(score.moods)) {
  if (!isMood(id) || id === restMood) continue;
  const node = addButton(
    'moods',
    '<b><i></i>' + mood.name + '</b><small>' + mood.hint + '</small>',
    () => choose(id),
  );
  node.style.setProperty('--tint', mood.color);
  node.dataset.mood = id;
  moodButtons.set(id, node);
}
for (const [id, label] of Object.entries(score.cues)) {
  if (!isCue(id)) continue;
  const node = addButton('reactions', icon(id) + label, () => react(id));
  node.dataset.cue = id;
  cueButtons.set(id, node);
}
for (const role of score.voices) {
  const node = addButton('parts', role[0].toUpperCase() + role.slice(1), () => {
    solo = solo === role ? null : role;
    updateMix();
    draw();
  });
  voiceButtons.set(role, node);
}

const timingControls = {
  tourBars: select('length'),
  transitionSeconds: select('blend'),
  cueSeconds: select('cue'),
};
function timing(): Timing {
  return {
    tourBars: Number(timingControls.tourBars.value),
    transitionSeconds: Number(timingControls.transitionSeconds.value),
    cueSeconds: Number(timingControls.cueSeconds.value),
  };
}
for (const control of Object.values(timingControls)) {
  const key = 'tides-timing-' + control.id;
  control.onchange = () => {
    music?.setTiming(timing());
    try {
      localStorage.setItem(key, control.value);
    } catch {
      // Storage is optional.
    }
    draw();
  };
  try {
    const value = localStorage.getItem(key);
    if (available(control, value)) control.value = value;
  } catch {
    // Use the default duration.
  }
}

function updateMix() {
  for (const input of [view.volume, view.energy]) {
    input.style.setProperty('--val', input.value + '%');
  }
  band?.mix(view.energy.valueAsNumber / fullPercent, solo, view.volume.valueAsNumber / fullPercent);
  for (const [voice, node] of voiceButtons)
    node.setAttribute('aria-pressed', String(voice === solo));
}

function notice(text: string) {
  window.clearTimeout(message);
  view.toast.textContent = text;
  view.toast.classList.add('visible');
  message = window.setTimeout(() => view.toast.classList.remove('visible'), noticeMs);
}

function put(node: HTMLElement, text: string) {
  if (node.textContent !== text) node.textContent = text;
}

function setPressed(node: HTMLButtonElement, value: boolean) {
  if (node.getAttribute('aria-pressed') !== String(value)) {
    node.setAttribute('aria-pressed', String(value));
  }
}

function nextBar(live: Bar) {
  if (live.track !== track) return pieces[track].name;
  if (live.seed !== seed) return 'Version ' + seed;
  if (live.id !== target) return score.moods[target].name;
}

function tourStatus(state: DirectorState | undefined, id: Mood, clock: AudioContext) {
  const nextMood = score.moods[score.tour[(score.tour.indexOf(id) + 1) % score.tour.length]];
  const label = 'Next  →  ' + nextMood.name;
  if (state?.next === undefined || !state.live) return label;
  const remaining =
    state.timing.tourBars - 1 - (state.live.position - state.routeStart) - (state.pending ? 1 : 0);
  const seconds = Math.max(
    1,
    Math.ceil(state.next - clock.currentTime + remaining * score.barTime),
  );
  return label + ' in ' + seconds + 's';
}

function idleStatus(description: string) {
  return heard && !pinned ? 'Play shuffles · Pin to replay' : description + ' · Press Play';
}

function status(state: DirectorState | undefined, id: Mood, description: string) {
  if (unlocking && !music) return 'Preparing the instruments…';
  const next = state?.live && nextBar(state.live);
  if (next) return 'Next bar  →  ' + next;
  if (!ctx) return idleStatus(description);
  if (ctx.state !== runningState) return 'Resume when you’re ready.';
  if (solo) return 'Solo · ' + solo + '   /   Choose again to clear';
  if (touring) return tourStatus(state, id, ctx);
  return id === restMood ? 'Music is resting. Try a reaction.' : description + ' · ' + seed;
}

function drawTransport() {
  const active = ctx?.state === runningState;
  const label = unlocking ? 'Starting' : active ? 'Pause' : ctx ? 'Resume' : 'Play';
  if (!view.play.firstElementChild || view.play.textContent !== label) {
    view.play.innerHTML = icon(active ? 'pause' : 'play') + label;
  }
  view.play.disabled = !!unlocking;
  view.stop.disabled = !ctx && !unlocking;
}

function drawControls(id: Mood) {
  drawTransport();
  view.export.disabled = id === restMood;
  if (view.pin.getAttribute('aria-pressed') !== String(pinned)) {
    setPressed(view.pin, pinned);
    view.pin.innerHTML = icon('pin') + (pinned ? 'Pinned' : 'Pin');
  }
  view.rotate.disabled = pinned || touring;
}

function playbackMode() {
  if (!ctx) return 'Ready';
  if (ctx.state !== runningState) return 'Paused';
  return touring ? 'Mood tour' : 'Now playing';
}

function draw() {
  const state = music?.state();
  const live = state?.live;
  if (state) {
    target = state.target;
    touring = state.tour;
  }
  rememberLive(live);
  if (target !== restMood) previous = target;
  const id = live?.id ?? target;
  const mood = score.moods[id];
  drawControls(id);
  const playing = pieces[live?.track ?? track];
  put(view.title, playing.name);
  put(view.badge, mood.name + '  /  ' + playbackMode());
  put(view.status, status(state, id, playing.description));
  put(
    view.now,
    playing.name +
      ' · Version ' +
      (live?.seed ?? seed) +
      ' · 6/8 · ' +
      score.bpm +
      ' BPM · Variation ' +
      ((live?.visit ?? replayVisit) + 1) +
      ' · Bar ' +
      ((live?.bar ?? 0) + 1),
  );
  if (lastArt !== id) {
    document.documentElement.style.setProperty('--accent', mood.color);
    sea(view.canvas, mood.color);
    lastArt = id;
  }
  for (const [key, node] of moodButtons) setPressed(node, target === key);
  setPressed(view.tour, touring);
  const elapsed =
    live && ctx ? Math.max(0, Math.min(1, (ctx.currentTime - live.start) / score.barTime)) : 0;
  view.progress.style.width = elapsed * fullPercent + '%';
}

function stop() {
  lastCommit = undefined;
  ticket++;
  loading?.abort();
  loading = undefined;
  window.clearInterval(timer);
  unlocking = undefined;
  music?.dispose();
  band?.dispose();
  if (ctx && ctx.state !== 'closed') void ctx.close().catch(console.error);
  ctx = undefined;
  music = undefined;
  band = undefined;
  touring = false;
  window.clearTimeout(message);
  view.toast.classList.remove('visible');
  draw();
}

async function start(): Promise<boolean> {
  if (unlocking) return unlocking;
  if (ctx?.state === runningState && music) return true;
  if (document.hidden) return false;
  if (!ctx && heard && !pinned && target !== restMood) {
    const next = nextChoice();
    requestPiece(next.track, next.seed);
  }

  // A stopped or superseded load must never start playing after its await.
  const mine = ++ticket;
  unlocking = unlock(mine);
  draw();
  return unlocking;
}

function canContinue(mine: number) {
  if (mine !== ticket) return false;
  if (!document.hidden) return true;
  stop();
  return false;
}

async function prepareMusic(audio: AudioContext, mine: number) {
  // Keep the controller until Stop so the optional sample download can be cancelled.
  loading = new AbortController();
  const bank = await loadBank(audio, loading.signal);
  if (!canContinue(mine)) return false;
  band = ensemble(audio, audio.destination, bank);
  updateMix();
  music = director(audio, band.play, {
    mood: target,
    seed,
    track,
    trackBars: rotation(),
    nextTrack: nextChoice,
    onBar: saveBar,
    initialVisit: pinned ? replayVisit : 0,
    timing: timing(),
    onTransition: band.transition,
    onLate: (event) => console.warn('Audio gap', event),
  });
  music.setTour(touring);
  music.start();
  timer = window.setInterval(() => {
    music?.pump();
    draw();
  }, refreshMs);
  return true;
}

async function unlock(mine: number) {
  // Yield once so even a synchronous constructor failure clears the lock.
  await Promise.resolve();
  if (mine !== ticket) return false;
  const startupTimeout = window.setTimeout(() => {
    if (mine !== ticket) return;
    stop();
    put(view.status, 'Audio did not start. Press Play to retry.');
  }, startupTimeoutMs);
  try {
    ctx ??= new AudioContext();
    await ctx.resume();
    if (!canContinue(mine)) return false;
    if (music) return true;
    return await prepareMusic(ctx, mine);
  } catch (error) {
    if (mine === ticket) {
      stop();
      put(view.status, 'Could not start audio. Press Play to retry.');
      console.error(error);
    }
    return false;
  } finally {
    window.clearTimeout(startupTimeout);
    if (mine === ticket) {
      unlocking = undefined;
      draw();
    }
  }
}

async function pause() {
  if (unlocking) {
    stop();
    return;
  }
  if (!ctx || ctx.state !== runningState) return;
  const mine = ticket;
  try {
    await ctx.suspend();
  } catch {
    if (mine === ticket) stop();
  }
  if (mine === ticket) draw();
}

function choose(id: Mood) {
  if (id !== target) replayVisit = 0;
  target = id;
  touring = false;
  music?.setMood(id);
  draw();
  void start();
}

async function react(id: Cue) {
  if (!(await start()) || !music) return;
  if (!music.react(id)) {
    notice('Let the last cue ring');
    return;
  }
  notice(score.cues[id]);
  const node = cueButtons.get(id);
  node?.classList.add('hit');
  window.setTimeout(() => node?.classList.remove('hit'), reactionMs);
}

function changeSeed(n: number) {
  if (!validVersion(n)) {
    view.seed.value = String(seed);
    return;
  }
  requestPiece(track, n);
}

function download() {
  const current = music?.state().live ?? { id: target, track, seed, visit: replayVisit };
  if (current.id === restMood) return;
  const name = ['Tides', current.track, current.id, current.seed, 'v' + (current.visit + 1)].join(
    '-',
  );
  const bars = score.arrangement(
    current.id,
    current.seed,
    exportBars,
    current.visit,
    current.track,
  );
  const blob = new Blob([encodeMidi(bars, { bpm: score.bpm, name })], { type: 'audio/midi' });
  const anchor = document.createElement('a');
  anchor.href = URL.createObjectURL(blob);
  anchor.download = name + '.mid';
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(anchor.href), downloadLifetimeMs);
  notice('Saved ' + exportBars + ' bars · ' + score.moods[current.id].name);
}

view.play.onclick = () => (ctx?.state === runningState ? pause() : start());
view.stop.onclick = stop;
view.tour.onclick = () => {
  touring = !touring;
  music?.setTour(touring);
  if (touring) void start();
  draw();
};
view.quiet.onclick = () => choose(target === restMood ? previous : 'quiet');
view.fresh.onclick = () => {
  changeSeed((seed + variant()) % (maxVersion + 1));
  void start();
};
view.seed.onchange = () =>
  changeSeed(/^\d{1,6}$/.test(view.seed.value) ? Number(view.seed.value) : NaN);
view.seed.onkeydown = (event) => {
  if (event.key === 'Enter') view.seed.blur();
};
view.export.onclick = download;
view.volume.oninput = view.energy.oninput = updateMix;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) void pause();
});
window.addEventListener('pagehide', stop);
new ResizeObserver(() => {
  lastArt = undefined;
  draw();
}).observe(view.canvas);

// Keep the library's console controls available for auditioning game events.
// Events never unlock or resume audio on the player's behalf.
const preview = Object.freeze({
  start,
  pause,
  stop,
  tracks: () => tracks.slice(),
  setTrack(id: Track, version = seed) {
    requestPiece(id, version);
    return true;
  },
  setTiming(values: Partial<Timing>) {
    const keys = Object.keys(values) as (keyof Timing)[];
    if (
      !keys.every(
        (key) =>
          Object.hasOwn(timingControls, key) && available(timingControls[key], String(values[key])),
      )
    ) {
      throw new Error('Choose values available in the timing controls');
    }
    for (const key of keys) timingControls[key].value = String(values[key]);
    music?.setTiming(timing());
    draw();
    return true;
  },
  setMood(id: Mood) {
    if (!music) return false;
    music.setMood(id);
    draw();
    return true;
  },
  react(id: Cue) {
    if (!music?.react(id)) return false;
    notice(score.cues[id]);
    return true;
  },
  handle(event: GameEvent): boolean {
    if (!Object.hasOwn(score.events, event)) throw new Error('Unknown game event');
    const action = score.events[event];
    return isCue(action) ? window.tides.react(action) : window.tides.setMood(action);
  },
  state: () => music?.state(),
});

declare global {
  interface Window {
    tides: typeof preview;
  }
}
window.tides = preview;
updateMix();
draw();
