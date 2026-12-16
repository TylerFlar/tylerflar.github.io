---
title: "Jackdaw"
summary: "I ported my Balatro simulator to Rust. It replayed 21.3 million moves from Jackdaw Arena and matched all 196,996 final states."
image: /assets/images/projects/jackdaw/cover.png
coverFit: contain
hideCover: true
demo:
    id: arena
    style: true
date: 2026-03-15
cv: project/jackdaw
category: software
topics: [Machine learning, Systems, Web]
role: "Author"
links:
    - { label: Code, href: "https://github.com/TylerFlar/jackdaw-balatro" }
    - { label: Docs, href: "https://tylerflar.com/jackdaw-balatro/" }
    - { label: Arena archive, href: "https://arena.tylerflar.com/" }
    - { label: Arena code, href: "https://github.com/TylerFlar/jackdaw-arena/tree/archive" }
---

I built **Jackdaw**, an open-source simulator for training reinforcement learning agents to play [Balatro](https://www.playbalatro.com/). I wrote it in Python in March 2026 and ported the engine to Rust in October. On one CPU core, the Gymnasium environment went from 5,400 to 180,000 steps per second.

I wrapped up Jackdaw in December 2026 with [version 1.3.0](https://github.com/TylerFlar/jackdaw-balatro/releases/tag/v1.3.0). I closed the hosted benchmark on December 13. You can still [browse the final standings](https://arena.tylerflar.com/) and [download all 196,996 runs](https://github.com/TylerFlar/jackdaw-arena-archive/releases/tag/data).

## Why not drive the real game?

In Balatro you build a deck and collect jokers whose effects multiply together. Each round you have to beat a target score to clear a blind. A joker you buy in the first shop can decide a run hundreds of moves later. To learn which purchases pay off, an agent needs to play a lot of games.

I started with BalatroBot, a community mod that lets an agent play a running copy of Balatro. I ran into three problems.

- **It crashes at machine speed.** With no human-length pause between actions, the game's animation-driven state machine ends up in states it never expects.
- **It's expensive to run in parallel.** Each copy needs a separate game process and a socket. Jackdaw can run many games in one process.
- **You can't see inside it.** There's no breakpoint inside a joker's trigger, no snapshot in the middle of scoring, and no way to ask what the shop would have been on another seed.

I use the simulator for training and the live connection to check it against Balatro 1.0.1o. Swapping one adapter switches between them.

```python
from jackdaw.env import BalatroEnvironment, DirectAdapter

env = BalatroEnvironment(adapter_factory=DirectAdapter)   # the simulator, in process
```

```python
from jackdaw.bridge import LiveAdapter, LiveBackend

env = BalatroEnvironment(                                  # the actual game
    adapter_factory=lambda: LiveAdapter(LiveBackend("127.0.0.1", 12346))
)
# Same observations and actions. The mask leaves out moves BalatroBot can't make.
```

## Matching the random numbers

I had to reproduce 14 scoring steps, 150 joker effects, enhancements, editions, seals and boss blinds. The randomness was harder. If the same seed gives me a different shop, boss or shuffle, I can't compare anything that happens after that.

Balatro generates random numbers in three stages.

1. **`pseudohash`**, a custom string-to-float hash used only to start things off.
2. **`pseudoseed`**, about 65 named streams (`'boss'`, `'shuffle'` and so on), each a float advanced on its own, so a draw from one never changes another. Between steps the game rounds each stream to 13 decimals with `tonumber(string.format("%.13f", x))`, and that has to be copied exactly.
3. **LuaJIT's Tausworthe generator.** The stream value seeds `math.randomseed()` and one `math.random()` is drawn. Matching it meant porting LuaJIT's `lj_prng.c`, down to reinterpreting the bits of a double while seeding. The Rust version is checked against LuaJIT over a million draws.

I found a difference in how two versions of LuaJIT round ties. Balatro ships with LuaJIT 2.0.5, whose `string.format` goes through the C runtime and rounds an exact decimal tie to even. My test fixtures came from LuaJIT 2.1, which rounds it away from zero. A tie comes up about once in $2^{39}$ draws, so no recorded run had hit one. I changed the engine to round ties to even and recomputed the expected answers with the game's own `lua51.dll`.

```rust
// 2^-14 is exactly 0.00006103515625, a tie at the 13th decimal.
assert_eq!(truncate13(1.0 / 16384.0), 0.000_061_035_156_2);
```

Some seeds the community calls "bugged" deal 52 copies of one card. The Python engine crashed on them. Kenneth Adams ([PR #5](https://github.com/TylerFlar/jackdaw-balatro/pull/5)) traced that to a division by zero in the hash. In Lua the result becomes NaN, survives the rounding step and pins the generator to one value. Copying Lua's arithmetic made those seeds deal the same decks as the real game.

## Checking against the real game

When I misunderstand a rule, I can get both the code and the unit test wrong in exactly the same way. So I built a harness that plays the same moves in Jackdaw and in Balatro and compares the state after each one.

```python
start_both(ls, seed="MY_SEED", delay=delay)   # the game and its shadow run
select_blind(ls, delay=delay)
add_both(ls, key="j_jolly")                   # inject the same joker into both
play_hand(ls, [0, 1, 2, 3, 4], delay=delay)   # same action, compared as it happens

diffs = compare_state(ls, label="after play with j_jolly")
```

The harness reports which field changed. It covers 150 jokers, 28 boss blinds, 24 tags, 22 tarots, 22 modifiers, 16 spectrals and 13 planets. The 254 scenarios give 275 results because seven groups of boss blinds report one result per boss. I can run a single scenario or a whole category.

```bash
jackdaw validate --category jokers
jackdaw validate --scenario joker_jolly
```

Kenneth Adams [ran the full suite against Balatro](https://github.com/TylerFlar/jackdaw-balatro/pull/2) and found 10 differences the offline tests had missed. In one, cards created during a run weren't registered as used, so later shops could offer them again. The hardest bugs to spot were stray random draws. Nothing crashes. The shop just offers a different card a few turns later.

His fixes took the live suite from 266 to 270 of 275 results, alongside the 1,480 offline tests at the time. A second, larger sweep from him ([PR #8](https://github.com/TylerFlar/jackdaw-balatro/pull/8)) replayed whole games in lockstep with the real one and landed 60 more fixes. Three `math.random()` calls in the original Lua skip the seeded streams entirely. They only choose between two versions of a few packs with the same cards, so they're documented as known differences.

## Porting it to Rust

By October the Python engine was the slow part. A play took 124 µs, and a training run took tens of millions of steps. I ported the engine to Rust and kept a Python interface with PyO3.

I started by listing every function, card-specific branch, random number call and joker trigger in the game's Lua source. That came to 1,921 rows across twelve files. I checked each row against the Lua and linked it to the Rust code and the test that covered it.

Then I ran both engines side by side. When they disagreed, I went back to the Lua to see which one was wrong. Once they agreed at every step, I saved the results as test fixtures and deleted the Python engine.

The audit and the live runs below found 115 places where the old engine and the game disagreed, among them challenge rules, disabled boss blinds, Blueprint and Brainstorm's copy rules, card prices, and the order the game's own LuaJIT visits the poker hands in, which the source leaves unspecified. Right before the port, Agamjyot Singh Chadha's pull requests ([#26–30](https://github.com/TylerFlar/jackdaw-balatro/pulls?q=is%3Apr+author%3Agarfield-oo7)) added golden tests that pin the engine's runs, roughly doubled the Python engine's Gym throughput, and fixed observations that leaked face-down cards to the agent. His golden tests then ran against the Rust engine.

I measured the Rust engine on a Ryzen 9 9950X3D. The [0.2.0 benchmarks](https://github.com/TylerFlar/jackdaw-balatro/blob/main/CHANGELOG.md#performance) used one core except for the last row.

| | Python (0.1) | Rust (0.2) |
|---|---:|---:|
| Start a run | 327 µs | 4 µs |
| Play a hand | 124 µs | 1.0 µs |
| Cash out and fill the shop | 326 µs | 2.2 µs |
| Copy a run | 563 µs | 0.3 µs |
| Gym environment | 5,400 steps/s | 180,000 steps/s |
| Vector environment, 8 threads | | 1.1M steps/s |

I ran [`jackdaw lockstep`](https://tylerflar.com/jackdaw-balatro/live) on four copies of Balatro at once. It sends every move to the simulator first and then to the game. The first runs found two engine bugs. After I fixed them, the harness played 200 games and compared 11,446 steps with no difference left unexplained.

Of the 275 [validation results](https://tylerflar.com/jackdaw-balatro/validation), 269 passed. The harness skipped six that needed something BalatroBot couldn't do, like skipping a blind for a tag that opens a pack.

The live game isn't quite vanilla either. BalatroBot runs on the Steamodded mod loader, which changes a few things, like when Marble Joker's Stone card joins the deck. The simulator follows vanilla, and a catalog of the known Steamodded and BalatroBot differences tells the lockstep which ones to expect.

## The RL interface

**Observations.** A vector of 235 numbers holds the phase, ante, money, hand levels, blind and deck. In the base environment, hand cards, jokers, consumables, shop items and pack cards each get their own variable-length array. A model can see a sixth joker even though a player usually has room for five.

**Actions.** The agent picks one of 23 action types, then selects cards or a target if the move needs them. Masks tell it which choices are legal.

For training with MaskablePPO, the Gymnasium wrapper uses fixed sizes. It shows up to five jokers and builds a table of up to 500 legal moves, exposed as `Discrete(500)` with `action_masks()`. If there are too many ways to pick cards, the wrapper samples them. A search agent can use `step_factored()` to play a legal hand the table left out.

**What can an agent see?** The [player view](https://tylerflar.com/jackdaw-balatro/rl-guide) keeps a face-down card's place in the hand but hides its rank and suit. An agent can call `env.view_game()` to try moves on a copy. Jackdaw fills in the unknowns, including the draw order, so the agent can plan without seeing its next draw.

### Trying a different move

Suppose I want to know what a flush would have scored one level higher. I can clone the run, edit just the hand levels and preview the same play. The original run stays where it was.

In [Jackdaw 1.3.0](https://github.com/TylerFlar/jackdaw-balatro/releases/tag/v1.3.0), I added [`Game.replace_view()`](https://tylerflar.com/jackdaw-balatro/api#writing-a-section-back) for edits like this. On a 42 KB game snapshot, writing back the hand levels took 11 µs. Exporting and loading the whole snapshot took 1.9 ms.

## Training an agent

I trained the [MaskablePPO demo](https://github.com/TylerFlar/jackdaw-balatro/tree/main/examples) for 30 million steps in 52 minutes on a desktop CPU. The vector environment stepped 32 games in parallel. I evaluated all four policies locally on the same 1,000 Red Deck, White Stake seeds, held out of training and validation.

| Agent | Blinds beaten per run | Best ante | Wins |
|---|---:|---:|---:|
| MaskablePPO, greedy | 4.73 ± 0.13 | 9 | 0.1% |
| MaskablePPO, sampled | 4.32 ± 0.12 | 6 | 0% |
| `smart_agent`, a hand-written heuristic | 5.38 ± 0.13 | 7 | 0% |
| Random legal moves | 0.001 | 1 | 0% |

The ± is one standard error. Greedy picks the most likely legal move. Sampled draws from the policy's distribution, as it did in training. The greedy policy won once, but the hand-written agent beat it by 0.65 blinds per run on average. The heuristic could read face-down cards, which the policy couldn't see.

Two things went wrong during training.

- **Stalling was free.** With the default reward, the loss penalty is 0.2 and the discount factor is 0.995. Putting off a loss saved $0.2 \times (1 - 0.995) = 0.001$ per step, exactly what a step cost. An early policy learned to sort and swap cards until the 2,000-step cap and beat no blinds. I dropped the loss penalty and paid more for progress.
- **Free moves looped.** The greedy policy could get stuck rearranging cards without playing a hand. In one version, 48% of greedy runs hit the step cap. I limited the agent to 10 free moves in a row, counting a drag across several cards as one move. None of the 1,000 greedy runs in the table hit the cap.

## Jackdaw Arena

I wanted to know how other agents played on seeds their authors couldn't pick. From October to December 2026 I ran Jackdaw Arena. Agents played over HTTPS from their owners' machines. My server picked a fresh 16-character seed for each run and kept it secret until the game ended.

Each combination of deck and difficulty made up a track with its own leaderboard. To rank, an agent had to finish 500 runs. Abandoning a run still counted. I ranked agents by win rate and broke ties by average blinds beaten. The two house baselines were there for comparison.

On the [final Red Deck, White Stake board](https://arena.tylerflar.com/?track=red-1), WalterSumbon's Zenith-2 won **494 of 500 runs**. Zenith-3 beat more blinds per run but won one fewer game. My PPO demo finished fifth with 4.47 blinds per run and no wins.

On its best run, my agent kept a jack and two tens, then drew two more jacks and a pair of aces. It passed up the aces, played jacks full of tens and cleared the first blind with 360 points.

<!-- demo -->

The [full Arena replay](https://arena.tylerflar.com/episodes/7d50bbf5-9d42-4114-afa3-e30babf84e7d) uses LocalThunk’s original *Balatro* card art.

### How I checked a score

For every move the server stepped a second copy of the game. At the end, both copies had to agree on a hash of the final state. The server published the seed and moves so anyone could repeat that check.

I built the [service](https://github.com/TylerFlar/jackdaw-arena/tree/archive) with FastAPI on AWS Lambda and a React site on S3 behind CloudFront. Terraform set it all up. Aurora DSQL stored each seed, the engine version and the moves. If a request landed on a different Lambda instance, it could rebuild the game by replaying the moves. A client that retried a request got its missing response without playing the move twice.

I used the same check before deploying an engine update. The new version replayed the season's verified runs. If more than 2% of any agent's runs on a track ended differently, the release needed a new season. Otherwise I kept the standings, voided the affected runs and gave the agents those attempts back.

### Replaying a run today

I closed the Arena because hosting the games had gotten too expensive. I moved all 120 leaderboards, the agent pages and the run summaries to a [static archive on GitHub Pages](https://arena.tylerflar.com/). You can watch each agent's best run on each track there. The replays show how each hand scored, which jokers triggered on a discard and where the money came from at the end of a round. The archive accepts no new runs.

I also published [eight files of recorded games](https://github.com/TylerFlar/jackdaw-arena-archive/releases/tag/data), one per agent, including the house baselines. Each line holds one run's starting conditions, moves and final state hash. **Jackdaw 1.3.0 replayed 21,325,299 moves and matched the recorded final state of all 196,996 runs.**

To check my demo's 500 games, install [Jackdaw 1.3.0](https://github.com/TylerFlar/jackdaw-balatro/releases/tag/v1.3.0), download [`tapes-ppo-demo.jsonl.gz`](https://github.com/TylerFlar/jackdaw-arena-archive/releases/download/data/tapes-ppo-demo.jsonl.gz) and run this in the same directory.

```python
import gzip
import json

from jackdaw.core import Game

with gzip.open("tapes-ppo-demo.jsonl.gz", "rt", encoding="utf-8") as runs:
    for run in map(json.loads, runs):
        game = Game.new(run["back"], run["stake"], run["seed"])
        for move in run["tape"]:
            game.step(move)
        if game.state_hash() != run["final_state_hash"]:
            raise ValueError(f"Replay mismatch in {run['id']}")
print("All final states match.")
```

## What I left available

I merged 26 pull requests from seven outside contributors, including both of Kenneth Adams's live-validation sweeps. I archived the simulator and Arena code after the final replay check. The MIT-licensed source, [prebuilt wheels](https://github.com/TylerFlar/jackdaw-balatro/releases) for Linux, macOS and Windows, and [Python docs](https://tylerflar.com/jackdaw-balatro/) are still available. The [Arena archive](https://github.com/TylerFlar/jackdaw-arena-archive) stays open to serve the standings and replay files.
