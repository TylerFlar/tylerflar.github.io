---
title: Music Genre Prediction
summary: "My random forest picked the right genre for 37.3% of 2,975 songs across 19 genres using Spotify audio features."
image: /assets/images/projects/music-genre-prediction/cover.png
coverFit: contain
hideCover: true
demo:
    id: genres
    style: true
date: 2024-12-02
cv: project/music-genre
category: class
topics: [Machine learning]
role: Analysis, baseline and models for a two-person CSE 158R project
---

My partner and I tried to tell a song's genre from features like its energy and danceability. My partner tried a logistic regression. I did the exploratory analysis, built the baseline and the other models, and wrote up our results.

## What we tested

We started with 15,150 classic hits. I removed 279 duplicate artist and track pairs, then split the songs 80/20, keeping the mix of genres the same on both sides. Energy and loudness were strongly correlated, so I dropped loudness. That left 12 features.

| Model | Test accuracy |
|---|---:|
| Baseline | 6.4% |
| Logistic regression | 26.8% |
| Support vector machine | 32.4% |
| XGBoost | 35.1% |
| Tuned random forest | 37.3% |
| Voting ensemble | 37.6% |

The tuned forest got 1,110 of the 2,975 test tracks right. It had a hard time with R&B. Of the 153 tracks tagged R&B, it called 63 pop, 32 country and just 12 R&B.

<!-- demo -->

## Which number I trust

I tried different combinations of models against the test set to pick the ensemble. That gave it a look at the answers, so 37.3% from the random forest is the fairer result. I'd use a separate validation set to pick the combination next time.
