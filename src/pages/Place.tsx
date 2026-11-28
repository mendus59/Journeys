import { Link, useParams } from 'react-router-dom'
import ReviewForm from '../components/ReviewForm'
import { CategoryBadge, Empty, Stars } from '../components/ui'
import { useMe } from '../lib/auth'
import { useDoc, usePlaceReviews } from '../lib/hooks'
import type { PlaceRecord } from '../lib/types'

/** A business/place page showing everyone's notes & ratings (the start of collective reviews). */
export default function Place() {
  const { key = '' } = useParams()
  const me = useMe()
  const { data: place, loading } = useDoc<PlaceRecord & { id: string }>(`places/${key}`)
  const { data: reviews } = usePlaceReviews(key)
  if (loading) return <p className="page muted">Loading…</p>
  if (!place) return <div className="page"><Empty>Place not found.</Empty></div>
  const rated = reviews.filter((r) => r.rating)
  const avg = rated.length ? rated.reduce((a, r) => a + (r.rating ?? 0), 0) / rated.length : null
  const others = reviews.filter((r) => r.text || r.rating).sort((a, b) => (b.updatedAt?.seconds ?? 0) - (a.updatedAt?.seconds ?? 0))

  return (
    <div className="page narrow">
      <CategoryBadge category={place.category} />
      <h1>{place.name}</h1>
      {place.address && <p className="muted">{place.address}</p>}
      <div className="row wrap">
        {place.url && (
          <a href={place.url} target="_blank" rel="noreferrer">
            Website / listing ↗
          </a>
        )}
        {place.lat != null && (
          <a href={`https://www.openstreetmap.org/?mlat=${place.lat}&mlon=${place.lng}#map=17/${place.lat}/${place.lng}`} target="_blank" rel="noreferrer">
            View on map ↗
          </a>
        )}
      </div>
      {avg != null && (
        <p className="row">
          <Stars value={Math.round(avg)} /> <strong>{avg.toFixed(1)}</strong>
          <span className="muted">from {rated.length} rating{rated.length > 1 ? 's' : ''}</span>
        </p>
      )}
      <h2>Your general review</h2>
      <div className="card">
        <ReviewForm placeKey={key} placeName={place.name} category={place.category} tripId={null} visitedOn={null} />
      </div>
      <h2>All notes & reviews</h2>
      {others.length === 0 ? (
        <Empty>No reviews yet.</Empty>
      ) : (
        <div className="stack">
          {others.map((r) => (
            <div key={r.id} className="card">
              <div className="row between">
                <strong>{r.uid === me.uid ? 'You' : r.userName}</strong>
                {r.rating ? <Stars value={r.rating} /> : null}
              </div>
              {r.tripId && (
                <p className="muted small">
                  From a trip{r.visitedOn && ` on ${r.visitedOn}`}
                  {r.uid === me.uid && <> · <Link to={`/trips/${r.tripId}`}>open</Link></>}
                </p>
              )}
              {r.text && <p className="notes">{r.text}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
