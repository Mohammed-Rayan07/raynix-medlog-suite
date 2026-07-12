// Distribution over the comms adapters. Per-recipient failures degrade
// gracefully — one bad channel never blocks the other recipients.
import * as email from '../../shared/adapters/email';
import * as whatsapp from '../../shared/adapters/whatsapp';
import { withFallback } from '../../shared/lib/retry';
import type { ComposedSection, ReportTemplate } from './types';

export async function distributeReport(
  template: ReportTemplate,
  runDate: string,
  outputPath: string,
  sections: ComposedSection[]
): Promise<number> {
  // Short digest: the first narrative line per section.
  const digest = sections.map((s) => `• ${s.section.title}: ${s.narrative}`).join('\n');
  const subject = `${template.name} — ${runDate}`;
  const body = `${subject}\n\n${digest}\n\nFull report: ${outputPath}`;

  let delivered = 0;
  for (const recipient of template.recipients) {
    const ok = await withFallback(
      `reports.deliver.${recipient.address}`,
      async () => {
        if (recipient.channel === 'whatsapp') await whatsapp.sendMessage(recipient.address, body);
        else await email.sendEmail({ to: recipient.address, subject, body });
        return true;
      },
      false
    );
    if (ok) delivered++;
  }
  return delivered;
}
