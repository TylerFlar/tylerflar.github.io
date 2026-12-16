---
title: "Papyrus"
summary: "A research assistant for academic papers: upload PDFs, ask questions, and get answers from Claude that cite their sources by paper and page."
image: /assets/images/projects/papyrus/cover.png
hideCover: true
demo:
    id: paper
    style: true
    static: true
date: 2026-04-05
cv: project/papyrus
category: software
topics: [AI agents, Web]
role: "Personal project"
links:
    - { label: Code, href: "https://github.com/TylerFlar/papyrus" }
---

Papyrus lets you upload research papers as PDFs and ask questions about them. Answers stream back from Claude, which is asked to cite its sources by paper and page. I built its backend in April 2026 and added the Next.js frontend in October 2026.

## How a question gets answered

1. **Upload.** The backend pulls the text out of each PDF with PyMuPDF, splits it into chunks of about 1,000 characters that remember which section they came from, embeds them with a sentence-transformer model (all-MiniLM-L6-v2), and stores them in Qdrant.
2. **Retrieve.** A question is embedded the same way, and of the 10 nearest chunks, the best 5 go forward.
3. **Answer.** Claude gets those chunks and a system prompt that asks it to cite its sources as [Paper Title, p.X]. Nothing checks the citations yet. Over server-sent events, the browser gets the retrieved chunks first and then the answer as it's written.

When I put our [geolocation paper](/projects/active-perception/) through the splitter, it cut a sentence in half on page five. I kept 200 characters of overlap, highlighted here. Both chunks get the road signs, but the second one starts partway through “Clermont-Ferrand.”

<!-- demo -->

Besides plain questions, it can compare papers side by side or write a literature review of the papers you pick, with a few chunks from each. Claude also pulls the references out of each paper, and a citation graph draws each paper and the papers it cites.

## Stack

- **Backend:** FastAPI, Qdrant, SQLite through SQLAlchemy, and the Anthropic API, with 30 tests on the chunking and PDF processing.
- **Frontend:** Next.js, React and Tailwind, with pages for uploading, the library, chat and the citation graph.
- Docker Compose runs Qdrant, the backend and the frontend together.
