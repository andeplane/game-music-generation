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


def db(power):
    return 10 * np.log10(np.maximum(power, 1e-12))


def rounded(number):
    return round(float(number), 2)


def read_pcm(name, meta):
    with wave.open(str(AUDIO / (name + ".wav")), "rb") as wav:
        rate = wav.getframerate()
        if (rate, wav.getnchannels(), wav.getsampwidth()) != (meta["sampleRate"], 2, 2):
            raise ValueError(f"{name}: expected matching 16-bit stereo PCM")
        if wav.getnframes() != round(rate * meta["duration"]):
            raise ValueError(f"{name}: render length does not match event log")
        pcm = np.frombuffer(wav.readframes(wav.getnframes()), dtype="<i2")
    if pcm.size != 2 * round(rate * meta["duration"]) or not np.any(pcm):
        raise ValueError(f"{name}: missing or silent PCM")
    return pcm.reshape(-1, 2).astype(np.float32) / 32768


def pitch(note):
    return PITCH[note % 12] + str(note // 12 - 1)


def written_gaps(notes, start, end):
    """Complement of the union of written spans, clipped to this section."""
    gaps = []
    cursor = start
    for note in notes:
        onset = max(start, min(end, note["time"]))
        off = min(end, note["time"] + note["duration"])
        if onset > cursor:
            gaps.append(onset - cursor)
        cursor = max(cursor, off)
    if cursor < end:
        gaps.append(end - cursor)
    return gaps


def score_summary(events, bar_time):
    written = [n for n in events if not n["pivot"]]
    cello = [n for n in written if n["voice"] == "cello"]
    pitches = [n["midi"] for n in cello]
    intervals = np.abs(np.diff(pitches))
    gaps = written_gaps(cello, 0, 60)
    sections = {}
    for mood, start, end in SECTIONS:
        notes = [n for n in written if n["mood"] == mood]
        part = [n for n in notes if n["voice"] == "cello"]
        classes = sorted({n["midi"] % 12 for n in notes if n["voice"] != "drums"})
        sections[mood] = {
            "firstScoreBar": notes[0]["scoreBar"],
            "pitchClasses": [PITCH[i] for i in classes],
            "bass": [pitch(n["midi"]) for n in notes if n["voice"] == "bass"],
            "notesPerBar": rounded(len(notes) * bar_time / (end - start)),
            "celloNotes": len(part),
            "celloRestSeconds": rounded(sum(written_gaps(cello, start, end))),
        }
    return {
        "notes": len(written),
        "transitionPivots": len(events) - len(written),
        "celloNotes": len(cello),
        "celloRange": [pitch(min(pitches)), pitch(max(pitches))],
        "celloArticulations": dict(Counter(n["articulation"] for n in cello)),
        "celloMedianDurationMs": rounded(np.median([n["duration"] for n in cello]) * 1000),
        "celloIntervals": {
            "unison": int(sum(intervals == 0)),
            "oneOrTwoSemitones": int(sum((intervals >= 1) & (intervals <= 2))),
            "threeToSix": int(sum((intervals >= 3) & (intervals <= 6))),
            "sevenOrMore": int(sum(intervals >= 7)),
        },
        "celloRestSeconds": rounded(sum(gaps)),
        "celloGapsAtLeast250ms": sum(gap >= 0.25 for gap in gaps),
        "longestCelloGapSeconds": rounded(max(gaps, default=0)),
        "sections": sections,
    }


def mix_summary(stereo, rate):
    music = stereo[:60 * rate]
    power = (music ** 2).mean(axis=1)
    windows = power.reshape(600, -1).mean(axis=1)
    jumps = {}
    for mood, start, _ in SECTIONS[1:]:
        point = rate * start
        width = rate // 2
        jumps[mood] = rounded(db(power[point:point + width].mean()) -
                              db(power[point - width:point].mean()))
    return {
        "rmsDbFS": rounded(db(power.mean())),
        "peakDbFS": rounded(db(np.max(np.abs(music)) ** 2)),
        "range100msP90MinusP10Db": rounded(np.ptp(np.percentile(db(windows), [10, 90]))),
        "levelChangeAcrossBoundaryDb": jumps,
    }


def band_power(signal, rate, hz):
    """Mean of scale-corrected Morlet powers at the requested centers."""
    scales = pywt.central_frequency(MORLET) * rate / np.asarray(hz)
    coeff, _ = pywt.cwt(signal, scales, MORLET, sampling_period=1 / rate, method="fft")
    return ((np.abs(coeff) ** 2) / scales[:, None]).mean(axis=0)


def measure_cello(stereo, rate, events):
    mono = stereo.mean(axis=1)
    # Keep the low-frequency CWT scales small. Low-pass at 1.8 kHz before
    # decimation by eight (new Nyquist 2.76 kHz at the render's 44.1 kHz).
    taps = np.sinc(2 * 1800 / rate * np.arange(-96, 97)) * np.kaiser(193, 9)
    low = np.convolve(mono, taps / taps.sum(), mode="same")[::8]
    cello = [n for n in events if n["voice"] == "cello"]
    results = []
    for note in cello:
        t = note["time"]
        # Require full wavelet context and avoid nearby score attacks or
        # overlapping transition cello. Normal releases and reverb remain.
        if note["pivot"] or t < 0.35 or note["duration"] < 0.16:
            continue
        if any(n is not note and abs(n["time"] - t) < 0.18 for n in cello):
            continue
        if any(n["pivot"] and n["time"] < t < n["time"] + n["duration"] for n in cello):
            continue

        def measure(signal, fs, bands):
            center, half = round(t * fs), round(0.35 * fs)
            power = band_power(signal[center - half:center + half], fs, bands)

            def level(start_ms, end_ms):
                a = half + round(fs * start_ms / 1000)
                b = half + round(fs * end_ms / 1000)
                return db(power[a:b].mean())

            return level

        f0 = 440 * 2 ** ((note["midi"] - 69) / 12)
        near = measure(low, rate / 8, [f0, 2 * f0, 3 * f0])
        high = measure(mono, rate, np.geomspace(1800, 5000, 6))
        high_peak = max(high(a, a + 10) for a in range(0, 70, 10))
        body = mono[round((t + 0.06) * rate):round((t + 0.16) * rate)]
        results.append({
            "bodyDbFS": db(np.mean(body ** 2)),
            "time": round(t, 3),
            "note": pitch(note["midi"]),
            "articulation": note["articulation"],
            "nearRiseDb": near(60, 160) - near(-130, -30),
            "highPeakVsBodyDb": high_peak - high(90, 160),
        })

    if not results:
        raise ValueError("No eligible cello events")
    rise = np.array([r["nearRiseDb"] for r in results])
    attacks = np.array([r["highPeakVsBodyDb"] for r in results])
    bodies = np.array([r["bodyDbFS"] for r in results])
    strongest = sorted(results, key=lambda r: -r["highPeakVsBodyDb"])[:3]
    return {
        "eligible": len(results),
        "bodyMedianDbFS": rounded(np.median(bodies)),
        "bodyRangeP90MinusP10Db": rounded(np.ptp(np.percentile(bodies, [10, 90]))),
        "eligibleByArticulation": dict(Counter(r["articulation"] for r in results)),
        "nearRiseOver3Db": int(sum(rise > 3)),
        "nearRiseMedianDb": rounded(np.median(rise)),
        "highPeakVsBodyMedianDb": rounded(np.median(attacks)),
        "highPeakVsBodyP90Db": rounded(np.percentile(attacks, 90)),
        "highPeakVsBodyOver6Db": int(sum(attacks > 6)),
        "auditionLargestContrasts": [
            {**row, "bodyDbFS": rounded(row["bodyDbFS"]), "nearRiseDb": rounded(row["nearRiseDb"]),
             "highPeakVsBodyDb": rounded(row["highPeakVsBodyDb"])}
            for row in strongest
        ],
    }


def main():
    reports = {k: json.loads((AUDIO / (k + ".json")).read_text()) for k in ("before", "after")}
    settings = {key: reports["before"][key] for key in
                ("track", "seed", "sampleRate", "bpm", "barTime", "duration")}
    if any(reports["after"][key] != value for key, value in settings.items()):
        raise ValueError("Render settings differ")
    if settings["track"] != "return" or settings["seed"] != 71 or settings["barTime"] != 2.5:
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
        rate, events = meta["sampleRate"], meta["events"]
        score = score_summary(events, meta["barTime"])
        mix = mix_summary(read_pcm(name, meta), rate)
        cwt = measure_cello(read_pcm(name + "-cello", meta), rate, events)
        output[name] = {"samples": meta["samples"], "score": score, "mix": mix, "celloCwt": cwt}
        print(f"{name}: {score['notes']} notes, {score['celloRestSeconds']} s written cello gaps, "
              f"{mix['rmsDbFS']} dBFS mix RMS. Cello CWT {cwt['nearRiseOver3Db']}/{cwt['eligible']} "
              f"near-pitch rises >3 dB, median high attack/body {cwt['highPeakVsBodyMedianDb']} dB.")
    (AUDIO / "analysis.json").write_text(json.dumps(output, indent=2, allow_nan=False) + "\n")


if __name__ == "__main__":
    main()
