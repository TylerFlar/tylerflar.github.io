---
title: MineCord Link
summary: "I wrote a Java plugin to relay chat between a Minecraft server and Discord. It shipped eight releases and reached 510 downloads on Modrinth."
image: /assets/images/projects/minecord-link/cover.jpg
hideCover: true
demo:
    id: relay
    style: true
date: 2024-09-04
cv: project/minecord
category: software
topics: [Web]
role: Personal project
---

In summer 2024 I turned a small chat bridge I'd written the year before into a server plugin. I wanted people away from the game to be able to talk with their friends on the server.

## One conversation

A webhook posted each player's messages to Discord under their name and head. A bot built with JDA sent replies back to the game. The plugin also posted joins, leaves, deaths and advancements, and let the server owner choose which events to share.

The `/players` command read the server’s player list and sent it back to Discord. Here’s the local preview with one player online.

<!-- demo -->

I shipped eight releases in August and September. As I added settings, I wrote a migration that filled in new defaults and kept the choices each server owner had already made.
