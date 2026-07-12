// Recall-notice dispatch: bilingual, template-driven (content is data), sent
// redundantly to every listed contact of an affected outlet. Deterministic —
// the notice wording comes from templates + the recall notice itself; nothing
// is drafted by an LLM for a regulatory message.
import * as email from '../../shared/adapters/email';
import * as whatsapp from '../../shared/adapters/whatsapp';
import { withFallback } from '../../shared/lib/retry';
import type { Language, RecallNotice } from '../../shared/types/index';
import { loadAgentFixture } from './config';
import type { OutletRecord } from './types';

interface Templates {
  severity_label: Record<RecallNotice['severity'], Record<Language, string>>;
  notice: Record<Language, string>;
  email_subject: Record<Language, string>;
}

const fmtDeadline = (iso: string): string => `${iso.slice(0, 16).replace('T', ' ')} UTC`;

export function renderNotice(recall: RecallNotice, language: Language): string {
  const t = loadAgentFixture<Templates>('templates.json');
  return fill(t.notice[language], recall, t.severity_label[recall.severity][language], language);
}

/**
 * Send the recall notice to every contact of the outlet (redundancy — a
 * regulatory deadline must not hinge on one channel). Returns the channels
 * that actually accepted the message; empty means total dispatch failure.
 */
export async function dispatchToOutlet(recall: RecallNotice, outlet: OutletRecord): Promise<string[]> {
  const t = loadAgentFixture<Templates>('templates.json');
  const delivered: string[] = [];

  for (const contact of outlet.contacts) {
    const body = renderNotice(recall, contact.language);
    const ok = await withFallback(
      `recall.dispatch.${recall.id}.${outlet.id}.${contact.channel}`,
      async () => {
        if (contact.channel === 'whatsapp') {
          await whatsapp.sendMessage(contact.address, body);
        } else {
          await email.sendEmail({
            to: contact.address,
            subject: fill(t.email_subject[contact.language], recall, t.severity_label[recall.severity][contact.language], contact.language),
            body,
          });
        }
        return true;
      },
      false
    );
    if (ok) delivered.push(`${contact.channel}:${contact.address}`);
  }
  return delivered;
}

function fill(template: string, recall: RecallNotice, severityLabel: string, language: Language): string {
  return template
    .replace(/\{recall_id\}/g, recall.id)
    .replace(/\{product\}/g, recall.product)
    .replace(/\{batch\}/g, recall.batch)
    .replace(/\{severity\}/g, severityLabel)
    .replace(/\{instructions\}/g, recall.instructions[language])
    .replace(/\{deadline\}/g, fmtDeadline(recall.deadline));
}
