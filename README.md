# tylerflar.github.io

[My website](https://tylerflar.com) shares a public record of my work with my CV, tailored resumes and profile text. Eleventy builds the site into `docs/`. Private applications and the dashboard stay outside that directory.

## Get started

Use Node 22.12 or newer. Install a TeX distribution with pdfLaTeX and XCharter to build PDFs locally. The site can also run without TeX.

```powershell
npm ci
npm run serve
```

Open [the homepage](http://localhost:8080/) or [the project explorer](http://localhost:8080/projects/). With TeX installed, [the CV](http://localhost:8080/cv/) opens a local public copy. Otherwise it links to the published PDF.

## Common tasks

| Task | Command |
| --- | --- |
| Build the site | `npm run build` |
| Check the record, rules, renderers and dashboard | `npm test` |
| Regenerate the two-page CV and check its layout | `npm run cv` |
| Preview six months of budget changes | `npm run forecast` |
| Generate GitHub and LinkedIn text | `npm run profiles` |
| List application build states | `npm run apply` |
| Write a private offline dashboard | `npm run dashboard` |
| Edit interview rounds, follow-ups and outcomes locally | `npm run dashboard:serve` |
| Check the portfolio and refresh local profiles and dashboard | `npm run check:career` |

## Guides

- [Record and CV](guides/record.md) covers placement, the standard, budget, forecasting, layout and voice.
- [Portfolio and profiles](guides/site.md) covers project pages, featured work, topic buttons, unlisted pages, LinkedIn, GitHub and deployment.
- [Applications and dashboard](guides/applications.md) covers tailoring, answer limits, build checks, the flow diagram and private storage.

## Verify changes

```powershell
npm run check:career
node _resumes/_generate.js --check
npm run format:check
npm run test:applications
npx playwright install chromium --only-shell
npm run test:site
```

The application test uses temporary files and pdfLaTeX. Browser tests read the last site build and use synthetic application records. CI packages the same files it tested, including the checked CV.
