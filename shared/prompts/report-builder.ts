// Core prompt for the Report-Builder Agent (P3). Claude only composes
// narrative against pre-computed facts — every number in the tables is
// aggregated by deterministic code.

export function reportSectionPrompt(args: {
  reportName: string;
  sectionTitle: string;
  factsJson: string;
}): string {
  return `You are drafting the "${args.sectionTitle}" section of the operational
report "${args.reportName}" for a medical-logistics operation in Saudi Arabia
(currency SAR). Write a concise 2-4 sentence narrative for an operations
manager using ONLY the facts provided — never invent numbers, trends, or
policy. Plain professional English, no headings.
Facts: """${args.factsJson}"""`;
}
