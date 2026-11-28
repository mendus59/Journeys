import { useState, type FormEvent } from 'react'
import { searchPlaces } from '../lib/geocode'
import type { Trip } from '../lib/types'

type TripDraft = Pick<Trip, 'name' | 'destination' | 'description' | 'startDate' | 'endDate' | 'lat' | 'lng'>

export default function TripForm({
  initial,
  past,
  onSubmit,
  onCancel,
}: {
  initial?: Partial<TripDraft>
  past?: boolean
  onSubmit: (t: TripDraft) => Promise<unknown>
  onCancel: () => void
}) {
  const [name, setName] = useState(initial?.name ?? '')
  const [destination, setDestination] = useState(initial?.destination ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [startDate, setStart] = useState(initial?.startDate ?? '')
  const [endDate, setEnd] = useState(initial?.endDate ?? '')
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const today = new Date().toISOString().slice(0, 10)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (endDate < startDate) return setErr('End date must be after the start date.')
    if (past && endDate >= today) return setErr('A past trip should end before today.')
    setSaving(true)
    setErr(null)
    let lat = initial?.lat ?? null
    let lng = initial?.lng ?? null
    if (destination && destination !== initial?.destination) {
      try {
        const [hit] = await searchPlaces(destination)
        lat = hit?.lat ?? null
        lng = hit?.lng ?? null
      } catch {
        /* map pin is optional */
      }
    }
    try {
      await onSubmit({ name: name.trim(), destination: destination.trim(), description: description.trim(), startDate, endDate, lat, lng })
    } catch (e) {
      setErr((e as Error).message)
      setSaving(false)
    }
  }

  return (
    <form className="stack" onSubmit={submit}>
      <label>
        Trip name
        <input value={name} onChange={(e) => setName(e.target.value)} required placeholder="Summer in Portugal" autoFocus />
      </label>
      <label>
        Destination
        <input value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="Lisbon, Portugal" />
      </label>
      <div className="row">
        <label className="grow">
          Start
          <input type="date" value={startDate} onChange={(e) => setStart(e.target.value)} required max={past ? today : undefined} />
        </label>
        <label className="grow">
          End
          <input type="date" value={endDate} onChange={(e) => setEnd(e.target.value)} required min={startDate || undefined} />
        </label>
      </div>
      <label>
        Description
        <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
      </label>
      {err && <p className="error">{err}</p>}
      <div className="row end">
        <button type="button" className="btn ghost" onClick={onCancel}>
          Cancel
        </button>
        <button className="btn primary" disabled={saving}>
          {saving ? 'Saving…' : 'Save trip'}
        </button>
      </div>
    </form>
  )
}
