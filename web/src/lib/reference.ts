// Reference data shared by the seed, the validator and the UI.
// Distributions mirror last-mile-insights/scripts/01_generate_data.py so the live
// queue behaves like the 2025 history.

export const CITIES = {
  Chennai: { region: "South", tier: 1, share: 0.15, pin: "600" },
  Bengaluru: { region: "South", tier: 1, share: 0.16, pin: "560" },
  Hyderabad: { region: "South", tier: 1, share: 0.11, pin: "500" },
  Kochi: { region: "South", tier: 2, share: 0.04, pin: "682" },
  Mumbai: { region: "West", tier: 1, share: 0.14, pin: "400" },
  Pune: { region: "West", tier: 2, share: 0.07, pin: "411" },
  Ahmedabad: { region: "West", tier: 2, share: 0.05, pin: "380" },
  Delhi: { region: "North", tier: 1, share: 0.13, pin: "110" },
  Jaipur: { region: "North", tier: 2, share: 0.05, pin: "302" },
  Kolkata: { region: "East", tier: 1, share: 0.07, pin: "700" },
  Bhubaneswar: { region: "East", tier: 2, share: 0.03, pin: "751" },
} as const
export type City = keyof typeof CITIES

// Spellings seen in real order exports, mapped to the standard name.
export const CITY_ALIASES: Record<string, City> = {
  bangalore: "Bengaluru", bengaluru: "Bengaluru", blr: "Bengaluru",
  bombay: "Mumbai", mumbai: "Mumbai",
  calcutta: "Kolkata", kolkata: "Kolkata",
  madras: "Chennai", chennai: "Chennai",
  "new delhi": "Delhi", delhi: "Delhi",
  hyderabad: "Hyderabad", kochi: "Kochi", cochin: "Kochi", pune: "Pune",
  ahmedabad: "Ahmedabad", jaipur: "Jaipur", bhubaneswar: "Bhubaneswar",
}

export const CATEGORIES = {
  Electronics: { lo: 899, hi: 24999, share: 0.2 },
  Fashion: { lo: 299, hi: 2999, share: 0.24 },
  "Home & Kitchen": { lo: 249, hi: 5999, share: 0.18 },
  Beauty: { lo: 149, hi: 1999, share: 0.13 },
  Books: { lo: 149, hi: 899, share: 0.1 },
  Grocery: { lo: 99, hi: 1499, share: 0.15 },
} as const
export type Category = keyof typeof CATEGORIES

export const COURIERS = {
  BlueDart: { transit: 2.0, share: 0.22, awb: "BD" },
  Delhivery: { transit: 2.6, share: 0.3, awb: "DL" },
  "Ecom Express": { transit: 3.0, share: 0.18, awb: "EE" },
  XpressBees: { transit: 2.8, share: 0.18, awb: "XB" },
  "India Post": { transit: 4.6, share: 0.12, awb: "IP" },
} as const
export type Courier = keyof typeof COURIERS

export const PAYMENTS = { UPI: 0.42, Card: 0.2, COD: 0.24, "Net Banking": 0.06, Wallet: 0.08 } as const
export type Payment = keyof typeof PAYMENTS

export const PAYMENT_ALIASES: Record<string, Payment> = {
  upi: "UPI", "google pay": "UPI", gpay: "UPI", phonepe: "UPI",
  card: "Card", "credit card": "Card", "debit card": "Card",
  cod: "COD", "c.o.d": "COD", "c.o.d.": "COD", "cash on delivery": "COD", cash: "COD",
  "net banking": "Net Banking", netbanking: "Net Banking",
  wallet: "Wallet", paytm: "Wallet",
}

export const FIRST_NAMES = [
  "Aditi", "Priya", "Keerthana", "Ananya", "Radhika", "Divya", "Anjali", "Sneha", "Vidya", "Meera",
  "Roshni", "Kavya", "Sangeetha", "Lakshmi", "Aishwarya", "Pooja", "Harini", "Nithya", "Ayesha", "Fatima",
  "Sujatha", "Deepa", "Madhuri", "Revathi", "Aparna", "Swathi", "Nandini", "Ishita", "Gayathri", "Shalini",
]
export const LAST_NAMES = [
  "Sharma", "Iyer", "Reddy", "Nair", "Patel", "Gupta", "Menon", "Rao", "Khan", "Das",
  "Pillai", "Mehta", "Krishnan", "Joshi", "Banerjee", "Singh", "Subramanian", "Verma", "Kulkarni", "Chatterjee",
]

/** SLA in days from order date: 5 for tier-1 cities, 7 for tier-2 (same rule as the 2025 analysis). */
export const slaDays = (city: City) => (CITIES[city].tier === 1 ? 5 : 7)

/** Business thresholds, in one place so the SOP, the tests and the code agree. */
export const RULES = {
  invoiceCheckCodAbove: 3000, // COD orders above this need a seller invoice check
  approvalAbove: 10000, // tickets worth this much or more need a checker (maker-checker); the check is >=
  codLimit: 50000, // COD not allowed above this
  maxQty: 20,
  staleDays: 30,
  tatHours: { P1: 4, P2: 24, P3: 48 } as Record<string, number>,
}

export const AGENTS = ["Mahima R", "Priya K", "Priya S"] as const
export const CHECKER = "Divya N (Team Lead)"
export const SELLER = { name: "Kaveri Retail Pvt. Ltd.", gstin: "33AAKCK4821M1Z5", city: "Chennai" }
