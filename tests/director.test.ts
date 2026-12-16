import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as composition from '../src/music/score';
import type { Cue, Mood, GameEvent, Note } from '../src/music/score';
import { director, type Bar } from '../src/music/director';
import { encodeMidi } from '../src/music/midi';

const allMoods = Object.keys(composition.moods) as Mood[];
const allCues = Object.keys(composition.cues) as Cue[];

function checkNote({ voice, at, len, midi, velocity }: Note, span = 6) {
  assert(composition.voices.includes(voice));
  assert(at >= 0 && at < span && Number.isFinite(len) && len > 0);
  assert(Number.isInteger(midi) && midi >= 0 && midi <= 127);
  assert(velocity > 0 && velocity <= 1);
}

function checkAccents(id: Mood, seed: number) {
  for (const key of allCues) {
    for (const seconds of [1.25, 2.5, 5]) {
      const notes = composition.accent(key, id, seed, 3, 0, seconds);
      assert.equal(notes[0].at, 0);
      notes.forEach((note) => checkNote(note, seconds / composition.unit));
      const end = Math.max(...notes.map((n) => n.at + n.len));
      assert(Math.abs(end * composition.unit - seconds) < 1e-9, key);
    }
  }
}

function checkMelody(id: Mood, seed: number) {
  const bars = composition.arrangement(id, seed, 16);
  assert.deepEqual(bars, composition.arrangement(id, seed, 16));
  bars.flat().forEach((note) => checkNote(note));
  assert.equal(bars.flat().length === 0, id === 'quiet');
  assert(encodeMidi(bars).length > 0);
  const pitches = bars.map((bar) =>
    bar.filter((n) => n.voice === composition.moods[id].line).map((n) => n.midi),
  );
  checkAccents(id, seed);
  return JSON.stringify(pitches);
}

test('seeds change the melody and reproduce the same take', () => {
  assert.equal(composition.barTime, 6 * composition.unit);
  assert.deepEqual(
    [...composition.tour].sort(),
    Object.keys(composition.moods)
      .filter((id) => id !== 'quiet')
      .sort(),
  );
  assert.deepEqual(
    new Set(Object.values(composition.events)),
    new Set([...Object.keys(composition.moods), ...Object.keys(composition.cues)]),
  );
  for (const id of allMoods) {
    const melodies = new Set([1, 2, 17, 71, 103].map((seed) => checkMelody(id, seed)));
    if (id !== 'quiet') assert(melodies.size > 1, id);
  }
});

function rig(mood: Mood = 'calm') {
  const clock = { currentTime: 1, state: 'running' as AudioContextState };
  const bars: (Bar & { notes: Note[] })[] = [];
  const sounds: { note: Note; start: number; cue: boolean }[] = [];
  const late: number[] = [];
  const transitions: { from: Bar; to: Bar; seconds: number }[] = [];
  const score = director(clock, (note, start, cue) => sounds.push({ note, start, cue }), {
    mood,
    seed: 71,
    onBar: (bar) => bars.push(bar),
    onLate: (info) => late.push(info.missed),
    onTransition: (from, to, seconds) => transitions.push({ from, to, seconds }),
  });
  function advance() {
    const { next } = score.state();
    assert(next !== undefined);
    clock.currentTime = next - 0.09;
    score.pump();
    score.pump();
    clock.currentTime = bars[bars.length - 1].start;
    const { live } = score.state();
    assert(live);
    return live;
  }
  return { clock, score, bars, sounds, late, transitions, advance };
}

function checkTransition({ from, to }: { from: Mood; to: Mood }) {
  const { score, bars, sounds, transitions, advance } = rig(from);
  score.start();
  score.setMood(to);
  const live = advance();
  assert.equal(bars.length, 2);
  assert.equal(live.id, to);
  assert.equal(transitions.length, Number(from !== to));
  if (from !== to) {
    const [edge] = transitions;
    assert.equal(edge.from.id, from);
    assert.deepEqual(edge.to, live);
    assert.equal(edge.seconds, 2.5);
    const pivots = composition.pivotNotes(edge.from, edge.to, edge.seconds);
    assert.equal(pivots.length === 0, from === 'quiet');
    for (const note of pivots) {
      checkNote(note);
      assert.equal(note.at, 0);
      assert.equal(note.len * composition.unit, edge.seconds);
    }
  }
  assert.equal(live.bar, 1);
  assert.equal(live.start, bars[0].start + composition.barTime);
  assert.deepEqual(
    sounds.filter((s) => s.start === live.start && !s.cue).map((s) => s.note),
    composition.compose(to, live.seed, live.bar, live.visit),
  );
}

test('every pair of moods shares the clock, including transitions to and from silence', () => {
  for (const from of allMoods) for (const to of allMoods) checkTransition({ from, to });
});

test('latest request wins until scheduling, then changes wait for the following bar', () => {
  const { clock, score, bars, advance } = rig();
  score.start();
  clock.currentTime = bars[0].start;
  score.setMood('scary');
  score.setMood('chase');
  score.setSeed(313);
  const { next } = score.state();
  assert(next !== undefined);
  clock.currentTime = next - 0.08;
  score.pump();
  score.setMood('relief');
  assert.equal(score.state().live?.id, 'calm');
  assert.equal(score.state().pending?.id, 'chase');
  assert.equal(score.state().pending?.seed, 313);
  assert.equal(score.state().pending?.bar, 0);
  const relief = advance();
  assert.equal(relief.id, 'relief');
  assert.equal(relief.bar, 1);
  assert.deepEqual(
    bars.map((b) => b.id),
    ['calm', 'chase', 'relief'],
  );
});

test('game events request moods or trigger short accents with global and per-cue cooldowns', () => {
  const { clock, score, bars, sounds, advance } = rig();
  score.start();
  clock.currentTime = bars[0].start + 0.1;
  assert(score.handle('found'));
  assert.equal(score.handle('solved'), false);
  clock.currentTime += 0.4;
  assert.equal(score.handle('solved'), false);
  clock.currentTime += 0.04;
  assert.equal(score.handle('found'), false);
  assert(score.handle('solved'));
  assert.equal(score.state().target, 'calm');
  assert.equal(advance().bar, 1);
  for (const event of Object.keys(composition.events) as GameEvent[]) {
    const key = composition.events[event];
    const start = sounds.length;
    assert(score.handle(event));
    if (Object.hasOwn(composition.moods, key)) {
      assert.equal(advance().id, key);
    } else {
      const { live } = score.state();
      assert(live);
      const { id, seed, bar, visit } = live;
      assert.deepEqual(
        sounds
          .slice(start)
          .filter((s) => s.cue)
          .map((s) => s.note),
        composition.accent(key as Cue, id, seed, bar, visit),
      );
      advance();
    }
  }
  assert.throws(() => score.handle('unknown' as GameEvent), /Unknown game event/);
});

test('tour defaults to eight bars per mood and yields to a manual choice', () => {
  const { score, bars, advance } = rig();
  score.setTour(true);
  score.start();
  for (let i = 1; i <= composition.tour.length * 8; i++) assert.equal(advance().bar, i);
  assert.equal(score.state().live?.visit, 1);
  assert.deepEqual(
    bars.map((b) => b.id),
    [...composition.tour.flatMap((id) => Array<Mood>(8).fill(id)), composition.tour[0]],
  );
  score.setMood('quiet');
  assert.equal(score.state().tour, false);
  assert.equal(advance().id, 'quiet');
});

test('a pivot holds common tones or connects to the closest destination note', () => {
  // D major to D minor keeps D and A. C major has no common pitch with D major.
  const d = { id: 'calm', seed: 71, bar: 0 } as const;
  const shared = composition.pivotNotes(d, { ...d, id: 'scary' }, 5);
  assert.deepEqual(new Set(shared.map((n) => n.midi % 12)), new Set([2, 9]));
  assert(shared.every((n) => n.len * composition.unit === 5));
  const step = composition.pivotNotes(d, { ...d, seed: 72 }, 1.25);
  assert.deepEqual(
    step.map((n) => n.midi % 12),
    [7],
  ); // F sharp to G
  assert.equal(step[0].len * composition.unit, 1.25);
});

test('live timing changes apply to the current tour section without restarting it', () => {
  const { score, transitions, advance } = rig();
  score.setTour(true);
  score.start();
  for (let i = 0; i < 6; i++) advance();
  score.setTiming({ tourBars: 4, transitionSeconds: 5 });
  assert.equal(score.state().live?.bar, 6);
  assert.equal(advance().id, composition.tour[1]);
  assert.equal(transitions[0].seconds, 5);
  assert.equal(transitions[0].from.bar, 6);
  assert.equal(transitions[0].to.bar, 7);
  for (let i = 0; i < 3; i++) advance();
  score.setTiming({ tourBars: 9 });
  for (let i = 4; i < 9; i++) assert.equal(advance().bar, 7 + i);
  assert.equal(advance().id, composition.tour[2]);
  assert.equal(transitions.length, 2);
  assert.equal(transitions[1].seconds, 5);
  assert.equal(transitions[1].to.bar, 16);
  for (const changes of [
    { tourBars: 3 },
    { tourBars: 65 },
    { tourBars: 4.2 },
    { cueSeconds: 1 },
    { cueSeconds: NaN },
    { transitionSeconds: 5.1 },
  ])
    assert.throws(() => score.setTiming(changes));
  assert.deepEqual(score.state().timing, { tourBars: 9, transitionSeconds: 5, cueSeconds: 2.5 });
});

function checkCooldown(seconds: number) {
  const { score, clock, bars, sounds, advance } = rig();
  score.start();
  clock.currentTime = bars[0].start;
  score.setTiming({ cueSeconds: seconds });
  const t = clock.currentTime;
  assert(score.react('success'));
  const first = sounds.filter((s) => s.cue);
  assert.deepEqual(
    first.map((s) => s.note),
    composition.accent('success', 'calm', 71, 0, 0, seconds),
  );
  assert(first.every((s) => s.start === t + 0.015));
  if (seconds * 0.72 > composition.barTime) advance();
  clock.currentTime = t + seconds * 0.72 - 0.01;
  assert.equal(score.react('success'), false);
  clock.currentTime += 0.02;
  assert(score.react('success'));
}

test('cue duration scales both the written response and the same-event cooldown', () => {
  for (const seconds of [1.25, 2.5, 5]) checkCooldown(seconds);
});

test('revisiting a mood gives a repeatable variation and changing seed resets visits', () => {
  const { score, bars, transitions, advance } = rig();
  score.start();
  score.setMood('mystery');
  assert.equal(advance().visit, 0);
  score.setMood('calm');
  const revisit = advance();
  assert.equal(revisit.visit, 1);
  assert.equal(revisit.bar, 2);
  assert.deepEqual(bars.at(-1)?.notes, composition.compose('calm', 71, 2, 1));
  score.setSeed(72);
  const changed = advance();
  assert.equal(changed.visit, 0);
  assert.equal(changed.bar, 0);
  assert.deepEqual(bars.at(-1)?.notes, composition.arrangement('calm', 72, 1)[0]);
  assert.equal(transitions.at(-1)?.to.seed, 72);
});

test('quiet rests keep the phrase and visits but give the returning piece a full rotation', () => {
  const { score, bars, advance } = rig();
  score.setRotation(4);
  score.start();
  advance();
  score.setMood('quiet');
  for (let i = 2; i < 9; i++) {
    assert.equal(advance().bar, i);
    assert.deepEqual(bars.at(-1)?.notes, []);
  }
  score.setMood('calm');
  const back = advance();
  assert.equal(back.bar, 9);
  assert.equal(back.visit, 1);
  assert.equal(score.state().trackStart, back.position);
  assert.deepEqual(bars.at(-1)?.notes, composition.compose('calm', 71, 9, 1));
  score.setTrack('reef');
  const next = advance();
  assert.equal(next.position, 10);
  assert.equal(next.bar, 0);
  assert.equal(next.visit, 0);
  assert.deepEqual(bars.at(-1)?.notes, composition.compose('calm', 71, 0, 0, 'reef'));
});

test('pause blocks music and cues, recovery skips a backlog, disposal stops scheduling', () => {
  const { clock, score, bars, late } = rig();
  clock.state = 'suspended';
  assert.throws(() => score.start());
  clock.state = 'running';
  score.start();
  assert.throws(() => score.start());
  clock.currentTime += 90;
  clock.state = 'suspended';
  score.pump();
  assert.equal(score.react('warning'), false);
  assert.equal(bars.length, 1);
  clock.state = 'running';
  score.pump();
  score.pump();
  assert.equal(late.length, 1);
  assert(late[0] > 80);
  assert.equal(bars.length, 2);
  assert(bars[1].start > clock.currentTime);
  score.dispose();
  clock.currentTime += 12;
  score.pump();
  assert.equal(score.react('reward'), false);
  assert.throws(() => score.start());
  assert.equal(bars.length, 2);
});
