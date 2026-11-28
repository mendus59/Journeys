import type { Timestamp } from 'firebase/firestore'

export type Category =
  | 'destination'
  | 'attraction'
  | 'rental'
  | 'restaurant'
  | 'activity'
  | 'other'

export const CATEGORIES: { id: Category; label: string; emoji: string; color: string }[] = [
  { id: 'destination', label: 'Destination', emoji: '📍', color: '#0f766e' },
  { id: 'attraction', label: 'Attraction', emoji: '🏛️', color: '#7c3aed' },
  { id: 'rental', label: 'Stay', emoji: '🏠', color: '#2563eb' },
  { id: 'restaurant', label: 'Restaurant', emoji: '🍽️', color: '#dc2626' },
  { id: 'activity', label: 'Activity', emoji: '🎟️', color: '#d97706' },
  { id: 'other', label: 'Other', emoji: '⭐', color: '#475569' },
]

export const categoryInfo = (c: Category) => CATEGORIES.find((x) => x.id === c) ?? CATEGORIES[5]

export const RENTAL_PROVIDERS = ['Airbnb', 'VRBO', 'Vacasa', 'Hotel', 'Resort', 'Hostel', 'Campground', 'Other'] as const

export interface UserProfile {
  uid: string
  displayName: string
  email: string
  photoURL: string | null
}

/** Canonical business / place record, shared across all users (places/{placeKey}). */
export interface PlaceRecord {
  name: string
  category: Category
  address: string | null
  lat: number | null
  lng: number | null
  url: string | null
  source: 'osm' | 'manual'
  sourceId: string | null
}

/** Shared fields for anything a user saves (wishlist item or trip item). */
export interface SavedItem extends PlaceRecord {
  id: string
  placeKey: string
  notes: string
  provider?: string | null
  /** For attractions/restaurants/etc. saved "around" a wishlist destination. */
  nearDestinationId?: string | null
  addedBy: string
  addedByName: string
  createdAt?: Timestamp
}

export interface TripItem extends SavedItem {
  /** uid -> 1 (thumbs up) or -1 (thumbs down) */
  votes: Record<string, 1 | -1>
  /** For past trips: whether we actually did/visited it */
  visited: boolean
  day?: string | null
}

export interface Member {
  name: string
  photoURL: string | null
  email: string
}

export interface Trip {
  id: string
  name: string
  destination: string
  description: string
  startDate: string // yyyy-mm-dd
  endDate: string // yyyy-mm-dd
  ownerUid: string
  memberUids: string[]
  members: Record<string, Member>
  journal: string
  lat: number | null
  lng: number | null
  createdAt?: Timestamp
}

export type InviteType = 'friend' | 'trip'
export type InviteStatus = 'pending' | 'accepted' | 'declined'

export interface Invite {
  id: string
  type: InviteType
  fromUid: string
  fromName: string
  fromEmail: string
  fromPhotoURL: string | null
  toEmail: string
  toUid: string | null
  toName: string | null
  toPhotoURL: string | null
  tripId: string | null
  tripName: string | null
  status: InviteStatus
  /** Both uids once accepted; used to list friendships with one array-contains query. */
  participants: string[]
  createdAt?: Timestamp
}

export interface Review {
  id: string
  uid: string
  userName: string
  rating: number | null // 1..5
  text: string
  tripId: string | null
  visitedOn: string | null
  placeName: string
  category: Category
  createdAt?: Timestamp
  updatedAt?: Timestamp
}

export const tripStatus = (t: Pick<Trip, 'startDate' | 'endDate'>): 'past' | 'current' | 'upcoming' => {
  const today = new Date().toISOString().slice(0, 10)
  if (t.endDate < today) return 'past'
  if (t.startDate > today) return 'upcoming'
  return 'current'
}
