// Email adapter — mock + live connection point. All email traffic in the suite
// goes through this file; no agent talks IMAP/SMTP directly.
import { MODE } from '../config/env';
import { loadFixture } from '../lib/fixtures';
import { info } from '../lib/logger';
import type { InboundMessage, SendResult } from '../types/index';

export interface OutboundEmail {
  to: string;
  subject: string;
  body: string;
}

/** Send an email. */
export async function sendEmail(mail: OutboundEmail): Promise<SendResult> {
  if (MODE === 'mock') {
    info('mock:email', `-> ${mail.to} | ${mail.subject}: ${mail.body}`);
    return { id: `mock-em-${Date.now()}`, status: 'sent', channel: 'email', to: mail.to };
  }
  // TODO(LIVE): SMTP send — needs EMAIL_SMTP_HOST, EMAIL_USER, EMAIL_PASS in
  // .env. Recommended: `npm i nodemailer` and create the transport here,
  // wrapped in withRetry from shared/lib/retry.
  throw new Error(
    'Live email send is a connection point: install nodemailer and fill EMAIL_SMTP_HOST, EMAIL_USER, EMAIL_PASS in .env (see TODO(LIVE) in shared/adapters/email.ts).'
  );
}

/** Receive pending inbound emails. */
export async function receiveEmails(): Promise<InboundMessage[]> {
  if (MODE === 'mock') {
    return loadFixture<InboundMessage[]>('email_inbound.json');
  }
  // TODO(LIVE): IMAP poll — needs EMAIL_IMAP_HOST, EMAIL_USER, EMAIL_PASS in
  // .env. Recommended: `npm i imapflow`, fetch unseen messages, and map them
  // to InboundMessage.
  throw new Error(
    'Live email receive is a connection point: install imapflow and fill EMAIL_IMAP_HOST, EMAIL_USER, EMAIL_PASS in .env (see TODO(LIVE) in shared/adapters/email.ts).'
  );
}
