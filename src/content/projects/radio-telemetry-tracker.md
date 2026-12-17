---
title: "Radio Telemetry Tracker"
summary: "I built the drone software and ground station for a wildlife tracker. In field trials, about 4 hours of tracking on foot became one 20-minute flight."
image: /assets/images/projects/radio-telemetry-tracker/cover.jpg
date: 2025-10-13
cv: role/e4e/rtt
category: research
topics: [Robotics, Systems]
role: "Led the project at Engineers for Exploration, and built its field software, radio link and ground station"
demo:
    id: flight
    panels: [survey]
    style: true
links:
    - { label: Field software, href: "https://github.com/UCSD-E4E/radio-telemetry-tracker-drone-fds" }
    - { label: Ground station, href: "https://github.com/UCSD-E4E/radio-telemetry-tracker-drone-gcs" }
---

I led Radio Telemetry Tracker (RTT) at [Engineers for Exploration](https://e4e.ucsd.edu/). In field trials with the [San Diego Zoo Wildlife Alliance](https://sandiegozoowildlifealliance.org/), we found radio-tagged animals in one 20-minute drone flight. The same search on foot took about 4 hours.

The usual way is to walk transects with a directional antenna and a handheld receiver, listen for the tag's beeps, and triangulate by hand. It works, but it's slow and tiring, and it gets worse with every extra animal you're tracking.

![Tracking with a handheld receiver](/assets/images/projects/radio-telemetry-tracker/terrestrial-tracking.jpg)

RTT puts the antenna and a software-defined radio (SDR) on a drone. The drone flies a search pattern, software on board picks out the tag pings and estimates where each animal is, and the results stream to a ground station.

I brought the project back after it went dormant and led it for a little over a year. I built the new payload hardware, the field software, the drone-to-ground link and the ground station. Other students and staff built the signal processing library, the drone casing and the tower power system.

## How the system fits together

1. Plan a flight (a pre-programmed search pattern).
2. Record the radio band (SDR, directional antenna, low-noise amplifier).
3. Detect pings (signal processing).
4. Match each ping to the GPS position at that moment.
5. Update each tag's location estimate as pings come in.
6. Show and log everything in a ground station that works offline.

![RTT system diagram](/assets/images/projects/radio-telemetry-tracker/system-diagram.png)

On the drone, the field-device software reads GPS position and course over ground, runs the ping detector on the SDR stream, matches each ping to the nearest GPS sample, and keeps both the raw pings (for replay) and a running location estimate per tag frequency. On the ground, the station sets scan parameters (gain, sample rate, target frequencies), starts and stops missions, and shows the drone's track, pings and estimates on an offline map.

## The hardware refresh

When I took over, the old build used outdated parts. I wanted something easy to assemble in the field, with enough compute for real-time signal processing, reliable logging, and parts that could be swapped out.

![Drone payload sketch](/assets/images/projects/radio-telemetry-tracker/payload-sketch.jpg)

- **Computer:** [UP 7000](https://up-board.org/up-7000/) (Intel N100, 8 GB RAM, 64 GB eMMC). I picked x86 because signal-processing tools are better supported there than on ARM, and the board still fits Raspberry Pi mounts.
- **GPS:** [SparkFun NEO-M9N breakout](https://www.sparkfun.com/sparkfun-gps-breakout-neo-m9n-u-fl-qwiic.html), accurate and easy to integrate.
- **SDR:** [USRP B200mini-i](https://www.ettus.com/all-products/usrp-b200mini-i-2/). Expensive, but it performs well, has flexible gain control, and leaves room for FPGA acceleration later.
- **Amplifier:** [Nooelec LaNA](https://www.nooelec.com/store/lana-hf.html), to boost weak tag signals.
- **Telemetry radio:** [SiK V3](https://holybro.com/products/sik-telemetry-radio-v3). Looking back, not the best pick: it needed an aluminum enclosure to shield it from the computer and the SDR. With more budget I'd use a stronger link, or antennas for diversity.

The drone was a DJI Matrice 350 RTK, so the payload could draw power through DJI's SkyPort, which kept the wiring and the power budget simple.

## Signal processing (not my part)

![A radio-tagged lizard](/assets/images/projects/radio-telemetry-tracker/lizard-tagged.jpg)

Most wildlife tags are simple on-off beacons. So the problem is finding short bursts at known frequencies in a noisy wideband signal, quickly, and then turning many (position, signal strength) readings into a location with a path-loss model and a least-squares fit.

![SDR waterfall](/assets/images/projects/radio-telemetry-tracker/sdr-waterfall.jpg)

The ping detector and the localizer live in the lab's DSP library ([radio_collar_tracker_dsp2](https://github.com/UCSD-E4E/radio_collar_tracker_dsp2)), written and maintained by E4E staff. My field-device software configures and runs it: pulse width, SNR threshold, target frequencies, gain, sample rate and center frequency. Everything from here down is mine.

## Field-device software

The payload computer runs unattended during a flight, with no keyboard or monitor. So it starts on boot and writes detailed logs that systemd appends to /var/log for debugging after the flight. It has no display of its own: the operator follows it on the ground station. The drone starts listening once its GPS is running, answers a sync with failure if the GPS has stopped, which the station shows as an error, sends an error packet if an action fails, and the station scores the link from 1 to 5 by how late and how often the drone's GPS packets arrive.

GPS fixes drop out and sometimes come back garbled, so the software rejects any fix that jumps too far or climbs too fast:

```python
# radio_telemetry_tracker_drone_fds/gps/gps_module.py (excerpt)
MAX_POSITION_JUMP = 1000  # meters
MAX_ALTITUDE_JUMP = 100   # meters per second

def _validate_data_safety(self, gps_data: GPSData) -> bool:
    if not gps_data.validate():
        return False
    if not gps_data.check_quality():
        return False

    # reject sudden teleports
    if self._last_valid_position is not None and gps_data.latitude and gps_data.longitude:
        distance = self._calculate_distance(self._last_valid_position[0], self._last_valid_position[1],
                                            gps_data.latitude, gps_data.longitude)
        if distance > self.MAX_POSITION_JUMP:
            return False

    # reject impossible climb rates
    if self._last_valid_altitude is not None and gps_data.altitude is not None:
        altitude_diff = abs(gps_data.altitude - self._last_valid_altitude)
        time_diff = gps_data.timestamp - self._last_valid_time if self._last_valid_time else 1.0
        altitude_rate = altitude_diff / time_diff
        if altitude_rate > self.MAX_ALTITUDE_JUMP:
            return False

    gps_data.is_valid = True
    return True
```

Pings and estimates go to CSV files with run IDs and timestamps, which makes it easy to reproduce bugs, compare settings and rerun localization offline. The repo runs ruff and pytest in GitHub Actions.

## The drone-to-ground link

Two facts shaped the protocol. A command arriving isn't the same as the command being carried out. And field radio links drop a lot of packets.

So there are two kinds of acknowledgment. The transport layer confirms a packet arrived, and the drone answers each request with a response, carrying out the action only once the ground station has acked that response. To start a mission, the ground station sends a `StartRequest`, the transport retries until it's delivered, and the drone answers with `StartResponse(success=true)` once it's configured. The station changes state on that response, and the drone starts only when the station's ack of it arrives.

Packets are Protobuf messages inside a small binary frame: a sync marker, a big-endian length, the payload, and a CRC-CCITT checksum.

```python
# radio_telemetry_tracker_drone_comms_package/codec.py (excerpt)
SYNC_MARKER = b"\xAA\x55"
LENGTH_FIELD_SIZE = 4
CHECKSUM_SIZE = 2

class RadioCodec:
    @staticmethod
    def encode_packet(packet: RadioPacket) -> bytes:
        message_data = packet.SerializeToString()
        header = SYNC_MARKER + len(message_data).to_bytes(LENGTH_FIELD_SIZE, "big")
        data_without_checksum = header + message_data

        checksum_val = _calculate_crc16_ccitt(data_without_checksum)
        return data_without_checksum + checksum_val.to_bytes(CHECKSUM_SIZE, "big")
```

The transport keeps a queue of packets waiting for an ack and resends them on a timeout, up to a retry limit.

## Testing without a flight

I could run the whole stack on a laptop. The same code that talks to the radio over a serial port can talk to a simulated radio over TCP.

The ground station ships with a simulated drone. It flies back and forth in a lawnmower pattern, places a tag at a random location for each frequency and generates noisy pings as it passes. It waits for acknowledgments just like the field software. That let me test the path from starting a search to seeing a position estimate on the map.

## Ground station

The ground station had to work with no internet, show a map with the drone's track, pings and estimates, and be easy to install. ArcGIS and QGIS were too heavy to package and ship, so I built a PyQt6 desktop app around a React and Leaflet map. Map tiles are cached in SQLite, and in offline mode it never touches the network. A release workflow on Ubuntu and Windows builds one installable Python wheel with the map inside.

Each tag has its own frequency. In this simulated flight, the circles mark where the drone heard a ping. The pins show where the ground station thinks the two tags are.

<!-- demo -->

## Results

We tracked small reptiles and mammals across rough terrain in several trials. In good conditions, the location error was about a meter.

## Where I'd fly next

When we didn't know where the tags were, a lawnmower pattern worked best for us. Flying back and forth in parallel rows covered the whole area. Chasing the first ping could mean missing another animal.

What if I only needed to find one animal? I simulated two flights over the same stationary tag. Both start with a 200 m pass. One keeps sweeping. The other uses the pings to pick a new heading every eight seconds. Brighter teal marks the spots that best fit the readings.

<!-- survey -->

If two spots look equally likely, I'd fly where the signal would be strong from one and weak from the other. The simulator checks up to 16 headings for that difference. A pilot could follow the dashed arrow on the ground station map, or the drone could fly that leg autonomously.

I ran both routes at 5 m/s for 1,000 random tag locations. Three minutes in, the adaptive route gave the closer estimate 766 times. Median error was **5.2 m for the lawnmower and 2.9 m for the adaptive route**. By the time the sweep finished at 6:32, the medians were just 0.6 m apart (2.6 m and 2.0 m). So far I've only tried adaptive flight in simulation.

## Next: towers and TDOA

By late 2025 there was a real risk that rules and procurement would restrict some drone platforms in the U.S. So we started looking at towers: solar-powered nodes that monitor for long periods with no battery-limited flights and relay data over a mesh network.

The hard part is localization. Signal strength works poorly across towers, because each tower's antenna, placement and surroundings differ. Time difference of arrival (TDOA) is more promising, but with simple on-off beacons and signals moving at the speed of light, timing sync and multipath make it a hard problem.

My part of that was scoping it: the tower comms package, the WES 207 and CSE 145/237D course-project proposals, and the parts list for a TDOA dataset. The tower hardware and the solar work were other students'.

## Code

Mine:

- [radio-telemetry-tracker-drone-fds](https://github.com/UCSD-E4E/radio-telemetry-tracker-drone-fds): the drone field software
- [radio-telemetry-tracker-drone-gcs](https://github.com/UCSD-E4E/radio-telemetry-tracker-drone-gcs): the ground station
- [radio-telemetry-tracker-drone-comms-package](https://github.com/UCSD-E4E/radio-telemetry-tracker-drone-comms-package): the drone-to-ground link
- [radio-telemetry-tracker-tower-comms-package](https://github.com/UCSD-E4E/radio-telemetry-tracker-tower-comms-package): the tower comms package
- [radio-telemetry-tracker-docs](https://github.com/UCSD-E4E/radio-telemetry-tracker-docs): proposals, meeting minutes and hardware specs

The rest of the team's:

- [radio_collar_tracker_dsp2](https://github.com/UCSD-E4E/radio_collar_tracker_dsp2): the DSP library (ping finder and localization)
- [radio-telemetry-tracker-drone-casing-cad](https://github.com/UCSD-E4E/radio-telemetry-tracker-drone-casing-cad): the drone casing CAD
- [radio-telemetry-tracker-tower-solar-tools](https://github.com/UCSD-E4E/radio-telemetry-tracker-tower-solar-tools): the tower solar tools
