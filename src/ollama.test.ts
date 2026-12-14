// Tests the ProviderSession adapter with a mock fetch, so it runs in CI with no Ollama and no model.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ollamaSession } from './ollama.ts';

function mockFetch(payload: unknown): typeof fetch {
  return (async () =>
    new Response(JSON.stringify(payload), { status: 200, headers: { 'content-type': 'application/json' } })) as typeof fetch;
}

test('maps a text answer and its usage into the chat response', async () => {
  const session = ollamaSession({
    model: 'm',
    fetch: mockFetch({ model: 'm-1', choices: [{ message: { content: 'hello' }, finish_reason: 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 2 } }),
  });
  const response = await session.chat({ messages: [{ role: 'user', content: 'hi' }] });
  assert.equal(response.message.content, 'hello');
  assert.equal(response.finishReason, 'stop');
  assert.equal(response.model, 'm-1');
  assert.deepEqual(response.usage, { inputTokens: 10, outputTokens: 2, cachedInputTokens: 0 });
});

test('parses tool-call arguments and coerces the finish reason to toolCalls', async () => {
  const session = ollamaSession({
    model: 'm',
    fetch: mockFetch({
      model: 'm',
      choices: [{
        message: { content: '', tool_calls: [{ id: 'c1', type: 'function', function: { name: 'search_site', arguments: '{"query":"price"}' } }] },
        finish_reason: 'stop',
      }],
    }),
  });
  const response = await session.chat({
    messages: [{ role: 'user', content: 'hi' }],
    tools: [{ name: 'search_site', description: 'd', inputSchema: { type: 'object' } }],
  });
  assert.equal(response.finishReason, 'toolCalls');
  assert.equal(response.message.toolCalls?.[0]?.name, 'search_site');
  assert.deepEqual(response.message.toolCalls?.[0]?.arguments, { query: 'price' });
});

test('reports each turn usage through onUsage', async () => {
  let seen: { inputTokens: number } | undefined;
  const session = ollamaSession({
    model: 'm',
    onUsage: (usage) => { seen = usage; },
    fetch: mockFetch({ model: 'm', choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }], usage: { prompt_tokens: 7, completion_tokens: 1 } }),
  });
  await session.chat({ messages: [{ role: 'user', content: 'hi' }] });
  assert.equal(seen?.inputTokens, 7);
});

test('throws with the status when the endpoint refuses', async () => {
  const session = ollamaSession({
    model: 'm',
    fetch: (async () => new Response('nope', { status: 500 })) as typeof fetch,
  });
  await assert.rejects(session.chat({ messages: [{ role: 'user', content: 'hi' }] }), /Ollama 500/);
});
