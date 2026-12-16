"""Extract only public example measurements and generated text (no notebook code or environment)."""

import argparse
import csv
import json
from pathlib import Path

DEST = Path(__file__).resolve().parents[2] / "src/_data"


def write(key, data):
    (DEST / f"{key}.json").write_text(
        json.dumps(data, separators=(",", ":")) + "\n", encoding="utf-8"
    )


def bench(folder):
    rows = [
        json.loads(s)
        for s in (folder / "results.jsonl").read_text(encoding="utf-8").splitlines()
    ]
    data = []
    with (folder / "summary.csv").open(encoding="utf-8") as src:
        for c in csv.DictReader(src):
            samples = [
                round(1000 * r["elapsed_s"], 3)
                for r in rows
                if r["run_kind"] == "measured"
                and r["ok"]
                and r["case_id"] == c["case_id"]
            ]
            assert c["bench_name"] in ("cpu-loop", "list-sort") and len(samples) == 20
            params = json.loads(c["params_json"])
            label = (
                f"Loop · {int(params['n']) // 1000000}M"
                if "n" in params
                else (f"Sort · {int(params['size']) // 1000}k × {params['repeats']}")
            )
            data.append(
                {
                    "name": label,
                    "samples": samples,
                    "median": round(float(c["median_s"]) * 1000, 3),
                    "p95": round(float(c["p95_s"]) * 1000, 3),
                    "dropped": int(c["n_outliers_dropped"]),
                }
            )
    assert len(data) == 6
    write("benchmarks", data)


def decoding(notebook):
    cells = json.loads(notebook.read_text(encoding="utf-8"))["cells"]
    prompt = "Once upon a time, in a barn near a farm house,"

    def outputs(classname):
        cell = next(
            c
            for c in cells
            if ("class " + classname + ":") in "".join(c.get("source", []))
        )
        return [
            line[len(prompt) :]
            for line in "".join(cell["outputs"][0]["text"]).splitlines()
            if line.startswith(prompt)
        ]

    normal, words = outputs("WordBlock")
    base, triples = outputs("BeamBlock")
    assert normal == base
    write("decoding", {"prompt": prompt, "samples": [normal, triples, words]})


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--stoatix", type=Path)
    parser.add_argument("--notebook", type=Path)
    args = parser.parse_args()
    if args.stoatix:
        bench(args.stoatix)
    if args.notebook:
        decoding(args.notebook)
