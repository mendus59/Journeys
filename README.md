# Journeys

Plan trips together. Sign in with Google, add friends by email, keep a wishlist of places (and the attractions, stays and restaurants around them), plan trips with dates where everyone adds ideas and votes 👍/👎, log past trips with notes and reviews, and see it all on a **map** and a **timeline**.

A static React + Vite single-page app hosted on **GitHub Pages**, with **Firebase Auth** (Google) and **Cloud Firestore** as the backend. Place search and map tiles come from OpenStreetMap, so no Google Maps API key is needed.

## Features

- **Google sign-in** via Firebase Auth.
- **Friends**: add by email. If that person already has an account they get an in-app notification (bell + toast) to accept. If not, the request waits and shows up the first time they sign in with that Google email.
- **Wishlist**: destinations, plus attractions, stays (Airbnb, VRBO, Vacasa, hotel, resort…), restaurants and activities, optionally grouped under a destination. Search pins them on the map, or add details and a link by hand.
- **Trips**: start/end dates, invite friends or any email, everyone adds ideas, thumbs up/down voting with ideas sorted by score, shared trip notes. Pull ideas in from your wishlist.
- **Past trips**: log trips you've taken, tick off what you did, keep a journal, and write a rating + review for each business.
- **Place pages**: every business has one shared record; reviews from all users and trips are stored under it (the basis for future aggregate reviews).
- **Map view** of all saved places and trip items, filterable by trip and category.
- **Timeline view** of all trips grouped by year, with a "today" marker between upcoming and past.

## One-time setup (Firebase + GitHub Pages)

1. **Create a Firebase project** at <https://console.firebase.google.com> (the free Spark plan is enough).
2. **Add a Web app**: Project settings → *Your apps* → `</>`. Copy the `firebaseConfig` values.
3. **Enable Google sign-in**: Build → Authentication → *Get started* → Sign-in method → **Google** → Enable.
4. **Authorize your Pages domain**: Authentication → Settings → *Authorized domains* → add **`mendus59.github.io`** (`localhost` is there by default for development).
5. **Create Firestore**: Build → Firestore Database → *Create database* (production mode, pick a region).
6. **Deploy the security rules** in [`firestore.rules`](firestore.rules). Either paste them into Firestore → *Rules* and Publish, or with the CLI:
   ```sh
   npx firebase-tools login
   npx firebase-tools deploy --only firestore:rules --project <your-project-id>
   ```
7. **Give GitHub the config**: in the repo go to Settings → Secrets and variables → Actions → **Variables** tab and add:
   `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`.
   (Firebase web config is not secret; access is protected by Auth + the security rules.)
8. **Turn on Pages**: Settings → Pages → *Build and deployment* → Source: **GitHub Actions**.
9. Push to `main` (or run the *Deploy to GitHub Pages* workflow manually). The site will be at <https://mendus59.github.io/Journeys/>.

## Local development

```sh
cp .env.example .env.local   # fill in the Firebase values
npm install
npm run dev
```

Fully local, with no Firebase project (needs Java):

```sh
cd rules-tests && npm install && cd ..
npm run emulators                         # terminal 1: Auth + Firestore emulators
# terminal 2: .env.local with VITE_FIREBASE_PROJECT_ID=demo-journeys, any API key/auth domain, and VITE_USE_EMULATORS=true
npm run dev                               # the login page shows a "Dev sign in" box for fake users
```

Rules tests (needs Java for the Firestore emulator):

```sh
cd rules-tests && npm install && npm test
```

## Data model (Firestore)

| Path | What |
| --- | --- |
| `users/{uid}` | Profile (name, email, photo). Readable by id only. |
| `users/{uid}/saved/{id}` | Personal wishlist items. Private to the user. |
| `userLookup/{email}` | `{uid, displayName, photoURL}` so friends can be found by email without listing all users. |
| `invites/{id}` | Friend requests (`friend_{fromUid}_{email}`) and trip invites (`trip_{tripId}_{email}`), status `pending`/`accepted`/`declined`. Accepted friend invites *are* the friendship (`participants: [a, b]`). |
| `trips/{tripId}` | Name, destination, dates, `ownerUid`, `memberUids`, `members` map, shared `journal`. |
| `trips/{tripId}/items/{id}` | Ideas/places on a trip: category, location, link, notes, `votes: {uid: 1 \| -1}`, `visited`. |
| `places/{placeKey}` | Canonical shared record for a business or place (`osm-…` key from OpenStreetMap, or derived from name + coordinates/link). |
| `places/{placeKey}/reviews/{uid}_{tripId\|general}` | A user's rating (1–5) and notes for that place, per trip. |

Every saved or trip item carries a `placeKey`, so all notes and reviews for the same business land in one place. Future aggregate features can use a `collectionGroup('reviews')` query or a Cloud Function that rolls up `avgRating`/`reviewCount` onto `places/{placeKey}`.

## Notes

- Uses `HashRouter` and a relative Vite `base`, so it works on any GitHub Pages path without a 404 redirect hack.
- Place search uses the public [Nominatim](https://nominatim.org/) API, which asks for at most ~1 request/second, so searches only run when you press Search.
