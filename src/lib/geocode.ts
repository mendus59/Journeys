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
