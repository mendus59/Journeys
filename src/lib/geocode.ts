import type { Category } from './types'

export interface GeoResult {
  name: string
  address: string
  lat: number
  lng: number
  sourceId: string
  guessedCategory: Category
}

const guessCategory = (cls: string, type: string): Category => {
  if (['restaurant', 'cafe', 'bar', 'pub', 'fast_food', 'food_court', 'bakery', 'ice_cream'].includes(type)) return 'restaurant'
  if (['hotel', 'motel', 'guest_house', 'hostel', 'apartment', 'chalet', 'camp_site', 'resort'].includes(type)) return 'rental'
  if (cls === 'tourism' || cls === 'historic' || ['museum', 'attraction', 'viewpoint', 'park', 'zoo', 'theme_park'].includes(type))
    return 'attraction'
  if (cls === 'leisure' || cls === 'sport') return 'activity'
  if (cls === 'place' || cls === 'boundary') return 'destination'
  return 'other'
}

/**
 * Free-text place search using OpenStreetMap Nominatim (no API key needed).
 * Usage policy: max ~1 request/second, so we only search on submit.
 */
export async function searchPlaces(q: string, near?: { lat: number; lng: number } | null): Promise<GeoResult[]> {
  const params = new URLSearchParams({ q, format: 'jsonv2', limit: '8', addressdetails: '0' })
  if (near) {
    const d = 0.5
    params.set('viewbox', `${near.lng - d},${near.lat + d},${near.lng + d},${near.lat - d}`)
  }
  const res = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
    headers: { Accept: 'application/json' },
  })
  if (!res.ok) throw new Error(`Search failed (${res.status})`)
  const json = (await res.json()) as Array<{
    osm_type: string
    osm_id: number
    lat: string
    lon: string
    name: string
    display_name: string
    category: string
    type: string
  }>
  return json.map((r) => ({
    name: r.name || r.display_name.split(',')[0],
    address: r.display_name,
    lat: parseFloat(r.lat),
    lng: parseFloat(r.lon),
    sourceId: `${r.osm_type}-${r.osm_id}`,
    guessedCategory: guessCategory(r.category, r.type),
  }))
}

export interface ReverseResult extends GeoResult {
  /** City, town or village, for guessing a trip's destination. */
  locality: string | null
  /** False when OSM only knows the street address, not a named place. */
  named: boolean
}

const reverseCache = new Map<string, Promise<ReverseResult | null>>()
let lastReverse = 0

/**
 * Names the place at a coordinate, using Nominatim's reverse lookup. Calls are spaced at least
 * 1.1 s apart (the usage policy allows ~1/s) and cached for the session.
 */
export function reversePlace(lat: number, lng: number): Promise<ReverseResult | null> {
  const key = `${lat.toFixed(5)},${lng.toFixed(5)}`
  let p = reverseCache.get(key)
  if (!p) {
    p = (async () => {
      const wait = lastReverse + 1100 - Date.now()
      lastReverse = Math.max(Date.now(), lastReverse + 1100)
      if (wait > 0) await new Promise((r) => setTimeout(r, wait))
      const params = new URLSearchParams({ lat: String(lat), lon: String(lng), format: 'jsonv2', zoom: '18', addressdetails: '1' })
      const res = await fetch(`https://nominatim.openstreetmap.org/reverse?${params}`, { headers: { Accept: 'application/json' } })
      if (!res.ok) throw new Error(`Lookup failed (${res.status})`)
      const r = (await res.json()) as {
        error?: string
        osm_type?: string
        osm_id?: number
        name?: string
        display_name?: string
        category?: string
        type?: string
        address?: Record<string, string>
      }
      if (r.error || !r.display_name) return null
      const a = r.address ?? {}
      const street = [a.house_number, a.road].filter(Boolean).join(' ')
      return {
        name: r.name || street || r.display_name.split(',')[0],
        address: r.display_name,
        lat,
        lng,
        sourceId: `${r.osm_type}-${r.osm_id}`,
        guessedCategory: guessCategory(r.category ?? '', r.type ?? ''),
        named: !!r.name,
        locality: a.city || a.town || a.village || a.hamlet || a.county || null,
      }
    })()
    p.catch(() => reverseCache.delete(key))
    reverseCache.set(key, p)
  }
  return p
}
