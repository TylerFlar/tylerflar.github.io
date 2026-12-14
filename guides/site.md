# Portfolio and profiles

## Where to edit

| File | What it controls |
| --- | --- |
| `_resumes/data/master.yaml` | The public record, including dates and technology names |
| `_resumes/data/cv.yaml` | The printed CV, LinkedIn selections and homepage sections |
| `_resumes/data/profile.yaml` | The short homepage and GitHub `intro`, fuller LinkedIn `bio`, LinkedIn headline and GitHub bio |
| `_resumes/data/website.yaml` | Ordered `featuredProjects` references, section order, school names and publication links |
| `_resumes/data/interests.yaml` | The homepage interests row |
| `src/content/projects/*.md` | Project write-ups, summaries, covers, links, category and topics |

## Project explorer

Give a page a stable filename and a unique `cv` reference. Include a title, date, category (`research`, `software` or `class`), role, cover image and topics. State what changed and how you measured it in the summary. Use `coverFit: contain` to keep a whole diagram in view and `imageAlt` when the picture adds information.

The homepage and GitHub README show `featuredProjects` in the specified order. Use listed project references such as `project/jackdaw`. The CV can have different picks. The section `order` still lists each CV section once.

The [explorer](https://tylerflar.com/projects/) has one button for each topic on a listed project. Choose one topic to filter the cards or **All** to reset. The URL keeps the current topic for sharing. Without JavaScript the page shows all listed projects.

When an entry reaches zero budget, its write-up stays at the same URL for old links. The build omits it from the explorer, featured cards, timeline links and sitemap. Keep the page and images in place. Remove links to unlisted write-ups from any hand-written site content. The browser tests check both the direct URLs and incoming links.

## Profiles

`npm run profiles` checks the field limits (headline 220, About 2,600, descriptions 2,000, GitHub bio 160) before writing anything in `_resumes/output/profiles/`.

- `linkedin.md` pairs the long About text with the CV selections.
- `github-readme.md` uses the short intro, absolute links and featured projects.
- `github-bio.txt` contains the short account bio.

`npm run check:career` runs the forecast, unit tests and site build, then regenerates profiles and the private dashboard. These scripts run locally. In my private skills, a full career run also compares each live profile with the generated text, updates managed fields where authorized and reports anything still pending.

## The site

- **The site's own parts all come from its own host.** The font (Space Grotesk, under the SIL Open Font License) is served from `src/assets/fonts/`, the code colors are in `main.css`, and math is drawn to SVG at build time, so there's no font service, CDN or script to wait on. A test holds the templates and the stylesheet to that. The one thing a page loads from somewhere else is a video its write-up embeds: the Tasque page has one, from YouTube's no-cookie host.
- **Pictures.** Every picture on a page is one the image plugin made from `src/assets/images/`, in `docs/img/`. The originals don't deploy. A shared link previews with a 1200x630 JPEG that `.eleventy.js` makes from the page's cover, or with my portrait on a page that has none.
- **A project page** reads in one column: the text at about 80 characters a line, and its pictures, tables and code centered on the same axis. The layout prints the page's cover under its header, unless the write-up already places the cover itself.
- **The theme.** The dark theme's colors are written twice in `main.css`, once for the toggle and once for a visitor without JavaScript whose system is dark, and a test holds the two copies to each other.

## Checks and deployment

Regenerate `_resumes/_cv.tex` with `npm run cv` or `node _resumes/_generate.js` after changing the CV. On a clean checkout, `npm ci` installs dependencies. Run the [verification commands](../README.md#verify-changes) before publishing.

CI compiles the public CV with TeX Live and checks its page count. It builds the site once, adds the checked PDF, tests internal links and runs Chromium against those files. Pages deploys the tested artifact on main. A CV release reuses the same PDF when CV sources change. The scheduled checks catch date-dependent budget changes. Private files and local dashboard data never enter the Pages artifact.

## Dependency notes

- `markdown-it-mathjax3` is pinned to 4.x. v5.2.0 runs the build out of memory (2 GB) where 4.x finishes in under a second, and `npm audit` is clean on 4.x.
- `markdown-it` stays on 14.x. `markdown-it-prism` (3.x and 4.x) only accepts a `markdown-it` below 15, so 15 installs with a broken peer.
- `markdown-it-prism` stays on 3.x. 4.0 stops putting the language class on `<pre>`, which is what the code-block styles in `main.css` select on.
- Dependabot (`.github/dependabot.yml`) opens a pull request each month for the rest, and holds these three back. CI runs on each one, the CV's PDF included.
- `actions/upload-pages-artifact` leaves dotfiles out from v4 on. The packaging step passes `include-hidden-files: true`, since `.well-known/discord` is how Discord verifies the domain.
