// Guest demo: open the app with `?demo` (the "Try the demo" button on the sign-in screen) to use it
// without an account. Everything lives in memory, seeded with made-up trips, friends and reviews, and is
// gone on reload. Nothing is read from or written to Firebase.
import { useMemo, useSyncExternalStore } from 'react'
import type { Category, Invite, Review, SavedItem, Trip, TripItem, UserProfile } from './types'

export const DEMO = typeof location !== 'undefined' && new URLSearchParams(location.search).has('demo')

export const enterDemo = () => location.assign(location.pathname + '?demo')
export const leaveDemo = () => location.assign(location.pathname)

type Data = Record<string, unknown>

const docs = new Map<string, Data>()
const listeners = new Set<() => void>()
let version = 0
let clock = 1_000

/** Stand-in for a Firestore Timestamp: only `.seconds` is read by the app. */
export const stamp = () => ({ seconds: clock++ })

const emit = () => {
  version++
  listeners.forEach((l) => l())
}

const idOf = (path: string) => path.slice(path.lastIndexOf('/') + 1)

export function getDemoDoc<T>(path: string): T | null {
  const d = docs.get(path)
  return d ? ({ id: idOf(path), ...d } as T) : null
}

export function listDemo<T>(coll: string): T[] {
  const prefix = coll + '/'
  const out: T[] = []
  for (const [p, d] of docs) {
    if (p.startsWith(prefix) && !p.slice(prefix.length).includes('/')) out.push({ id: idOf(p), ...d } as T)
  }
  return out
}

export function setDemo(path: string, data: Data, merge = false) {
  docs.set(path, merge ? { ...docs.get(path), ...data } : { ...data })
  emit()
}

/** Like Firestore's updateDoc: dotted keys reach into maps, `undefined` deletes a field. */
export function updateDemo(path: string, patch: Data) {
  const d: Data = { ...docs.get(path) }
  for (const [key, value] of Object.entries(patch)) {
    const parts = key.split('.')
    let target = d
    for (const part of parts.slice(0, -1)) {
      target[part] = { ...(target[part] as Data) }
      target = target[part] as Data
    }
    const last = parts[parts.length - 1]
    if (value === undefined) delete target[last]
    else target[last] = value
  }
  docs.set(path, d)
  emit()
}

export function addDemo(coll: string, data: Data) {
  const id = `demo${clock++}`
  setDemo(`${coll}/${id}`, data)
  return { id }
}

export function removeDemo(path: string) {
  docs.delete(path)
  emit()
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

/** Re-runs `read` whenever the demo data changes. */
export function useDemo<T>(read: () => T, deps: unknown[]): T {
  const v = useSyncExternalStore(subscribe, () => version)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(read, [v, ...deps])
}

/* ------------------------------------------------------------------ seed data (all made up) */

export const DEMO_USER: UserProfile = { uid: 'demo-you', displayName: 'Sam Demo', email: 'sam@demo.example', photoURL: null }

const people = {
  alex: { uid: 'demo-alex', name: 'Alex Rivera', email: 'alex@demo.example' },
  priya: { uid: 'demo-priya', name: 'Priya Nair', email: 'priya@demo.example' },
  jordan: { uid: 'demo-jordan', name: 'Jordan Kim', email: 'jordan@demo.example' },
  mae: { uid: 'demo-mae', name: 'Mae Okafor', email: 'mae@demo.example' },
}
type Person = (typeof people)[keyof typeof people]

const member = (p: { name: string; email: string }) => ({ name: p.name, email: p.email, photoURL: null })
const me = { uid: DEMO_USER.uid, name: DEMO_USER.displayName, email: DEMO_USER.email }

const day = (offset: number) => {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return d.toISOString().slice(0, 10)
}
const year = new Date().getFullYear()

interface Spot {
  name: string
  category: Category
  lat: number
  lng: number
  address?: string
  provider?: string
  notes?: string
  url?: string
}

function place(s: Spot) {
  const key = `demo-${s.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
  if (!docs.has(`places/${key}`)) {
    docs.set(`places/${key}`, {
      name: s.name,
      category: s.category,
      address: s.address ?? null,
      lat: s.lat,
      lng: s.lng,
      url: s.url ?? null,
      source: 'manual',
      sourceId: null,
    })
  }
  return key
}

function item(s: Spot, by: Person | typeof me) {
  return {
    name: s.name,
    category: s.category,
    address: s.address ?? null,
    lat: s.lat,
    lng: s.lng,
    url: s.url ?? null,
    source: 'manual',
    sourceId: null,
    notes: s.notes ?? '',
    provider: s.provider ?? null,
    placeKey: place(s),
    addedBy: by.uid,
    addedByName: by.name,
    createdAt: stamp() as never,
  } satisfies Omit<SavedItem, 'id'>
}

function trip(id: string, t: Omit<Trip, 'id' | 'memberUids' | 'members' | 'ownerUid'>, crew: (Person | typeof me)[]) {
  docs.set(`trips/${id}`, {
    ...t,
    ownerUid: crew[0].uid,
    memberUids: crew.map((c) => c.uid),
    members: Object.fromEntries(crew.map((c) => [c.uid, member(c)])),
    createdAt: stamp(),
  })
}

function tripItem(tripId: string, s: Spot, by: Person | typeof me, votes: Record<string, 1 | -1>, visited = false) {
  const data: Omit<TripItem, 'id'> = { ...item(s, by), votes, visited }
  docs.set(`trips/${tripId}/items/demo${clock++}`, data)
}

function review(s: Spot, who: Person | typeof me, rating: number, text: string, tripId: string | null, visitedOn: string | null) {
  const r: Omit<Review, 'id'> = {
    uid: who.uid,
    userName: who.name,
    rating,
    text,
    tripId,
    visitedOn,
    placeName: s.name,
    category: s.category,
    createdAt: stamp() as never,
    updatedAt: stamp() as never,
  }
  docs.set(`places/${place(s)}/reviews/${who.uid}_${tripId ?? 'general'}`, r)
}

function friendship(p: Person) {
  const inv: Omit<Invite, 'id'> = {
    type: 'friend',
    fromUid: me.uid,
    fromName: me.name,
    fromEmail: me.email,
    fromPhotoURL: null,
    toEmail: p.email,
    toUid: p.uid,
    toName: p.name,
    toPhotoURL: null,
    tripId: null,
    tripName: null,
    status: 'accepted',
    participants: [me.uid, p.uid],
  }
  docs.set(`invites/friend_${me.uid}_${p.email}`, inv)
}

function seed() {
  const { alex, priya, jordan, mae } = people
  friendship(alex)
  friendship(priya)
  friendship(mae)

  // Upcoming: a long weekend on the Olympic Peninsula with friends.
  const hoh: Spot = { name: 'Hoh Rain Forest', category: 'attraction', lat: 47.8606, lng: -123.9347, notes: 'Hall of Mosses loop, about 1.5 km.' }
  const cabin: Spot = { name: 'Mossy Hollow Cabin', category: 'rental', provider: 'Airbnb', lat: 48.06, lng: -123.8, notes: 'Sleeps 6, wood stove, hot tub.' }
  const rialto: Spot = { name: 'Rialto Beach', category: 'attraction', lat: 47.9206, lng: -124.6377, notes: 'Hole-in-the-Wall at low tide.' }
  const ridge: Spot = { name: 'Hurricane Ridge', category: 'activity', lat: 47.9696, lng: -123.4982 }
  const smokehouse: Spot = { name: 'Driftwood Smokehouse', category: 'restaurant', lat: 48.118, lng: -123.43, notes: 'Alex swears by the chowder.' }
  const kayak: Spot = { name: 'Lake Crescent kayak rental', category: 'activity', lat: 48.0583, lng: -123.7985 }
  trip(
    'olympic',
    {
      name: 'Olympic Peninsula long weekend',
      destination: 'Port Angeles, Washington',
      description: 'Rain forest, tide pools and a cabin with a hot tub.',
      startDate: day(19),
      endDate: day(22),
      journal: 'Packing list: rain shells, headlamps, tide chart. Alex is bringing the camp stove.',
      lat: 48.1181,
      lng: -123.4307,
    },
    [me, alex, priya],
  )
  tripItem('olympic', cabin, priya, { [priya.uid]: 1, [me.uid]: 1, [alex.uid]: 1 })
  tripItem('olympic', hoh, me, { [me.uid]: 1, [alex.uid]: 1 })
  tripItem('olympic', rialto, alex, { [alex.uid]: 1, [priya.uid]: 1, [me.uid]: 1 })
  tripItem('olympic', ridge, priya, { [priya.uid]: 1, [alex.uid]: -1 })
  tripItem('olympic', smokehouse, alex, { [alex.uid]: 1 })
  tripItem('olympic', kayak, me, { [me.uid]: 1, [priya.uid]: -1 })

  // Upcoming, further out: ski trip, just the two of us so far.
  const banff: Spot = { name: 'Sunshine Village', category: 'activity', lat: 51.1153, lng: -115.7631 }
  const springs: Spot = { name: 'Banff Upper Hot Springs', category: 'attraction', lat: 51.1526, lng: -115.5615 }
  const lodge: Spot = { name: 'Elk Ridge Lodge', category: 'rental', provider: 'Hotel', lat: 51.178, lng: -115.571 }
  trip(
    'banff',
    {
      name: 'Banff ski week',
      destination: 'Banff, Alberta',
      description: 'Three days on the mountain, one rest day in town.',
      startDate: day(74),
      endDate: day(80),
      journal: '',
      lat: 51.1784,
      lng: -115.5708,
    },
    [me, mae],
  )
  tripItem('banff', banff, mae, { [mae.uid]: 1, [me.uid]: 1 })
  tripItem('banff', springs, me, { [me.uid]: 1 })
  tripItem('banff', lodge, mae, { [mae.uid]: 1, [me.uid]: -1 })

  // Past: Lisbon and Porto last year, with reviews.
  const belem: Spot = { name: 'Belém Tower', category: 'attraction', lat: 38.6916, lng: -9.216 }
  const pasteis: Spot = { name: 'Corner Pastry Bar', category: 'restaurant', lat: 38.6975, lng: -9.2033 }
  const alfama: Spot = { name: 'Alfama Rooftop Flat', category: 'rental', provider: 'VRBO', lat: 38.7118, lng: -9.1302 }
  const tram: Spot = { name: 'Tram 28 ride', category: 'activity', lat: 38.7139, lng: -9.1334 }
  const livraria: Spot = { name: 'Livraria Lello', category: 'attraction', lat: 41.1468, lng: -8.6148 }
  const tasca: Spot = { name: 'Tasca do Rio', category: 'restaurant', lat: 41.1405, lng: -8.6129 }
  trip(
    'portugal',
    {
      name: 'Lisbon and Porto',
      destination: 'Portugal',
      description: 'Ten days, two cities, too many pastries.',
      startDate: `${year - 1}-05-08`,
      endDate: `${year - 1}-05-18`,
      journal:
        'Best day: tram 28 up to the castle, then sunset at the miradouro. Porto was rainy but the port tasting made up for it. Next time, skip the Lello line and go early.',
      lat: 38.7223,
      lng: -9.1393,
    },
    [me, priya, jordan],
  )
  tripItem('portugal', belem, priya, { [priya.uid]: 1, [me.uid]: 1 }, true)
  tripItem('portugal', pasteis, me, { [me.uid]: 1, [priya.uid]: 1, [jordan.uid]: 1 }, true)
  tripItem('portugal', alfama, jordan, { [jordan.uid]: 1, [me.uid]: 1 }, true)
  tripItem('portugal', tram, me, { [me.uid]: 1 }, true)
  tripItem('portugal', livraria, priya, { [priya.uid]: 1, [jordan.uid]: -1 }, true)
  tripItem('portugal', tasca, jordan, { [jordan.uid]: 1 }, false)
  review(pasteis, me, 5, 'Warm custard tarts straight from the oven. Went back twice.', 'portugal', `${year - 1}-05-10`)
  review(pasteis, priya, 4, 'Great tarts, long line around 11. Go before 10.', 'portugal', `${year - 1}-05-10`)
  review(alfama, me, 4, 'Amazing view from the terrace. Steep stairs with suitcases.', 'portugal', `${year - 1}-05-08`)
  review(livraria, jordan, 2, 'Beautiful, but the queue took over an hour.', 'portugal', `${year - 1}-05-15`)

  // Past: autumn in Kyoto two years ago.
  const fushimi: Spot = { name: 'Fushimi Inari Taisha', category: 'attraction', lat: 34.9671, lng: 135.7727 }
  const ryokan: Spot = { name: 'Maple Garden Ryokan', category: 'rental', provider: 'Hotel', lat: 35.0036, lng: 135.778 }
  const ramen: Spot = { name: 'Night Lantern Ramen', category: 'restaurant', lat: 35.0049, lng: 135.7681 }
  trip(
    'kyoto',
    {
      name: 'Kyoto in autumn',
      destination: 'Kyoto, Japan',
      description: 'Leaf season, temples and a ryokan stay.',
      startDate: `${year - 2}-11-12`,
      endDate: `${year - 2}-11-19`,
      journal: 'Climbed Fushimi Inari at dawn and had it almost to ourselves.',
      lat: 35.0116,
      lng: 135.7681,
    },
    [me, alex],
  )
  tripItem('kyoto', fushimi, alex, { [alex.uid]: 1, [me.uid]: 1 }, true)
  tripItem('kyoto', ryokan, me, { [me.uid]: 1, [alex.uid]: 1 }, true)
  tripItem('kyoto', ramen, alex, { [alex.uid]: 1 }, true)
  review(fushimi, me, 5, 'Go at sunrise. Worth every one of the steps.', 'kyoto', `${year - 2}-11-13`)
  review(ryokan, alex, 5, 'Kaiseki dinner was the highlight of the trip.', 'kyoto', `${year - 2}-11-14`)

  // Wishlist: a destination with spots around it, plus a few loose ideas.
  const iceland = item({ name: 'Reykjavík, Iceland', category: 'destination', lat: 64.1466, lng: -21.9426, notes: 'Ring Road someday.' }, me)
  docs.set(`users/${me.uid}/saved/demo-iceland`, iceland)
  docs.set(`users/${me.uid}/saved/demo-lagoon`, {
    ...item({ name: 'Sky Lagoon', category: 'attraction', lat: 64.1166, lng: -21.9464 }, me),
    nearDestinationId: 'demo-iceland',
  })
  docs.set(`users/${me.uid}/saved/demo-glacier`, {
    ...item({ name: 'Glacier hike at Sólheimajökull', category: 'activity', lat: 63.5313, lng: -19.3697 }, me),
    nearDestinationId: 'demo-iceland',
  })
  docs.set(
    `users/${me.uid}/saved/demo-yosemite`,
    item({ name: 'Yosemite Valley', category: 'destination', lat: 37.7456, lng: -119.5936, notes: 'Spring, for the waterfalls.' }, me),
  )
  docs.set(
    `users/${me.uid}/saved/demo-bungalow`,
    item({ name: 'Seaside Bungalow, Oaxaca coast', category: 'rental', provider: 'Airbnb', lat: 15.8667, lng: -97.0722 }, me),
  )
  docs.set(
    `users/${me.uid}/saved/demo-tacos`,
    item({ name: 'Mercado Taco Stand', category: 'restaurant', lat: 17.0606, lng: -96.7253, notes: 'Priya says get the tlayudas.' }, me),
  )

  // Waiting for you: a friend request and a trip invite.
  const pendingFriend: Omit<Invite, 'id'> = {
    type: 'friend',
    fromUid: jordan.uid,
    fromName: jordan.name,
    fromEmail: jordan.email,
    fromPhotoURL: null,
    toEmail: me.email,
    toUid: null,
    toName: null,
    toPhotoURL: null,
    tripId: null,
    tripName: null,
    status: 'pending',
    participants: [jordan.uid],
  }
  docs.set(`invites/friend_${jordan.uid}_${me.email}`, pendingFriend)
  const desert: Spot = { name: 'Joshua Tree campsite', category: 'rental', provider: 'Campground', lat: 34.0136, lng: -116.1678 }
  trip(
    'joshua',
    {
      name: 'Joshua Tree stargazing',
      destination: 'Joshua Tree, California',
      description: 'Camping under dark skies.',
      startDate: day(40),
      endDate: day(42),
      journal: '',
      lat: 34.1347,
      lng: -116.3131,
    },
    [mae],
  )
  tripItem('joshua', desert, mae, { [mae.uid]: 1 })
  const tripInvite: Omit<Invite, 'id'> = { ...pendingFriend, type: 'trip', fromUid: mae.uid, fromName: mae.name, fromEmail: mae.email, tripId: 'joshua', tripName: 'Joshua Tree stargazing', participants: [mae.uid] }
  docs.set(`invites/trip_joshua_${me.email}`, tripInvite)
}

if (DEMO) seed()
