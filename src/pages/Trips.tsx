import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import TimelineImport from '../components/TimelineImport'
import TripForm from '../components/TripForm'
import { Avatar, Empty, Modal, fmtRange } from '../components/ui'
import { useMe } from '../lib/auth'
import { createTrip } from '../lib/db'
import { useMyTrips } from '../lib/hooks'
import { tripStatus, type Trip } from '../lib/types'

export function TripCard({ trip }: { trip: Trip }) {
  const status = tripStatus(trip)
  return (
    <Link to={`/trips/${trip.id}`} className={`card trip-card status-${status}`}>
      <div className="row between">
        <span className={`badge status-badge ${status}`}>{status === 'current' ? 'Happening now' : status === 'past' ? 'Past' : 'Upcoming'}</span>
        <div className="avatars">
          {Object.entries(trip.members)
            .slice(0, 5)
            .map(([uid, m]) => (
              <Avatar key={uid} name={m.name} photoURL={m.photoURL} size={24} />
            ))}
        </div>
      </div>
      <h3>{trip.name}</h3>
      <p className="muted small">
        {trip.destination && <>{trip.destination} · </>}
        {fmtRange(trip.startDate, trip.endDate)}
      </p>
    </Link>
  )
}

export default function Trips() {
  const me = useMe()
  const nav = useNavigate()
  const { data: trips, loading } = useMyTrips(me.uid)
  const [creating, setCreating] = useState<null | 'plan' | 'past'>(null)
  const [importing, setImporting] = useState(false)
  const upcoming = trips.filter((t) => tripStatus(t) !== 'past')
  const past = trips.filter((t) => tripStatus(t) === 'past').reverse()

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Trips</h1>
          <p className="muted">Plan upcoming trips together, or log trips you've already taken.</p>
        </div>
        <div className="row wrap">
          <button className="btn" onClick={() => setImporting(true)}>
            📍 Import from Google Timeline
          </button>
          <button className="btn" onClick={() => setCreating('past')}>
            + Log a past trip
          </button>
          <button className="btn primary" onClick={() => setCreating('plan')}>
            + Plan a trip
          </button>
        </div>
      </div>
      {loading ? (
        <p className="muted">Loading…</p>
      ) : (
        <>
          <h2>Upcoming</h2>
          {upcoming.length ? (
            <div className="grid">{upcoming.map((t) => <TripCard key={t.id} trip={t} />)}</div>
          ) : (
            <Empty>No upcoming trips. Plan one and invite your friends.</Empty>
          )}
          <h2>Past trips</h2>
          {past.length ? (
            <div className="grid">{past.map((t) => <TripCard key={t.id} trip={t} />)}</div>
          ) : (
            <Empty>Log trips you've taken to keep notes and reviews of what you did.</Empty>
          )}
        </>
      )}
      {importing && <TimelineImport onClose={() => setImporting(false)} />}
      {creating && (
        <Modal title={creating === 'past' ? 'Log a past trip' : 'Plan a trip'} onClose={() => setCreating(null)}>
          <TripForm
            past={creating === 'past'}
            onCancel={() => setCreating(null)}
            onSubmit={async (t) => {
              const ref = await createTrip(me, t)
              nav(`/trips/${ref.id}`)
            }}
          />
        </Modal>
      )}
    </div>
  )
}
