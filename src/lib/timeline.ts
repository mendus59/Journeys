/**
 * Reads Google Maps Timeline exports in the browser. Nothing here uploads the file.
 *
 * Google moved Timeline onto people's phones in 2024-25 and has no web API for it, so the
 * only way in is a file the person exports themselves. Supported shapes:
 *  - Android "Timeline.json" (Settings / Maps → Timeline → Export): { semanticSegments: [{ visit: { topCandidate } }] }
 *  - iPhone "location-history.json" (Maps → Your Timeline → Export): [{ visit: { topCandidate: { placeLocation: "geo:lat,lng" } } }]
 *  - Older Google Takeout "Semantic Location History" monthly files: { timelineObjects: [{ placeVisit }] },
 *    on their own or inside the Takeout .zip.
 */

export interface TimelineVisit {
  start: string // ISO timestamp
  end: string
  /** yyyy-mm-dd of the start, in the local time of the visit where the export records it */
  day: string
  lat: number
  lng: number
  placeId: string | null
  name: string | null
  address: string | null
  /** HOME, WORK, INFERRED_HOME, ... upper-cased, or null */
  semanticType: string | null
}

export interface ParsedTimeline {
  visits: TimelineVisit[]
  formats: string[]
  files: number
}

type Json = Record<string, unknown>
const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' && v ? v : null)

const pad = (n: number) => String(n).padStart(2, '0')
const localDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** The calendar day a timestamp falls on: as written when it carries a local offset, else in this browser's zone. */
export function dayOf(ts: string): string {
  if (/^\d{4}-\d\d-\d\dT[^Z]*[+-]\d\d:?\d\d$/.test(ts)) return ts.slice(0, 10)
  const d = new Date(ts)
  return isNaN(+d) ? ts.slice(0, 10) : localDay(d)
}

/** "47.6062°, -122.3321°", "geo:47.6062,-122.3321" or { latLng: "..." } → coordinates. */
function parseLatLng(v: unknown): { lat: number; lng: number } | null {
  if (isObj(v)) return parseLatLng(v.latLng ?? v.point)
  const s = str(v)
  if (!s) return null
  const m = s.replace(/^geo:/, '').match(/(-?\d+(?:\.\d+)?)°?\s*,\s*(-?\d+(?:\.\d+)?)/)
  if (!m) return null
  const lat = parseFloat(m[1])
  const lng = parseFloat(m[2])
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null
}

const normType = (v: unknown) => {
  const s = str(v)
  return s ? s.toUpperCase().replace(/^TYPE_/, '') : null
}

function makeVisit(
  start: string | null,
  end: string | null,
  loc: { lat: number; lng: number } | null,
  extra: Pick<TimelineVisit, 'placeId' | 'name' | 'address' | 'semanticType'>,
): TimelineVisit | null {
  if (!start || !loc) return null
  return { start, end: end ?? start, day: dayOf(start), ...loc, ...extra }
}

/** Android and iPhone on-device exports. */
function fromSegment(seg: unknown): TimelineVisit | null {
  if (!isObj(seg) || !isObj(seg.visit)) return null
  const top = seg.visit.topCandidate
  if (!isObj(top)) return null
  return makeVisit(str(seg.startTime), str(seg.endTime), parseLatLng(top.placeLocation), {
    placeId: str(top.placeId) ?? str(top.placeID),
    name: null,
    address: null,
    semanticType: normType(top.semanticType),
  })
}

const msToIso = (v: unknown) => {
  const n = typeof v === 'string' ? Number(v) : typeof v === 'number' ? v : NaN
  return isFinite(n) && n > 0 ? new Date(n).toISOString() : null
}

/** Takeout Semantic Location History. */
function fromPlaceVisit(o: unknown): TimelineVisit | null {
  if (!isObj(o) || !isObj(o.placeVisit)) return null
  const pv = o.placeVisit
  const loc = isObj(pv.location) ? pv.location : {}
  const dur = isObj(pv.duration) ? pv.duration : {}
  const lat = Number(loc.latitudeE7) / 1e7
  const lng = Number(loc.longitudeE7) / 1e7
  const ok = isFinite(lat) && isFinite(lng) && !(lat === 0 && lng === 0)
  return makeVisit(
    str(dur.startTimestamp) ?? msToIso(dur.startTimestampMs),
    str(dur.endTimestamp) ?? msToIso(dur.endTimestampMs),
    ok ? { lat, lng } : null,
    {
      placeId: str(loc.placeId),
      name: str(loc.name),
      address: str(loc.address),
      semanticType: normType(loc.semanticType),
    },
  )
}

/** Pulls the visits out of one parsed JSON document. Throws a readable error for files it doesn't recognise. */
export function parseTimelineJson(json: unknown): { visits: TimelineVisit[]; format: string } {
  const keep = (v: (TimelineVisit | null)[]) => v.filter((x): x is TimelineVisit => x !== null)
  if (isObj(json) && Array.isArray(json.semanticSegments)) {
    return { visits: keep(json.semanticSegments.map(fromSegment)), format: 'Android Timeline export' }
  }
  if (Array.isArray(json) && json.some((s) => isObj(s) && ('visit' in s || 'activity' in s || 'timelinePath' in s))) {
    return { visits: keep(json.map(fromSegment)), format: 'iPhone Timeline export' }
  }
  if (isObj(json) && Array.isArray(json.timelineObjects)) {
    return { visits: keep(json.timelineObjects.map(fromPlaceVisit)), format: 'Google Takeout (Semantic Location History)' }
  }
  if (isObj(json) && Array.isArray(json.locations)) {
    throw new Error(
      'This is a raw location file (Records.json) with no places in it. Pick the files in the "Semantic Location History" folder instead, or the whole Takeout .zip.',
    )
  }
  throw new Error("This doesn't look like a Google Maps Timeline export.")
}

/** Reads the files the person picked: .json exports and/or a Takeout .zip. */
export async function readTimelineFiles(files: File[]): Promise<ParsedTimeline> {
  const visits: TimelineVisit[] = []
  const formats = new Set<string>()
  const errors: string[] = []
  let count = 0

  const take = (name: string, text: string) => {
    try {
      const r = parseTimelineJson(JSON.parse(text))
      visits.push(...r.visits)
      formats.add(r.format)
      count++
    } catch (e) {
      errors.push(`${name}: ${e instanceof SyntaxError ? 'not valid JSON' : (e as Error).message}`)
    }
  }

  for (const f of files) {
    if (/\.zip$/i.test(f.name) || f.type.includes('zip')) {
      const { unzipSync, strFromU8 } = await import('fflate')
      const entries = unzipSync(new Uint8Array(await f.arrayBuffer()), {
        // Only the per-month place files and on-device exports; skip the huge raw Records.json.
        filter: (e) => /\.json$/i.test(e.name) && !/records\.json$/i.test(e.name) && !/settings\.json$/i.test(e.name),
      })
      const names = Object.keys(entries).filter((n) => /semantic location history|timeline|location-history/i.test(n))
      for (const n of names) take(n, strFromU8(entries[n]))
      if (!names.length) errors.push(`${f.name}: no Timeline files found in this .zip.`)
    } else {
      take(f.name, await f.text())
    }
  }

  if (!visits.length) throw new Error(errors[0] ?? 'No visits found in that file.')
  visits.sort((a, b) => a.start.localeCompare(b.start))
  return { visits, formats: [...formats], files: count }
}

/* ------------------------------------------------------------- analysis */

const HOMEISH = new Set(['HOME', 'WORK', 'INFERRED_HOME', 'INFERRED_WORK'])
export const isHomeOrWork = (v: TimelineVisit) => !!v.semanticType && HOMEISH.has(v.semanticType)

export const minutes = (v: Pick<TimelineVisit, 'start' | 'end'>) => Math.max(0, (Date.parse(v.end) - Date.parse(v.start)) / 60000)

/** Distance in km. */
export function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = (d: number) => (d * Math.PI) / 180
  const dLat = r(b.lat - a.lat)
  const dLng = r(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(h))
}

const placeGroupKey = (v: TimelineVisit) => v.placeId ?? `${v.lat.toFixed(4)},${v.lng.toFixed(4)}`

/** One place visited during a date range, with every visit to it merged. */
export interface PlaceSuggestion {
  key: string
  lat: number
  lng: number
  placeId: string | null
  name: string | null
  address: string | null
  semanticType: string | null
  firstDay: string
  firstStart: string
  visits: number
  totalMinutes: number
}

export function suggestPlaces(
  visits: TimelineVisit[],
  from: string,
  to: string,
  { hideHomeWork = true, minMinutes = 0 }: { hideHomeWork?: boolean; minMinutes?: number } = {},
): PlaceSuggestion[] {
  const groups = new Map<string, PlaceSuggestion>()
  for (const v of visits) {
    if (v.day < from || v.day > to) continue
    if (hideHomeWork && isHomeOrWork(v)) continue
    const key = placeGroupKey(v)
    const g = groups.get(key)
    if (g) {
      g.visits++
      g.totalMinutes += minutes(v)
      g.name ??= v.name
      g.address ??= v.address
    } else {
      groups.set(key, {
        key,
        lat: v.lat,
        lng: v.lng,
        placeId: v.placeId,
        name: v.name,
        address: v.address,
        semanticType: v.semanticType,
        firstDay: v.day,
        firstStart: v.start,
        visits: 1,
        totalMinutes: minutes(v),
      })
    }
  }
  return [...groups.values()].filter((g) => g.totalMinutes >= minMinutes).sort((a, b) => a.firstStart.localeCompare(b.firstStart))
}

/** Where the person lives: a HOME-tagged place if there is one, else where they spent the most time. */
export function guessHome(visits: TimelineVisit[]): { lat: number; lng: number } | null {
  const tally = new Map<string, { lat: number; lng: number; score: number }>()
  for (const v of visits) {
    const key = placeGroupKey(v)
    const t = tally.get(key) ?? { lat: v.lat, lng: v.lng, score: 0 }
    const home = v.semanticType === 'HOME' || v.semanticType === 'INFERRED_HOME'
    t.score += home ? 1e7 : minutes(v)
    tally.set(key, t)
  }
  let best: { lat: number; lng: number; score: number } | null = null
  for (const t of tally.values()) if (!best || t.score > best.score) best = t
  return best && { lat: best.lat, lng: best.lng }
}

export interface DetectedTrip {
  from: string
  to: string
  places: number
  /** A visit far from home, to centre the trip on. */
  farthest: { lat: number; lng: number }
}

const addDays = (day: string, n: number) => {
  const d = new Date(day + 'T12:00:00')
  d.setDate(d.getDate() + n)
  return localDay(d)
}

/** Runs of days with a visit at least `awayKm` from home, newest first. A single day with no visits doesn't break a run. */
export function detectTrips(visits: TimelineVisit[], awayKm = 80): DetectedTrip[] {
  const home = guessHome(visits)
  if (!home) return []
  const away = new Map<string, { far: TimelineVisit; dist: number; keys: Set<string> }>()
  for (const v of visits) {
    const d = km(home, v)
    if (d < awayKm) continue
    const a = away.get(v.day) ?? { far: v, dist: d, keys: new Set<string>() }
    if (d > a.dist) Object.assign(a, { far: v, dist: d })
    a.keys.add(placeGroupKey(v))
    away.set(v.day, a)
  }
  const days = [...away.keys()].sort()
  const trips: DetectedTrip[] = []
  let run: string[] = []
  const flush = () => {
    if (!run.length) return
    const keys = new Set(run.flatMap((d) => [...away.get(d)!.keys]))
    const far = run.map((d) => away.get(d)!).sort((a, b) => b.dist - a.dist)[0].far
    trips.push({ from: run[0], to: run[run.length - 1], places: keys.size, farthest: { lat: far.lat, lng: far.lng } })
    run = []
  }
  for (const d of days) {
    if (run.length && d > addDays(run[run.length - 1], 2)) flush()
    run.push(d)
  }
  flush()
  return trips.reverse()
}

/* ------------------------------------------------------------- session cache */

/** Keeps the last file in memory (never stored) so it can be reused for several trips without re-picking it. */
let cached: ParsedTimeline | null = null
export const getCachedTimeline = () => cached
export const setCachedTimeline = (t: ParsedTimeline | null) => {
  cached = t
}

export const googleMapsLink = (placeId: string | null, lat: number, lng: number) =>
  placeId
    ? `https://www.google.com/maps/search/?api=1&query=${lat},${lng}&query_place_id=${encodeURIComponent(placeId)}`
    : `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`
