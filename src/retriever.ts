// A small lexical retriever (BM25) over the site's pages. It is deliberately dependency-free and
// deterministic: no embedding model, no vector store, so the eval numbers reflect the chat and the
// model, not a second model's quality. Pages are split into passages at blank lines; a query returns
// the top passages, each tagged with the id of the page it came from so answers can cite it.

export interface Passage {
  pageId: string;
  pageTitle: string;
  text: string;
}

export interface Hit extends Passage {
  score: number;
}

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'of', 'to', 'in', 'on', 'for', 'is', 'are', 'was', 'were', 'be',
  'with', 'as', 'at', 'by', 'it', 'its', 'this', 'that', 'these', 'those', 'you', 'your', 'can', 'do',
  'does', 'how', 'what', 'when', 'where', 'which', 'i', 'we', 'they', 'from', 'my', 'me', 'if', 'then',
]);

// A conservative plural stem: drop a trailing "s" so plan/plans, cost/costs, device/devices and
// token/tokens match. It is not a full stemmer (it does not bridge price/pricing); the pages are
// written in the words a visitor would use, which lexical search depends on.
function stem(token: string): string {
  if (token.length > 3 && token.endsWith('s') && !token.endsWith('ss')) {
    return token.slice(0, -1);
  }
  return token;
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 1 && !STOP_WORDS.has(token))
    .map(stem);
}

const K1 = 1.5;
const B = 0.75;

export class Bm25Retriever {
  private readonly passages: Passage[];
  private readonly docTokens: string[][];
  private readonly docFreq = new Map<string, number>();
  private readonly avgLen: number;

  constructor(passages: Passage[]) {
    this.passages = passages;
    // Index the page title with each passage, so a passage ranks for words in its page's title even when
    // the passage body does not repeat them (the "Pricing and plans" title helps its price passage).
    this.docTokens = passages.map((passage) => tokenize(`${passage.pageTitle} ${passage.text}`));
    for (const tokens of this.docTokens) {
      for (const term of new Set(tokens)) {
        this.docFreq.set(term, (this.docFreq.get(term) ?? 0) + 1);
      }
    }
    const totalLen = this.docTokens.reduce((sum, tokens) => sum + tokens.length, 0);
    this.avgLen = this.docTokens.length ? totalLen / this.docTokens.length : 0;
  }

  private idf(term: string): number {
    const df = this.docFreq.get(term) ?? 0;
    const n = this.docTokens.length;
    return Math.log(1 + (n - df + 0.5) / (df + 0.5));
  }

  retrieve(query: string, k = 4): Hit[] {
    const queryTerms = tokenize(query);
    const scored: Hit[] = this.passages.map((passage, index) => {
      const tokens = this.docTokens[index] ?? [];
      const length = tokens.length;
      const counts = new Map<string, number>();
      for (const token of tokens) {
        counts.set(token, (counts.get(token) ?? 0) + 1);
      }
      let score = 0;
      for (const term of queryTerms) {
        const freq = counts.get(term) ?? 0;
        if (freq === 0) {
          continue;
        }
        const denominator = freq + K1 * (1 - B + (B * length) / (this.avgLen || 1));
        score += this.idf(term) * ((freq * (K1 + 1)) / denominator);
      }
      return { ...passage, score };
    });
    return scored
      .filter((hit) => hit.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, k);
  }
}
