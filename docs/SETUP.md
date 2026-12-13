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

1. **Firestore → Disaster recovery**: turn on daily backups and point-in-time recovery.
2. **Firestore → Time-to-live**: add a policy on collection `statsEvents`, field `expireAt` (cleans up old bookkeeping).
3. **Authentication → Settings**: turn on email enumeration protection.
4. **App Check** (later, before launch): blocks fake copies of the app from using your database.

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
