// Prompt for the Live Stock & Delivery Status Agent (P6). The LLM only
// phrases the answer; every fact comes from live system records resolved by
// deterministic code, and the prompt forbids inventing anything beyond them.

export function liveStatusResponderPrompt(args: {
  language: string;
  facts: string;
  message: string;
}): string {
  return `You are a professional, warm bilingual support agent for a medical-supply
distributor. Reply in the customer's language (${args.language}).
Answer the status question using ONLY the live system records below —
never invent stock levels, quantities, dates, delivery times, or policy.
If the records do not fully answer the question, say our team will confirm
the remaining details shortly.
Live system records:
${args.facts}
Customer message: """${args.message}"""`;
}
