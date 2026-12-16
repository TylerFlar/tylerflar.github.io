"""Pack an Open3D DROID-SLAM export for the in-article point cloud. Requires NumPy."""

import sys
from pathlib import Path

import numpy as np


def load(path):
    with path.open("rb") as src:
        header = []
        while True:
            line = src.readline().strip().decode("ascii")
            if not line or line == "end_header":
                break
            header.append(line)
        assert "format binary_little_endian 1.0" in header
        assert [s.split()[1:] for s in header if s.startswith("property ")] == [
            ["double", axis] for axis in "xyz"
        ] + [["uchar", color] for color in ("red", "green", "blue")]
        n = int(next(s.split()[-1] for s in header if s.startswith("element vertex")))
        return np.fromfile(src, dtype=[("xyz", "<f8", 3), ("rgb", "u1", 3)], count=n)


def pack(vertices):
    # Align the longest extent with the article. Keep the reconstruction's
    # proportions and even its disconnected fragments. No surface fitting.
    xyz = vertices["xyz"].astype(np.float32)
    xyz -= xyz.mean(axis=0, dtype=np.float64)
    basis = np.linalg.eigh(xyz.T @ xyz)[1][:, ::-1]
    if np.linalg.det(basis) < 0:
        basis[:, 2] *= -1
    xyz = xyz @ basis
    bounds = np.ptp(xyz, axis=0)
    xyz -= xyz.min(axis=0) + bounds / 2
    # Give sparse fragments the same spatial resolution as dense ones.
    cell = np.floor((xyz - xyz.min(axis=0)) * (163 / bounds.max())).astype(np.int32)
    key = cell @ np.array([1, 256, 65536], dtype=np.int32)
    _, subset = np.unique(key, return_index=True)
    xyz = xyz[subset]
    rgb = vertices["rgb"][subset].astype(np.uint16)
    out = np.empty((len(rgb), 5), dtype=np.uint8)
    out[:, :3] = np.rint(xyz * (254 / bounds.max()) + 127)
    # RGB565, big-endian. Interleaved records make the decoder independent of NumPy.
    out[:, 3] = (rgb[:, 0] & 248) | (rgb[:, 1] >> 5)
    out[:, 4] = ((rgb[:, 1] & 28) << 3) | (rgb[:, 2] >> 3)
    return out


if __name__ == "__main__":
    points = load(Path(sys.argv[1]))
    data = pack(points)
    print(f"{len(points):,} vertices -> {len(data):,} samples, {data.nbytes:,} bytes")
    data.tofile(Path(__file__).resolve().parents[2] / "src/assets/demos/kidney.bin")
