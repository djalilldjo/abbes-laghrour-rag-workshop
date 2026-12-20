# Hosted Streamlit chatbot

[Launch the classroom app](https://khenchela-rag-chat.vercel.app/). This public app has a separate Vercel project from the [student dashboard](https://khenchela-rag-lab.vercel.app/). The dashboard opens a new tab and sends no student credentials. The chat does not change workshop progress or certificate approval.

## Teaching notes

The handbook and assignment are selected by default. Ask about individual reading rooms and check page 2, then ask how many test questions each team should submit. Try the passage slider at 1 and 2. Uploading files replaces the examples. Keep private documents out of the public demo.

The online encoder uses the [MiniLM model](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) in quantized ONNX format. It averages unpadded token embeddings and normalizes them for FAISS inner-product search. Rankings can vary slightly from the desktop model. Only the encoder is cached across sessions. Each chat has its own in-memory index and most recent 20 turns. The app does not save questions or API keys to a database. A key supplied by a student is processed by this server to request answers from NVIDIA.

## Maintainer deployment

Deploy this directory as its own Vercel project. The parent dashboard excludes it. Use a separate copy of this folder outside the dashboard and link it to the existing khenchela-rag-chat project. Run the following from that copy with Python 3.12 and the Vercel CLI.

```sh
python prepare.py
vercel link --project khenchela-rag-chat --yes
vercel deploy --prod --yes --build-env VERCEL_SUPPORT_LARGE_FUNCTIONS=1
```

The preparation script downloads the pinned model and tokenizer and checks their file hashes. Keep those files in the deployment directory. The ASGI entry point serves Streamlit with production assets. The [Vercel WebSocket connection](https://vercel.com/docs/functions/websockets) can reconnect after the configured 300 seconds. Save important answers during class. A fresh instance may require students to select their documents again.

To test locally after preparation, install requirements.txt in a virtual environment and run `python -m streamlit run chat.py`. Verify both example questions, switching documents, clearing the chat and an unanswered question before publishing.

## How short questions work

The app keeps short PDF lines alongside each passage. A matching label at the start of a line gets priority over a general similarity match. For example, “Official Website” and “What is the official website?” search for the same field. When a web address follows the label directly, the app quotes that row with its filename and page, even if an API key is present. Open **Check sources** to see the match and the original FAISS score.
