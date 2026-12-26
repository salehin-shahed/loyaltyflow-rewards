// LoyaltyFlow demo data — four fictional businesses. Every number is editable
// in the app; these presets are realistic starting points, not promises.
window.LOYALTY_DATA = {
  presets: [
    {
      id: "salon",
      name: "Glow Studio Salon",
      city: "Austin, TX",
      niche: "Hair & beauty salon",
      inputs: {
        baseCustomers: 1800, ticket: 65, margin: 55, visitsPerYear: 6,
        enrolRate: 45, repeatLift: 14, ticketLift: 6,
        pointsPerDollar: 5, pointValueCents: 1, redemptionRate: 72,
        referralRate: 6, referralReward: 20, cac: 55,
        monthlyCost: 149, signupBonus: 5, silverAt: 300, goldAt: 700
      }
    },
    {
      id: "cafe",
      name: "Daily Grind Café",
      city: "Denver, CO",
      niche: "Coffee shop & bakery",
      inputs: {
        baseCustomers: 4200, ticket: 14, margin: 68, visitsPerYear: 36,
        enrolRate: 35, repeatLift: 10, ticketLift: 4,
        pointsPerDollar: 10, pointValueCents: 0.5, redemptionRate: 78,
        referralRate: 4, referralReward: 8, cac: 18,
        monthlyCost: 99, signupBonus: 3, silverAt: 350, goldAt: 800
      }
    },
    {
      id: "cleaning",
      name: "FreshNest Cleaning",
      city: "Charlotte, NC",
      niche: "Home cleaning service",
      inputs: {
        baseCustomers: 950, ticket: 165, margin: 42, visitsPerYear: 10,
        enrolRate: 50, repeatLift: 8, ticketLift: 4,
        pointsPerDollar: 3, pointValueCents: 0.8, redemptionRate: 65,
        referralRate: 9, referralReward: 40, cac: 120,
        monthlyCost: 199, signupBonus: 15, silverAt: 1200, goldAt: 2400
      }
    },
    {
      id: "boutique",
      name: "Urban Thread Boutique",
      city: "Nashville, TN",
      niche: "Fashion boutique",
      inputs: {
        baseCustomers: 2600, ticket: 88, margin: 48, visitsPerYear: 4.5,
        enrolRate: 40, repeatLift: 18, ticketLift: 10,
        pointsPerDollar: 4, pointValueCents: 1.2, redemptionRate: 68,
        referralRate: 7, referralReward: 25, cac: 42,
        monthlyCost: 179, signupBonus: 8, silverAt: 350, goldAt: 800
      }
    }
  ],

  // Seeded member names (fictional). Spend/points/visits are generated from the
  // active preset so the member table always matches the business on screen.
  memberNames: [
    "Amelia Hart", "Noah Bennett", "Sofia Reyes", "Liam Carter", "Maya Patel",
    "Ethan Brooks", "Isabella Ford", "Lucas Meyer", "Ava Thompson", "Mason Clark",
    "Mia Donovan", "James Whitaker", "Harper Lane", "Benjamin Cole", "Ella Fitzgerald",
    "Henry Walsh", "Grace Nolan", "Daniel Ortiz", "Chloe Brennan", "Samuel Adeyemi",
    "Lily Zhang", "Owen Murphy", "Ruby Sinclair", "Caleb Foster"
  ],

  tiers: [
    { id: "bronze", name: "Bronze", multiplier: 1, perk: "Points on every visit + birthday treat" },
    { id: "silver", name: "Silver", multiplier: 1.25, perk: "1.25× points, early booking, members-only offers" },
    { id: "gold", name: "Gold", multiplier: 1.5, perk: "1.5× points, priority slots, free add-on each quarter" }
  ],

  segments: [
    {
      id: "atrisk", name: "At risk", successRate: 0.18,
      blurb: "Members who are overdue for their usual visit. A friendly nudge now is far cheaper than winning them back later."
    },
    {
      id: "lapsed", name: "Lapsed", successRate: 0.08,
      blurb: "Members who have not visited in a long time. A stronger offer is justified — most will not return on their own."
    },
    {
      id: "vip", name: "VIP / Gold", successRate: 0.35,
      blurb: "Your best members. Thank them, give them first access, and make referring a friend effortless."
    }
  ]
};
