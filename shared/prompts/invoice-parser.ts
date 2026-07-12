// Core prompt for the Invoice-Matching Agent (P2), verbatim from docs/SPEC.md.
// Claude parses documents and summarizes exceptions; ALL matching math is
// deterministic code.

export function invoiceParserPrompt(docText: string): string {
  return `Extract structured line items from this invoice document.
Return JSON: {"supplier":"","po_ref":"","currency":"SAR",
"line_items":[{"sku":"","desc":"","qty":0,"unit_price":0,"line_total":0}],"total":0}.
Flag anything ambiguous in a "notes" field. Document: """${docText}"""`;
}

export function exceptionSummaryPrompt(details: string): string {
  return `You are helping an accounts-payable clerk. Summarize this invoice
discrepancy in 1-2 clear sentences (what is wrong, the amounts involved, and
what to check). Do not invent facts beyond the data given.
Discrepancy data: """${details}"""`;
}
