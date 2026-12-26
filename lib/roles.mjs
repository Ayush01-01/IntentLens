export const profiles = {
  sales: { name: "Sales", focus: "Pricing & plans", terms: "pricing plans per user billing" },
  security: { name: "Security", focus: "Incidents & compliance", terms: "security incident disclosures trust compliance" },
  engineering: { name: "Engineering", focus: "API & developer docs", terms: "API rate limits developer documentation" },
  standard: { name: "Standard", focus: "Original query", terms: "" },
};

export const roles = ["sales", "security", "engineering"];

export function queryFor(q, role) {
  return [q, profiles[role].terms].filter(Boolean).join(" ");
}
