// A small command line for the site chat: `npm run chat -- "your question"`. It loads the sample site,
// builds the retriever and the search tool, asks the question through AI Connect's agent loop against a
// local Ollama model, and prints the grounded answer with the page it cited, the searches it ran, and
// the tokens and time it took.

import { askSite } from './chat.ts';
import type { ChatMode } from './chat.ts';
import { loadPages, toPassages } from './pages.ts';
import { Bm25Retriever } from './retriever.ts';

const DEFAULT_MODEL = process.env.SITE_CHAT_MODEL ?? 'qwen2.5:3b-instruct';
const MODE: ChatMode = process.env.SITE_CHAT_MODE === 'agentic' ? 'agentic' : 'retrieval';

async function main(): Promise<void> {
  const question = process.argv.slice(2).join(' ').trim();
  if (!question) {
    console.error('Usage: npm run chat -- "your question"');
    process.exitCode = 2;
    return;
  }

  const pages = loadPages();
  const retriever = new Bm25Retriever(toPassages(pages));

  const result = await askSite({ model: DEFAULT_MODEL, retriever, question, mode: MODE });

  console.log(`\nQ: ${result.question}\n`);
  console.log(result.answer.trim());
  console.log('\n----');
  console.log(`model:    ${DEFAULT_MODEL} (${MODE})`);
  console.log(`searched: ${result.searchQueries.join(' | ') || '(no search)'}`);
  console.log(`cited:    ${result.citedPages.join(', ') || (result.refused ? '(refused)' : '(none)')}`);
  console.log(`tokens:   ${result.usage.inputTokens} in / ${result.usage.outputTokens} out`);
  console.log(`latency:  ${Math.round(result.latencyMs)} ms`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
