---
title: "autopilot-mcp"
summary: "A browser for AI agents: a profile for every site, logins filled from my password vault without handing the agent the password, and playbooks it can replay."
image: /assets/images/projects/autopilot/capture.png
hideCover: true
date: 2026-09-20
cv: project/autopilot
category: software
topics: [AI agents, Systems]
role: "Personal project"
links:
    - { label: Code, href: "https://github.com/TylerFlar/autopilot-mcp" }
---

autopilot-mcp is an MCP server that gives an AI agent a real browser. I started it in April 2026 to replace a pile of one-site servers, each with its own selectors that broke whenever the site changed. I still use it, and it rarely needs changes now that it works well enough.

![Fill, don't reveal: the AI agent calls fill_login on autopilot-mcp (42 tools), which gets the username, password and two-factor code from Bitwarden's bw serve, fills the form in Camoufox (one profile per site) and answers only {"ok": true}, so the agent never sees the password](/assets/images/projects/autopilot/diagram.png)

It has 42 tools over [Camoufox](https://github.com/daijro/camoufox), a Firefox build for automation, for browsing, logins, playbooks and uploads:

- **A profile per site.** Each site, keyed by its registrable domain, gets its own persistent profile, so logins stick and sites don't share cookies.
- **Parallel instances.** An agent can clone a profile into a temporary instance, so several agents can work on one site at once without sharing a page.
- **Playbooks.** A sequence of steps that worked can be saved and replayed in one call, with a JSON log of every run.
- **Uploads.** A small localhost file server hands local files to a page.

It has 134 tests.

## Fill, don't reveal

The part I cared most about is logins. An agent that types a password has the password in its prompt, in its tool calls and in every log they pass through. Here the agent asks the server to fill a login form from a vault entry, and the server fills it from Bitwarden itself, through one shared `bw serve` daemon. The agent learns the username and which fields got filled, and the password isn't in what comes back. Two-factor codes are computed locally. The vault's master password is kept in the OS keyring: the server hands it to the local `bw serve` daemon to unlock the vault, and only the fallback to Bitwarden's own CLI passes it to `bw unlock` through that process's environment.

There are two ways a password does reach the agent. When a form is too odd for the fill to target, a `reveal_credentials` tool returns the username and password, but only with a reason, which the server logs. And saving a new login takes its password from the agent.

## What it doesn't solve

Hiding the password only keeps the password from leaking. Once the agent is logged in, it can still read anything on the page, a page can try to talk it into something, and it can click a button that does damage. The session cookies sit in the profile, too. Those need limits that live outside the model, like read-only modes and a person signing off on anything destructive.
