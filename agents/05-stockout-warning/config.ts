// Stock-out warning configuration. Every threshold is config, never
// hardcoded in logic (portability rule) — a small clinic's numbers are just
// different config.

export const stockoutConfig = {
  // PLACEHOLDER business defaults — confirm with the operator per client.
  // Days-of-cover tiers; critical items alert earlier.
  thresholds: {
    redDays: 3,
    amberDays: 7,
    criticalRedDays: 5,
    criticalAmberDays: 10,
  },
  // TODO(LIVE): real procurement contacts go here (content/config, not code).
  procurement: {
    whatsapp: '+966500000004',
    email: 'procurement@raynix-mock.example',
  },
  tables: {
    alerts: 'Alerts',
  },
} as const;
