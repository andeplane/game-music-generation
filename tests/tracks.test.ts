import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tracks, pieceFor, type Track } from '../src/music/pieces';
import {
  accent,
  arrangement,
  barTime,
  compose,
  moods,
  voices,
  type Mood,
  type Note,
} from '../src/music/score';
import { director, type Bar, type DirectorOptions } from '../src/music/director';
import { encodeMidi } from '../src/music/midi';

const seed = 71;

test('six pieces have different melodic intervals and rhythms at the same seed and mood', () => {
  assert.equal(tracks.length, 6);
  const intervals = new Set<string>(),
    rhythms = new Set<string>();
  for (const track of tracks) {
    const piece = pieceFor(track);
    const lead = 'lead' in piece ? piece.lead : moods.calm.line;
    const bars = arrangement('calm', seed, 8, 0, track);
    const head = bars
      .flatMap((bar, i) =>
        bar
          .filter((n) => n.voice === lead)
          .map((n) => ({ tick: Math.round((6 * i + n.at) * 4), key: n.midi })),
      )
      .slice(0, 6);
    assert.equal(head.length, 6, track);
    // Discard instrument, register, transposition, dynamics and sub-grid timing.
    intervals.add(
      head
        .slice(1)
        .map((n, i) => (((n.key - head[i].key) % 12) + 12) % 12)
        .join(),
    );
    rhythms.add(
      head
        .slice(1)
        .map((n, i) => n.tick - head[i].tick)
        .join(),
    );
  }
  assert.equal(intervals.size, tracks.length);
  assert.equal(rhythms.size, tracks.length);
  assert.deepEqual(arrangement('calm', seed, 8), arrangement('calm', seed, 8, 0, 'lantern'));
});

function checkTrackNote(n: Note) {
  assert(voices.includes(n.voice) && Number.isInteger(n.midi) && n.midi >= 0 && n.midi <= 127);
  assert(n.at >= 0 && n.at < 6 && Number.isFinite(n.len) && n.len > 0);
  assert(n.velocity > 0 && n.velocity <= 1);
}

function checkArrangement(track: Track, id: Mood) {
  const bars = arrangement(id, seed, 32, 0, track);
  assert.equal(
    bars.every((bar) => !bar.length),
    id === 'quiet',
  );
  for (const bar of bars) bar.forEach(checkTrackNote);
  assert(encodeMidi(bars).length > 0);
  // Compare the written pitches and attacks without velocity or instrument labels.
  return JSON.stringify(
    bars.slice(0, 8).map((bar) =>
      bar
        .filter((n) => n.voice !== 'drums')
        .map((n) => [Math.round(n.at * 4), n.midi])
        .sort(([a, x], [b, y]) => a - b || x - y),
    ),
  );
}

test('every piece responds to mood and produces valid notes across its full form', () => {
  for (const track of tracks) {
    const scores = new Set<string>();
    for (const id of Object.keys(moods) as Mood[]) scores.add(checkArrangement(track, id));
    assert.equal(scores.size, Object.keys(moods).length, track);
  }
});

test('The Long Return hands the opening cello motif to the piano, then brings it home', () => {
  const bars = arrangement('calm', seed, 32, 0, 'return');
  const pitches = (i: number, voice: Note['voice']) =>
    bars[i].filter((n) => n.voice === voice).map((n) => n.midi);

  assert.deepEqual(pitches(0, 'cello'), [57, 58, 57]);
  assert.deepEqual(
    bars[0].filter((n) => n.voice === 'cello').map((n) => n.articulation),
    ['sustain', 'legato', 'legato'],
  );
  assert.deepEqual(pitches(1, 'cello'), [53, 52, 50]);
  for (const i of [0, 1]) {
    assert.deepEqual(
      pitches(16 + i, 'piano'),
      pitches(i, 'cello').map((key) => key + 12),
    );
  }
  assert.deepEqual(pitches(16, 'cello'), []);
  assert.deepEqual(pitches(24, 'cello'), pitches(0, 'cello'));
  assert.notDeepEqual(pitches(25, 'cello'), pitches(1, 'cello'));
  assert.deepEqual(pitches(31, 'cello'), [50]);
  assert.deepEqual(pitches(31, 'bass'), [38]);
  assert.deepEqual(bars, arrangement('calm', seed, 32, 0, 'return'));
});

test('The Long Return breathes at every calm cadence and varies the written response', () => {
  for (const version of [2, 71, 103]) {
    const bars = arrangement('calm', version, 64, 1, 'return');
    for (let i = 3; i < bars.length; i += 4) {
      assert(bars[i].length < bars[i - 1].length, 'reduce attacks into each breath');
      const lastRelease = Math.max(...bars[i].map((n) => n.at + n.len));
      assert(lastRelease <= (i % 8 === 7 ? 3.1 : 3.9), 'leave time for the room to decay');
    }
    const cello = (i: number) => bars[i].filter((n) => n.voice === 'cello');
    assert.deepEqual(
      cello(0).map((n) => n.midi),
      cello(32).map((n) => n.midi),
    );
    assert.notDeepEqual(
      cello(2).map((n) => n.midi),
      cello(34).map((n) => n.midi),
    );
    assert.notDeepEqual(
      cello(0).map((n) => n.at),
      cello(32).map((n) => n.at),
    );
    assert(cello(26)[0].velocity > cello(31)[0].velocity + 0.2);
  }
});

test('The Long Return keeps the piano answer in Mystery and leaves its rests open', () => {
  const interlude = arrangement('mystery', seed, 20, 0, 'return').slice(16);
  assert.deepEqual(
    interlude[0].filter((n) => n.voice === 'piano').map((n) => n.midi),
    [69, 71, 69],
  );
  assert.equal(interlude.flat().filter((n) => n.voice === 'bells').length, 1);
  assert.equal(interlude[3].filter((n) => n.voice === 'bells').length, 0);
});

test('short sung cello notes stay bowed, even in fast moods', () => {
  for (const id of Object.keys(moods) as Mood[]) {
    if (id === 'quiet') continue;
    const cello = arrangement(id, seed, 32, 0, 'return')
      .flat()
      .filter((n) => n.voice === 'cello');
    assert(
      cello.some((n) => n.len < 1.12),
      'exercise the former short-sample threshold',
    );
    assert(
      cello.every((n) => n.articulation === 'legato' || n.articulation === 'sustain'),
      id,
    );
  }
  const bouncing = compose('playful', seed, 0, 0, 'shoals').filter((n) => n.voice === 'cello');
  assert(bouncing.length && bouncing.every((n) => n.articulation === 'spiccato'));
});

function player(options: DirectorOptions) {
  const clock = { state: 'running' as const, currentTime: 0 };
  const bars: (Bar & { notes: Note[] })[] = [];
  const changes: [Track, Track][] = [];
  const accents: Note[] = [];
  const score = director(
    clock,
    (note, _start, cue) => {
      if (cue) accents.push(note);
    },
    {
      seed,
      ...options,
      onBar: (bar) => bars.push(bar),
      onTransition: (a, b) => changes.push([a.track, b.track]),
    },
  );
  score.start();
  clock.currentTime = bars[0].start;
  function advance() {
    const { next } = score.state();
    assert(next !== undefined);
    clock.currentTime = next - 0.08;
    score.pump();
    clock.currentTime = bars[bars.length - 1].start;
    const { live } = score.state();
    assert(live);
    return live;
  }
  return { clock, bars, changes, score, advance, accents };
}

function checkRevisit(track: Track) {
  const { bars, score, advance } = player({ track, initialVisit: 2 });
  assert.equal(score.state().live?.visit, 2);
  score.setMood('scary');
  assert.equal(advance().visit, 0);
  score.setMood('calm');
  const live = advance();
  assert.equal(live.visit, 3);
  assert.equal(live.bar, 2);
  for (let i = 1; i < 8; i++) advance();
  const heard = bars.slice(-8).map((bar) => bar.notes);
  assert.deepEqual(heard, arrangement('calm', seed, 10, live.visit, track).slice(2));
  const pitches = (notes: Note[][]) => notes.map((bar) => bar.map((n) => n.midi));
  assert.notDeepEqual(pitches(heard), pitches(arrangement('calm', seed, 10, 2, track).slice(2)));
}

test('revisits vary the chosen piece and its source can recreate the live take', () => {
  for (const track of tracks) checkRevisit(track);
});

test('a pending bar keeps its piece and cues until the queued choice takes effect', () => {
  const { score, clock, bars, advance, changes, accents } = player({ track: 'reef' });
  score.setTrack('north');
  score.setTrack('return', 72);
  const { next } = score.state();
  assert(next !== undefined);
  clock.currentTime = next - 0.1;
  score.pump();
  score.setTrack('harbor', 73);
  assert.equal(score.state().live?.track, 'reef');
  assert.equal(score.state().pending?.track, 'return');
  assert.equal(score.state().track, 'harbor');
  assert(score.react('discovery'));
  assert.deepEqual(accents, accent('discovery', 'calm', seed, 0, 0, barTime, 'reef'));
  clock.currentTime = bars[1].start;
  assert.equal(score.state().live?.seed, 72);
  const live = advance();
  assert.equal(live.track, 'harbor');
  assert.equal(live.seed, 73);
  assert(Math.abs(live.start - bars[0].start - 2 * barTime) < 1e-9);
  assert.deepEqual(changes, [
    ['reef', 'return'],
    ['return', 'harbor'],
  ]);
  assert.deepEqual(bars[2].notes, compose('calm', 73, 0, 0, 'harbor'));
  assert.throws(() => score.setTrack('missing' as Track), /Unknown piece/);
  assert.equal(score.state().track, 'harbor');
});

test('rotation respects manual choices, the mood tour and quiet sections', () => {
  const calls: [Track, number][] = [];
  const { score, advance } = player({
    track: 'shoals',
    trackBars: 4,
    nextTrack: (track, n) => {
      calls.push([track, n]);
      return { track: 'north', seed: n + 1 };
    },
  });
  for (let i = 1; i < 4; i++) assert.equal(advance().track, 'shoals');
  score.setTrack('reef');
  for (let i = 0; i < 4; i++) assert.equal(advance().track, 'reef');
  const live = advance();
  assert.deepEqual(calls, [['reef', seed]]);
  assert.equal(live.track, 'north');
  assert.equal(live.seed, seed + 1);
  assert.equal(live.bar, 0);
  assert.equal(live.id, 'calm');
  score.setTour(true);
  for (let i = 0; i < 10; i++) assert.equal(advance().track, 'north');
  score.setMood('quiet');
  for (let i = 0; i < 6; i++) assert.equal(advance().id, 'quiet');
  score.setMood('scary');
  for (let i = 0; i < 4; i++) assert.equal(advance().track, 'north');
  score.setRotation(0);
  advance();
  assert.equal(calls.length, 1);
  assert.throws(() => score.setRotation(3));
});
