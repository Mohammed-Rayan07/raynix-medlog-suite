// Arabic/English detection — deterministic script-based detection, no LLM call.
import type { Language } from '../types/index';

// Arabic, Arabic Supplement, Arabic Extended-A, and presentation forms.
const ARABIC_CHARS = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/g;
const LATIN_CHARS = /[A-Za-z]/g;

/**
 * Detect the dominant script of a message. Mixed messages resolve to whichever
 * script has more characters; ties and no-letter messages default to English.
 */
export function detectLanguage(text: string): Language {
  const arabic = (text.match(ARABIC_CHARS) ?? []).length;
  const latin = (text.match(LATIN_CHARS) ?? []).length;
  return arabic > latin ? 'ar' : 'en';
}
