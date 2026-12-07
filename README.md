# QR Link Manager — Dev Studio

Dev Studio's own dynamic QR code system. No third-party QR website, no monthly fees.

## How it works

- Every QR code contains a **short link on your own domain**, like `https://your-domain.com/r/brightsmile`.
- It never contains the final destination directly.
- When someone scans it, the redirect page looks up the short link and sends them to the **current** destination.
- So you can print the QR once and **change where it goes at any time** from the dashboard — no reprinting.
- Every scan is counted and shown in the dashboard.
- Each link can be **paused** (scans show a "paused" message) and resumed, or deleted.

## NFC cards

The short link is the only thing a card needs. Write the **same short link** (for example `https://your-domain.com/r/brightsmile`) into an NFC card with any NFC writer app. Then:

- **Tap** the card (NFC) → opens the short link → same destination.
- **Scan** the printed QR → opens the short link → same destination.

One dashboard controls both. Change the destination once, and both the card and the QR follow.

## Files

| File | Purpose |
|---|---|
| `index.html` | The dashboard (sign-in, create/edit links, QR download) |
| `dashboard.js` | Dashboard logic |
| `r.html` + `redirect.js` | The public redirect page used by every scan/tap |
| `firebase-config.js` | Your Firebase project settings — **you must fill this in** |
| `firestore.rules` | Security rules to paste into Firebase |
| `vercel.json` | Makes `/r/<slug>` open the redirect page on Vercel |
| `styles.css` | Styling |

## Setup (one time, about 10 minutes)

### 1. Create the Firebase project

1. Go to [Firebase Console](https://console.firebase.google.com) and create a project (any name, e.g. `devstudio-qr`).
2. **Build → Firestore Database → Create database** (start in production mode).
3. **Firestore Database → Rules** — paste the full contents of `firestore.rules` and click **Publish**.
4. **Build → Authentication → Get started → Email/Password → Enable**.
5. **Authentication → Users → Add user** — create the email + password you will use to sign in to the dashboard. (Only this account can create or change links. Scanning never needs a login.)
6. **Project settings (gear icon) → General → Your apps → Web app (`</>`)** — register an app and copy the `firebaseConfig` values into `firebase-config.js` in this project.

### 2. Put the code on GitHub

Push this whole folder to a new GitHub repository (for example `qr-link-manager`).

### 3. Deploy on Vercel

1. Go to [Vercel](https://vercel.com) → **Add New → Project** → import the GitHub repository.
2. Framework preset: **Other**. No build command, no output directory changes needed — it is a plain static site.
3. Deploy. Your dashboard is now live at the Vercel URL.
4. (Recommended) Add your own domain in Vercel → Project → Settings → Domains, then set `SITE_BASE_URL` in `firebase-config.js` to that domain (e.g. `https://go.devstudio.space`) and redeploy, so printed QR codes always use your domain even if the Vercel URL changes.

### 4. Allow your domain in Firebase

In Firebase Console → **Authentication → Settings → Authorized domains**, add your Vercel domain (and custom domain, if any). `localhost` is allowed by default for testing.

## Daily use

1. Open the dashboard, sign in.
2. **Create a new QR link**: name it (client + purpose), paste the destination URL (Google review link, website, WhatsApp link, menu — anything), optionally choose a short link name.
3. Click **QR Code → Download PNG** and print it, or write the short link into an NFC card.
4. To change where a printed QR goes: **Edit** the link, save. Done — the printed QR and the NFC card now open the new destination.
5. Watch the **Scans** column to see how much each card is used.

## Security notes

- Link data is **publicly readable** on purpose: a customer's phone must resolve a short link without logging in. Only the name, destination, status and scan count are stored — never store anything private in a link.
- **Writes are locked to your signed-in account** by `firestore.rules`. Do not loosen the rules.
- Keep your dashboard password strong — it is the only key to all your links.
