import { useState, type FormEvent } from 'react'
import { searchPlaces, type GeoResult } from '../lib/geocode'
import { CATEGORIES, RENTAL_PROVIDERS, type Category, type SavedItem } from '../lib/types'

export type ItemDraft = Omit<SavedItem, 'id' | 'placeKey' | 'addedBy' | 'addedByName' | 'createdAt'>

interface Props {
  onSubmit: (item: ItemDraft) => Promise<unknown>
  onDone: () => void
  defaultCategory?: Category
  near?: { lat: number; lng: number } | null
  /** Wishlist destinations this item can be attached to. */
  destinations?: { id: string; name: string }[]
  defaultDestinationId?: string | null
}

export default function AddItemForm({ onSubmit, onDone, defaultCategory = 'attraction', near, destinations, defaultDestinationId }: Props) {
  const [q, setQ] = useState('')
  const [results, setResults] = useState<GeoResult[] | null>(null)
  const [searching, setSearching] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [picked, setPicked] = useState<GeoResult | null>(null)

  const [name, setName] = useState('')
  const [category, setCategory] = useState<Category>(defaultCategory)
  const [address, setAddress] = useState('')
  const [url, setUrl] = useState('')
  const [notes, setNotes] = useState('')
  const [provider, setProvider] = useState<string>('Airbnb')
  const [destId, setDestId] = useState<string>(defaultDestinationId ?? '')

  async function doSearch(e: FormEvent) {
    e.preventDefault()
    if (!q.trim()) return
    setSearching(true)
    setError(null)
    try {
      setResults(await searchPlaces(q.trim(), near))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSearching(false)
    }
  }

  function pick(r: GeoResult) {
    setPicked(r)
    setName(r.name)
    setAddress(r.address)
    setCategory(r.guessedCategory === 'other' ? category : r.guessedCategory)
    setResults(null)
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return setError('Give it a name.')
    setSaving(true)
    setError(null)
    try {
      await onSubmit({
        name: name.trim(),
        category,
        address: address.trim() || null,
        lat: picked?.lat ?? null,
        lng: picked?.lng ?? null,
        url: url.trim() || null,
        source: picked ? 'osm' : 'manual',
        sourceId: picked?.sourceId ?? null,
        notes: notes.trim(),
        provider: category === 'rental' ? provider : null,
        nearDestinationId: category !== 'destination' && destId ? destId : null,
      })
      onDone()
    } catch (err) {
      setError((err as Error).message)
      setSaving(false)
    }
  }

  return (
    <div className="stack">
      <form className="row" onSubmit={doSearch}>
        <input
          className="grow"
          placeholder="Search a place, restaurant, hotel, city…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          autoFocus
        />
        <button className="btn" disabled={searching}>
          {searching ? 'Searching…' : 'Search'}
        </button>
      </form>
      {results && (
        <ul className="results">
          {results.length === 0 && <li className="muted">No matches. Fill in the details below instead.</li>}
          {results.map((r) => (
            <li key={r.sourceId}>
              <button type="button" onClick={() => pick(r)}>
                <strong>{r.name}</strong>
                <span className="muted small">{r.address}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="muted small">
        {picked ? '📍 Location set from search, so it will show on the map.' : 'Search to pin it on the map, or just enter details.'}
      </p>
      <form className="stack" onSubmit={save}>
        <div className="chips">
          {CATEGORIES.map((c) => (
            <button
              type="button"
              key={c.id}
              className={`chip ${category === c.id ? 'active' : ''}`}
              onClick={() => setCategory(c.id)}
            >
              {c.emoji} {c.label}
            </button>
          ))}
        </div>
        <label>
          Name
          <input value={name} onChange={(e) => setName(e.target.value)} required />
        </label>
        {category === 'rental' && (
          <label>
            Type of stay
            <select value={provider} onChange={(e) => setProvider(e.target.value)}>
              {RENTAL_PROVIDERS.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
        )}
        <label>
          Link <span className="muted">(listing, website, menu…)</span>
          <input type="url" placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} />
        </label>
        <label>
          Address
          <input value={address} onChange={(e) => setAddress(e.target.value)} />
        </label>
        {destinations && destinations.length > 0 && category !== 'destination' && (
          <label>
            Near destination
            <select value={destId} onChange={(e) => setDestId(e.target.value)}>
              <option value="">None</option>
              {destinations.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Notes
          <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Why it's on the list…" />
        </label>
        {error && <p className="error">{error}</p>}
        <div className="row end">
          <button type="button" className="btn ghost" onClick={onDone}>
            Cancel
          </button>
          <button className="btn primary" disabled={saving}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </div>
  )
}
