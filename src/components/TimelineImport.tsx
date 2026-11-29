import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMe } from '../lib/auth'
import { addTripItem, createTrip, placeKeyFor, saveReview } from '../lib/db'
import { DEMO } from '../lib/demo'
import { reversePlace, type ReverseResult } from '../lib/geocode'
import { useMyTrips } from '../lib/hooks'
import {
  detectTrips,
  getCachedTimeline,
  googleMapsLink,
  parseTimelineJson,
  readTimelineFiles,
  setCachedTimeline,
  suggestPlaces,
  type ParsedTimeline,
  type PlaceSuggestion,
} from '../lib/timeline'
import { CATEGORIES, type Category, type PlaceRecord, type Trip, type TripItem } from '../lib/types'
import { Empty, Modal, Stars, fmtDate, fmtRange } from './ui'

interface Row extends PlaceSuggestion {
  include: boolean
  label: string
  labelEdited: boolean
  category: Category
  categoryEdited: boolean
  rating: number | null
  lookup: 'none' | 'pending' | 'done' | 'failed'
  geo: ReverseResult | null
}

/** Places shorter than this start unticked (fuel stops, quick coffees). Still listed. */
const SHORT_MINUTES = 20

const fmtMinutes = (m: number) => {
  if (m < 60) return `${Math.max(1, Math.round(m))} min`
  const h = Math.floor(m / 60)
  const r = Math.round(m % 60)
  return h >= 24 ? `${Math.round(h / 24)} day${h >= 36 ? 's' : ''}` : r ? `${h} h ${r} min` : `${h} h`
}

/** Clock time as recorded in the export (local to the visit when it has an offset). */
const fmtTime = (ts: string) => {
  const m = ts.match(/T(\d\d):(\d\d)/)
  const local = /[+-]\d\d:?\d\d$/.test(ts) && m ? new Date(2000, 0, 1, +m[1], +m[2]) : new Date(ts)
  return isNaN(+local) ? '' : local.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
}

const mostCommon = (xs: (string | null | undefined)[]) => {
  const n = new Map<string, number>()
  for (const x of xs) if (x) n.set(x, (n.get(x) ?? 0) + 1)
  return [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
}

/** "12 Main St, Santa Fe, NM 87501, USA" → "Santa Fe". Rough, only used to prefill the destination. */
const cityFromAddress = (a: string | null) => {
  const parts = (a ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  if (parts.length < 2) return null
  const c = parts.length >= 4 ? parts[parts.length - 3] : parts[parts.length - 2]
  return c.replace(/\d+/g, '').trim() || null
}

/** A first guess from the name alone, for exports that name places but don't say what they are. */
const NAME_HINTS: [RegExp, Category][] = [
  [/\b(hotel|inn|motel|hostel|lodge|resort|guest ?house|b ?& ?b|airbnb|cabin|campground|camp ?site|ryokan)\b/i, 'rental'],
  [/\b(restaurant|caf[eé]|coffee|kitchen|grill|bar|pub|bistro|diner|bakery|pizz|sushi|ramen|taco|taqueria|tasca|brewery|eatery|steakhouse|pastry)/i, 'restaurant'],
  [/\b(museum|gallery|galleries|tower|castle|cathedral|church|temple|shrine|palace|monument|lookout|viewpoint|park|garden|beach|bridge|market|zoo|aquarium)\b/i, 'attraction'],
  [/\b(trail|hike|springs|spa|tour|tasting|kayak|ski|golf|surf|climb|theat(er|re)|stadium|arena|cinema)\b/i, 'activity'],
]
const categoryFromName = (name: string | null): Category => NAME_HINTS.find(([re]) => name && re.test(name))?.[1] ?? 'other'

function toPlace(r: Row): PlaceRecord {
  const osm = r.geo?.named ? r.geo : null
  return {
    name: r.label.trim() || 'Unnamed place',
    category: r.category,
    address: r.address ?? r.geo?.address ?? null,
    lat: r.lat,
    lng: r.lng,
    url: googleMapsLink(r.placeId, r.lat, r.lng),
    source: osm ? 'osm' : 'manual',
    sourceId: osm?.sourceId ?? null,
  }
}

export default function TimelineImport({ trip, existing = [], onClose }: { trip?: Trip; existing?: TripItem[]; onClose: () => void }) {
  const [timeline, setTimeline] = useState<ParsedTimeline | null>(getCachedTimeline())
  const [step, setStep] = useState<'file' | 'range' | 'pick'>(timeline ? 'range' : 'file')
  const [from, setFrom] = useState(trip?.startDate ?? '')
  const [to, setTo] = useState(trip?.endDate ?? '')
  const [hideHome, setHideHome] = useState(true)

  const suggestions = useMemo(
    () => (step === 'pick' && timeline ? suggestPlaces(timeline.visits, from, to, { hideHomeWork: hideHome }) : []),
    [step, timeline, from, to, hideHome],
  )

  const loaded = (t: ParsedTimeline) => {
    setCachedTimeline(t)
    setTimeline(t)
    setStep('range')
  }

  const title = trip ? `Add places from Google Maps Timeline` : 'Import a trip from Google Maps Timeline'
  return (
    <Modal title={title} onClose={onClose} wide>
      {step === 'file' && <PickFile onLoaded={loaded} />}
      {step === 'range' && timeline && (
        <PickRange
          timeline={timeline}
          trip={trip}
          from={from}
          to={to}
          hideHome={hideHome}
          setFrom={setFrom}
          setTo={setTo}
          setHideHome={setHideHome}
          onNewFile={() => {
            setCachedTimeline(null)
            setTimeline(null)
            setStep('file')
          }}
          onNext={() => setStep('pick')}
        />
      )}
      {step === 'pick' && timeline && (
        <PickPlaces
          suggestions={suggestions}
          trip={trip}
          existing={existing}
          from={from}
          to={to}
          onBack={() => setStep('range')}
          onClose={onClose}
        />
      )}
    </Modal>
  )
}

/* ----------------------------------------------------------- step 1: file */

function PickFile({ onLoaded }: { onLoaded: (t: ParsedTimeline) => void }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [drag, setDrag] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  async function read(files: File[]) {
    if (!files.length) return
    setBusy(true)
    setErr(null)
    try {
      onLoaded(await readTimelineFiles(files))
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  async function sample() {
    const { sampleTimeline } = await import('../lib/timelineSample')
    const { visits, format } = parseTimelineJson(sampleTimeline())
    onLoaded({ visits, formats: [format], files: 1 })
  }

  return (
    <div className="stack">
      <p>
        Google keeps your Timeline on your phone now and doesn't let other apps read it directly, so bring it in as a
        file: export it from Google Maps, then pick it here.
      </p>
      <div className="stack tight tl-howto">
        <details open>
          <summary>
            <strong>Android</strong>
          </summary>
          <ol>
            <li>
              Open <b>Settings</b> → <b>Location</b> → <b>Location services</b> → <b>Timeline</b>. (Or in Google Maps: your
              profile picture → <b>Your Timeline</b> → <b>⋮</b> → <b>Location &amp; privacy settings</b>.)
            </li>
            <li>
              Tap <b>Export Timeline data</b> and save <code>Timeline.json</code>.
            </li>
          </ol>
        </details>
        <details>
          <summary>
            <strong>iPhone</strong>
          </summary>
          <ol>
            <li>
              In Google Maps, tap your profile picture → <b>Your Timeline</b> → <b>⋯</b> → <b>Location &amp; privacy settings</b>.
            </li>
            <li>
              Tap <b>Export Timeline data</b> and save the file to Files.
            </li>
          </ol>
        </details>
        <details>
          <summary>
            <strong>An older Google Takeout download</strong>
          </summary>
          <p className="small">
            If you downloaded Location History from takeout.google.com before Timeline moved to your phone, pick the Takeout{' '}
            <code>.zip</code>, or the monthly files in the <code>Semantic Location History</code> folder.
          </p>
        </details>
      </div>

      <div
        className={`dropzone ${drag ? 'over' : ''}`}
        onDragOver={(e) => {
          e.preventDefault()
          setDrag(true)
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDrag(false)
          read([...e.dataTransfer.files])
        }}
      >
        <input
          ref={input}
          type="file"
          accept=".json,.zip,application/json,application/zip"
          multiple
          hidden
          onChange={(e) => read([...(e.target.files ?? [])])}
        />
        <button className="btn primary" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? 'Reading…' : 'Choose Timeline file'}
        </button>
        <span className="muted small">or drop it here (.json or Takeout .zip)</span>
        {DEMO && (
          <button className="link-btn small" onClick={sample}>
            No file handy? Use a made-up sample
          </button>
        )}
      </div>
      {err && <p className="error">{err}</p>}
      <p className="muted small">
        The file is read in this browser and never uploaded. Only the places you choose to add are saved. Unnamed places are
        looked up by their coordinates on OpenStreetMap.
      </p>
    </div>
  )
}

/* ---------------------------------------------------------- step 2: range */

function PickRange(props: {
  timeline: ParsedTimeline
  trip?: Trip
  from: string
  to: string
  hideHome: boolean
  setFrom: (v: string) => void
  setTo: (v: string) => void
  setHideHome: (v: boolean) => void
  onNewFile: () => void
  onNext: () => void
}) {
  const { timeline, trip, from, to, hideHome, setFrom, setTo, setHideHome, onNewFile, onNext } = props
  const me = useMe()
  const { data: myTrips } = useMyTrips(me.uid)
  const first = timeline.visits[0]?.day ?? ''
  const last = timeline.visits[timeline.visits.length - 1]?.day ?? ''
  const spotted = useMemo(() => (trip ? [] : detectTrips(timeline.visits).slice(0, 10)), [timeline, trip])
  const count = useMemo(
    () => (from && to && from <= to ? suggestPlaces(timeline.visits, from, to, { hideHomeWork: hideHome }).length : null),
    [timeline, from, to, hideHome],
  )
  const loggedAs = (a: string, b: string) => myTrips.find((t) => t.startDate <= b && t.endDate >= a)

  return (
    <div className="stack">
      <div className="row between wrap">
        <span className="muted small">
          {timeline.visits.length.toLocaleString()} visits from {fmtRange(first, last)} · {timeline.formats.join(', ')}
        </span>
        <button className="link-btn small" onClick={onNewFile}>
          Use a different file
        </button>
      </div>

      {spotted.length > 0 && (
        <div className="stack tight">
          <strong>Trips we spotted</strong>
          <span className="muted small">Days you were more than 80 km from home. Pick one, or set your own dates below.</span>
          <ul className="pick-list">
            {spotted.map((s) => {
              const logged = loggedAs(s.from, s.to)
              const on = s.from === from && s.to === to
              return (
                <li key={s.from}>
                  <button
                    className={on ? 'picked' : ''}
                    onClick={() => {
                      setFrom(s.from)
                      setTo(s.to)
                    }}
                  >
                    <strong>{fmtRange(s.from, s.to)}</strong>
                    <span className="muted small">
                      {s.places} place{s.places === 1 ? '' : 's'}
                      {logged && <> · overlaps “{logged.name}”</>}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}

      <div className="row wrap">
        <label className="grow">
          From
          <input type="date" value={from} min={first} max={last} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="grow">
          To
          <input type="date" value={to} min={from || first} max={last} onChange={(e) => setTo(e.target.value)} />
        </label>
      </div>
      <label className="check small">
        <input type="checkbox" checked={hideHome} onChange={(e) => setHideHome(e.target.checked)} />
        Leave out places marked home or work
      </label>
      {trip && (trip.startDate < first || trip.endDate > last) && (
        <p className="muted small">Your file doesn't cover all of this trip's dates.</p>
      )}
      <div className="row end">
        {count !== null && <span className="muted small">{count} place{count === 1 ? '' : 's'} in this range</span>}
        <button className="btn primary" disabled={!count} onClick={onNext}>
          Show places
        </button>
      </div>
    </div>
  )
}

/* --------------------------------------------------------- step 3: places */

function PickPlaces({
  suggestions,
  trip,
  existing,
  from,
  to,
  onBack,
  onClose,
}: {
  suggestions: PlaceSuggestion[]
  trip?: Trip
  existing: TripItem[]
  from: string
  to: string
  onBack: () => void
  onClose: () => void
}) {
  const me = useMe()
  const nav = useNavigate()
  const [rows, setRows] = useState<Row[]>(() =>
    suggestions.map((s) => ({
      ...s,
      include: s.totalMinutes >= SHORT_MINUTES,
      label: s.name ?? '',
      labelEdited: false,
      category: categoryFromName(s.name),
      categoryEdited: false,
      rating: null,
      lookup: s.name ? 'none' : 'pending',
      geo: null,
    })),
  )
  const [name, setName] = useState('')
  const [destination, setDestination] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const patchRow = (key: string, p: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...p } : r)))

  // Look up names for places the export didn't name, one per second, in order.
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      for (const s of suggestions) {
        if (s.name) continue
        if (cancelled) return
        try {
          const geo = await reversePlace(s.lat, s.lng)
          if (cancelled) return
          setRows((rs) =>
            rs.map((r) =>
              r.key !== s.key
                ? r
                : {
                    ...r,
                    geo,
                    lookup: 'done',
                    label: r.labelEdited ? r.label : (geo?.name ?? ''),
                    category:
                      r.categoryEdited || !geo
                        ? r.category
                        : ['destination', 'other'].includes(geo.guessedCategory)
                          ? categoryFromName(geo.name)
                          : geo.guessedCategory,
                  },
            ),
          )
        } catch {
          if (!cancelled) patchRow(s.key, { lookup: 'failed' })
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [suggestions])

  const existingKeys = useMemo(() => new Set(existing.map((i) => i.placeKey)), [existing])
  const existingNames = useMemo(() => new Set(existing.map((i) => i.name.trim().toLowerCase())), [existing])
  const already = (r: Row) => existingKeys.has(placeKeyFor(toPlace(r))) || (!!r.label && existingNames.has(r.label.trim().toLowerCase()))

  const chosen = rows.filter((r) => r.include && !already(r))
  const pending = rows.filter((r) => r.lookup === 'pending').length
  const guessedDestination = mostCommon(rows.filter((r) => r.include).map((r) => r.geo?.locality ?? cityFromAddress(r.address)))
  const dest = destination ?? guessedDestination

  async function save() {
    if (!chosen.length) return setErr('Tick at least one place.')
    if (!trip && !name.trim()) return setErr('Give the trip a name.')
    setSaving(true)
    setErr(null)
    try {
      let tripId = trip?.id
      if (!tripId) {
        const lat = chosen.reduce((a, r) => a + r.lat, 0) / chosen.length
        const lng = chosen.reduce((a, r) => a + r.lng, 0) / chosen.length
        const ref = await createTrip(me, {
          name: name.trim(),
          destination: dest.trim(),
          description: '',
          startDate: from,
          endDate: to,
          lat,
          lng,
        })
        tripId = ref.id
      }
      for (const r of chosen) {
        const place = toPlace(r)
        await addTripItem(me, tripId, {
          ...place,
          notes: '',
          provider: place.category === 'rental' ? 'Other' : null,
          nearDestinationId: null,
          visited: true,
          day: r.firstDay,
        })
        if (r.rating) {
          await saveReview(placeKeyFor(place), me, {
            rating: r.rating,
            text: '',
            tripId,
            visitedOn: r.firstDay,
            placeName: place.name,
            category: place.category,
          })
        }
      }
      onClose()
      if (!trip) nav(`/trips/${tripId}`)
    } catch (e) {
      setErr((e as Error).message)
      setSaving(false)
    }
  }

  const allOn = rows.every((r) => r.include || already(r))
  return (
    <div className="stack">
      {!trip && (
        <div className="row wrap">
          <label className="grow">
            Trip name
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Desert weekend" autoFocus />
          </label>
          <label className="grow">
            Destination
            <input value={dest} onChange={(e) => setDestination(e.target.value)} placeholder="Santa Fe, New Mexico" />
          </label>
        </div>
      )}
      <div className="row between wrap">
        <span className="muted small">
          {fmtRange(from, to)} · {rows.length} place{rows.length === 1 ? '' : 's'}
          {pending > 0 && <> · looking up names ({rows.length - pending}/{rows.length})…</>}
        </span>
        <button className="link-btn small" onClick={() => setRows((rs) => rs.map((r) => ({ ...r, include: !allOn })))}>
          {allOn ? 'Untick all' : 'Tick all'}
        </button>
      </div>

      {rows.length === 0 ? (
        <Empty>No places in this range.</Empty>
      ) : (
        <ul className="tl-rows">
          {rows.map((r) => {
            const dup = already(r)
            return (
              <li key={r.key} className={`tl-row ${r.include && !dup ? '' : 'off'}`}>
                <input
                  type="checkbox"
                  aria-label={`Add ${r.label || 'this place'}`}
                  checked={r.include && !dup}
                  disabled={dup}
                  onChange={(e) => patchRow(r.key, { include: e.target.checked })}
                />
                <div className="stack tight grow">
                  <div className="row wrap">
                    <input
                      className="grow tl-name"
                      value={r.label}
                      placeholder={r.lookup === 'pending' ? 'Looking up…' : 'Name this place'}
                      onChange={(e) => patchRow(r.key, { label: e.target.value, labelEdited: true })}
                    />
                    <select
                      className="tl-cat"
                      value={r.category}
                      onChange={(e) => patchRow(r.key, { category: e.target.value as Category, categoryEdited: true })}
                    >
                      {CATEGORIES.filter((c) => c.id !== 'destination').map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.emoji} {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="row between wrap">
                    <span className="muted small">
                      {fmtDate(r.firstDay)}, {fmtTime(r.firstStart)} · {fmtMinutes(r.totalMinutes)}
                      {r.visits > 1 && <> · {r.visits} visits</>}
                      {dup && <> · already on this trip</>}
                      {' · '}
                      <a href={googleMapsLink(r.placeId, r.lat, r.lng)} target="_blank" rel="noreferrer">
                        Map
                      </a>
                    </span>
                    {!dup && <Stars value={r.rating} onChange={(v) => patchRow(r.key, { rating: v, include: true })} />}
                  </div>
                  {(r.address ?? r.geo?.address) && <span className="muted small clamp">{r.address ?? r.geo?.address}</span>}
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {err && <p className="error">{err}</p>}
      <div className="row between wrap">
        <button className="btn ghost" onClick={onBack} disabled={saving}>
          ← Dates
        </button>
        <button className="btn primary" onClick={save} disabled={saving || !chosen.length}>
          {saving
            ? 'Saving…'
            : trip
              ? `Add ${chosen.length} place${chosen.length === 1 ? '' : 's'}`
              : `Create trip with ${chosen.length} place${chosen.length === 1 ? '' : 's'}`}
        </button>
      </div>
      <p className="muted small">Places are added as things you did, with the stars you give them. You can write reviews on the trip afterwards.</p>
    </div>
  )
}
