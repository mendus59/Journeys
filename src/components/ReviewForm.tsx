import { useState } from 'react'
import { saveReview } from '../lib/db'
import { useMe } from '../lib/auth'
import { usePlaceReviews } from '../lib/hooks'
import type { Category } from '../lib/types'
import { Stars } from './ui'

/** Your note/rating for a business; stored on places/{placeKey}/reviews for future aggregate reviews. */
export default function ReviewForm({
  placeKey,
  placeName,
  category,
  tripId,
  visitedOn,
  onDone,
}: {
  placeKey: string
  placeName: string
  category: Category
  tripId: string | null
  visitedOn: string | null
  onDone?: () => void
}) {
  const me = useMe()
  const { data: reviews, loading } = usePlaceReviews(placeKey)
  const mine = reviews.find((r) => r.id === `${me.uid}_${tripId ?? 'general'}`)
  const [rating, setRating] = useState<number | null>(null)
  const [text, setText] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  const r = rating === null ? (mine?.rating ?? null) : rating || null
  const t = text ?? mine?.text ?? ''

  async function save() {
    setSaving(true)
    await saveReview(placeKey, me, { rating: r, text: t, tripId, visitedOn, placeName, category })
    setSaving(false)
    setSaved(true)
    onDone?.()
  }

  if (loading) return <p className="muted">Loading…</p>
  return (
    <div className="stack">
      <Stars value={r} onChange={(v) => { setRating(v ?? 0); setSaved(false) }} />
      <textarea
        rows={4}
        placeholder="What did you think? What did you order, tips for next time…"
        value={t}
        onChange={(e) => { setText(e.target.value); setSaved(false) }}
      />
      <div className="row end">
        {saved && <span className="muted small">Saved ✓</span>}
        <button className="btn primary" onClick={save} disabled={saving}>
          {saving ? 'Saving…' : 'Save review'}
        </button>
      </div>
    </div>
  )
}
