"""Re-run the ground station's simulator without hardware, threads or a map service."""

import argparse
import datetime as dt
import importlib.util
import json
import math
import random
import shutil
import sqlite3
import sys
import tempfile
from pathlib import Path
from types import SimpleNamespace

from pyproj import Transformer

MAP = (18, 45791, 105902)
to_wgs84 = Transformer.from_crs("EPSG:32611", "EPSG:4326", always_xy=True)


def pixel(e, n):
    lon, lat = to_wgs84.transform(e, n)
    zoom, x, y = MAP
    step = 2**zoom
    return [
        round(256 * ((lon + 180) / 360 * step - x), 1),
        round(
            256
            * ((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) * step / 2 - y),
            1,
        ),
    ]


def maps(root, dest):
    db_path = root / "src/rtt_drone_gcs.db"
    db = sqlite3.connect(db_path.as_uri() + "?mode=ro&immutable=1", uri=True)
    z, left, top = MAP
    for dx in range(3):
        for dy in range(3):
            (data,) = db.execute(
                "SELECT data FROM tiles WHERE source='satellite' AND z=? AND x=? AND y=?",
                (z, left + dx, top + dy),
            ).fetchone()
            assert data[:3] == b"\xff\xd8\xff"
            (dest / f"{dx}-{dy}.jpg").write_bytes(data)
    db.close()


def load_simulator(root, scratch):
    # The communication package may build its protobuf bindings on import.
    # Put the generated files in a throwaway copy, outside the GCS checkout.
    package = "radio_telemetry_tracker_drone_comms_package"
    source = Path(importlib.util.find_spec(package).origin).parent
    shutil.copytree(
        source, scratch / package, ignore=shutil.ignore_patterns("__pycache__")
    )
    sys.path.insert(0, str(scratch))
    path = root / "src/radio_telemetry_tracker_drone_gcs/services/simulator_core.py"
    spec = importlib.util.spec_from_file_location("simulator_core", path)
    sim = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = sim
    spec.loader.exec_module(sim)
    return sim


def flight(sim):
    # Step the original flight state machine in simulation time. Inject a clock
    # into this module alone. The same random stream controls detection and noise.
    now = 0.0
    sim.time = SimpleNamespace(time=lambda: now)
    gps = sim.GpsDataGenerator()
    finder = sim.SimulatedPingFinder(gps)
    finder._rng = random.Random(2025)
    gps._rng = random.Random(2024)
    origin = gps.start_point
    # Fixed simulated tags, in metres east/north of takeoff. No field locations.
    tags = {512000000: (167, 63), 124000000: (55, 120)}
    for frequency, (x, y) in tags.items():
        finder.add_transmitter(
            frequency, (origin.easting + x, origin.northing + y, 2.0)
        )
    estimator = sim.LocationEstimator(
        lambda _: (
            gps.current_position.easting,
            gps.current_position.northing,
            gps.current_position.altitude,
        )
    )

    track = [[0, *pixel(origin.easting, origin.northing)]]
    layers = {f: [] for f in tags}
    gps.start_flight()
    for tick in range(1, gps.update_rate * 1200):
        now = tick / gps.update_rate
        if gps.current_state == sim.DroneState.TAKEOFF:
            gps._handle_takeoff_state(1 / gps.update_rate)
        elif gps.current_state == sim.DroneState.FLYING:
            if not gps._handle_flying_state(1 / gps.update_rate):
                break
        else:
            raise ValueError(f"Unexpected state {gps.current_state}")
        pos = gps.current_position
        if tick % gps.update_rate == 0:
            track.append([now, *pixel(pos.easting, pos.northing)])
        for frequency, pings in layers.items():
            power, heard = finder._simulate_ping(frequency, pos)
            if not heard:
                continue
            estimator.add_ping(dt.datetime.fromtimestamp(now, dt.UTC), power, frequency)
            estimate = estimator.do_estimate(frequency)
            row = [now, *pixel(pos.easting, pos.northing), round(float(power), 1)]
            if estimate is not None:
                row.extend(pixel(*estimate[:2]))
            pings.append(row)
    else:
        raise ValueError("The survey did not finish")
    if track[-1][0] != now:
        track.append(
            [now, *pixel(gps.current_position.easting, gps.current_position.northing)]
        )
    for frequency, pings in layers.items():
        print(
            f"{now:.1f} s, {frequency} Hz, {len(pings)} pings. Last estimate: {pings[-1][4:]}"
        )
    return {"map": MAP, "track": track, "layers": layers}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("gcs", type=Path)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        result = flight(load_simulator(args.gcs.resolve(), Path(tmp)))
    dest = Path(__file__).resolve().parents[2] / "src/assets/demos/map"
    dest.mkdir(exist_ok=True, parents=True)
    maps(args.gcs.resolve(), dest)
    shutil.copyfile(args.gcs / "LICENSE", dest / "LICENSE.txt")
    (dest / "flight.json").write_text(
        json.dumps(result, allow_nan=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
