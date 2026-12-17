# Rebuilding the inline examples

The published site uses the small exports in `src/_data` and `src/assets/demos`. A normal `npm ci` and `npm run build` needs only this website checkout. No training, database, API account or external player runs on the site.

Each Markdown project declares a `demo.id` and places `<!-- demo -->` in its story. Additional panels use their own marker, such as `<!-- mixture -->`, and appear in `demo.panels`. The templates are in `src/_includes/demos`. Set `demo.static` for a server-rendered figure. For a silent loop, register the demo in the motion condition in `src/_includes/partials/head.njk` and use `inlineMotion` to suspend it outside the viewport. Clear any pending timers and frame requests in the stop callback. Music starts on a listener's click.

Run the commands below from the website root only when refreshing the corresponding export. Uppercase names stand for paths to local source projects or results. Keep the inputs outside `src`. The Python examples use the source project's dependencies. Run the media encoders with FFmpeg on PATH and use a fresh scratch directory for each set of frames.

## Endoscopic navigation

```sh
python tools/demos/cloud.py SEQUENCE_03.ply
python tools/demos/trace.py ENDONAV LOWER_POLE_TRIAL1/exploration_log.json
python tools/demos/scope.py --exploration LOWER_POLE_TRIAL1
blender --background --factory-startup --python-exit-code 1 --python tools/demos/render_scope.py -- SLAM_EVAL_004 RENDER_DIR
python tools/demos/scope.py --renders RENDER_DIR
```

- The point cloud is the Open3D binary PLY from the sequence 03 DROID-SLAM run. NumPy selects one point per occupied cell and writes interleaved XYZ and RGB565. The site draws 19,743 points from the 4,524,389-point input.
- Use the Python environment of `endonav-exploration` at `f70780d`. The graph check reproduces all 8,436 logged states using the original slot numbers. It then resolves each match before buffer eviction and repeats the comparison with the corresponding source frame. To verify a checkout with the frame-ID fix, add `--verify-patched src/_data/trace.json` to the trace command. The differences concern graph bookkeeping. Anatomical accuracy needs labeled ground truth.
- The physical phantom replay uses the saved visualization frames and log from `lower_pole_trial1`. The ten-second excerpt starts at frame 2,130 and uses every fifth frame at 12 fps. The two graph rows share the video clock.
- Use `kidney-meshgen` case `slam_eval_004` from the no-stones series for the separate synthetic camera pass. The Blender script replaces the scene in a new background process. The default path is a 19-second, 570-frame loop at 30 fps. It checks every camera position against the rendered wall, corrects roll drift and matches the exposure at the join. It also accepts a native, full-rate `--plan camera_poses.json` for other trajectories. The encoder writes a WebP still, silent VP9/WebM and H.264/MP4 fallback.

## Tracking and telemetry

```sh
python tools/demos/tracking.py BOM_SDW.pptx BABOON_AGMM SCRATCH
python tools/demos/flight.py RADIO_TELEMETRY_TRACKER_DRONE_GCS
node tools/demos/survey.mjs
```

- The Spot clip comes from `ppt/media/image27.gif` in the team's slide export. The separate foreground test uses the left view of the original GIF, grayscale with a 3 × 3 Gaussian blur. The script compiles the project's C++ Mixture implementation with `g++` and OpenMP. It requires NumPy and OpenCV. It omits shadow suppression and morphology. Frame zero initializes the model. The export keeps both counts for every following frame and bit-packs 66 sampled masks. The 100-component run is stored as counts only after checking that every output pixel is white in every measured frame. Use `--reuse-masks` only with a scratch directory containing the same source run.
- The ground station uses its own flight generator, simulated detections and location estimator with seeded noise. Run in the GCS Python environment with its local `src/rtt_drone_gcs.db` map cache. No radio or field observations are needed. The browser uses nine local satellite tiles, a 487-second simulated track and the two ping streams. Keep the Esri attribution in the figure and the GCS license next to the tiles.
- The separate flight comparison runs the browser model over 1,000 uniformly sampled stationary tag locations in a 200 × 160 m field. Each pair shares the same tag, detection draws, 2 dB noise samples, first 200 m pass and 5 m/s airspeed. The map uses seed 2025 for repeatable clicks. The trial script varies the seed between pairs and reports horizontal error at three minutes (900 m flown) and at the end of the ninth row (1,960 m flown).
- The model takes the detection curve and signal loss from the GCS simulator (`simulator_core.py` at `46d505c`). It assumes level flight at 30 m, a tag at 2 m, one pulse per second and instantaneous turns. Both routes fit an unknown transmit level at each point on a 5 m grid. The shading represents relative likelihood given the received pings. Every eight seconds after the first pass, the adaptive flight checks up to 16 headings and favors the endpoint where the remaining plausible locations predict the most different signal strengths. With no fix it keeps sweeping. This experiment measures single-tag precision only. It doesn't model battery use, moving animals or how many other tags a survey might miss.

## Jackdaw

```sh
node tools/demos/replay.mjs JACKDAW_ROOT
node tools/demos/deck.mjs
```

The root contains `jackdaw-arena/web` and `arena-archive/site`. The exporter bundles the archived replay reader, scene builder and timeline with esbuild. It verifies the PPO episode's 130 actions and 621 timeline beats. The reader includes the Arena license. The second command draws the original illustrations with a small pixel canvas and encodes them with Sharp. The article credits LocalThunk and links to the Arena's full rendering. No game sprite sheets are required.

## Algorithms and recorded outputs

| Command | Input and check |
| --- | --- |
| `node tools/demos/digits.mjs HLS/golden.h` | Pack the FPGA classifier's parameters and 100 test images. Check each intermediate layer against the reference. |
| `python tools/demos/music.py MIDI_DIR` | Read the corrupted, repaired and reference MIDI examples with mido. Keep the context and the four middle bars separately. |
| `python tools/demos/results.py --stoatix RUN_DIR --notebook DECODING.ipynb` | Read the six-case timing run and the saved CSE 256 decoding output. Either option works alone. The timing run used two warmups and 20 measured repetitions per case with shuffle seed 43. |
| `python tools/demos/genres.py GENRE.ipynb` | Recover the six 19 × 19 confusion matrices with NumPy and OpenCV. Check the annotated digits, cell colors, 2,975-example totals and per-class reports. |
| `python tools/demos/tokenizer.py YEEN_GPT` | Train the source tokenizer's 256 merges on its example text. Only the merge table is published. |
| `python tools/demos/paper.py PAPYRUS REPORT.pdf` | Use Papyrus's PDF extraction and splitter on the geolocation paper. Keep the two spans around the 200-character overlap on page five. |
| `node tools/demos/ibexicon.mjs IBEXICON` | Compare ranking with full and reduced priors for all four examples after TRAIL. Keep the solver license. |
| `node tools/demos/mcp.mjs MCP_PARENT` | Read the three public server projects with their local TypeScript and Zod dependencies. The output contains 119 tool definitions. No accounts are connected. |

The CORDIC, graph and wave examples calculate their steps in the browser. The active-perception observations are six masked Street View frames already in the project. The CV illustration calls the same budget function as the CV build.

Run `npm run test:site` after building. Playwright serves the generated pages in memory, exercises first-frame timing, checks reduced motion and offscreen suspension, and verifies recorded outputs including the actual foreground pixels.
