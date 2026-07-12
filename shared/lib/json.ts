// Strict-JSON extraction from LLM replies (tolerates prose and code fences).
export function parseJsonBlock(text: string): unknown {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) {
    throw new Error(`no JSON object in LLM reply: ${text.slice(0, 120)}`);
  }
  return JSON.parse(text.slice(start, end + 1));
}
