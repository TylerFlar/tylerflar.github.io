"""Replay recorded, de-identified phantom observations with two graph identity rules.
Run with the environment of endonav-exploration at f70780d. This reruns only
the graph layer. It does not assign anatomical labels or re-run the networks.
"""

import argparse
import json
import sys
from pathlib import Path
from types import SimpleNamespace


def frame_ids(log, capacity):
    """Resolve each archived position against the buffer *before* that frame's insert."""
    buffer = []
    for i, observation in enumerate(log):
        assert observation["frame_idx"] == i
        match = observation["place_recognition"]
        slot = match["matched_keyframe_idx"]
        assert slot is None or 0 <= slot < len(buffer)
        frame = buffer[slot] if slot is not None else None
        if match["is_new_keyframe"]:
            if len(buffer) == capacity:
                buffer.pop(0)
            buffer.append(i)
        assert len(buffer) == match["num_keyframes"]
        yield frame


def replay(log, keys, cfg, *, patched=False):
    from endonav.junction import LumenType
    from endonav.state_machine import ExplorationStateMachine

    engine = ExplorationStateMachine(cfg)
    states, changes = [], []
    for obs, key in zip(log, keys, strict=True):
        idx = obs["frame_idx"]
        if not obs["inside_kidney"]:
            states.append("OUTSIDE")
            continue
        if not engine.nodes:
            engine.initialize(idx)
        junction = SimpleNamespace(**obs["junction"])
        junction.confirmed_type = LumenType(junction.confirmed_type)
        place = SimpleNamespace(**obs["place_recognition"])
        # The archived machine compares this field directly with the stored key.
        # Supplying the frame identity instead is the only change in the second pass.
        if not patched:
            place.matched_keyframe_idx = key
        place.matched_frame_idx = key
        state = engine.update(idx, SimpleNamespace(**obs["proximity"]), junction, place)
        states.append(state.value)
        if not changes or changes[-1][1] != engine._last_node_id:
            changes.append([idx, engine._last_node_id])
    return states, {
        "nodes": [[n.node_id, n.frame_idx, n.node_type] for n in engine.nodes],
        "edges": [[edge.source, edge.target] for edge in engine.edges],
        "route": changes,
        "unexplored": engine.get_coverage_report()["unexplored_branches"],
    }


def compare(log):
    from endonav.config import Config

    config = Config()
    slots = [row["place_recognition"]["matched_keyframe_idx"] for row in log]
    frames = list(frame_ids(log, config.max_keyframes))
    recorded, old = replay(log, slots, config)
    assert recorded == [row["state"] for row in log]
    stable, new = replay(log, frames, config)
    changed = [
        i for i, (a, b) in enumerate(zip(recorded, stable, strict=True)) if a != b
    ]
    segments = []
    for i in changed:
        if (
            not segments
            or i != segments[-1][1] + 1
            or segments[-1][2:] != [recorded[i], stable[i]]
        ):
            segments.append([i, i, recorded[i], stable[i]])
        else:
            segments[-1][1] = i
    assert (len(log), len(changed)) == (8436, 61)
    assert old["route"][:4] == [[1369, 0], [1959, 1], [2280, 2], [2497, 1]]
    assert new["route"][:4] == [[1369, 0], [1959, 1], [2280, 2], [2497, 3]]
    assert old["unexplored"] == 2 and new["unexplored"] == 4
    visits = [[i, slots[i], frames[i]] for i, _ in old["route"]]
    assert visits[1] == [1959, 199, 1956] and visits[3] == [2497, 199, 2496]
    print(f"{len(log)} frames, {len(changed)} changed state labels", segments)
    return {
        "frames": len(log),
        "differences": len(changed),
        "segments": segments,
        "matches": visits,
        "original": old,
        "stable": new,
    }


def verify_patched(log, expected):
    """Exercise the updated state machine with the original slots intact."""
    from endonav.config import Config

    config = Config()
    ids = frame_ids(log, config.max_keyframes)
    states, graph = replay(log, ids, config, patched=True)
    assert graph == expected["stable"]
    reference = [row["state"] for row in log]
    for first, last, before, after in expected["segments"]:
        for frame in range(first, last + 1):
            assert reference[frame] == before
            reference[frame] = after
    assert len(states) == expected["frames"] and states == reference
    print(
        f"Patched graph and all {len(states)} recorded state labels match the comparison."
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("repo", type=Path)
    parser.add_argument("log", type=Path)
    parser.add_argument(
        "--verify-patched",
        type=Path,
        help="Check a patched checkout against a previously saved trace.json.",
    )
    parser.add_argument(
        "--out",
        type=Path,
        default=Path(__file__).resolve().parents[2] / "src/_data/trace.json",
    )
    args = parser.parse_args()
    sys.path.insert(0, str(args.repo.resolve()))
    log = json.loads(args.log.read_text(encoding="utf-8"))
    if args.verify_patched:
        verify_patched(log, json.loads(args.verify_patched.read_text(encoding="utf-8")))
    else:
        result = compare(log)
        args.out.write_text(json.dumps(result), encoding="utf-8")
