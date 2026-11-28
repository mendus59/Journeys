import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useMe } from '../lib/auth'
import { useItemsForTrips, useMyTrips, useSaved } from '../lib/hooks'
import { CATEGORIES, categoryInfo, tripStatus, type Category } from '../lib/types'
import { useEffect } from 'react'

interface Pin {
  key: string
  lat: number
  lng: number
  name: string
  category: Category
  placeKey?: string
  source: string
  tripId?: string
  visited?: boolean
}

const iconCache = new Map<string, L.DivIcon>()
function pinIcon(category: Category, faded = false) {
  const k = category + faded
  if (!iconCache.has(k)) {
    const c = categoryInfo(category)
    iconCache.set(
      k,
      L.divIcon({
        className: 'pin',
        html: `<div class="pin-inner" style="background:${c.color};opacity:${faded ? 0.75 : 1}"><span>${c.emoji}</span></div>`,
        iconSize: [30, 30],
        iconAnchor: [15, 30],
        popupAnchor: [0, -28],
      }),
    )
  }
  return iconCache.get(k)!
}

function FitBounds({ pins }: { pins: Pin[] }) {
  const map = useMap()
  const sig = pins.map((p) => p.key).join()
  useEffect(() => {
    if (!pins.length) return
    map.fitBounds(L.latLngBounds(pins.map((p) => [p.lat, p.lng])), { padding: [40, 40], maxZoom: 13 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig])
  return null
}

export default function MapView() {
  const me = useMe()
  const { data: saved } = useSaved(me.uid)
  const { data: trips } = useMyTrips(me.uid)
  const itemsByTrip = useItemsForTrips(trips.map((t) => t.id))
  const [cats, setCats] = useState<Set<Category>>(new Set(CATEGORIES.map((c) => c.id)))
  const [source, setSource] = useState<string>('all')

  const pins = useMemo(() => {
    const out: Pin[] = []
    for (const s of saved)
      if (s.lat != null && s.lng != null)
        out.push({ key: `s-${s.id}`, lat: s.lat, lng: s.lng, name: s.name, category: s.category, placeKey: s.placeKey, source: 'wishlist' })
    for (const t of trips) {
      if (t.lat != null && t.lng != null)
        out.push({ key: `t-${t.id}`, lat: t.lat, lng: t.lng, name: t.name, category: 'destination', source: t.id, tripId: t.id })
      for (const i of itemsByTrip[t.id] ?? [])
        if (i.lat != null && i.lng != null)
          out.push({ key: `i-${t.id}-${i.id}`, lat: i.lat, lng: i.lng, name: i.name, category: i.category, placeKey: i.placeKey, source: t.id, tripId: t.id, visited: i.visited })
    }
    return out.filter((p) => cats.has(p.category) && (source === 'all' || p.source === source))
  }, [saved, trips, itemsByTrip, cats, source])

  const tripName = (id?: string) => trips.find((t) => t.id === id)?.name

  return (
    <div className="page full">
      <div className="map-toolbar">
        <select value={source} onChange={(e) => setSource(e.target.value)}>
          <option value="all">Everything</option>
          <option value="wishlist">Wishlist only</option>
          {trips.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name} ({tripStatus(t)})
            </option>
          ))}
        </select>
        <div className="chips">
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              className={`chip ${cats.has(c.id) ? 'active' : ''}`}
              onClick={() => {
                const next = new Set(cats)
                if (next.has(c.id)) next.delete(c.id)
                else next.add(c.id)
                setCats(next)
              }}
            >
              {c.emoji} {c.label}
            </button>
          ))}
        </div>
        <span className="muted small">{pins.length} pins</span>
      </div>
      <div className="map-wrap">
        <MapContainer center={[30, 0]} zoom={2} scrollWheelZoom className="map">
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <FitBounds pins={pins} />
          {pins.map((p) => (
            <Marker key={p.key} position={[p.lat, p.lng]} icon={pinIcon(p.category, p.source === 'wishlist')}>
              <Popup>
                <strong>{p.name}</strong>
                <br />
                <span className="muted">
                  {p.source === 'wishlist' ? 'Wishlist' : tripName(p.tripId)}
                  {p.visited && ' · visited ✓'}
                </span>
                <br />
                {p.tripId && <Link to={`/trips/${p.tripId}`}>Open trip</Link>}
                {p.placeKey && (
                  <>
                    {p.tripId && ' · '}
                    <Link to={`/place/${p.placeKey}`}>Reviews</Link>
                  </>
                )}
              </Popup>
            </Marker>
          ))}
        </MapContainer>
      </div>
    </div>
  )
}
