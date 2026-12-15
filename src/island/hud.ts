import { createGameMusic, moods, pieces, type Mood } from '../music';
import { landmarks, sites, type Site } from './map';

export const element = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
export const canvas = element<HTMLCanvasElement>('island');
const toast = element('toast');
let until = 0;
export function announce(text: string) {
  toast.textContent = text;
  toast.classList.add('visible');
  clearTimeout(until);
  until = window.setTimeout(() => toast.classList.remove('visible'), 2800);
}

const icons: Record<Site, [string, string]> = {
  beach: ['Beach', 'M2 15Q5 12 9 15T16 15T23 15M2 20Q5 17 9 20T16 20T23 20M6 10a6 6 0 0 1 12 0M2 10h20'],
  cave: ['Cave', 'M2 10 8 3h8l6 7-10 12ZM2 10h20M12 3l-4 7 4 12 4-12Z'],
  summit: ['Peak', 'M2 20 12 5l10 15ZM7 13l4 1 2-2 3 1M12 5V1l5 1-5 2'],
  chest: [
    'Treasure',
    'M2 10V8a4 4 0 0 1 4-4h12a4 4 0 0 1 4 4v12H2ZM2 11h8m4 0h8M7 4v16m10-16v16m-7-10h4v4h-4Z',
  ],
  grove: ['Danger', 'M5 2l14 15m-5 2 5-5m-2 3 4 4M19 2 5 17m0-3 5 5m-3-2-4 4M4 3l3 1M20 3l-3 1'],
};
export function guideButtons(onChoose: (site: Site) => void) {
  const buttons = new Map<Site, HTMLButtonElement>();
  for (const id of sites) {
    const button = document.createElement('button');
    const [name, path] = icons[id];
    button.innerHTML = '<svg viewBox="0 0 24 24"><path d="' + path + '"/></svg>' + name;
    button.title = 'Walk to ' + landmarks[id].name;
    button.dataset.site = id;
    button.onclick = () => {
      enableAudio();
      button.blur();
      onChoose(id);
    };
    buttons.set(id, button);
    element('sites').append(button);
  }
  return {
    walkTo(site?: Site) {
      for (const [id, button] of buttons) button.setAttribute('aria-pressed', String(id === site));
      element('hint').textContent = site
        ? 'Walking to ' + landmarks[site].name + ' · Tap to stop'
        : 'Walk to a discovery';
    },
    mark(id: Site) {
      buttons.get(id)!.classList.add('done');
    },
  };
}

const audio = element('sound'),
  moodText = element('mood'),
  trackText = element('song');
let active = false,
  silent = false,
  playing = false,
  failed = false,
  attempt = 0,
  current: Mood | undefined;
try {
  silent = localStorage.getItem('tides.island.muted') === 'yes';
} catch {}
export const music = createGameMusic({
  onChange({ mood, track }) {
    if (current && mood !== current) announce('♫  ' + moods[mood].name + '  ·  ' + pieces[track].name);
    current = mood;
    trackText.textContent = pieces[track].name;
    drawAudio();
  },
});
function drawAudio() {
  audio.setAttribute('aria-pressed', String(active));
  audio.title = active ? 'Pause music' : 'Turn on music';
  audio.setAttribute('aria-label', audio.title);
  document
    .getElementById('waves')!
    .setAttribute('d', active ? 'M16 8q4 4 0 8M19 5q7 7 0 14' : 'm16 10 5 5m0-5-5 5');
  moodText.textContent = active
    ? current
      ? moods[current].name
      : 'Starting music…'
    : failed
      ? 'Click to retry music'
      : silent
        ? 'Music off'
        : 'Move to play music';
  element('music').classList.toggle('playing', playing && active);
}
export function enableAudio() {
  if (silent || playing || document.hidden) return;
  if (active) {
    // A gesture may unlock a suspended context after a tab switch or touch.
    // The original attempt owns its completion and any error message.
    void music.start().catch(() => {});
    return;
  }
  const mine = ++attempt;
  failed = false;
  active = true;
  drawAudio();
  music
    .start()
    .then(() => {
      if (mine !== attempt) return;
      playing = true;
      drawAudio();
    })
    .catch((error) => {
      if (mine !== attempt) return;
      console.warn('Music startup failed', error);
      active = false;
      failed = true;
      current = undefined;
      trackText.textContent = 'Tides';
      drawAudio();
      announce('Music unavailable. Click or move to retry.');
    });
}
function pause() {
  attempt++;
  active = false;
  playing = false;
  drawAudio();
  void music.pause().catch((error) => console.warn('Could not suspend music', error));
}
audio.onclick = () => {
  audio.blur();
  silent = active;
  try {
    localStorage.setItem('tides.island.muted', silent ? 'yes' : 'no');
  } catch {}
  if (silent) pause();
  else enableAudio();
};
drawAudio();
let resume = false;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    resume = active;
    if (active) pause();
  } else if (resume) {
    enableAudio();
    resume = false;
  }
});
window.addEventListener('pagehide', (e) => {
  if (!e.persisted) void music.dispose();
});
