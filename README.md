# aiconnect-site-chat

A site-grounded chat built on **TensorPass AI Connect**, answered by a **local model through Ollama**,
with a 30-question eval that measures accuracy, grounding, refusal, latency and tokens.

AI Connect normally routes answers through the visitor's AI Wallet. Its agent loop (`runConversation`)
is provider-agnostic, so this project feeds that same loop a local model with **no wallet, no account
and no API key**. The chat answers only from a small sample site's own pages and cites the page it used,
or refuses when the site does not cover the question.

![The site chat answering a question from the site's pages and citing it](https://raw.githubusercontent.com/shilpa-angadi/aiconnect-site-chat/demo-media/demo.gif)

## How it works

- **`src/ollama.ts`** implements AI Connect's `ProviderSession` against Ollama's OpenAI-compatible
  endpoint (`http://localhost:11434/v1`). AI Connect does not export an OpenAI-compatible session, so
  this is the ~40-line adapter that lets the public agent loop run on a local model.
- **`src/retriever.ts`** is a small dependency-free BM25 retriever over the site's pages (`site/*.md`).
  No embedding model, so the eval reflects the chat and the model, not a second model.
- **`src/chat.ts`** wires `runConversation` to the model and the pages. The default **retrieval** mode
  fetches the top passages and gives them to the model as grounded context. An **agentic** mode offers
  the model a `search_site` tool instead, for models that call tools reliably (small local models do
  not; see `SDK_NOTES.md`).

## Eval results

Real run of `npm run eval`, `qwen2.5:3b-instruct` in retrieval mode, 30 questions (21 in-site, 9
out-of-site), on an Apple Silicon laptop, 2026-12-14. Numbers vary by machine and model.

| Metric | Result |
| --- | --- |
| Accuracy (in-site answer contains the expected fact) | 90% (19/21) |
| Grounding (answer cites a page that holds the answer) | 90% |
| Refusal (out-of-site questions refused, not invented) | 100% (9/9) |
| Over-refusals (in-site questions wrongly refused) | 1 |
| Latency per answer | p50 826 ms, p95 1286 ms |
| Tokens per answer | 409 in / 26 out |

The full per-question record is in `eval/results.json`. The three in-site misses are honest limitations
of a 3B model: one answer cited the wrong page, one replied with a heading instead of the value, and one
refused a question the pages did answer. A larger model (for example `qwen2.5:7b-instruct`) usually
closes these; set `SITE_CHAT_MODEL` to try one.

## Run it

```bash
# 1. Install Ollama and pull a small model
ollama pull qwen2.5:3b-instruct

# 2. Install deps (Node.js 26+)
npm install

# 3. Ask a question
npm run chat -- "How much does the Plus plan cost?"

# 4. Run the eval
npm run eval
```

Choose a different local model with `SITE_CHAT_MODEL`, and the agentic (tool-calling) mode with
`SITE_CHAT_MODE=agentic`.

## Notes for the SDK maintainers

`SDK_NOTES.md` lists three friction points I hit, each with a suggested fix. One real bug (OpenAI
streaming omitting `usage: null` on non-final chunks with `include_usage`) is filed separately as a bug
report with a reproduction.

## License

MIT (c) 2026 Shilpa Angadi. Built on `@tensorpass/aiconnect` (Apache-2.0). "Lumen Notes" in `site/` is a
fictional product used only as sample content.
