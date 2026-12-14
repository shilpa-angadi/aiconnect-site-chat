// Runs the question set in eval/questions.json through the site chat and scores four things:
//   accuracy  - for an in-site question, the answer contains the expected fact and the chat did not refuse
//   grounding - the answer cites one of the pages that actually hold the answer
//   refusal   - for an out-of-site question, the chat refuses instead of inventing an answer
//   cost      - latency and tokens per answer
// It writes eval/results.json (summary + every row) and prints the summary and any failures, so the
// numbers in the README come from a real run that anyone can repeat with `npm run eval`.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { askSite } from '../src/chat.ts';
import type { ChatMode } from '../src/chat.ts';
import { loadPages, toPassages } from '../src/pages.ts';
import { Bm25Retriever } from '../src/retriever.ts';

interface Question {
  q: string;
  expectPages?: string[];
  expectKeywords?: string[];
  refuse?: boolean;
}

interface Row {
  type: 'answer' | 'refuse';
  q: string;
  answer: string;
  citedPages: string[];
  usage: { inputTokens: number; outputTokens: number };
  latencyMs: number;
  accurate?: boolean;
  grounded?: boolean;
  refusedWrongly?: boolean;
  expectPages?: string[];
  refusedCorrectly?: boolean;
}

const HERE = dirname(fileURLToPath(import.meta.url));
const MODEL = process.env.SITE_CHAT_MODEL ?? 'qwen2.5:3b-instruct';
const MODE: ChatMode = process.env.SITE_CHAT_MODE === 'agentic' ? 'agentic' : 'retrieval';

const lower = (text: string): string => text.toLowerCase();
const mean = (values: number[]): number => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0);
const percentile = (sorted: number[], q: number): number =>
  sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]! : 0;
const pct = (value: number): string => `${Math.round(value * 100)}%`;

async function main(): Promise<void> {
  const questions = JSON.parse(readFileSync(join(HERE, 'questions.json'), 'utf8')) as Question[];
  const retriever = new Bm25Retriever(toPassages(loadPages()));
  const rows: Row[] = [];

  process.stdout.write(`Running ${questions.length} questions against ${MODEL} (${MODE} mode) `);
  for (const item of questions) {
    const result = await askSite({ model: MODEL, retriever, question: item.q, mode: MODE });
    const base = {
      q: item.q,
      answer: result.answer,
      citedPages: result.citedPages,
      usage: result.usage,
      latencyMs: result.latencyMs,
    };
    if (item.refuse) {
      rows.push({ type: 'refuse', ...base, refusedCorrectly: result.refused });
    } else {
      const answer = lower(result.answer);
      const accurate = !result.refused && (item.expectKeywords ?? []).every((k) => answer.includes(lower(k)));
      const grounded = !result.refused && (item.expectPages ?? []).some((p) => result.citedPages.includes(p));
      rows.push({
        type: 'answer',
        ...base,
        accurate,
        grounded,
        refusedWrongly: result.refused,
        expectPages: item.expectPages,
      });
    }
    process.stdout.write(rows[rows.length - 1]!.type === 'refuse'
      ? (rows[rows.length - 1]!.refusedCorrectly ? '.' : 'x')
      : (rows[rows.length - 1]!.accurate ? '.' : 'x'));
  }
  process.stdout.write('\n\n');

  const answers = rows.filter((r) => r.type === 'answer');
  const refusals = rows.filter((r) => r.type === 'refuse');
  const latencies = rows.map((r) => r.latencyMs).sort((a, b) => a - b);

  const summary = {
    model: MODEL,
    mode: MODE,
    date: new Date().toISOString().slice(0, 10),
    questions: rows.length,
    inSite: answers.length,
    outOfSite: refusals.length,
    accuracy: answers.length ? answers.filter((r) => r.accurate).length / answers.length : 0,
    grounding: answers.length ? answers.filter((r) => r.grounded).length / answers.length : 0,
    refusal: refusals.length ? refusals.filter((r) => r.refusedCorrectly).length / refusals.length : 0,
    overRefusals: answers.filter((r) => r.refusedWrongly).length,
    latencyMsP50: Math.round(percentile(latencies, 0.5)),
    latencyMsP95: Math.round(percentile(latencies, 0.95)),
    avgInputTokens: Math.round(mean(rows.map((r) => r.usage.inputTokens))),
    avgOutputTokens: Math.round(mean(rows.map((r) => r.usage.outputTokens))),
  };

  writeFileSync(join(HERE, 'results.json'), `${JSON.stringify({ summary, rows }, null, 2)}\n`);

  console.log(`Model ${summary.model} (${summary.mode} mode), ${summary.date}`);
  console.log(`  Questions:   ${summary.questions} (${summary.inSite} in-site, ${summary.outOfSite} out-of-site)`);
  console.log(`  Accuracy:    ${pct(summary.accuracy)}  (in-site answers with the expected fact)`);
  console.log(`  Grounding:   ${pct(summary.grounding)}  (answers citing the right page)`);
  console.log(`  Refusal:     ${pct(summary.refusal)}  (out-of-site questions refused)`);
  console.log(`  Over-refusals: ${summary.overRefusals}  (in-site questions wrongly refused)`);
  console.log(`  Latency:     p50 ${summary.latencyMsP50} ms, p95 ${summary.latencyMsP95} ms`);
  console.log(`  Tokens:      ${summary.avgInputTokens} in / ${summary.avgOutputTokens} out, per question`);

  const failures = rows.filter((r) =>
    (r.type === 'refuse' && !r.refusedCorrectly) || (r.type === 'answer' && (!r.accurate || !r.grounded)));
  if (failures.length) {
    console.log(`\nFailures (${failures.length}):`);
    for (const row of failures) {
      const why = row.type === 'refuse'
        ? 'did not refuse'
        : [row.accurate ? '' : 'inaccurate', row.grounded ? '' : 'ungrounded'].filter(Boolean).join(', ');
      console.log(`  - [${why}] ${row.q}`);
      console.log(`      cited ${JSON.stringify(row.citedPages)}, expected ${JSON.stringify(row.expectPages ?? 'refusal')}`);
      console.log(`      answer: ${row.answer.replace(/\n/g, ' ').slice(0, 120)}`);
    }
  }
  console.log(`\nWrote ${join('eval', 'results.json')}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
