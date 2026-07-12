// Knowledge base: loading + deterministic retrieval. Matching is plain token
// scoring — the LLM is only used to draft the reply from the matched facts.
import { MODE } from '../../shared/config/env';
import * as store from '../../shared/adapters/store';
import type { Language } from '../../shared/types/index';
import { deskConfig, loadAgentFixture } from './config';
import type { KbArticle } from './types';

/** Load KB articles. Content is data-driven: fixtures in mock, store in live. */
export async function loadKb(): Promise<KbArticle[]> {
  if (MODE === 'mock') {
    return loadAgentFixture<KbArticle[]>('kb_articles.json');
  }
  // TODO(LIVE): real KB content (policies, hours, order process) lives in the
  // KB_Articles table of the Airtable base (AIRTABLE_API_KEY, AIRTABLE_BASE_ID)
  // — fill it during client onboarding; a new client is a content swap.
  const records = await store.listRecords(deskConfig.tables.kbArticles);
  return records.map((r) => ({ id: r.id, ...(r.fields as Omit<KbArticle, 'id'>) }));
}

/**
 * Find the best-matching KB articles for a message and format them as snippets
 * for the responder prompt, in the customer's language.
 */
export function findKbSnippets(
  kb: KbArticle[],
  message: string,
  language: Language,
  max = deskConfig.maxKbSnippets
): string[] {
  const messageTokens = tokenize(message);
  const scored = kb
    .map((article) => ({ article, score: scoreArticle(article, messageTokens) }))
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, max);
  return scored.map(({ article }) => {
    const answer = language === 'ar' ? article.answer_ar : article.answer_en;
    return `Q: ${article.question}\nA: ${answer}`;
  });
}

function scoreArticle(article: KbArticle, messageTokens: string[]): number {
  const tagTokens = article.tags.map(normalizeToken);
  const questionTokens = tokenize(article.question);
  let score = 0;
  for (const token of messageTokens) {
    if (tagTokens.some((t) => tokensMatch(t, token))) score += 3;
    if (questionTokens.some((t) => tokensMatch(t, token))) score += 1;
  }
  return score;
}

function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).map(normalizeToken).filter((t) => t.length >= 2);
}

/** Light Arabic normalization: strip diacritics/tatweel, unify alef/yaa, drop "ال". */
function normalizeToken(token: string): string {
  let t = token
    .toLowerCase()
    .replace(/[ً-ْـ]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي');
  if (t.startsWith('ال') && t.length > 4) t = t.slice(2);
  return t;
}

/** Exact match, or shared stem for tokens of 3+ chars (handles AR/EN affixes). */
function tokensMatch(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length >= 3 && b.length >= 3) return a.startsWith(b) || b.startsWith(a);
  return false;
}
