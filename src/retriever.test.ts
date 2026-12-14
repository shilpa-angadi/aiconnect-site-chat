// Tests the lexical retriever. These are falsifiable: an earlier version that ranked the pricing page
// below unrelated pages failed the first test, which is what led to the title-boost and stemming here.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bm25Retriever } from './retriever.ts';

const PASSAGES = [
  { pageId: 'pricing', pageTitle: 'Pricing and plans', text: 'The Plus plan costs $6 per month.' },
  { pageId: 'sync', pageTitle: 'Sync', text: 'Notes sync automatically across your devices.' },
  { pageId: 'limits', pageTitle: 'Limits', text: 'The API allows 120 requests per minute per token.' },
];

test('retrieves the page that holds the answer', () => {
  const retriever = new Bm25Retriever(PASSAGES);
  assert.equal(retriever.retrieve('how much does the plus plan cost', 1)[0]?.pageId, 'pricing');
  assert.equal(retriever.retrieve('api rate limit', 1)[0]?.pageId, 'limits');
});

test('plural stemming matches plan and plans', () => {
  const retriever = new Bm25Retriever(PASSAGES);
  assert.ok(retriever.retrieve('plans', 3).some((hit) => hit.pageId === 'pricing'));
});

test('returns nothing for an off-topic query', () => {
  const retriever = new Bm25Retriever(PASSAGES);
  assert.equal(retriever.retrieve('zebra photography', 3).length, 0);
});
