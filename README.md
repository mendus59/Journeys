# Journeys

<!-- site-summary:start -->
<!-- This section is this project's card on https://mendus59.github.io and is copied there daily.
     Keep it true of what's on main: one plain-text summary line (max 160 characters), then 1-6 short bullets.
     See CLAUDE.md ("Site summary"). -->
A shared trip planner: plan trips with friends, keep a wishlist of places, and look back on where you've been on a map and a timeline.

- Try a demo with made-up trips and friends without signing in, or sign in with Google to plan your own.
- Add friends by email, even before they've joined.
- Keep a wishlist of destinations plus the attractions, stays, restaurants and activities around them.
- Plan trips with dates where everyone adds ideas and votes them up or down.
- Log past trips with a journal, tick off what you did, and rate and review each place.
- Import a Google Maps Timeline export, pick dates or a trip it spotted, and add and rate the places you visited.
- See every saved place and trip on one map, and all your trips on a timeline by year.
<!-- site-summary:end -->

<!-- site-icon: public/favicon.svg -->
<!-- site-screenshot: docs/screenshot.jpg -->
![Screenshot of Journeys](docs/screenshot.jpg)

**Live site:** https://mendus59.github.io/Journeys/ · **Guest demo (no sign-in):** https://mendus59.github.io/Journeys/?demo

Plan trips together. Sign in with Google, add friends by email, keep a wishlist of places (and the attractions, stays and restaurants around them), plan trips with dates where everyone adds ideas and votes 👍/👎, log past trips with notes and reviews, and see it all on a **map** and a **timeline**.

A static React + Vite single-page app hosted on **GitHub Pages**, with **Firebase Auth** (Google) and **Cloud Firestore** as the backend. Place search and map tiles come from OpenStreetMap, so no Google Maps API key is needed.

## Features

- **Guest demo**: *Try the demo* on the sign-in screen (or `?demo` in the URL) opens the app as a made-up user with sample trips, friends, invites and reviews. It all lives in memory ([`src/lib/demo.ts`](src/lib/demo.ts)), nothing touches Firebase, and it resets on reload.
- **Google sign-in** via Firebase Auth.
- **Friends**: add by email. If that person already has an account they get an in-app notification (bell + toast) to accept. If not, the request waits and shows up the first time they sign in with that Google email.
- **Wishlist**: destinations, plus attractions, stays (Airbnb, VRBO, Vacasa, hotel, resort…), restaurants and activities, optionally grouped under a destination. Search pins them on the map, or add details and a link by hand.
- **Trips**: start/end dates, invite friends or any email, everyone adds ideas, thumbs up/down voting with ideas sorted by score, shared trip notes. Pull ideas in from your wishlist.
- **Past trips**: log trips you've taken, tick off what you did, keep a journal, and write a rating + review for each business.
- **Import from Google Maps Timeline**: on *Trips* (*Import from Google Timeline*) or a past trip (*From Timeline*), pick a Timeline export, choose a date range or one of the trips it spotted (days more than 80 km from home), and get the places you visited as suggestions to tick, rename, categorise and rate. Google keeps Timeline on the phone and has no API for it, so this works from the file you export: Android `Timeline.json`, the iPhone export, or an older Takeout `.zip` / `Semantic Location History` files. The file is parsed in the browser ([`src/lib/timeline.ts`](src/lib/timeline.ts)) and never uploaded; unnamed places are named with a Nominatim reverse lookup (about one per second).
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
   npx firebase-tools deploy --only firestore:rules --project journeys-28c1a
   ```
7. The web config for project `journeys-28c1a` is built into [`src/lib/firebase.ts`](src/lib/firebase.ts). To point a build at a different project, set the `VITE_FIREBASE_*` values as repo Actions **Variables** (or in `.env.local`).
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

## License

[MIT](LICENSE)
