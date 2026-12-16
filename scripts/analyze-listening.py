"""Compare the matched Tides renders. Run after scripts/render-listening.mjs.

    python3 -m pip install numpy PyWavelets
    python3 scripts/analyze-listening.py

This is a score-guided test of one cue, not transcription, onset detection,
source separation or a listening score. The accompaniment, note choices and
performances may all change together. A quieter transient alone is not better.
"""

import json
import wave
from collections import Counter
from pathlib import Path

import numpy as np
import pywt

AUDIO = Path(__file__).resolve().parents[1] / ".qa" / "audio"
PITCH = "C C# D Eb E F F# G Ab A Bb B".split()
MORLET = "cmor1.5-1.0"
SECTIONS = [("calm", 0, 40), ("mystery", 40, 50), ("relief", 50, 60)]

# The reference render fixes the score, clock and sampling conventions.
REFERENCE_SEED = 71
REFERENCE_BAR_SECONDS = 2.5
MUSIC_SECONDS = SECTIONS[-1][2]
MS_PER_SECOND = 1000
MIX_WINDOWS_PER_SECOND = 10
MIX_WINDOWS = MUSIC_SECONDS * MIX_WINDOWS_PER_SECOND
PCM_SCALE = 1 << 15
DB_PER_DECADE = 10
POWER_FLOOR = 1e-12
OCTAVE = len(PITCH)
A4_MIDI = 69
A4_HZ = 440
MEDIUM_INTERVAL = (3, 6)
LONG_GAP_SECONDS = 0.25
PERCENTILES = (10, 90)

# Measure each onset against the same slice of audio in both renders.
CONTEXT_SECONDS = 0.35
NEARBY_ONSET_SECONDS = 0.18
BODY_MS = (60, 160)
BEFORE_MS = (-130, -30)
HIGH_BODY_MS = (90, BODY_MS[1])
BIN_MS = 10
ATTACK_MS = 70
BODY_START, BODY_END = (ms / MS_PER_SECOND for ms in BODY_MS)
HARMONICS = (1, 2, 3)
LOWPASS_HZ = 1800
FILTER_RADIUS = 96
KAISER_BETA = 9
DECIMATION = 8
HIGH_BANDS = np.geomspace(LOWPASS_HZ, 5000, 6)
ONSET_DECIMALS = 3
AUDITION_COUNT = 3
RISE_THRESHOLD_DB = 3
ATTACK_THRESHOLD_DB = 6

# Log fields shared by the render reader and the analysis report.
SAMPLE_RATE = "sampleRate"
BAR_TIME = "barTime"
DURATION = "duration"
ONSET = "time"
PIVOT = "pivot"
VOICE = "voice"
CELLO = "cello"
MIDI = "midi"
ARTICULATION = "articulation"
NEAR_RISE = "nearRiseDb"
ATTACK_CONTRAST = "highPeakVsBodyDb"
BODY_LEVEL = "bodyDbFS"


def db(power):
    return DB_PER_DECADE * np.log10(np.maximum(power, POWER_FLOOR))


def rounded(number):
    return round(float(number), 2)


def read_pcm(name, meta):
    with wave.open(str(AUDIO / (name + ".wav")), "rb") as wav:
        rate = wav.getframerate()
        if (rate, wav.getnchannels(), wav.getsampwidth()) != (meta[SAMPLE_RATE], 2, 2):
            raise ValueError(f"{name}: expected matching 16-bit stereo PCM")
        if wav.getnframes() != round(rate * meta[DURATION]):
            raise ValueError(f"{name}: render length does not match event log")
        pcm = np.frombuffer(wav.readframes(wav.getnframes()), dtype="<i2")
    if pcm.size != 2 * round(rate * meta[DURATION]) or not np.any(pcm):
        raise ValueError(f"{name}: missing or silent PCM")
    return pcm.reshape(-1, 2).astype(np.float32) / PCM_SCALE


def pitch(note):
    return PITCH[note % OCTAVE] + str(note // OCTAVE - 1)


def written_gaps(notes, start, end):
    """Complement of the union of written spans, clipped to this section."""
    gaps = []
    cursor = start
    for note in notes:
        onset = max(start, min(end, note[ONSET]))
        off = min(end, note[ONSET] + note[DURATION])
        if onset > cursor:
            gaps.append(onset - cursor)
        cursor = max(cursor, off)
    if cursor < end:
        gaps.append(end - cursor)
    return gaps


def score_summary(events, bar_time):
    written = [n for n in events if not n[PIVOT]]
    cello = [n for n in written if n[VOICE] == CELLO]
    pitches = [n[MIDI] for n in cello]
    intervals = np.abs(np.diff(pitches))
    min_medium, max_medium = MEDIUM_INTERVAL
    gaps = written_gaps(cello, 0, MUSIC_SECONDS)
    sections = {}
    for mood, start, end in SECTIONS:
        notes = [n for n in written if n["mood"] == mood]
        part = [n for n in notes if n[VOICE] == CELLO]
        classes = sorted({n[MIDI] % OCTAVE for n in notes if n[VOICE] != "drums"})
        sections[mood] = {
            "firstScoreBar": notes[0]["scoreBar"],
            "pitchClasses": [PITCH[i] for i in classes],
            "bass": [pitch(n[MIDI]) for n in notes if n[VOICE] == "bass"],
            "notesPerBar": rounded(len(notes) * bar_time / (end - start)),
            "celloNotes": len(part),
            "celloRestSeconds": rounded(sum(written_gaps(cello, start, end))),
        }
    return {
        "notes": len(written),
        "transitionPivots": len(events) - len(written),
        "celloNotes": len(cello),
        "celloRange": [pitch(min(pitches)), pitch(max(pitches))],
        "celloArticulations": dict(Counter(n[ARTICULATION] for n in cello)),
        "celloMedianDurationMs": rounded(np.median([n[DURATION] for n in cello]) * MS_PER_SECOND),
        "celloIntervals": {
            "unison": int(sum(intervals == 0)),
            "oneOrTwoSemitones": int(sum((intervals >= 1) & (intervals <= 2))),
            "threeToSix": int(sum((intervals >= min_medium) & (intervals <= max_medium))),
            "sevenOrMore": int(sum(intervals > max_medium)),
        },
        "celloRestSeconds": rounded(sum(gaps)),
        "celloGapsAtLeast250ms": sum(gap >= LONG_GAP_SECONDS for gap in gaps),
        "longestCelloGapSeconds": rounded(max(gaps, default=0)),
        "sections": sections,
    }


def mix_summary(stereo, rate):
    music = stereo[:MUSIC_SECONDS * rate]
    power = (music ** 2).mean(axis=1)
    windows = power.reshape(MIX_WINDOWS, -1).mean(axis=1)
    jumps = {}
    for mood, start, _ in SECTIONS[1:]:
        point = rate * start
        width = rate // 2
        jumps[mood] = rounded(db(power[point:point + width].mean()) -
                              db(power[point - width:point].mean()))
    return {
        "rmsDbFS": rounded(db(power.mean())),
        "peakDbFS": rounded(db(np.max(np.abs(music)) ** 2)),
        "range100msP90MinusP10Db": rounded(np.ptp(np.percentile(db(windows), PERCENTILES))),
        "levelChangeAcrossBoundaryDb": jumps,
    }


def band_power(signal, rate, hz):
    """Mean of scale-corrected Morlet powers at the requested centers."""
    scales = pywt.central_frequency(MORLET) * rate / np.asarray(hz)
    coeff, _ = pywt.cwt(signal, scales, MORLET, sampling_period=1 / rate, method="fft")
    return ((np.abs(coeff) ** 2) / scales[:, None]).mean(axis=0)


def eligible(note, cello):
    # Require full wavelet context and avoid nearby score attacks or
    # overlapping transition cello. Normal releases and reverb remain.
    t = note[ONSET]
    if note[PIVOT] or t < CONTEXT_SECONDS or note[DURATION] < BODY_END:
        return False
    if any(n is not note and abs(n[ONSET] - t) < NEARBY_ONSET_SECONDS for n in cello):
        return False
    return not any(n[PIVOT] and n[ONSET] < t < n[ONSET] + n[DURATION] for n in cello)


def measure_note(mono, low, rate, note):
    t = note[ONSET]

    def measure(signal, fs, bands):
        center, half = round(t * fs), round(CONTEXT_SECONDS * fs)
        power = band_power(signal[center - half:center + half], fs, bands)

        def level(start_ms, end_ms):
            a = half + round(fs * start_ms / MS_PER_SECOND)
            b = half + round(fs * end_ms / MS_PER_SECOND)
            return db(power[a:b].mean())

        return level

    f0 = A4_HZ * 2 ** ((note[MIDI] - A4_MIDI) / OCTAVE)
    near = measure(low, rate / DECIMATION, [h * f0 for h in HARMONICS])
    high = measure(mono, rate, HIGH_BANDS)
    high_peak = max(high(a, a + BIN_MS) for a in range(0, ATTACK_MS, BIN_MS))
    body = mono[round((t + BODY_START) * rate):round((t + BODY_END) * rate)]
    return {
        BODY_LEVEL: db(np.mean(body ** 2)),
        ONSET: round(t, ONSET_DECIMALS),
        "note": pitch(note[MIDI]),
        ARTICULATION: note[ARTICULATION],
        NEAR_RISE: near(*BODY_MS) - near(*BEFORE_MS),
        ATTACK_CONTRAST: high_peak - high(*HIGH_BODY_MS),
    }


def measure_cello(stereo, rate, events):
    mono = stereo.mean(axis=1)
    # Keep the low-frequency CWT scales small. Low-pass at 1.8 kHz before
    # decimation by eight (new Nyquist 2.76 kHz at the render's 44.1 kHz).
    offsets = np.arange(-FILTER_RADIUS, FILTER_RADIUS + 1)
    taps = np.sinc(2 * LOWPASS_HZ / rate * offsets) * np.kaiser(len(offsets), KAISER_BETA)
    low = np.convolve(mono, taps / taps.sum(), mode="same")[::DECIMATION]
    cello = [n for n in events if n[VOICE] == CELLO]
    results = [measure_note(mono, low, rate, note) for note in cello if eligible(note, cello)]

    if not results:
        raise ValueError("No eligible cello events")
    rise = np.array([r[NEAR_RISE] for r in results])
    attacks = np.array([r[ATTACK_CONTRAST] for r in results])
    bodies = np.array([r[BODY_LEVEL] for r in results])
    strongest = sorted(results, key=lambda r: -r[ATTACK_CONTRAST])[:AUDITION_COUNT]
    return {
        "eligible": len(results),
        "bodyMedianDbFS": rounded(np.median(bodies)),
        "bodyRangeP90MinusP10Db": rounded(np.ptp(np.percentile(bodies, PERCENTILES))),
        "eligibleByArticulation": dict(Counter(r[ARTICULATION] for r in results)),
        "nearRiseOver3Db": int(sum(rise > RISE_THRESHOLD_DB)),
        "nearRiseMedianDb": rounded(np.median(rise)),
        "highPeakVsBodyMedianDb": rounded(np.median(attacks)),
        "highPeakVsBodyP90Db": rounded(np.percentile(attacks, PERCENTILES[1])),
        "highPeakVsBodyOver6Db": int(sum(attacks > ATTACK_THRESHOLD_DB)),
        "auditionLargestContrasts": [
            {**row, BODY_LEVEL: rounded(row[BODY_LEVEL]), NEAR_RISE: rounded(row[NEAR_RISE]),
             ATTACK_CONTRAST: rounded(row[ATTACK_CONTRAST])}
            for row in strongest
        ],
    }


def main():
    reports = {k: json.loads((AUDIO / (k + ".json")).read_text()) for k in ("before", "after")}
    settings = {key: reports["before"][key] for key in
                ("track", "seed", SAMPLE_RATE, "bpm", BAR_TIME, DURATION)}
    if any(reports["after"][key] != value for key, value in settings.items()):
        raise ValueError("Render settings differ")
    if (settings["track"] != "return" or settings["seed"] != REFERENCE_SEED
            or settings[BAR_TIME] != REFERENCE_BAR_SECONDS):
        raise ValueError("Expected The Long Return, seed 71, 2.5-second bars")

    output = {
        "settings": settings,
        "versions": {"numpy": np.__version__, "pywavelets": pywt.__version__},
        "method": [
            "0–40 s calm, 40–50 mystery, 50–60 relief. Exclude the five-second tail.",
            "Written note counts and rest times exclude pivot notes. Rests ignore audio decay.",
            "Mix levels use stereo mean-square PCM, not loudness units. Boundary change compares adjacent half-seconds.",
            "Solo cello, mono sum divided by two. Morlet cmor1.5-1.0 power divided by scale, then averaged over centers.",
            "Body RMS measures mono PCM 60–160 ms after each eligible written onset.",
            "Near rise compares 60–160 ms after with 130–30 ms before at written f0, 2f0 and 3f0 (A4=440).",
            "High contrast compares strongest of seven 10 ms bins in first 70 ms with 90–160 ms at six log-spaced centers from 1.8 to 5 kHz.",
            "Exclude opening 350 ms, written lengths below 160 ms, another cello onset within 180 ms and active cello pivots.",
            "3 and 6 dB flags are inspection aids. A faint body can raise a contrast ratio.",
            "Groups vary in note choice and articulation. Overlap, room tails, ties and bow timing affect ratios.",
            "The score supplies the pitch and time labels. No independent pitch, onset or quality verdict.",
        ],
    }
    for name, meta in reports.items():
        rate, events = meta[SAMPLE_RATE], meta["events"]
        score = score_summary(events, meta[BAR_TIME])
        mix = mix_summary(read_pcm(name, meta), rate)
        cwt = measure_cello(read_pcm(name + "-cello", meta), rate, events)
        output[name] = {"samples": meta["samples"], "score": score, "mix": mix, "celloCwt": cwt}
        print(f"{name}: {score['notes']} notes, {score['celloRestSeconds']} s written cello gaps, "
              f"{mix['rmsDbFS']} dBFS mix RMS. Cello CWT {cwt['nearRiseOver3Db']}/{cwt['eligible']} "
              f"near-pitch rises >3 dB, median high attack/body {cwt['highPeakVsBodyMedianDb']} dB.")
    (AUDIO / "analysis.json").write_text(json.dumps(output, indent=2, allow_nan=False) + "\n")


if __name__ == "__main__":
    main()
