"""Encode the simulator pass and a saved run of the phantom exploration pipeline.

python scope.py --renders path/to/render_scope_output --exploration path/to/lower_pole_trial1
Either input can be regenerated independently. Requires ffmpeg with VP9 and x264.
"""

import argparse
import itertools
import json
import statistics
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DEST = ROOT / "src/assets/demos"


def encode(name, input_args, poster, fps, width, frames=None):
    def run(*args):
        command = ["ffmpeg", "-loglevel", "error", "-y", *args]
        subprocess.run(command, check=True, input=frames)

    video = [
        *input_args,
        "-an",
        "-vf",
        f"scale={width}:-2:flags=lanczos",
        "-pix_fmt",
        "yuv420p",
        "-g",
        str(fps * 2),
    ]
    run(
        *video,
        "-c:v",
        "libvpx-vp9",
        "-cpu-used",
        "2",
        "-row-mt",
        "1",
        "-threads",
        "6",
        "-crf",
        "30",
        "-b:v",
        "0",
        DEST / f"{name}.webm",
    )
    run(
        *video,
        "-c:v",
        "libx264",
        "-preset",
        "slow",
        "-crf",
        "23",
        "-movflags",
        "+faststart",
        DEST / f"{name}.mp4",
    )
    run(
        "-i",
        poster,
        "-frames:v",
        "1",
        "-vf",
        f"scale={width}:-2",
        "-quality",
        "83",
        DEST / f"{name}-poster.webp",
    )


def check_loop(path):
    """Catch a visible jump in the decoded movie, including encoding artifacts."""
    size = 96 * 72
    raw = subprocess.check_output(
        [
            "ffmpeg",
            "-loglevel",
            "error",
            "-i",
            path,
            "-vf",
            "scale=96:72:flags=area",
            "-pix_fmt",
            "gray",
            "-f",
            "rawvideo",
            "-",
        ]
    )
    if len(raw) != 570 * size:
        raise ValueError(f"Expected 570 decoded frames in {path}")
    frames = [raw[k : k + size] for k in range(0, len(raw), size)]

    def distance(a, b):
        return sum(abs(x - y) for x, y in zip(a, b, strict=True)) / size

    join = distance(frames[-1], frames[0])
    typical = statistics.median(distance(a, b) for a, b in itertools.pairwise(frames))
    print(f"{path.name} mean luma change: {join:.3f} across seam, {typical:.3f} median")
    if join > max(1, typical):
        raise ValueError("Loop boundary is more visible than an ordinary frame step")


def explore(folder):
    start, stop, stride = 2130, 2730, 5
    report = json.loads((folder / "exploration_log.json").read_text(encoding="utf-8"))
    indices = range(start, stop, stride)
    fps = round(
        (stop - start)
        / (report[stop]["timestamp_sec"] - report[start]["timestamp_sec"])
        / stride
    )
    assert fps == 12

    def jpg(idx):
        return folder / "frames" / f"frame_{idx:06}.jpg"

    frames = b"".join(jpg(i).read_bytes() for i in indices)
    encode(
        "explore",
        [
            "-f",
            "image2pipe",
            "-framerate",
            str(fps),
            "-vcodec",
            "mjpeg",
            "-i",
            "pipe:0",
        ],
        jpg(2495),
        fps,
        864,
        frames,
    )
    events = [
        [i, report[i]["state"]]
        for i in range(start, stop)
        if i == start or report[i]["state"] != report[i - 1]["state"]
    ]
    output = {
        "first": start,
        "poster": 2495,
        "fps": fps,
        "stride": stride,
        "states": events,
        "counts": [report[i]["junction"]["blob_count"] for i in indices],
    }
    (ROOT / "src/_data/explore.json").write_text(json.dumps(output), encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--renders", type=Path)
    parser.add_argument("--exploration", type=Path)
    args = parser.parse_args()
    DEST.mkdir(exist_ok=True, parents=True)
    if args.renders:
        assert len(list(args.renders.glob("scope_????.png"))) == 570
        encode(
            "scope",
            ["-framerate", "30", "-i", args.renders / "scope_%04d.png"],
            args.renders / "scope_0165.png",
            30,
            576,
        )
        for suffix in ("webm", "mp4"):
            check_loop(DEST / f"scope.{suffix}")
    if args.exploration:
        explore(args.exploration)
