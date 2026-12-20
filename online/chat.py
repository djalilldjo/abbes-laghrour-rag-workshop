"""Lesson 5. Chat with one or more PDFs online."""
from hashlib import sha256

import streamlit as st
from rag import HANDBOOK, BRIEF, QUESTIONS, answer, build_index

st.set_page_config(page_title="PDF chat · RAG Lab", page_icon="📖")
st.caption("ABBÈS LAGHROUR UNIVERSITY    /    RAG LAB")
st.title("Chat with your PDF")

# The sidebar controls which documents are searched and how to answer.
with st.sidebar:
    st.header("Your documents")
    include_brief = st.checkbox("Include the project brief", value=True)
    uploads = st.file_uploader("Use your own PDFs", type=["pdf"], accept_multiple_files=True,
                               max_upload_size=3,
                               help="Choose short PDFs with selectable English text.")
    st.caption("Uploads replace the examples. Use up to 3 public PDFs, 3 MB each. The server processes them for this session.")
    st.divider()
    # Compare one match with two in the final project.
    k = st.slider("Passages to retrieve", 1, 5, 2,
                  help="Exact labels come first. Other passages must meet the similarity cutoff.")
    st.subheader("Answer mode")
    st.caption("Leave blank for quotes. Entering your own key sends it through this server to NVIDIA with each question and matching passages.")
    key = st.text_input("NVIDIA API key (optional)", type="password").strip()
    if key:
        st.caption("Labeled web addresses are quoted directly. Other questions with matching passages go to NVIDIA.")
    else:
        st.caption("Search gives you a direct quote and a page number.")
    st.caption("Sessions are temporary. Copy important answers before leaving. After a reconnect you may need to reselect your files.")
    st.link_button("Back to RAG Lab", "https://khenchela-rag-lab.vercel.app")
    if st.button("Clear chat"):
        st.session_state.history = []

# Streamlit reruns this file on each interaction. Rebuild only for a new selection.
state = st.session_state
samples = [HANDBOOK, BRIEF] if include_brief else [HANDBOOK]
selection = tuple((f.name, sha256(f.getbuffer()).digest()) for f in uploads) or tuple(p.name for p in samples)
if state.get("selection") != selection:
    state.history = []
    state.document = None
    state.selection = selection
    state.error = ""
    try:
        # Reject ambiguous filenames so every citation points to one PDF.
        if len(uploads) > 3:
            raise ValueError("Choose at most three PDFs.")
        if len({f.name.casefold() for f in uploads}) != len(uploads):
            raise ValueError("Choose PDFs with different names.")
        with st.spinner("Reading pages and building the FAISS index…"):
            state.document = build_index(uploads or samples)
    except ValueError as error:
        state.error = str(error) if str(error).startswith(("Choose ", "This PDF ", "Use a ")) else "Try another PDF with selectable text."
    except Exception:
        state.error = ("Could not prepare the PDF. Check the file and your connection. "
                       "Try a short PDF with selectable English text.")

# Stop here if indexing failed. Never answer from an older selection.
if state.document is None:
    st.error(state.error)
    if st.button("Try again"):
        del state.selection
        st.rerun()
    st.stop()

chunks, index = state.document
pages = {(chunk["file"], chunk["page"]) for chunk in chunks}
st.caption(f"{len(pages)} pages with text · {index.ntotal} chunks · MiniLM + FAISS")
st.sidebar.subheader("Active files")
for file in uploads or samples:
    st.sidebar.text(file.name)
if not uploads:
    st.markdown("**Abbès Laghrour University handbook**" + (" + project brief" if include_brief else ""))
st.caption("Ask a complete question each time. Check the source before using an answer.")

# Use plain text for PDF content, questions and model replies.
def show_turn(question, reply, hits):
    with st.chat_message("user"):
        st.text(question)
    with st.chat_message("assistant"):
        st.text(reply)
        if hits:
            with st.expander(f"Check sources ({len(hits)})"):
                for hit in hits:
                    method = "Exact label" if "line" in hit else "FAISS"
                    st.text(f"{hit['source']}  ·  {method}  ·  similarity {hit['score']:.3f}")
                    st.text(hit["text"])


# A new session starts with an empty history.
for turn in state.history:
    show_turn(*turn)

question = st.chat_input("Ask about your PDF", max_chars=1500)
if not uploads and not state.history and not question:
    st.write("Try a handbook question")
    examples = [QUESTIONS[0]] + (["How many test questions should each team submit?"] if include_brief else [QUESTIONS[1]]) + [QUESTIONS[-1]]
    for example in examples:
        if st.button(example):
            question = example

# Store the answer with its evidence so older messages never call the API again.
if question and question.strip():
    with st.spinner("Searching the PDF…"):
        reply, hits = answer(question.strip(), state.document, key, k)
    state.history.append((question.strip(), reply, hits))
    state.history = state.history[-20:]
    st.rerun()
