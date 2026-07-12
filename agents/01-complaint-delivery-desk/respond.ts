// Reply drafting (LLM, bilingual, KB-grounded) and channel dispatch. If the
// LLM is unavailable the desk still answers with a safe bilingual template.
import * as email from '../../shared/adapters/email';
import * as llm from '../../shared/adapters/llm';
import * as whatsapp from '../../shared/adapters/whatsapp';
import { warn } from '../../shared/lib/logger';
import { responderPrompt } from '../../shared/prompts/complaint-desk';
import type { InboundMessage, Language, SendResult } from '../../shared/types/index';
import { loadTemplates } from './config';

export async function draftReply(
  msg: InboundMessage,
  language: Language,
  kbSnippets: string[]
): Promise<string> {
  try {
    return await llm.complete({
      prompt: responderPrompt({
        language,
        kbSnippets: kbSnippets.length > 0 ? kbSnippets.join('\n---\n') : '(no matching articles)',
        message: msg.body,
      }),
      maxTokens: 600,
      mockKey: `respond:${msg.id}`,
    });
  } catch (err) {
    warn('desk:respond', `Responder failed for ${msg.id}, using safe template: ${String(err)}`);
    return loadTemplates().fallback_ack[language];
  }
}

/** Send a reply back on the channel the customer wrote in. */
export async function sendReply(msg: InboundMessage, text: string): Promise<SendResult> {
  if (msg.channel === 'whatsapp') {
    return whatsapp.sendMessage(msg.from, text);
  }
  return email.sendEmail({
    to: msg.from,
    subject: `Re: ${msg.subject ?? 'Your message'}`,
    body: text,
  });
}
