import { Link } from 'react-router-dom'
import { Avatar, Empty, fmtRange } from '../components/ui'
import { useMe } from '../lib/auth'
import { useMyTrips } from '../lib/hooks'
import { tripStatus } from '../lib/types'

export default function Timeline() {
  const me = useMe()
  const { data: trips, loading } = useMyTrips(me.uid)
  const sorted = [...trips].sort((a, b) => b.startDate.localeCompare(a.startDate))
  const byYear = new Map<string, typeof sorted>()
  for (const t of sorted) byYear.set(t.startDate.slice(0, 4), [...(byYear.get(t.startDate.slice(0, 4)) ?? []), t])
  const today = new Date().toISOString().slice(0, 10)
  let nowMarkerShown = false

  return (
    <div className="page narrow">
      <h1>Timeline</h1>
      <p className="muted">Every trip you've planned and taken, newest first.</p>
      {loading ? (
        <p className="muted">Loading…</p>
      ) : !sorted.length ? (
        <Empty>No trips yet.</Empty>
      ) : (
        <div className="timeline">
          {[...byYear.entries()].map(([year, list]) => (
            <section key={year}>
              <h2 className="year">{year}</h2>
              {list.map((t) => {
                const status = tripStatus(t)
                const showNow = !nowMarkerShown && t.startDate <= today
                if (showNow) nowMarkerShown = true
                const nights = Math.round((+new Date(t.endDate) - +new Date(t.startDate)) / 86400000)
                return (
                  <div key={t.id}>
                    {showNow && <div className="now-marker">Today</div>}
                    <Link to={`/trips/${t.id}`} className={`tl-item ${status}`}>
                      <span className="tl-dot" />
                      <div className="card">
                        <div className="row between">
                          <h3>{t.name}</h3>
                          <span className={`badge status-badge ${status}`}>{status === 'current' ? 'Now' : status}</span>
                        </div>
                        <p className="muted small">
                          {t.destination && <>{t.destination} · </>}
                          {fmtRange(t.startDate, t.endDate)} · {nights === 0 ? 'day trip' : `${nights} night${nights > 1 ? 's' : ''}`}
                        </p>
                        <div className="avatars">
                          {Object.entries(t.members).map(([uid, m]) => (
                            <Avatar key={uid} name={m.name} photoURL={m.photoURL} size={22} />
                          ))}
                        </div>
                      </div>
                    </Link>
                  </div>
                )
              })}
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
