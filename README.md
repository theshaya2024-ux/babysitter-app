# Babysitkinder.com

Families book a trusted babysitter for the night. Girls get the job by **text, phone call or the app**,
walking distance from home, and the pay goes to their father's bank account.

- **Families**: sign up, upload husband's and wife's ID, book (date, time, hours, kids, pay).
- **Fathers**: sign up daughters, choose how far they walk, minimum pay, days, text/call/app.
- **Admin app** (separate): jobs that came up, taken, money in and fees by day and neighborhood; approve families (ID check) and girls; bookings, people, every text/call.
- **First 2 bookings free**, then $3/hour, either on top or included in the pay.

| Folder | What's inside |
|---|---|
| `src/app` | Public app screens: families and fathers (website + phone app) |
| `admin/` | Separate admin app for the owner: numbers, approvals, bookings, people, texts |
| `functions/src` | Server: pricing, matching, booking, texts & calls |
| `firestore.rules`, `storage.rules` | Who may see what (IDs are admin-only) |
| `docs/SETUP.md` | How to set it up and publish |
| `docs/PHONE-TEXT-API.md` | The connection for the phone-call / text company |

```bash
npm install && npm --prefix functions install
cp .env.example .env     # fill in Firebase values
npx expo start
```
