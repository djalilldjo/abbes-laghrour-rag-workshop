"""Download the pinned public MiniLM files before deploying with Vercel CLI."""
from pathlib import Path
from hashlib import sha256
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parent
MODEL = "https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2/resolve/1110a243fdf4706b3f48f1d95db1a4f5529b4d41/"
for path, filename, digest in [
    ("onnx/model_quint8_avx2.onnx", "mini.onnx", "b941bf19f1f1283680f449fa6a7336bb5600bdcd5f84d10ddc5cd72218a0fd21"),
    ("tokenizer.json", "tokenizer.json", "be50c3628f2bf5bb5e3a7f17b1f74611b2561a3a27eeab05e5aa30f411572037"),
]:
    target = ROOT / filename
    if target.exists() and sha256(target.read_bytes()).hexdigest() == digest:
        continue
    with urlopen(MODEL + path, timeout=90) as response:
        data = response.read()
    if sha256(data).hexdigest() != digest:
        raise ValueError("Unexpected model file. Check the pinned revision.")
    target.write_bytes(data)
