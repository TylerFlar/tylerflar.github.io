"""Read annotated confusion matrices from the saved CSE 158R notebook.
The reports kept PNGs of the plots, not the arrays. Match digits from the same
font and verify the recovered cells against the heatmap and the printed report.
"""

import base64
import json
import re
import sys
from pathlib import Path

import cv2
import numpy as np

nb = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))["cells"]


def matrix(i):
    pic = base64.b64decode(nb[i]["outputs"][0]["data"]["image/png"])
    return cv2.imdecode(np.frombuffer(pic, np.uint8), cv2.IMREAD_COLOR)


def stamps(im):
    left, top, w, h = (
        (105, 31, 1014, 1056) if im.shape[0] > 1000 else (105, 30, 744, 770)
    )
    for row in range(19):
        for col in range(19):
            y, x = round(top + (row + 0.5) * h / 19), round(left + (col + 0.5) * w / 19)
            tile = im[y - 15 : y + 15, x - 18 : x + 18].astype(float)
            delta = np.linalg.norm(tile - tile[0, 0], axis=2)
            a = delta / delta.max()
            yy, xx = np.nonzero(a > 0.08)
            yield a[yy.min() : yy.max() + 1, xx.min() : xx.max() + 1]


allpix = list(stamps(matrix(52)))
# Known single-digit cells from the tuned forest figure.
glyphs = [
    allpix[i]
    for i in [12, 5, 1, 4, 2, 19 + 12, 19 + 15, 6 * 19 + 6, 19 + 8, 4 * 19 + 9]
]


def read(a):
    width = a.shape[1]
    count = int(width > 11) + int(width > 20) + 1
    digits = []
    for i in range(count):
        scores = []
        for value, g in enumerate(glyphs):
            gw = g.shape[1]
            x = round(((width - 1) / 2 + (i - (count - 1) / 2) * 8.25) - (gw - 1) / 2)
            best = 1e5
            if count == 1:
                if gw != width:
                    continue
                best = np.linalg.norm(a - g)
            else:
                for k in range(max(0, x - 3), min(width - gw, x + 3) + 1):
                    score = np.linalg.norm(a[:, k : k + gw] - g)
                    best = min(best, score)
            scores.append((best, value))
        digits.append(min(scores)[1])
    return int("".join(map(str, digits)))


models = {}
genres = []
for i, name in [
    (52, "Tuned random forest"),
    (76, "Voting ensemble"),
    (28, "XGBoost"),
    (25, "SVM"),
    (22, "Random forest"),
    (18, "Baseline"),
]:
    rows = np.array([read(tile) for tile in stamps(matrix(i))]).reshape(19, 19)
    text = "".join(nb[i - 1]["outputs"][0]["text"])
    report = re.findall(
        r"^ +(.+?)\s+(0\.\d+)\s+(0\.\d+)\s+(0\.\d+)\s+(\d+)\s*$", text, re.MULTILINE
    )[:19]
    assert len(report) == 19 and rows.sum() == 2975
    labels = [row[0] for row in report]
    if models:
        assert labels == genres
    genres = labels
    for j, (_, precision, recall, f1, total) in enumerate(report):
        actual = int(rows[j, j])
        called = int(rows[:, j].sum())
        assert rows[j].sum() == int(total)
        assert f"{actual / called:.2f}" == precision
        assert f"{actual / int(total):.2f}" == recall
        assert f"{2 * actual / (called + int(total)):.2f}" == f1

    # Equal values should share their background, with higher counts darker.
    left, top, w, h = (105, 31, 1014, 1056) if i == 76 else (105, 30, 744, 770)
    pic = matrix(i)
    palette = {}
    for y, x in np.ndindex(19, 19):
        value = int(rows[y, x])
        pixel = tuple(
            map(
                int,
                pic[
                    round(top + (y + 0.17) * h / 19), round(left + (x + 0.17) * w / 19)
                ],
            )
        )
        assert palette.setdefault(value, pixel) == pixel
    shades = [sum(palette[value]) for value in sorted(palette)]
    assert shades == sorted(shades, reverse=True)
    print(name, np.trace(rows), "/", rows.sum())
    models[name] = rows.tolist()
dest = Path(__file__).resolve().parents[2] / "src/_data/genres.json"
dest.write_text(
    json.dumps({"labels": genres, "models": models}, separators=(",", ":")),
    encoding="utf-8",
)
