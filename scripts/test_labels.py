"""Run with the online app's Python dependencies. No model download required."""
from pathlib import Path
import sys
from unittest.mock import patch

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "online"))
import rag


def test_label():
    # Simulate a relevant table row falling below two loosely related references.
    rows = ["References from the university", "Web resources and projects",
            "Official Website https://example.org/campus"]
    parts = [{"file": "profile.pdf", "page": page, "lines": [line], "text": line}
             for page, line in zip([3, 3, 1], rows)]
    index = rag.faiss.IndexFlatIP(2)
    index.add(np.array([[0.32, 0.94], [0.29, 0.96], [0.15, 0.99]], dtype="float32"))
    with patch.object(rag, "embed", return_value=np.array([[1, 0]], dtype="float32")), \
            patch.object(rag, "call_llm", side_effect=AssertionError("unexpected API call")):
        for q in ["Official Website", "what is the Official Website", "What is the official website?"]:
            for key in ["", "test"]:
                reply, hits = rag.answer(q, (parts, index), key=key, k=2)
                assert rows[-1] in reply and "p. 1]" in reply
                assert len(hits) == 2 and hits[0]["score"] < rag.MIN_SCORE
        assert all("line" not in p for p in parts)
        assert not rag.label_pattern("official website").match("Unofficial website www.example.org")


if __name__ == "__main__":
    test_label()
    print("Exact-label regression passed.")