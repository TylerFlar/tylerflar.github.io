"""Extract one paragraph and its true split from the geolocation paper."""

import json
import sys
from pathlib import Path
from types import SimpleNamespace

# Only the splitter defaults are needed. Do not load any application secrets.
sys.path.insert(0, str(Path(sys.argv[1]).resolve() / "backend"))
sys.modules["app.config"] = SimpleNamespace(
    settings=SimpleNamespace(chunk_size=1000, chunk_overlap=200)
)
from app.services.chunker import chunk_pages
from app.services.pdf_processor import extract_paper

paper = extract_paper(sys.argv[2])
chunks = chunk_pages(paper.pages)
first = next(c for c in chunks if "In Clermont-Ferrand, directional signs" in c.text)
second = chunks[first.chunk_index + 1]
assert first.page_number == second.page_number == 5
assert first.text[-200:] == second.text[:200]
start = first.text.index("In Clermont-Ferrand, directional signs")
end = second.text.index("\nMetric")
paragraph = [first.text[start:-200], second.text[:200], second.text[200:end]]
assert "".join(paragraph) in paper.pages[first.page_number - 1]
assert paragraph[-1].endswith("named anchor.")
print(first.chunk_index, second.chunk_index, len(paragraph[1]))
output = Path(__file__).resolve().parents[2] / "src/_data/paper.json"
output.write_text(
    json.dumps(
        {
            "page": first.page_number,
            "number": first.chunk_index + 1,
            "parts": paragraph,
        },
        ensure_ascii=False,
    ),
    encoding="utf-8",
)
