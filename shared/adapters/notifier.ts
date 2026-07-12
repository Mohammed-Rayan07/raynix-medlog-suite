// Escalation notifier — routes critical cases to a human manager over
// WhatsApp and email. Channel failures degrade gracefully: one failed channel
// never blocks the other, and everything is KPI-logged.
import { MODE, optionalEnv } from '../config/env';
import { logKpiEvent, warn } from '../lib/logger';
import { withFallback } from '../lib/retry';
import * as email from './email';
import * as whatsapp from './whatsapp';
import type { EscalationNotice, NotifyResult } from '../types/index';

// TODO(LIVE): needs MANAGER_WHATSAPP + MANAGER_EMAIL in .env (mock mode uses
// synthetic manager targets). Slack is a possible extra channel later — add it
// here so every agent gets it for free.
export async function notifyManager(notice: EscalationNotice): Promise<NotifyResult[]> {
  const managerWhatsApp = optionalEnv('MANAGER_WHATSAPP', MODE === 'mock' ? '+966500000001' : '');
  const managerEmail = optionalEnv('MANAGER_EMAIL', MODE === 'mock' ? 'manager@raynix-mock.example' : '');
  const text = formatNotice(notice);
  const results: NotifyResult[] = [];

  if (managerWhatsApp) {
    const result = await withFallback<NotifyResult>(
      'notifier.whatsapp',
      async () => {
        const sent = await whatsapp.sendMessage(managerWhatsApp, text);
        return { channel: 'whatsapp', ok: true, detail: sent.id };
      },
      { channel: 'whatsapp', ok: false, detail: 'send failed after retries' }
    );
    results.push(result);
  }

  if (managerEmail) {
    const result = await withFallback<NotifyResult>(
      'notifier.email',
      async () => {
        const sent = await email.sendEmail({
          to: managerEmail,
          subject: `[ESCALATION] ${notice.reason}`,
          body: text,
        });
        return { channel: 'email', ok: true, detail: sent.id };
      },
      { channel: 'email', ok: false, detail: 'send failed after retries' }
    );
    results.push(result);
  }

  if (results.length === 0) {
    warn('notifier', 'No manager escalation targets configured (MANAGER_WHATSAPP / MANAGER_EMAIL) — escalation logged to console only.');
    console.log(text);
    results.push({ channel: 'console', ok: true, detail: 'no targets configured' });
  }

  logKpiEvent('escalation_notified', {
    ...(notice.ticket_id !== undefined ? { ticket_id: notice.ticket_id } : {}),
    meta: {
      reason: notice.reason,
      severity: notice.severity ?? 'critical',
      channels: results.map((r) => `${r.channel}:${r.ok ? 'ok' : 'failed'}`),
    },
  });
  return results;
}

function formatNotice(notice: EscalationNotice): string {
  const lines = [
    `🚨 Escalation${notice.severity ? ` (${notice.severity})` : ''}`,
    `Reason: ${notice.reason}`,
    notice.ticket_id ? `Ticket: ${notice.ticket_id}` : '',
    `Summary: ${notice.summary}`,
  ];
  return lines.filter(Boolean).join('\n');
}
