import { useEffect, useMemo, useState } from 'react'
import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  where,
  type DocumentData,
  type Query,
} from 'firebase/firestore'
import { db } from './firebase'
import type { Invite, Review, SavedItem, Trip, TripItem } from './types'

function useQuery<T>(q: Query<DocumentData> | null, deps: unknown[]) {
  const [data, setData] = useState<T[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)
  useEffect(() => {
    if (!q) {
      setData([])
      setLoading(false)
      return
    }
    setLoading(true)
    return onSnapshot(
      q,
      (snap) => {
        setData(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as T))
        setLoading(false)
      },
      (err) => {
        console.error(err)
        setError(err)
        setLoading(false)
      },
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  return { data, loading, error }
}

export function useDoc<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    if (!path) return
    setLoading(true)
    return onSnapshot(
      doc(db, path),
      (snap) => {
        setData(snap.exists() ? ({ id: snap.id, ...snap.data() } as T) : null)
        setLoading(false)
      },
      (err) => {
        console.error(err)
        setData(null)
        setLoading(false)
      },
    )
  }, [path])
  return { data, loading }
}

export function useMyTrips(uid: string) {
  const res = useQuery<Trip>(query(collection(db, 'trips'), where('memberUids', 'array-contains', uid)), [uid])
  const trips = useMemo(() => [...res.data].sort((a, b) => a.startDate.localeCompare(b.startDate)), [res.data])
  return { ...res, data: trips }
}

export const useSaved = (uid: string) =>
  useQuery<SavedItem>(query(collection(db, 'users', uid, 'saved'), orderBy('createdAt', 'desc')), [uid])

export const useTripItems = (tripId: string) =>
  useQuery<TripItem>(query(collection(db, 'trips', tripId, 'items'), orderBy('createdAt', 'asc')), [tripId])

export const usePlaceReviews = (placeKey: string | null) =>
  useQuery<Review>(placeKey ? collection(db, 'places', placeKey, 'reviews') : null, [placeKey])

/** Invites addressed to me (by email). */
export function useIncomingInvites(email: string) {
  const res = useQuery<Invite>(query(collection(db, 'invites'), where('toEmail', '==', email)), [email])
  return { ...res, pending: res.data.filter((i) => i.status === 'pending') }
}

export const useSentInvites = (uid: string) =>
  useQuery<Invite>(query(collection(db, 'invites'), where('fromUid', '==', uid)), [uid])

export interface Friend {
  uid: string
  name: string
  email: string
  photoURL: string | null
  inviteId: string
}

/** Accepted friend connections, from either direction. */
export function useFriends(uid: string) {
  const res = useQuery<Invite>(query(collection(db, 'invites'), where('participants', 'array-contains', uid)), [uid])
  const friends = useMemo<Friend[]>(() => {
    const map = new Map<string, Friend>()
    for (const i of res.data) {
      if (i.type !== 'friend' || i.status !== 'accepted' || !i.toUid) continue
      const iSent = i.fromUid === uid
      const f: Friend = iSent
        ? { uid: i.toUid, name: i.toName || i.toEmail, email: i.toEmail, photoURL: i.toPhotoURL, inviteId: i.id }
        : { uid: i.fromUid, name: i.fromName, email: i.fromEmail, photoURL: i.fromPhotoURL, inviteId: i.id }
      map.set(f.uid, f)
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name))
  }, [res.data, uid])
  return { ...res, friends }
}

/** Subscribe to the items of several trips at once (used by the map). */
export function useItemsForTrips(tripIds: string[]) {
  const [byTrip, setByTrip] = useState<Record<string, TripItem[]>>({})
  const key = tripIds.join(',')
  useEffect(() => {
    const unsubs = tripIds.map((id) =>
      onSnapshot(
        collection(db, 'trips', id, 'items'),
        (snap) => setByTrip((prev) => ({ ...prev, [id]: snap.docs.map((d) => ({ id: d.id, ...d.data() }) as TripItem) })),
        (err) => console.error(err),
      ),
    )
    return () => unsubs.forEach((u) => u())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return byTrip
}
