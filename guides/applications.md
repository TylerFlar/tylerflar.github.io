# Applications and dashboard

## Build an application

For a reusable résumé, start a folder with `npm run apply new _resume-robotics` once and edit its `resume.yaml`. Build it with `npm run apply _resume-robotics`. The `_resume-` prefix keeps it out of the application list. Copy it into a new application with `npm run apply new acme-robotics _resume-robotics`, then tailor the copy to the posting.

Each application gets a folder in `_resumes/applications/`. Most only need a resume, so that's what a new one starts with, and a cover letter or answers to the form's questions get added when an application asks for them. The whole folder is gitignored, because it shows where I'm applying and this repo is public.

1. `npm run apply new acme-robotics-intern` creates `_resumes/applications/acme-robotics-intern/`:
   - `resume.yaml`: every section and entry in `master.yaml` with budget left, each annotated with its budget and bullet ids, and each starting from the bullets the CV prints, then the rest in `master.yaml`'s order, up to its budget. A bullet marked `(rewords x)` is another wording of `x`, so pick one or the other. Delete what the job doesn't need, reorder the rest and pick bullets, then reword a bullet or trim a skill group if the job calls for it. Give the roles the job cares about 2 or 3 bullets before a weakly related one keeps its one: a role it needs less drops to one bullet, then comes off, and every role keeps at least one, as on the CV. A role held to one bullet prints one that stands for the whole role, one of its `oneBullet` where it has the list (the menu shows them as `one bullet:`). Internships go last, and the TA role goes first for a software job. No ATS documents rejecting on the years a resume's dates add up to (year screens are the form's own questions), so a resume doesn't need every role. It's held to one page with the one-line heading. To start from an earlier application's resume, name it last: `npm run apply new acme-robotics-2 acme-robotics-intern`.
   - `posting.md`: the job's link on its `Link:` line, any notes about where it came from, a `---` line, and the posting pasted below it to tailor against. Nothing builds from it, but the build reads the posting below the `---` (or below `Link:` if there's no `---`) to check the resume against it.
2. If it asks for a cover letter, `npm run apply letter acme-robotics-intern` adds:
   - `cover-letter.md`: front matter (`company` is required; `role`, `recipient`, `salutation`, `closing` and `date` are optional) and then your paragraphs, separated by blank lines.
   - `notes.md`: your answers about this job (have you used their product, why them, what connects you to it that isn't on the resume). The letter is written from these.
3. If its form asks questions, `npm run apply questions acme-robotics-intern` adds `answers.md`: an Answers list with each question word for word, its options or limit, ✱ if it's required, and the answer after its colon, ready to paste. A question that wants a paragraph or more gets its own heading. If it has a character limit, the limit goes in the heading, like `(2000 characters)`, and the answer to paste goes in a blockquote under it, so the notes around it aren't counted. When `Link:` is a Greenhouse job, the questions come straight from Greenhouse's public job board API, in the form's order; otherwise, or if Greenhouse can't be reached, you list them yourself.
4. `npm run apply acme-robotics-intern` writes `tyler-flar-resume.pdf` into the folder, plus `tyler-flar-cover-letter.pdf` once the letter has paragraphs. The letter uses the resume's one-line heading and has to fit on one page. The build prints:
   - how full the page came out, like `1 page, about 3 lines free`, or past `maxPages`, how much has to come out, like `about 13 lines too long` (counted in lines of bullet text, so a heading or the space between entries counts for more than one). A page with more than 8 lines free isn't full, and fails;
   - anything short of the standard the CV meets (see [Placement and the standard](record.md)), like a headline, a role with no bullets, a lead role held to a hands-on bullet, a skill group of 22, or something `cv.yaml` holds below the standard;
   - any entry printed past its bullet budget, or out of budget, and any skill that can't print for that reason, the same as the CV. These fail the build;
   - each reworded bullet as a word diff against the CV;
   - which eligible skills the posting names, and any the resume leaves off with the skill group to pick them from, like `not on this resume: Docker (skills: systems)`;
   - the voice lint's tells in the letter and in `answers.md`, as notes;
   - each answer in `answers.md` with a character limit, as its length once pasted against the limit, like `791 of 2,000 characters`. One that's over fails the build, since the form wouldn't take it.
5. Rebuild after changing the posting, answers or letter. Run `npm run apply status acme-robotics-intern` before handing over the files. Only `Ready` succeeds. Use `npm run apply` to list folders.
6. Keep a copy in the [private history](#private-files) with `npm run private:save`. Leave submitted applications alone.

### Build status

The compiler stages a draft until all checks pass. A failed attempt preserves previous PDFs. Success writes a `.build.json` receipt for the inputs and outputs. An obsolete cover letter goes to `_resumes/output/previous/`.

| State | Meaning |
| --- | --- |
| Draft | No checked output yet |
| Failed | The last build of these inputs failed |
| Stale | The inputs or files changed, or this application predates receipts |
| Ready | The latest build passed and the inputs and PDFs match |

A change to shared record or layout files can make drafts stale. Never rebuild a historical submission merely to clear a stale label. Recording a submission date on the posting does not change the build.

A cover letter isn't the resume again. It's where the reader meets you, so write it from `notes.md` and from `_resumes/applications/about-me.md`, which holds the answers that carry over between jobs and is shared by every application. Its Form answers section has the facts every form asks for (work authorization, start date, how salary answers are set and so on), each with the application it came from. `npm run apply` with no name lists your applications and what's built.

### How the page fill is measured

At the end of every document the preamble writes one line to the log: how tall the last page's text is with its spacing shrunk as far as TeX will shrink it, and how tall a page is. That's TeX's own test for whether a page fits, so `about 3 lines free` is room TeX would really use. When a resume runs past `maxPages`, the build compiles it once more on a single very tall page and compares the whole height against what the allowed pages hold. Every page also writes a line of its own as it ships, so `npm run cv` can say when an earlier page ends short, like `page 1 ends about 5 lines short: the next entry didn't fit, so it starts page 2`. All of these only add lines to the log, and the CV's text comes out the same, page for page, with or without them.

That's the fill on this machine. The deploy builds the PDF again under TeX Live, which sets XCharter a hair differently, so CI runs `node _resumes/_check-pdf.js`: it builds the committed `_cv.tex` the way the deploy does and fails unless it comes to `cv.yaml`'s `maxPages`.

### The resume format

`resume.yaml` starts from `master.yaml` and says what to keep, in what order. `cv.yaml` uses the same form without the one-line heading or rewordings, and adds its `off` list:

```yaml
coursework: [CSE 237D, CSE 237C]            # optional: false hides Relevant Coursework, a list keeps those courses (at most 6)
maxPages: 1                                 # optional, the build fails past this many pages
compactHeading: true                        # optional, one contact line instead of the CV's two
sections:
  - Education                    # a CV section's title prints it as on the CV
  - Experience:                  # a title with entries prints just those, in order
      arclab: all                # every bullet it has, if they fit its budget
      resmed: [docs-toolchain]   # just these bullets
      e4e:
        - lead
        - rtt.software           # subproject.bullet takes one bullet; rtt alone takes all of it
      leidos: [doj-monitoring]   # every role keeps at least one bullet
  - Teaching and Mentoring (role):   # your own title, with its kind in parentheses
      ta: all
  - Projects:
      jackdaw:
        - validation: >-         # a bullet reworded for this job
            Built a harness that plays the same moves in the real game and diffs
            the state across 275 scenarios.
      tasque:                    # a reworded tagline, and the bullets to print under it
        tagline: An agent platform built by directing coding agents
        bullets: [experiment]
      # tasque: { tagline: directed }   or one of master.yaml's other wordings of it, by id
  - Publications:
      chaser:                    # a reworded note, on a paper or an award
        note: >-
          Contribution: the Bluetooth angle-of-arrival module, from an antenna
          array's readings to a heading back to the operator.
      # chaser: { note: ros }      the same for a note
  - Skills:
      - languages                       # a whole skill group by key
      - cloud: ["AWS (Lambda, S3)", Docker]   # or just these skills from it, in this order,
                                              # and some of the names in a skill's parentheses
```

A mistake fails with what to write instead: an unknown section lists the CV's sections, an unknown bullet lists the entry's bullets, and a skill or course the CV doesn't have lists the ones it does.

### Rewording

A reworded bullet, tagline or note replaces the CV's wording on that resume only. Use it to name the part of the work a posting cares about, or to shorten a bullet so an entry fits. The build prints each one as a word diff against the CV, `[-removed-]` and `{+added+}`, and fails it if it breaks a rule the CV's text follows: the voice lint, one sentence of at most 220 characters for a bullet or note, and no number that isn't in the record for that entry (its text and its `notes`) or on its project page. That catches a new or bigger number, not a stretched verb, so read the diff. A rewording that would help more than one application belongs in `master.yaml` instead: a bullet with `rewords: <id>`, or an entry in a tagline's or note's `rewordings:`, which any resume, and the CV, picks by its id. A picked one prints as `master.yaml` has it, with no diff, and an id the entry doesn't have fails with the ones it does.

Keep currencies, percentages and magnitudes intact. The number check treats $2 million and $2M as equivalent while distinguishing 2, 2% and $2,000.

Skills and coursework can be trimmed but not added to. A skill is picked by its name, or by the part before its parentheses (`AWS`), and a course by its code, so a resume draws from the eligible record. A pick with parentheses of its own keeps just those names, in that order: `AWS (Lambda, S3)` shows two of the services `master.yaml` lists, so a resume can show the ones its posting names. The CV shows the top three by rank.

## Private dashboard

`npm run dashboard` reads submitted rows from `_resumes/applications/_career/applications.csv` and writes `_resumes/output/dashboard.html`. Open the HTML file directly. It includes its scripts, fonts and private job details. Keep it off the public site. An empty checkout produces an empty tracker.

Filter by period, source or role. The Sankey diagram counts each application once along its path. Select a stage or ribbon to see the matching jobs. The transitions view gives the same counts as a table. A logged interview date counts as a round even when it is still scheduled. “No reply >35d” is calculated from the submission date. An explicit outcome takes precedence.

For persistent edits run `npm run dashboard:serve` and open [the local editor](http://127.0.0.1:4077/). Select an application to label rounds, record a date, choose an outcome or set a follow-up. Changes are saved in `_resumes/applications/_career/dashboard.json` and refresh the offline file. The editor leaves the career CSV unchanged. If the records changed in another session, refresh before saving again. Stop the server with Ctrl+C.

## Private files

Some of this isn't in the repo, because it shows where I'm applying or is mine alone: the application folders with `about-me.md`, `contact.yaml` and `repos.yaml`, the voice guide (`_resumes/VOICE.md`), the private Codex and Claude Code skills (`.claude/skills/`), the generated profile text (`_resumes/output/profiles/`) and sidekick (`_sidekick/`), a desktop app of mine that reads the record and the applications, with a README of its own. The public `.gitignore` ignores all of it.

They have a history of their own: a second git repository over this same folder, in `.private.git`, which tracks only those paths (`_resumes/_private.js`). It leaves out what Python and its tools make in them: sidekick's `.venv` and the caches.

```powershell
npm run private:save "what changed"     # snapshot them, if anything changed
npm run private -- log --oneline        # any git command against that history
npm run private -- diff HEAD~1 -- .claude
```

It has no remote. For a copy off this disk, add a private one: `npm run private -- remote add origin <url>`, then `npm run private -- push -u origin main`.
