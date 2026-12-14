---
title: FollowMe Robot
summary: "I built the Bluetooth tracker for a robot that follows a person. It worked best in open spaces, where fewer signals bounced off walls."
image: /assets/images/projects/followme-robot/cover.png
coverFit: contain
date: 2025-06-12
cv: project/followme
category: research
topics: [Robotics]
role: Bluetooth direction finding, CSE 237D team project for NIWC
links:
    - { label: CHASER paper, href: "https://hichristensen.com/publication/2026-chaser/" }
---

Our team worked on getting a Boston Dynamics Spot to follow a person and take commands from a smartwatch. The project had three parts. My teammates worked on the camera follower and the watch controls. I built the Bluetooth tracker.

![The watch, camera and Bluetooth tracker in the FollowMe system](/assets/images/projects/followme-robot/system-annotated.png)

## Finding the person

I used a Silicon Labs Thunderboard as a beacon during development. Each packet ends with a steady tone. The tone reaches the antennas on the robot at slightly different times, and the phase differences tell us the direction it came from. Signal strength gives us a rough distance.

![The Silicon Labs BG22 receiver with a four by four antenna array](/assets/images/projects/followme-robot/antenna-array.jpg)

A C program on the host read the array and sent estimates over MQTT. I adapted the distance and position code from Marinero-Localization. A C++ node in ROS smoothed the positions, averaging over more readings when the tag was still or the signal was noisy. I used Python to plot the stream.

![The path from antenna samples to a position estimate in ROS](/assets/images/projects/followme-robot/bt-pipeline.png)

## What worked

In open spaces the direction was often good enough to follow. Indoors, signals reflected off walls and the estimate jumped around. In our final demos we used the camera to follow the person and kept Bluetooth as a backup for when the camera lost them.
