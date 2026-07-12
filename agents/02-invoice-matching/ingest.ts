// Invoice intake. Mock reads synthetic invoice documents (pre-extracted text,
// as OCR/pdf-to-text would produce) from fixtures/invoices/.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { MODE } from '../../shared/config/env';
import { INVOICE_DOCS_DIR } from './config';
import type { InvoiceDoc } from './types';

export async function ingestInvoiceDocs(): Promise<InvoiceDoc[]> {
  if (MODE === 'mock') {
    return fs
      .readdirSync(INVOICE_DOCS_DIR)
      .filter((f) => f.endsWith('.txt'))
      .sort()
      .map((file) => ({
        id: path.basename(file, '.txt'),
        text: fs.readFileSync(path.join(INVOICE_DOCS_DIR, file), 'utf8'),
        doc_url: `fixtures/invoices/${file}`,
      }));
  }
  // TODO(LIVE): invoice intake is a connection point — wire ONE of:
  //  - a scheduled folder drop from the ERP (read files from a shared path),
  //  - an email-attachment poll via the email adapter (EMAIL_IMAP_HOST, EMAIL_USER, EMAIL_PASS),
  //  - or the ERP export API (ERP_BASE_URL, ERP_API_KEY).
  // Scanned PDFs additionally need OCR or Claude vision (CLAUDE_API_KEY) to
  // produce the text handed to the parser.
  throw new Error(
    'Live invoice ingestion is a connection point — see TODO(LIVE) in agents/02-invoice-matching/ingest.ts for the wiring options.'
  );
}
