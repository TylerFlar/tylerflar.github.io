"""Export just the merge table. Run with the GPT repo's Python environment."""

import json
import sys
from pathlib import Path

project = Path(sys.argv[1]).resolve()
sys.path.insert(0, str(project / "src"))
from yeen_gpt.data import Tokenizer, load_text

tokenizer = Tokenizer()
tokenizer.train(load_text(project / "data/input.txt"), n_merges=256)
assert tokenizer.vocab_size == 512
table = list(tokenizer.merges)
assert all(tokenizer.merges[pair] == i + 256 for i, pair in enumerate(table))
dest = Path(__file__).resolve().parents[2] / "src/_data/merges.json"
dest.write_text(json.dumps(table, separators=(",", ":")) + "\n", encoding="utf-8")
for text in [
    "To be, or not to be",
    "The robot looks around.",
    "Hello world",
    "Hi, 世界!",
]:
    print(text, tokenizer.encode(text))
