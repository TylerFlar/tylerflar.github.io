---
title: "Endoscopic Navigation"
summary: "I combined video and joint readings to track a robotic endoscope on recorded runs. I also tested where visual tracking failed on 4,532 frames from 12 simulated kidneys."
image: /assets/images/projects/endoscopic-navigation/endoscopic-navigation-cover.jpg
date: 2025-09-25
cv: role/arclab/endonav
category: research
topics: [Robotics, Machine learning]
role: "Student researcher, UC San Diego Advanced Robotics and Controls Lab"
demo:
    id: scope
    panels: [cloud, explore]
    video: true
    style: true
links:
    - { label: Exploration code, href: "https://github.com/TylerFlar/endonav-exploration" }
    - { label: Simulator, href: "https://github.com/TylerFlar/kidney-meshgen" }
---

When a robotic endoscope gets too close to the wall of a kidney, the whole image can turn red. The robot still knows what its motors did. How much does that tell us about where the tip went?

At UC San Diego's [Advanced Robotics and Controls Lab](https://ucsdarclab.com/), I work on navigation for a robotic endoscope. The research involves a medical robotics company and physicians at UC San Diego Health. I built a pipeline that combines video with the robot's joint log to estimate the tip's path after a run. I also wrote a simulator to test visual tracking on paths where I know the answer.

## Which branches did we see?

The goal is to explore a kidney with a robotic endoscope during flexible ureteroscopy. The scope goes through a series of branches called calyces. To keep track of the search for stones, we need to know which branches we've already explored and which ones we've missed.

## What we'd know before the procedure

I proposed starting with a 3D model of the kidney. A pre-op CT scan could supply one, if it's available. Here's what I'd use from the model.

- the branching structure as a graph, with calyces as nodes and the passages between them as edges
- a centerline through each passage, for planning
- how many branches split off at each junction

## Where visual tracking failed

My first try was to have the robot follow the model's centerline while a visual SLAM system ([DROID-SLAM](https://github.com/princeton-vl/DROID-SLAM)) tracked where the scope really was.

It didn't hold up. The inside of the kidney is wet, smooth tissue with almost no texture, and the scope's light reflects off it. Feature matching kept failing, and so did loop closure. You can see the disconnected surfaces in my DROID-SLAM reconstruction of sequence 03 from KidneyDepthSLAM.

<!-- cloud -->

## Navigating on the graph

For choosing a branch, a simpler question might be enough. Which junction am I at? The model already tells us how many branches I should see there.

If the model has three branches at a junction and the camera only shows two, there's still an opening to look for. I used depth estimates to detect when a passage opened up and counted the openings in the image.

I ran [the pipeline](https://github.com/TylerFlar/endonav-exploration) on video of a physical kidney model. In this run, three dark regions separate as the scope approaches a fork. Depth Anything estimates depth from the camera image. The white regions in the mask are the openings the detector picked out.

I used DINOv2 features (the AnyLoc method) to recognize places the scope had already visited. A state machine turns those matches and junction detections into a graph. It labels what the scope is doing but doesn't steer it yet.

At 41.6 seconds, the detector saw three openings. Why did my graph lead back to a dead end?

<!-- explore -->

I had Codex replay the run to track down that edge. I'd used a slot in a rolling list of 200 images to identify each place. Slot 199 held frame 1,956 when the scope reached the dead end. At the next match it held frame 2,496. The graph treated them as the same place.

Keeping the original frame numbers instead gave the second fork its own node. With the same image matches, 61 of 8,436 frames changed from backtracking to exploring. The graph now counted four unexplored branches instead of two. I'd still need a labeled path to tell how many distinct branches the scope actually passed.

## Building the simulator

The physical model gave me one kidney to test on. I wanted to know how the same code would do on different branching patterns, so I wrote a procedural generator ([kidney-meshgen](https://github.com/TylerFlar/kidney-meshgen)). Each seed produces a different kidney, shaped after a published classification of kidney anatomy. The generator exports the visible mesh, a collision mesh, a distance field, the centerline graph, waypoints and stones.

<!-- demo -->

I rendered 4,532 frames across 12 kidneys in BlenderProc. A camera follows each kidney's centerlines with a ureteroscope's lens distortion, sensor noise, motion blur and rolling shutter. The Unity simulator loads kidneys from an earlier generator of mine. Its loader for these ones is still a stub.

## Testing on a known path

In one baseline I matched ORB features between frames and used those matches to estimate camera motion. It tracked just 0.79% of the rendered frames. The failures clustered in one part of the path. In the ureter, 89% of consecutive frame pairs had too few features. Inside the branches, almost every pair had enough.

I ran two baselines and tested 13 hypotheses about what was going wrong and how to recover scale. Seven failed my tests. One thing I could measure was how much the outline of a tool mattered. With the exact outline from the simulator, the median scale estimate was 1.13 times the true scale across 110 clips. When the software had to find the outline itself, that rose to 1.78.

An earlier [Python simulator](https://github.com/TylerFlar/endonav-sim) modeled the mechanics of the scope, including encoder steps, cable backlash and drift. I moved to Unity for more flexibility in rendering and to experiment with [SofaUnity](https://github.com/InfinyTech3D/SofaUnity), which runs the SOFA physics engine for soft, deformable objects inside Unity.

**An autonomous agent, started.** [endonav-agent](https://github.com/TylerFlar/endonav-agent) is meant to explore every calyx depth-first, deal with the stones and check that each calyx is clear, using only what a real scope sees: the camera and noisy joint readings. The simulator's ground truth is only there to score it. It's still a scaffold.

## Tracking the tip on recorded runs

In October 2026 I started working from the robot's video and joint log. The log gives the scope's insertion, roll and tip bend. The clocks drift apart, so I lined up insertion speed with how fast the image zoomed and bend speed with how fast it shifted. That let me estimate the offset and drift for each run.

From there the pipeline builds a map of a kidney out of several runs through it. It splits the map into the ureter, the renal pelvis and the branches off the pelvis, then estimates which region the scope was in at each point in the video.

On the robot's footage, DROID-SLAM followed the camera well over short stretches. Over longer runs the rotation drifted. The scale jumped when the tip got close to the wall. The joint log kept going through those stretches, though the tip didn't always follow the motors exactly.

I combined the two. DROID-SLAM runs over short chunks of video. DINOv3 descriptors suggest pairs of frames where the scope might have come back to the same place, and RoMa matches check them. These loop closures tie the chunks together. The solver estimates the rotations first, then the positions and scale, and writes out where the scope was and which way it pointed on each frame.

I set what a coding agent could use (only the video, the joint log and the camera calibration) and had it score every variant on a scoreboard, tuning on some runs and holding the rest out. A long unattended run then tried variants and kept the one that scored best.

On those recordings I didn't know the true path. I checked whether the estimate came back to its starting point, whether revisited places lined up and how far the path drifted when I cut out the video. With loop closures the estimated path came back much closer to its start. That's a consistency check. I still couldn't measure absolute position error.

<h2 id="coverage">What a visit can miss</h2>

I used Codex to run an experiment on my simulated kidneys. If the camera goes into a branch and comes back out during a gap in the video, how much can we miss even when a checklist still counts the visit?

The test sampled 2,048 points on the wall of each of 93 branches. A point counted as visible if it projected into the image and its depth matched the rendered depth map within 0.2 mm. I only counted a point as lost if **every** view of it fell inside the gap.

In one branch, 1,275 points were visible in the full run. Cutting a second of video at 9.0 seconds removed 825 of them. Starting the cut just one frame later removed 232. Both cuts left exactly two frames with the camera inside the branch.

The cut at 9.0 seconds was the worst one. Across 2,433 overlapping one-second cuts that included a branch visit, the median loss on the worst affected branch was 1.9%. In 15 cuts across five kidneys, a branch lost at least a quarter of its visible points. Every branch still had at least one visit on the checklist.

The checklist here just asks whether there's a frame with the camera inside each branch. This measures visibility in the simulator. It can't tell us how much useful detail a person could see.

The next question is whether the joint log can tell a pause from a trip into a branch and back. I'd test that on a physical model with marked targets. Given the same number of clips to review, would adding joint motion help catch more missed targets than video alone?

## Code

- [kidney-meshgen](https://github.com/TylerFlar/kidney-meshgen): the procedural kidney generator behind the current simulator
- [endonav-agent](https://github.com/TylerFlar/endonav-agent): the autonomous agent (a scaffold)
- [endonav-exploration](https://github.com/TylerFlar/endonav-exploration): depth-based exploration on real footage
- [endonav-sim](https://github.com/TylerFlar/endonav-sim): the earlier all-Python simulator

The localization and fusion code runs on the partner's recordings, so those two repos are private.
