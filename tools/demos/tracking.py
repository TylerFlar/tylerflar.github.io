"""Extract the team's Spot comparison and rerun the AGMM pixel model on its left half.

Pass the BOM SDW slide export, an unmodified baboon-agmm checkout and a work directory.
Requires a C++ compiler with OpenMP, OpenCV-Python, NumPy and FFmpeg.
"""

import argparse
import gzip
import json
import os
import subprocess
from pathlib import Path
from zipfile import ZipFile

import cv2
import numpy as np

DEST = Path(__file__).resolve().parents[2] / "src/assets/demos"


def run(*args, **kwargs):
    subprocess.run(args, check=True, **kwargs)


def ff(*args):
    run("ffmpeg", "-loglevel", "error", "-y", *args)


def masks(root, work, gif):
    for name in ("src/Mixture.cpp", "include/Mixture.h", "include/Gaussian.h"):
        target = work / name
        target.parent.mkdir(exist_ok=True, parents=True)
        # The model itself uses only the STL. Keep the original code, replacing
        # its unused OpenCV umbrella header with standard library headers.
        model = (root / name).read_text(encoding="utf-8")
        target.write_text(
            model.replace(
                "#include <opencv2/opencv.hpp>",
                "#include <vector>\n#include <algorithm>\n#include <cmath>",
            ),
            encoding="utf-8",
        )
    params = [
        line
        for line in (root / "src/AGMM.cpp").read_text(encoding="utf-8").splitlines()
        if line.startswith(("const double BM_", "const int BM_"))
    ]
    assert len(params) == 6
    (work / "settings.h").write_text("\n".join(params), encoding="utf-8")
    exe = work / ("model.exe" if os.name == "nt" else "model")
    run(
        "g++",
        "-O3",
        "-fopenmp",
        "-std=gnu++17",
        "-D_USE_MATH_DEFINES",
        "-I",
        work,
        work / "src/Mixture.cpp",
        Path(__file__).with_name("foreground.cpp"),
        "-o",
        exe,
    )
    ff(
        "-i",
        gif,
        "-vf",
        "fps=30,crop=300:338:0:0",
        "-pix_fmt",
        "bgr24",
        "-f",
        "rawvideo",
        work / "crop.raw",
    )
    crop = np.memmap(work / "crop.raw", dtype=np.uint8, mode="r").reshape(
        300, 338, 300, 3
    )
    with (work / "frames.y").open("wb") as f:
        for bgr in crop:
            cv2.GaussianBlur(cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY), (3, 3), 0).tofile(f)
    for n in ("", "5"):
        run(
            exe,
            work / "frames.y",
            work / f"masks{n}.y",
            *([n] if n else []),
            env={**os.environ, "OMP_NUM_THREADS": "6"},
        )


def pack(work):
    # Frame 0 initializes the model. Keep each pixel count and a lossless
    # selection of the masks before shadow removal or morphological opening.
    indices = sorted(set(range(1, 300, 5)) | {156, 157, 158, 180, 200, 299})
    summary = {"frames": indices}
    for n in ("", "5"):
        binary = np.memmap(work / f"masks{n}.y", dtype=np.uint8, mode="r").reshape(
            300, 338, 300
        )
        counts = np.count_nonzero(binary, axis=(1, 2))
        summary[n or "100"] = counts[1:].tolist()
        if n:
            assert np.flatnonzero(counts[1:] < 101400)[0] + 1 == 157
            assert counts[-1] == 462
            raw = np.packbits(binary[indices], axis=None).tobytes()
            (DEST / "foreground.bits").write_bytes(gzip.compress(raw, mtime=0))
        else:
            assert all(counts[1:] == 101400)
    (DEST / "foreground.json").write_text(
        json.dumps(summary, separators=(",", ":")), encoding="utf-8"
    )


def encode(gif):
    # Only the playback copy is denoised for compression. Measurement uses
    # the original GIF frames above, including the compression artefacts.
    filters = "fps=18,hqdn3d=4.0:4.5:8:8,scale=512:-2:flags=lanczos"
    video = ["-i", gif, "-an", "-vf", filters, "-pix_fmt", "yuv420p", "-g", "36"]
    ff(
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
        "37",
        "-b:v",
        "0",
        DEST / "spot.webm",
    )
    ff(
        *video,
        "-c:v",
        "libx264",
        "-preset",
        "slow",
        "-crf",
        "25",
        "-movflags",
        "+faststart",
        DEST / "spot.mp4",
    )
    ff(
        "-ss",
        "1.3",
        "-i",
        DEST / "spot.webm",
        "-frames:v",
        "1",
        "-quality",
        "85",
        DEST / "spot-poster.webp",
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("deck", type=Path)
    p.add_argument("model", type=Path)
    p.add_argument("work", type=Path)
    p.add_argument("--reuse-masks", action="store_true")
    options = p.parse_args()
    scratch = options.work.resolve()
    scratch.mkdir(exist_ok=True, parents=True)
    gif = scratch / "spot.gif"
    with ZipFile(options.deck) as deck:
        gif.write_bytes(deck.read("ppt/media/image27.gif"))
    DEST.mkdir(parents=True, exist_ok=True)
    if not options.reuse_masks:
        masks(options.model, scratch, gif)
    pack(scratch)
    encode(gif)
