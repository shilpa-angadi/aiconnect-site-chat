// The site's own search, offered to the model as a tool. AI Connect's agent loop (runConversation)
// reads a ToolSource: it lists the tools, and runs a call the model makes. The model is told to search
// before it answers and to answer only from what comes back, each passage tagged with its page id.

import type { ToolSource } from '@tensorpass/aiconnect';
import type { Bm25Retriever } from './retriever.ts';

const SEARCH_TOOL = {
  name: 'search_site',
  description:
    'Search the site\'s own pages for passages relevant to the question. Call this before answering. '
    + 'Each result is tagged with its page id in the form [page: some-id]. Answer only from what it returns.',
  inputSchema: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'What to look for in the site, in a few words.' },
    },
    required: ['query'],
  },
};

export function siteSearchTool(retriever: Bm25Retriever, topK = 4): ToolSource {
  return {
    async listTools() {
      return [SEARCH_TOOL];
    },
    async callTool(name, args) {
      if (name !== SEARCH_TOOL.name) {
        return `No such tool: ${name}`;
      }
      const query = typeof args.query === 'string' ? args.query : '';
      const hits = retriever.retrieve(query, topK);
      if (!hits.length) {
        return 'No matching pages on the site.';
      }
      return hits.map((hit) => `[page: ${hit.pageId}] ${hit.pageTitle}\n${hit.text}`).join('\n\n---\n\n');
    },
  };
}

// The queries the model sent to the search tool during one answer, collected for the eval and the CLI.
export function searchQueryCollector(): { queries: string[]; onToolCall: (call: { name: string; arguments: Record<string, unknown> }) => void } {
  const queries: string[] = [];
  return {
    queries,
    onToolCall: (call) => {
      if (call.name === SEARCH_TOOL.name && typeof call.arguments.query === 'string') {
        queries.push(call.arguments.query);
      }
    },
  };
}
