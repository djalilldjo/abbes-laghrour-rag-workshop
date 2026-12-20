"""Serve the original Streamlit UI over ASGI."""
import os
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
os.environ.update(OMP_NUM_THREADS="1", OPENBLAS_NUM_THREADS="1",
                  TOKENIZERS_PARALLELISM="false")
import streamlit as st

# Vercel installs Python packages in _vendor, so explicitly serve production assets.
st.config.set_option("global.developmentMode", False)
chat = st.App(ROOT / "chat.py")


async def app(scope, receive, send):
    await chat(scope, receive, send)
