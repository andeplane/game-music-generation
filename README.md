# Tides

[Listen in the soundtrack library](https://andeplane.github.io/game-music-generation/) · [Explore the island](https://andeplane.github.io/game-music-generation/island.html)

Tides is a TypeScript game music engine. It writes notes as you play and performs them in the browser with recorded instruments. A mood can last for a whole scene. A short reaction can mark a discovery while the scene keeps playing.

## Hear the difference

[Play The Long Return, version 71](https://andeplane.github.io/game-music-generation/?piece=return&seed=71). Listen for the cello's A–B♭–A figure, then hear the piano take it up an octave in bar 17. Keep Calm playing for 32 bars to hear the return at 60 seconds. In Mystery the piano raises B♭ to B. Relief brightens the harmony with F♯. Changing mood keeps the bar moving. Changing the composition or version starts a new phrase.

A link with `?piece=return&seed=71` opens a variation without replacing your pinned favorite. Press **Pin** to keep this one.

- **Change the mood.** Press **Play**, then try **Calm → Scary → Relief**. The score moves at the next available bar line. Set **Transition** to five seconds to hear the two passages overlap.
- **Change the piece.** **Next piece** keeps the mood and changes the composition. **Vary** changes the version of the current piece. **Pin** keeps that piece and version across plays.
- **Compare arrangements.** **Auto tour** holds one piece through twelve moods. Adjust **Tour passage** to spend longer in each. Try a reaction during **Quiet** to hear it on its own.
- **Inspect the notes.** **Export MIDI** saves the first 32 bars of the current variation as separate instrument tracks. Live reactions, transitions, pitch effects and mix settings stay in the player.

On the [island](https://andeplane.github.io/game-music-generation/island.html), click the landscape to enter first person and capture the mouse. Walk with **WASD** or the **arrow keys**, move the mouse to look around and left-click to swing your sword. Press **Esc** to release the cursor and return to third person. You can also drag to turn and use **Space** to swing. Walk up to treasure to collect it. Click a destination for guidance to the beach, cave or summit. Press a movement key or select the same destination to cancel a guided walk. Hold **Shift** to run. On a touchscreen, drag the joystick to walk, drag the view to turn, and tap the sword to swing. Select **Danger** for a guided approach to Bramble Grove. Each swing can hit one guard on contact. Watch for a crouch before a guard jumps. A hit interrupts it, and the two segments overhead show how much health remains. Movement starts the score. The speaker button pauses and resumes it.

| Discovery | Live score |
| --- | --- |
| Shell Beach | Wonder |
| Crystal Cave | Mystery with a secret cue |
| Windward Peak | Triumph with a success cue |
| Treasure | Reward cue followed by Playful |
| Bramble Grove | Suspense on approach, Battle in range and Relief when the grove is clear |

The label shows the current bar, so you may hear the previous mood finish after a discovery. The island opens in Summer Cove. Change the visuals in place with the style menu or start with [Summer Cove](https://andeplane.github.io/game-music-generation/island.html?style=cove), [Ember Pines](https://andeplane.github.io/game-music-generation/island.html?style=ember), [Pocket Isles](https://andeplane.github.io/game-music-generation/island.html?style=bits), [Moonlit Hollow](https://andeplane.github.io/game-music-generation/island.html?style=moon) or [Blossom Ridge](https://andeplane.github.io/game-music-generation/island.html?style=bloom).

### Audio startup

Both pages include nine recorded notes, one per instrument sound. Playback can start on your first gesture. The other 55 notes download together in the background. When available, the sampler uses closer pitches for new notes while the ones already playing ring out. The island offers a retry after five seconds if the audio device stalls.

## Add music to a game

Copy [`src/music`](src/music) into your TypeScript project and serve [`public/recordings`](public/recordings) at `./recordings/` relative to the page. Keep `index.json` alongside the MP3s. The engine uses Web Audio and runs independently of the 3D renderer.

```ts
import { createGameMusic } from './src/music';

const music = createGameMusic({
  baseUrl: './recordings/',
  volume: 0.7,
  onChange: ({ mood, track }) => console.log(track, mood),
});

document.querySelector('#play')?.addEventListener('click', async () => {
  await music.start();
  music.setMood('adventure');
});

// Call these from your game's event handlers.
export function enterCave() {
  music.setMood('mystery');
}

export function openChest() {
  music.react('reward');
}

export function enemyAppears() {
  music.handle('encounter');
}

export function returnToSafety() {
  music.handle('safe');
}
```

All three options are optional. Call `start()` from a click or tap so the browser can unlock audio. You can set a mood before starting. Wait for the promise before sending one-shot cues. The game draws a new piece every 32 bars (80 seconds of uninterrupted music) and uses all six before repeating. A fresh start picks a variation. Pausing and resuming preserves the current one.

| Method | What it does |
| --- | --- |
| `setMood(id: Mood)` | Requests a sustained change. The latest request wins until the next bar is scheduled. |
| `react(key: Cue)` | Adds a short musical response. Cooldowns prevent rapid repeats. |
| `handle(event: GameEvent)` | Uses the built-in [event map](src/music/score.ts). For example, `encounter` selects `battle` and `pickup` plays `reward`. |
| `setTrack(id: Track)` | Changes the composition while keeping the mood. |
| `setVolume(n)` · `setIntensity(n)` | Adjusts loudness and musical energy independently. Both take numbers from 0 to 1. |
| `pause()` · `start()` | Pauses and resumes playback. |
| `dispose()` | Releases the player when the game ends. |

The available moods are `calm`, `wonder`, `mystery`, `suspense`, `scary`, `chase`, `battle`, `sorrow`, `relief`, `playful`, `adventure`, `triumph` and `quiet`. Cues are `discovery`, `secret`, `reward`, `warning`, `surprise`, `escape`, `loss` and `success`.

Each [piece](src/music/pieces.ts) has its own melody and rhythm. All share a 6/8 pulse at 72 quarter notes per minute, so a bar lasts 2.5 seconds. Changes can keep common chord tones ringing or move by a small interval into the new harmony.

| Track ID | Piece | Listen for |
| --- | --- | --- |
| `lantern` | Lantern Bay | Piano and sweeping strings |
| `reef` | Glass Reef | Harp and bells |
| `return` | The Long Return | Bowed cello |
| `shoals` | Sunlit Shoals | Syncopated marimba and bass |
| `north` | Northern Lights | High piano over suspended strings |
| `harbor` | Harbor Waltz | Violas in a three-beat pattern |

## Run locally

Use Node.js 22.13 or later and npm.

```sh
npm ci
npm run dev
```

Open the Vite URL for the library or append `island.html` for the game. `npm run verify` runs the tests, checks TypeScript and builds both pages into `dist/`. Use `npm run preview` to serve the build locally.

With the dev server running on port 5173, install Chromium once with `npx playwright install chromium`. Run `npm run test:browser` for audio, playback, movement and discovery checks. Run `npm run capture` to capture the five styles in `.qa/previews`. Both commands accept `BASE_URL` for a different server.

The [Pages workflow](.github/workflows/pages.yml) publishes the verified build on pushes to `main`. For a fork, select **GitHub Actions** as the publishing source in **Settings → Pages**.

## Compare two performances

The listening scripts render both revisions through Chromium's Web Audio engine. Install the browser as described above, then run these commands from the project root. The reference commit supplies the old composer, sampler, and all 61 of its recordings. The new performance uses 64, including higher cello recordings of C4, E4 and G4.

```sh
mkdir -p .qa/audio/baseline .qa/audio/originals
git archive 698d123:src/music | tar -x -C .qa/audio/baseline
git archive 698d123:public recordings | tar -x -C .qa/audio/originals
node scripts/render-listening.mjs
python3 -m venv .qa/analysis
.qa/analysis/bin/python -m pip install numpy PyWavelets
.qa/analysis/bin/python scripts/analyze-listening.py
```

Compare `before.wav` and `after.wav` in `.qa/audio` at matched listening levels. Both play version 71 at 72 BPM. Mystery starts at 40 seconds and Relief at 50. The last five seconds capture the decay. Use the `-cello.wav` files to hear individual bow changes, or `calm.wav` for the full 32-bar arrangement.

The score labels each instrument, pitch and written duration. The [wavelet analysis](scripts/analyze-listening.py) measures the isolated cello near those pitches and compares the first 70 ms of upper-frequency energy with the following 90–160 ms. In this example, 17 unplanned short bow strokes became zero, and the median attack contrast fell from 2.31 to 0.81 dB. The two scores contain different notes. These measurements help locate sounds worth checking by ear. They cannot identify instruments in an unknown mix or establish quality on their own.

## Credits

The score builds on the [GameVibing adaptive music skill](https://github.com/andeplane/gamevibing/tree/4472bdc6f9c91a31f5d1df174d7ef6fc786295b5/skills/game-music-adaptive).

The 64 instrument recordings come from [Versilian Studios, VSCO 2 Community Edition](https://versilian-studios.com/vsco-community/) under [CC0](https://github.com/sgossner/VSCO-2-CE/blob/440300901dfe9275fd84e0b7763af1f8443ae62e/LICENSE). The [sample manifest](public/recordings/index.json) lists the original files, edits and tuning.
