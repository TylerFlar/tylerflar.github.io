---
title: "This Website and CV"
summary: "My site, my CV and my LinkedIn and GitHub text, all built from one YAML file, with checks that keep them saying the same thing."
image: /assets/images/projects/personal-website/cover.png
hideCover: true
demo:
    id: limits
    style: true
    static: true
date: 2025-12-02
cv: project/personal-website
category: software
topics: [Web]
role: "Built and maintain it"
links:
    - { label: Code, href: "https://github.com/TylerFlar/tylerflar.github.io" }
    - { label: CV, href: "/cv/" }
---

This site started in February 2024 as a Jekyll template I never filled in. In December 2025 I rebuilt it in [Eleventy](https://www.11ty.dev/), and since then it's grown into the system that holds my CV.

## One source

I keep the facts about my work in one YAML file. A few Node scripts use that record in four places.

- a two-page CV as LaTeX, picked by a short second file, which GitHub Actions compiles into [/cv.pdf](/cv/)
- the homepage timeline and dates on project cards
- the text for my LinkedIn and GitHub profiles, checked against each site's character limits
- a resume for each job application, picked and reordered from the same file

A project page has to name its entry in the YAML, or the build fails. So a project on this site is always in the YAML, and the two can't disagree about its dates. It holds the other way too: a project the CV could still print has to have a page here.

## What it checks

The build catches mistakes like these.

- a dated list isn't newest first (still running, then the latest end, then the latest start)
- a bullet runs past 220 characters, or has a semicolon or a long dash
- a project page names a CV entry that doesn't exist
- the committed LaTeX no longer matches the YAML

It also budgets how many of an entry's bullets the CV and each resume print, against my career: an entry earns a bullet for each doubling of its share of the career, and once it ends, it loses one for each quarter of the career that's passed since. The YAML keeps every bullet, so an entry whose budget runs out stays in the record. When that happens, I stop listing the project here. Its original address still works so links in older resumes keep working.

I use the same calculation to look ahead. Here's how many bullets I'd have room for if I left these entries alone for three years.

<!-- demo -->

A voice lint holds every bullet, profile line and project page, this one included, to how I write. It catches the words and dashes that make text read as generated. It can't make a sentence sound like me, so I still edit by hand.

GitHub Actions builds the public CV and checks its page count. Playwright tests the site at desktop and phone widths, including the project filters and theme switcher. The files that pass the link and browser checks go straight to GitHub Pages.

## Applications

`npm run apply new <name>` gives me a draft with the entries that still have room in their budget. I pick the work that fits the posting and cut it to one page. The build checks each form answer against its character limit and only replaces the PDFs when all the checks pass.

I keep a private dashboard of where I applied. A Sankey diagram follows each application through the interview rounds to its outcome. I can click a ribbon to see the jobs behind it. The dashboard and the application files stay on my computer.
