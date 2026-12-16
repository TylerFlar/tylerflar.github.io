---
title: Ibexicon
summary: "My solver guessed 989 of 1,000 five-letter words in six tries or fewer."
image: /assets/images/projects/ibexicon/cover.png
coverFit: contain
hideCover: true
demo:
    id: words
    style: true
date: 2025-08-28
cv: project/ibexicon
category: software
topics: [Algorithms, Web]
role: Personal project after CSE 250A
---

In August 2025 I spent a week building a Wordle solver. I wanted to see how far I could get with what I'd learned about information gain in CSE 250A. You enter your guesses and the colors you got back, and it ranks the next guesses. It works for any length I had a word list for, from 1 to 53 letters.

## When to go for the answer

For each word still in the running, I worked out two things. How much would its colors tell me about the answer, in bits? And how likely was it to be the answer itself?

Suppose the answer is TRACK and I start with TRAIL. That pins down the first three letters and rules out I and L. TRACK is the most likely answer, but my solver suggests TRACE. Finding out about the C and E is worth the risk. TRACE leaves seven possibilities. TRADE leaves 71.

<!-- demo -->

I ran 1,000 games at each length with six guesses per game. I drew answers by how common the words were. Longer words turned out to be easier because each guess told me more.

| Letters | Games solved | Mean guesses when solved |
|---|---:|---:|
| 4 | 977 | 2.98 |
| 5 | 989 | 2.83 |
| 6 | 997 | 2.73 |
| 7 | 998 | 2.54 |
| 8 | 1,000 | 2.39 |

## What ran in the browser

The Suggest tab scored words on the main thread. I also wrote a Web Worker with progress and cancel controls, a cache in IndexedDB and a Rust function compiled to WebAssembly for words up to 10 letters. I didn't connect the worker to the tab, so those optimizations didn't speed up the guesses you saw there.
