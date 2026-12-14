# Review guide

A short map of the project for a code reviewer. No secrets are in this repository: real keys live in
Firebase/GitHub secret storage and in git-ignored files (`.env`, `functions/.env.local`, `functions/.secret.local`).
The Firebase web `apiKey` in `.github/workflows/deploy-web.yml` is the public client config every Firebase website ships.

## What it is
A babysitting marketplace for Orthodox Jewish neighborhoods (Brooklyn, Five Towns, Monsey area, Lakewood area, Staten Island, Linden).
- **Families** sign up (husband + wife names, address), upload both IDs, add a card, and book.
- **Fathers** sign up daughters aged 14+. Girls without smartphones get jobs by **SMS or phone call** through a gateway API
  (`docs/PHONE-TEXT-API.md`); others use the app.
- **Babysitters 18+** sign themselves up with a photo ID and are paid to their own bank.
- **Admin app** (separate): approvals, problems/refunds, bookings, people, texts, daily stats.
- First 2 bookings free, then $3/hour app fee (on top of or included in the pay).

## Stack
- Expo SDK 58 + expo-router + React 19 + TypeScript: one codebase for the website and the iOS/Android apps (`src/`).
  `app.config.js` builds a second store app variant (`APP_VARIANT=sitter`).
- Admin app: separate Expo project in `admin/`.
- Firebase: Auth (email/password), Firestore, Storage (ID photos), Cloud Functions v2 (`functions/src`, region us-east4), Hosting.
- Payments: Stripe card **hold** at booking, captured after the job (`functions/src/payments.ts`, `billing.ts`);
  payouts via Stripe Connect. A fake provider is used in tests.
- Hosting deploy: `.github/workflows/deploy-web.yml` (+ `scripts/deploy-firestore.mjs` for rules/indexes).

## Where things are
| Path | Contents |
|---|---|
| `src/app/` | Screens: home/sign-in, sign-up, `family/`, `parent/` (father), `sitter/` (18+) |
| `src/lib/` | Firebase init, session/auth state, push alerts, formatting, payments helpers |
| `src/ui/` | Design kit (`kit.tsx`), sign-in box, alerts box, theme |
| `admin/src/` | Admin screens and helpers |
| `functions/src/index.ts` | All Cloud Functions: booking, matching/dispatch, offers, check-in, finish/confirm, payments, webhooks, gateway, scheduled tick, reviews, push, stats |
| `functions/src/matching.ts`, `geo.ts` | Who gets a job offer (walking minutes, pay, days) |
| `functions/src/pricing.ts`, `billing.ts`, `payments.ts` | Prices, fees, hold/capture timing, Stripe wrapper |
| `functions/src/gateway.ts` | SMS/call message texts and reply parsing (1 take, 0 skip, 2 arrived, 3 finished) |
| `firestore.rules`, `storage.rules` | Security rules (see below) |
| `firestore.indexes.json` | Composite indexes |
| `tests/e2e.mjs` | End-to-end + "hacker" tests against the emulators (104 checks) |
| `functions/src/logic.test.ts` | Unit tests (pricing, matching, gateway parsing, billing) |

## Database (Firestore collections)
| Collection | Written by | Notes |
|---|---|---|
| `users/{uid}` | owner (create), server | `role`: family / parent / sitter; `pushTokens` |
| `families/{uid}` | owner, server | names, address, `status` incomplete → pending → verified (admin only), card info (server only) |
| `parents/{uid}` | owner, server | father, or an 18+ babysitter's own account; payout status (server only) |
| `sitters/{id}` | father (or herself if 18+), server | age, channel, walk minutes, min pay, days; `status` approved only by admin |
| `jobs/{id}` + `private/details` | server only | booking; address/phones in `private`, readable only by the family, the girl’s father/18+ sitter once she accepted, and the admin |
| `offers/{id}` | server only | one per matched girl |
| `notifications/{id}` | server only | in-app + push alerts; owner may only mark `read` |
| `outbox/{id}` | server only | SMS/calls waiting for the gateway |
| `admins/{uid}` | by hand in console | admin list |
| `stats`, `statsDays`, `statsEvents`, `rateLimits` | server only | admin numbers, flood protection |

Storage: `ids/{uid}/husband.jpg | wife.jpg | self.jpg`, upload by owner only before approval, images < 10 MB, **read by admin only**.

## Security model
- Clients may only create/update their own docs, with key allowlists and value checks; approvals, money and job state changes happen only in Cloud Functions.
- Server re-checks everything (prices, ages, ID photos present before approval, job ownership).
- Rate limits on callables and the gateway. Outbound gateway messages are HMAC-signed (`GATEWAY_SIGNING_SECRET`); inbound replies need a bearer key (`GATEWAY_INBOUND_KEY`).
- Website sends HSTS, CSP, X-Frame-Options DENY, nosniff, etc. (`firebase.json`).
- Known to-dos: admin MFA (needs a sign-in step in the admin app), App Check, Stripe Identity for ID checks.

## Run the tests
```bash
npm install && npm --prefix functions install && npm --prefix admin install
npm --prefix functions test        # unit tests
npm run test:e2e                   # emulators + end-to-end/security tests (needs Java for the emulators)
npx tsc --noEmit && npx expo lint  # app types + lint (same in admin/)
```

## Current state
- Live on the free Spark plan: website + rules only. Bookings, ID uploads, approvals and alerts need the Blaze plan (Functions + Storage).
- Stripe and the SMS/call company are not connected yet (test mode / fake provider in tests).
