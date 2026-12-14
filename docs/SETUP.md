# Setting up Babysitter.com

The app is one codebase for the **website** (babysitter.com) and the **Android / iPhone apps**.
The server side runs on **Firebase** (Google).

## 1. Create the Firebase project (one time)

1. Go to https://console.firebase.google.com → **Add project** → name it `babysitter`.
2. Upgrade to the **Blaze** plan (pay-as-you-go; needed for the server functions. Small usage is almost free).
3. **Build → Authentication → Get started → Email/Password → Enable.**
4. **Build → Firestore Database → Create database** → location `us-east4` → production mode.
5. **Build → Storage → Get started.**
6. **Project settings → Your apps → Web (</>)** → register → copy the values into a new file `.env`
   (copy `.env.example` and fill it in).

## 2a. Easiest: GitHub puts the websites online for you

The project `babysitter-com` is already filled in (`.firebaserc`, and the connection values in `.github/workflows/deploy-web.yml`).

1. Firebase console → ⚙️ **Project settings → Service accounts → Generate new private key**. A file downloads.
2. GitHub → this repository → **Settings → Secrets and variables → Actions → New repository secret**.
   Name: `FIREBASE_SERVICE_ACCOUNT`. Value: open the downloaded file in Notepad, copy everything, paste. Save.
   Then delete the downloaded file from your computer.
3. GitHub → **Actions → Deploy websites → Run workflow**. After every change pushed to `main` it runs by itself.

Free (Spark) plan: this puts both websites and the database rules online. When you move to Blaze,
change `DEPLOY_ONLY` in the workflow to `hosting,firestore:rules,firestore:indexes,storage,functions` and add the secrets below.

## 2. Install and deploy (on a computer with Node 22)

```bash
npm install
npm --prefix functions install
npm install -g firebase-tools
firebase login
firebase use --add            # pick the project
```

Secrets (each command asks you to type the value):

```bash
firebase functions:secrets:set GATEWAY_SIGNING_SECRET   # long random text, also given to the phone company
firebase functions:secrets:set GATEWAY_INBOUND_KEY      # another long random text, given to the phone company
firebase functions:secrets:set GOOGLE_MAPS_API_KEY      # Geocoding API key, or "none" to use neighborhood centers
firebase functions:secrets:set STRIPE_SECRET_KEY        # from Stripe: Developers > API keys (sk_test_... first, sk_live_... later)
firebase functions:secrets:set STRIPE_WEBHOOK_SECRET    # whsec_... from the webhook you add below
```

Put the phone company's URL in `functions/.env` (leave it empty until you have one; messages then wait in the admin screen):

```
GATEWAY_OUTBOUND_URL=https://their-system.example.com/babysitter
```

Connect the two websites (one time). In Firebase console → Hosting, add a second site called
something like `babysitter-admin`, then:

```bash
firebase target:apply hosting public <your-main-site-id>
firebase target:apply hosting admin babysitter-admin
```

Build both websites and deploy everything:

```bash
npx expo export -p web
npm --prefix admin install
cp .env admin/.env
(cd admin && npx expo export -p web)
firebase deploy
```

## Two apps, one database

| App | Folder | Who uses it | Web address |
|---|---|---|---|
| Public app | `/` (src) | families and fathers | babysitter.com |
| Admin app | `admin/` | you and your staff only | admin.babysitter.com |

Both talk to the same Firebase project. The admin app only lets in people listed in `admins`.
Its numbers come from small running-total documents (`stats/all`, `statsDays/<date>`) that the
server updates on every booking, so the dashboard stays fast even with many thousands of jobs.

## Safety settings to switch on in the Firebase console

Do these once, before real families sign up. Each one is a switch in the Firebase website (console.firebase.google.com → your project).

1. **Authentication → Settings → Password policy**: require at least 8 characters, and set it to *Require enforcement*. (The app already asks for 8; this makes the server refuse shorter ones too.)
2. **Authentication → Settings → User actions**: turn on *Email enumeration protection* (hackers can't test which emails have accounts).
3. **Admin password**: use a long password that you use nowhere else (for example 4 random words). The admin can see ID photos, so this account must be the hardest to break into. *Not yet:* a code from your phone at admin sign-in (two-step sign-in). The admin app needs a small addition first; don't switch on multi-factor in the console before that, or the admin can't sign in.
4. **Firestore → Time-to-live**: add two policies, both on the field `expireAt`:
   - collection `statsEvents` (old bookkeeping),
   - collection `rateLimits` (the flood-protection counters).
5. **Firestore → Disaster recovery**: turn on daily backups and point-in-time recovery.
6. **Storage**: nothing to switch on. ID photos are encrypted on Google's disks automatically, and only the admin can open them (see `storage.rules`).
7. **App Check** (before launch, with the store apps): blocks fake copies of the app from using your database.

Already built in, nothing to do:
- Everything is sent encrypted (HTTPS). The website forces HTTPS and sends strict security headers (see `firebase.json`).
- All data is encrypted on Google's servers.
- Database rules (`firestore.rules`) let each person read and change only their own things. Approving people, charging cards and paying out are done only by the server.
- Too many tries (bookings, texts, sign-ins) from one person are slowed down or blocked.

## Payments (Stripe)

How the money moves:
1. A family saves a card once, on Stripe's own page (we never see the number).
2. When they book, the total is **held** on the card (not charged). For bookings more than 6 days ahead, the hold is placed 6 days before.
3. The girl texts **3** (or her father taps "She finished") and the family taps **Job done**. Then the card is charged.
   If nobody presses anything, it is charged 12 hours after the end time. If anyone pressed **Report a problem**, nothing is charged until you decide in the admin app (To check → Problems).
4. The girl's pay is sent to her father's bank (Stripe Express account). Your app fee stays in your Stripe balance.
5. Cancelled, or nobody was free: the hold is released, nothing is charged.

Set-up in the Stripe dashboard:
- Turn on **Connect** (Settings → Connect), type "Express", platform in the US.
- Developers → Webhooks → Add endpoint:
  `https://us-east4-<project-id>.cloudfunctions.net/stripeWebhook`
  Events: `checkout.session.completed` and `account.updated`. Copy its signing secret into `STRIPE_WEBHOOK_SECRET`.
- If the website is not at https://babysitter.com, set `APP_URL` in `functions/.env` (e.g. `APP_URL=https://your-project.web.app`).
- Test with test keys first: card 4242 4242 4242 4242, any future date, any CVC.

On the emulator, `STRIPE_SECRET_KEY=fake` (in `functions/.secret.local`) pretends every step works, and a card saved with `testCard: "declined"` is refused.

## Phone alerts and the babysitters' app

- Alerts (new job nearby, she arrived, she finished, pay sent) show inside the app and website, and pop up on phones that installed the app.
  Phone pop-ups need the store app built with EAS (`npx eas-cli init` once, then `npx eas-cli build`). Nothing else to set up: they go through Expo's free push service.
- Babysitters 18+ sign themselves up with a photo ID. Approve them in the admin app (To check → Girls); the server refuses approval without an ID photo.
- Two store apps from the same code:
  - `npx eas-cli build` → "Babysitter.com" (families and fathers)
  - `APP_VARIANT=sitter npx eas-cli build` → "Babysitter.com Sitters" (babysitters 18+)

## 3. Make yourself admin

1. Sign up on the website with your own email.
2. Firebase console → **Authentication** → copy your **User UID**.
3. **Firestore** → **Start collection** `admins` → Document ID = your UID → add a field `name` = your name.
4. Reload the site: you now land on the **Admin** screen (approve families and girls, see texts & calls).

## 4. Connect babysitter.com

Firebase console → **Hosting → Add custom domain** → `babysitter.com` → add the DNS records it shows
at your domain company.

## 5. Phone apps (Play Store / App Store)

Two apps go to the stores: the public app (from this folder) and, if you want it on your phone, the admin app
(run the same commands inside `admin/`). The admin app can also be kept off the stores and used only as a website.


```bash
npm install -g eas-cli
eas login
eas build:configure
eas build -p android      # Google Play
eas build -p ios          # App Store (needs an Apple developer account, $99/year)
eas submit
```

## Tests

```bash
npm --prefix functions test        # prices, matching, text wording
npm run test:e2e                   # a full pretend night on the Firebase emulators (needs Java)
```
