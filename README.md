# LoyaltyFlow — Loyalty, Referral & Repeat Revenue Studio

Design a loyalty and referral programme for a small business and see the honest
economics before launching it: what the rewards cost, what the extra visits
earn, and whether the programme pays for itself.

**Live demo:** https://salehin-shahed.github.io/loyaltyflow-rewards/

## What it does

- **Four demo businesses** — salon, café, cleaning service and fashion boutique,
  each with realistic starting numbers. Every input is editable.
- **Full programme economics** — members joined, extra visits and revenue,
  points earned vs redeemed (with breakage), referral customers, acquisition
  cost avoided, net annual profit and return on programme cost.
- **Transparent health score (0–100)** — profitability 40 + enrolment 20 +
  member lift 20 + referrals 20, with the formula shown on the page.
- **Conservative / expected / optimistic scenarios** plus a month-by-month
  12-month launch projection (hand-drawn canvas chart) that includes gradual
  enrolment and sign-up bonuses, with the break-even month called out.
- **Bronze / Silver / Gold tiers** — set the yearly-spend thresholds; the tier
  mix is estimated from the average member's spend and the faster points
  earning (1.25× / 1.5×) is priced into the economics. Includes a
  "visits to first reward" member-journey check.
- **Win-back & VIP messaging** — members are segmented by how overdue they are
  (At risk / Lapsed / VIP), with expected return value per segment and
  ready-to-copy WhatsApp, SMS and email messages.
- **Working member list** — search, tier/status filters, record a visit to
  earn points at the member's tier rate, redeem 1,000 points, add/delete
  members, points-liability total and CSV export.
- **Goal calculator** — extra annual profit wanted → members and enrolment
  rate needed, with a feasibility verdict.
- **Client-ready report** (copy), print/PDF stylesheet, and localStorage
  persistence with one-click demo reset.

## Tech

Pure HTML, CSS and JavaScript — no framework, no build step, no dependencies,
no network calls, no external images or fonts. All calculations run in the
browser; your numbers never leave it.

## How to run

Open `index.html` in any modern browser, or serve the folder:

```bash
python3 -m http.server 8000
# then visit http://localhost:8000
```

## Why I built it

Part of my daily GitHub project series, building real tools small businesses
would pay for. LoyaltyFlow doubles as a FlowCraft Agency portfolio demo and a
lead magnet for a monthly "repeat revenue" retainer: loyalty programme design,
win-back campaigns and referral systems for local businesses.

Built by [Salehin Shahed](https://github.com/salehin-shahed) — Freelance Webflow
Developer, Founder & CEO of [FlowCraft Agency](https://flowcraftagency.webflow.io/).
