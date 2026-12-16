"""Extract the short piano-roll comparison from the project's three MIDI exports."""

import argparse
import json
from pathlib import Path

import mido


def notes(path):
    track = mido.MidiFile(path)
    active, result = {}, []
    time = 0
    for event in mido.merge_tracks(track.tracks):
        time += event.time
        if event.type == "set_tempo":
            assert event.tempo == 500000  # 120 BPM
        if event.type not in {"note_off", "note_on"}:
            continue
        # The gap covers eighth notes [61, 93). Keep one bar either side.
        tick = round(2 * time / track.ticks_per_beat) - 53
        if event.type == "note_on" and event.velocity:
            active[event.note] = (tick, event.velocity)
        else:
            start, velocity = active.pop(event.note)
            start, end = max(0, start), min(48, tick)
            if end > start:
                result.append([start, end, event.note, velocity])
    return sorted(result)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("examples", type=Path)
    directory = parser.parse_args().examples
    sample = notes(directory / "example_corrupted.mid")
    assert all(a >= 40 or b <= 8 for a, b, *_ in sample)
    data = {"context": sample}
    for key, filename in [
        ("repair", "generated_repair"),
        ("reference", "original_reference"),
    ]:
        events = notes(directory / f"example_{filename}.mid")
        data[key] = [
            [max(8, a), min(40, b), p, v] for a, b, p, v in events if b > 8 and a < 40
        ]
        print(f"{key}: {len(data[key])} note spans in the missing four bars")
    all_notes = [n[2] for part in data.values() for n in part]
    print("MIDI pitch range", min(all_notes), max(all_notes))
    dest = Path(__file__).resolve().parents[2] / "src/_data/music.json"
    dest.write_text(json.dumps(data, separators=(",", ":")) + "\n", encoding="utf-8")
