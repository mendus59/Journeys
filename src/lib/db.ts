import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore'
import type { User } from 'firebase/auth'
import { db } from './firebase'
import { DEMO, addDemo, getDemoDoc, removeDemo, setDemo, stamp, updateDemo } from './demo'
import type { Invite, PlaceRecord, Review, SavedItem, Trip, TripItem, UserProfile } from './types'

/* In the guest demo (demo.ts) every read and write goes to an in-memory store instead of Firestore. */
type Data = Record<string, unknown>
const ts = () => (DEMO ? stamp() : serverTimestamp())
const noField = () => (DEMO ? undefined : deleteField())
const put = (path: string, data: Data, merge = false) =>
  DEMO ? Promise.resolve(setDemo(path, data, merge)) : setDoc(doc(db, path), data, { merge })
const patch = (path: string, data: Data) => (DEMO ? Promise.resolve(updateDemo(path, data)) : updateDoc(doc(db, path), data))
const add = (coll: string, data: Data) => (DEMO ? Promise.resolve(addDemo(coll, data)) : addDoc(collection(db, coll), data))
const remove = (path: string) => (DEMO ? Promise.resolve(removeDemo(path)) : deleteDoc(doc(db, path)))
async function read<T>(path: string): Promise<T | null> {
  if (DEMO) return getDemoDoc<T>(path)
  const snap = await getDoc(doc(db, path))
  return snap.exists() ? (snap.data() as T) : null
}

export const normEmail = (e: string) => e.trim().toLowerCase()

/* ---------------------------------------------------------------- users */

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const profile: UserProfile = {
    uid: user.uid,
    displayName: user.displayName || user.email || 'Traveler',
    email: normEmail(user.email || ''),
    photoURL: user.photoURL,
  }
  await setDoc(doc(db, 'users', user.uid), { ...profile, updatedAt: serverTimestamp() }, { merge: true })
  if (profile.email) {
    // Lookup doc keyed by email so friends can be found without exposing a list of all users.
    await setDoc(doc(db, 'userLookup', profile.email), {
      uid: profile.uid,
      displayName: profile.displayName,
      photoURL: profile.photoURL,
    })
  }
  return profile
}

export async function lookupUserByEmail(email: string) {
  return read<{ uid: string; displayName: string; photoURL: string | null }>(`userLookup/${normEmail(email)}`)
}

/* -------------------------------------------------------------- invites */

export const friendInviteId = (fromUid: string, email: string) => `friend_${fromUid}_${normEmail(email)}`
export const tripInviteId = (tripId: string, email: string) => `trip_${tripId}_${normEmail(email)}`

async function writeInvite(id: string, data: Omit<Invite, 'id' | 'createdAt'>) {
  const existing = await read<Invite>(`invites/${id}`).catch(() => null)
  if (existing?.status === 'accepted') {
    return { alreadyAccepted: true }
  }
  try {
    await put(`invites/${id}`, { ...data, createdAt: ts() })
  } catch (e) {
    if ((e as { code?: string }).code === 'permission-denied') throw new Error('That person has already been invited.')
    throw e
  }
  return { alreadyAccepted: false }
}

export async function sendFriendInvite(me: UserProfile, email: string) {
  const to = normEmail(email)
  if (!to.includes('@')) throw new Error('Enter a valid email address.')
  if (to === me.email) throw new Error("That's you!")
  const existingUser = await lookupUserByEmail(to)
  const res = await writeInvite(friendInviteId(me.uid, to), {
    type: 'friend',
    fromUid: me.uid,
    fromName: me.displayName,
    fromEmail: me.email,
    fromPhotoURL: me.photoURL,
    toEmail: to,
    toUid: null,
    toName: null,
    toPhotoURL: null,
    tripId: null,
    tripName: null,
    status: 'pending',
    participants: [me.uid],
  })
  return { existingUser, ...res }
}

export async function sendTripInvite(me: UserProfile, trip: Trip, email: string) {
  const to = normEmail(email)
  if (!to.includes('@')) throw new Error('Enter a valid email address.')
  if (Object.values(trip.members).some((m) => m.email === to)) throw new Error('Already on this trip.')
  const existingUser = await lookupUserByEmail(to)
  const res = await writeInvite(tripInviteId(trip.id, to), {
    type: 'trip',
    fromUid: me.uid,
    fromName: me.displayName,
    fromEmail: me.email,
    fromPhotoURL: me.photoURL,
    toEmail: to,
    toUid: null,
    toName: null,
    toPhotoURL: null,
    tripId: trip.id,
    tripName: trip.name,
    status: 'pending',
    participants: [me.uid],
  })
  return { existingUser, ...res }
}

export async function respondToInvite(invite: Invite, me: UserProfile, accept: boolean) {
  if (accept && invite.type === 'trip' && invite.tripId) {
    // Join the trip first: the security rules check that this pending invite exists.
    const t = DEMO ? getDemoDoc<Trip>(`trips/${invite.tripId}`) : null
    await patch(`trips/${invite.tripId}`, {
      memberUids: DEMO ? [...(t?.memberUids ?? []), me.uid] : arrayUnion(me.uid),
      [`members.${me.uid}`]: { name: me.displayName, photoURL: me.photoURL, email: me.email },
    })
  }
  await patch(`invites/${invite.id}`, {
    status: accept ? 'accepted' : 'declined',
    toUid: me.uid,
    toName: me.displayName,
    toPhotoURL: me.photoURL,
    participants: accept ? [invite.fromUid, me.uid] : [invite.fromUid],
    respondedAt: ts(),
  })
}

export const deleteInvite = (id: string) => remove(`invites/${id}`)

/* --------------------------------------------------------------- places */

const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60)

/**
 * Stable key for a real-world business/place, so notes & reviews from every
 * user and trip land on the same `places/{placeKey}` document.
 */
export function placeKeyFor(p: Pick<PlaceRecord, 'name' | 'lat' | 'lng' | 'source' | 'sourceId' | 'url' | 'address'>) {
  if (p.source === 'osm' && p.sourceId) return `osm-${slug(p.sourceId)}`
  const base = slug(p.name) || 'place'
  if (p.lat != null && p.lng != null) return `m-${base}-${p.lat.toFixed(3)}-${p.lng.toFixed(3)}`.replace(/\./g, '_')
  if (p.url) {
    try {
      const u = new URL(p.url)
      return `u-${slug(u.hostname + u.pathname)}`
    } catch {
      /* fall through */
    }
  }
  if (p.address) return `m-${base}-${slug(p.address)}`
  return `m-${base}`
}

export async function upsertPlace(p: PlaceRecord, uid: string): Promise<string> {
  const key = placeKeyFor(p)
  if (!(await read(`places/${key}`))) {
    await put(`places/${key}`, { ...p, createdBy: uid, createdAt: ts() })
  }
  return key
}

export async function saveReview(
  placeKey: string,
  me: UserProfile,
  data: Pick<Review, 'rating' | 'text' | 'tripId' | 'visitedOn' | 'placeName' | 'category'>,
) {
  const id = `${me.uid}_${data.tripId ?? 'general'}`
  await put(
    `places/${placeKey}/reviews/${id}`,
    { ...data, uid: me.uid, userName: me.displayName, updatedAt: ts(), createdAt: ts() },
    true,
  )
}

/* ---------------------------------------------------- wishlist (saved) */

type NewItem = Omit<SavedItem, 'id' | 'placeKey' | 'addedBy' | 'addedByName' | 'createdAt'>

export async function addSavedItem(me: UserProfile, item: NewItem) {
  const placeKey = await upsertPlace(item, me.uid)
  return add(`users/${me.uid}/saved`, {
    ...item,
    placeKey,
    addedBy: me.uid,
    addedByName: me.displayName,
    createdAt: ts(),
  })
}

export const updateSavedItem = (uid: string, id: string, data: Partial<SavedItem>) =>
  patch(`users/${uid}/saved/${id}`, data)
export const deleteSavedItem = (uid: string, id: string) => remove(`users/${uid}/saved/${id}`)

/* ---------------------------------------------------------------- trips */

export async function createTrip(
  me: UserProfile,
  data: Pick<Trip, 'name' | 'destination' | 'description' | 'startDate' | 'endDate' | 'lat' | 'lng'>,
) {
  return add('trips', {
    ...data,
    journal: '',
    ownerUid: me.uid,
    memberUids: [me.uid],
    members: { [me.uid]: { name: me.displayName, photoURL: me.photoURL, email: me.email } },
    createdAt: ts(),
  })
}

export const updateTrip = (id: string, data: Partial<Trip>) => patch(`trips/${id}`, data)
export const deleteTrip = (id: string) => remove(`trips/${id}`)
export const leaveTrip = (id: string, uid: string) =>
  patch(`trips/${id}`, {
    memberUids: DEMO ? (getDemoDoc<Trip>(`trips/${id}`)?.memberUids ?? []).filter((u) => u !== uid) : arrayRemove(uid),
    [`members.${uid}`]: noField(),
  })

export async function addTripItem(me: UserProfile, tripId: string, item: NewItem & { visited?: boolean; day?: string | null }) {
  const placeKey = await upsertPlace(item, me.uid)
  return add(`trips/${tripId}/items`, {
    ...item,
    placeKey,
    visited: item.visited ?? false,
    votes: { [me.uid]: 1 },
    addedBy: me.uid,
    addedByName: me.displayName,
    createdAt: ts(),
  })
}

export const updateTripItem = (tripId: string, id: string, data: Partial<TripItem>) =>
  patch(`trips/${tripId}/items/${id}`, data)
export const deleteTripItem = (tripId: string, id: string) => remove(`trips/${tripId}/items/${id}`)

export function vote(tripId: string, item: TripItem, uid: string, value: 1 | -1) {
  const current = item.votes?.[uid]
  return patch(`trips/${tripId}/items/${item.id}`, {
    [`votes.${uid}`]: current === value ? noField() : value,
  })
}
