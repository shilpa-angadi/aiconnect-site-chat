// Loads the sample site's pages from site/*.md and splits them into passages for the retriever. A
// page's id is its file name without .md; its title is the first level-one heading; its passages are
// the paragraphs (blocks separated by a blank line). Headings travel with the paragraph beneath them so
// a passage keeps its context.

import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import type { Passage } from './retriever.ts';

export interface Page {
  id: string;
  title: string;
  text: string;
}

const HERE = dirname(fileURLToPath(import.meta.url));
const SITE_DIR = join(HERE, '..', 'site');

export function loadPages(dir: string = SITE_DIR): Page[] {
  return readdirSync(dir)
    .filter((name) => name.endsWith('.md'))
    .sort()
    .map((name) => {
      const raw = readFileSync(join(dir, name), 'utf8').trim();
      const id = name.replace(/\.md$/, '');
      const titleMatch = raw.match(/^#\s+(.+)$/m);
      const title = titleMatch ? titleMatch[1]!.trim() : id;
      return { id, title, text: raw };
    });
}

export function toPassages(pages: Page[]): Passage[] {
  const passages: Passage[] = [];
  for (const page of pages) {
    const blocks = page.text
      .split(/\n\s*\n/)
      .map((block) => block.trim())
      .filter((block) => block.length > 0);
    let heading = '';
    for (const block of blocks) {
      if (/^#{1,6}\s/.test(block)) {
        heading = block.replace(/^#{1,6}\s+/, '').trim();
        continue;
      }
      const text = heading ? `${heading}\n${block}` : block;
      passages.push({ pageId: page.id, pageTitle: page.title, text });
    }
  }
  return passages;
}
