# Notes for the AI Connect maintainers

These are friction points I hit building this project (a site-grounded chat on `@tensorpass/aiconnect`
0.1.23, driven by a local model instead of the wallet). They are meant as constructive feedback, not bug
reports. The one real bug I found is filed separately, with a reproduction (see the end).

## 1. No public ProviderSession for an OpenAI-compatible endpoint

`runConversation` and the `ProviderSession` type are exported, which is great: the agent loop is
provider-agnostic and can run outside the wallet. But there is no exported session to feed it. The
OpenAI-compatible session that the TensorPass and OpenRouter accounts build on (`webSession` in
`webAccounts/openAiCompatibleSession.ts`) is internal, so to point the loop at a local model I
re-implemented the `ProviderSession` adapter by hand (see `src/ollama.ts`).

Suggestion: export a small OpenAI-compatible `ProviderSession` factory (endpoint, model, headers,
fetch), or document the intended adapter. It would make server-side and local-model use (tests, evals,
CLIs, self-hosted gateways) a first-class path rather than a re-implementation.

## 2. The agent loop has no way to require a tool call, which weak models need

`runConversation` offers tools and lets the model decide when to call them. That is correct for a capable
model, but a small local model (I tried `qwen2.5:3b-instruct` through Ollama) often does not call an
offered tool even when the system prompt insists; it answers directly, or writes *about* the tool. The
loop then concludes with no retrieval. `ConversationOptions` exposes no generation options, so there is
no way to send `tool_choice: 'required'` for a first step.

Workaround in this project: a retrieval-first mode that fetches passages and passes them as grounded
context, with the tool path kept as an option for stronger models (`src/chat.ts`).

Suggestion: allow a per-call or first-step `toolChoice` on `ConversationOptions` (the loop already builds
the request; it just does not forward generation options), and/or a doc note that the tool path assumes
a tool-capable model.

## 3. A stop-sequence stop cannot be represented, so it reports end_turn

In `wireProtocols/anthropicMessages.ts`, `stop_sequence` is hard-coded to `null` and the internal
`FinishReason` type has no `stopSequence` variant, so an answer Anthropic ended on a stop sequence
reports `end_turn`, and the matched sequence is dropped. This is a type-level design point rather than a
one-line fix, which is why I am noting it here instead of filing it: representing it would mean a new
`FinishReason` case (and a field for the matched sequence) threaded through the wire protocols.

## The one real bug (filed separately)

Streamed chat completions omit `usage: null` on the non-final chunks when `stream_options.include_usage`
is set, where OpenAI documents that every chunk carries a `usage` field (null on all but the last). It
has a failing test on main and a one-line fix, so it is filed as a normal bug report with a reproduction
rather than listed here.
