"""Compact CPU version of the lesson's MiniLM embedding step."""
from functools import lru_cache
from pathlib import Path
import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

HERE = Path(__file__).resolve().parent


@lru_cache(maxsize=1)
def model():
    # Only the read-only model is shared. No PDFs or questions are cached.
    tokenizer = Tokenizer.from_file(str(HERE / "tokenizer.json"))
    tokenizer.enable_padding()
    tokenizer.enable_truncation(max_length=256)
    options = ort.SessionOptions()
    options.intra_op_num_threads = 1
    options.inter_op_num_threads = 1
    session = ort.InferenceSession(str(HERE / "mini.onnx"), options,
                                   providers=["CPUExecutionProvider"])
    return tokenizer, session


def embed(texts):
    tokenizer, session = model()
    batches = []
    # Small batches keep the memory cost bounded even for long documents.
    for start in range(0, len(texts), 8):
        tokens = tokenizer.encode_batch(texts[start:start + 8])
        ids = np.array([t.ids for t in tokens], dtype=np.int64)
        mask = np.array([t.attention_mask for t in tokens], dtype=np.int64)
        features = session.run(None, {"input_ids": ids, "attention_mask": mask,
                                      "token_type_ids": np.zeros_like(ids)})[0]
        # Average real tokens only. Normalize each sentence vector for FAISS.
        weights = mask[:, :, None].astype(np.float32)
        mean = (features * weights).sum(axis=1) / weights.sum(axis=1)
        batches.append(mean / np.maximum(np.linalg.norm(mean, axis=1, keepdims=True), 1e-9))
    return np.ascontiguousarray(np.vstack(batches), dtype=np.float32)
