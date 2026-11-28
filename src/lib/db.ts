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
import type { Invite, PlaceRecord, Review, SavedItem, Trip, TripItem, UserProfile } from './types'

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
  const snap = await getDoc(doc(db, 'userLookup', normEmail(email)))
  return snap.exists() ? (snap.data() as { uid: string; displayName: string; photoURL: string | null }) : null
}

/* -------------------------------------------------------------- invites */

export const friendInviteId = (fromUid: string, email: string) => `friend_${fromUid}_${normEmail(email)}`
export const tripInviteId = (tripId: string, email: string) => `trip_${tripId}_${normEmail(email)}`

async function writeInvite(id: string, data: Omit<Invite, 'id' | 'createdAt'>) {
  const ref = doc(db, 'invites', id)
  const existing = await getDoc(ref).catch(() => null)
  if (existing?.exists() && (existing.data() as Invite).status === 'accepted') {
    return { alreadyAccepted: true }
  }
  try {
    await setDoc(ref, { ...data, createdAt: serverTimestamp() })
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
    await updateDoc(doc(db, 'trips', invite.tripId), {
      memberUids: arrayUnion(me.uid),
      [`members.${me.uid}`]: { name: me.displayName, photoURL: me.photoURL, email: me.email },
    })
  }
  await updateDoc(doc(db, 'invites', invite.id), {
    status: accept ? 'accepted' : 'declined',
    toUid: me.uid,
    toName: me.displayName,
    toPhotoURL: me.photoURL,
    participants: accept ? [invite.fromUid, me.uid] : [invite.fromUid],
    respondedAt: serverTimestamp(),
  })
}

export const deleteInvite = (id: string) => deleteDoc(doc(db, 'invites', id))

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
  const ref = doc(db, 'places', key)
  const snap = await getDoc(ref)
  if (!snap.exists()) {
    await setDoc(ref, { ...p, createdBy: uid, createdAt: serverTimestamp() })
  }
  return key
}

export async function saveReview(
  placeKey: string,
  me: UserProfile,
  data: Pick<Review, 'rating' | 'text' | 'tripId' | 'visitedOn' | 'placeName' | 'category'>,
) {
  const id = `${me.uid}_${data.tripId ?? 'general'}`
  await setDoc(
    doc(db, 'places', placeKey, 'reviews', id),
    { ...data, uid: me.uid, userName: me.displayName, updatedAt: serverTimestamp(), createdAt: serverTimestamp() },
    { merge: true },
  )
}

/* ---------------------------------------------------- wishlist (saved) */

type NewItem = Omit<SavedItem, 'id' | 'placeKey' | 'addedBy' | 'addedByName' | 'createdAt'>

export async function addSavedItem(me: UserProfile, item: NewItem) {
  const placeKey = await upsertPlace(item, me.uid)
  return addDoc(collection(db, 'users', me.uid, 'saved'), {
    ...item,
    placeKey,
    addedBy: me.uid,
    addedByName: me.displayName,
    createdAt: serverTimestamp(),
  })
}

export const updateSavedItem = (uid: string, id: string, data: Partial<SavedItem>) =>
  updateDoc(doc(db, 'users', uid, 'saved', id), data)
export const deleteSavedItem = (uid: string, id: string) => deleteDoc(doc(db, 'users', uid, 'saved', id))

/* ---------------------------------------------------------------- trips */

export async function createTrip(
  me: UserProfile,
  data: Pick<Trip, 'name' | 'destination' | 'description' | 'startDate' | 'endDate' | 'lat' | 'lng'>,
) {
  return addDoc(collection(db, 'trips'), {
    ...data,
    journal: '',
    ownerUid: me.uid,
    memberUids: [me.uid],
    members: { [me.uid]: { name: me.displayName, photoURL: me.photoURL, email: me.email } },
    createdAt: serverTimestamp(),
  })
}

export const updateTrip = (id: string, data: Partial<Trip>) => updateDoc(doc(db, 'trips', id), data)
export const deleteTrip = (id: string) => deleteDoc(doc(db, 'trips', id))
export const leaveTrip = (id: string, uid: string) =>
  updateDoc(doc(db, 'trips', id), { memberUids: arrayRemove(uid), [`members.${uid}`]: deleteField() })

export async function addTripItem(me: UserProfile, tripId: string, item: NewItem & { visited?: boolean }) {
  const placeKey = await upsertPlace(item, me.uid)
  return addDoc(collection(db, 'trips', tripId, 'items'), {
    ...item,
    placeKey,
    visited: item.visited ?? false,
    votes: { [me.uid]: 1 },
    addedBy: me.uid,
    addedByName: me.displayName,
    createdAt: serverTimestamp(),
  })
}

export const updateTripItem = (tripId: string, id: string, data: Partial<TripItem>) =>
  updateDoc(doc(db, 'trips', tripId, 'items', id), data)
export const deleteTripItem = (tripId: string, id: string) => deleteDoc(doc(db, 'trips', tripId, 'items', id))

export function vote(tripId: string, item: TripItem, uid: string, value: 1 | -1) {
  const current = item.votes?.[uid]
  return updateDoc(doc(db, 'trips', tripId, 'items', item.id), {
    [`votes.${uid}`]: current === value ? deleteField() : value,
  })
}
