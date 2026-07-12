// Core prompts for the Driver Check-in & Delay Agent (P4). Claude parses
// informal driver replies and drafts outlet notices; ETA math, delay
// detection, and routing are deterministic code.

export function driverReplyParserPrompt(tripId: string, replyText: string): string {
  return `You are parsing a delivery driver's WhatsApp reply about trip ${tripId}
for a medical-logistics dispatch board. Replies may be Arabic or English and
informal. Classify the trip status and estimate any stated delay.
Return strict JSON: {"status":"en_route|delayed|delivered","delay_min":0,"note":"..."}.
delay_min is the delay in minutes (0 if none stated). If the reply is too
ambiguous to classify, return {"status":"unknown","delay_min":0,"note":"why"}.
Reply: """${replyText}"""`;
}

export function outletNoticePrompt(args: {
  outlet: string;
  language: string;
  tripId: string;
  delayInfo: string;
}): string {
  return `You are a professional, warm bilingual dispatcher for a medical-supply
distributor. Draft a short delivery-delay notice (2-3 sentences) to the outlet
"${args.outlet}" in language "${args.language}" about trip ${args.tripId}.
Use ONLY the facts provided — never invent a new delivery time or reason.
Apologize briefly and state we will confirm the updated arrival.
Facts: """${args.delayInfo}"""`;
}
