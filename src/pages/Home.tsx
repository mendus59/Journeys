import { Link } from 'react-router-dom'
import { InviteActions } from '../components/Layout'
import { Avatar, Empty } from '../components/ui'
import { useMe } from '../lib/auth'
import { useIncomingInvites, useMyTrips, useSaved } from '../lib/hooks'
import { tripStatus } from '../lib/types'
import { TripCard } from './Trips'

export default function Home() {
  const me = useMe()
  const { data: trips } = useMyTrips(me.uid)
  const { data: saved } = useSaved(me.uid)
  const { pending } = useIncomingInvites(me.email)
  const upcoming = trips.filter((t) => tripStatus(t) !== 'past')
  const past = trips.filter((t) => tripStatus(t) === 'past')
  const next = upcoming[0]
  const daysUntil = next ? Math.ceil((+new Date(next.startDate + 'T00:00:00') - Date.now()) / 86400000) : null

  return (
    <div className="page">
      <h1>Hi, {me.displayName.split(' ')[0]} 👋</h1>
      {next && (
        <p className="lead">
          {daysUntil! <= 0 ? (
            <>
              You're on <Link to={`/trips/${next.id}`}>{next.name}</Link> right now. Enjoy!
            </>
          ) : (
            <>
              <strong>{daysUntil}</strong> day{daysUntil === 1 ? '' : 's'} until <Link to={`/trips/${next.id}`}>{next.name}</Link>.
            </>
          )}
        </p>
      )}

      {pending.length > 0 && (
        <section className="card stack">
          <h2>Invites</h2>
          {pending.map((i) => (
            <div key={i.id} className="row between wrap">
              <span className="row">
                <Avatar name={i.fromName} photoURL={i.fromPhotoURL} size={28} />
                {i.type === 'friend' ? `${i.fromName} wants to be friends` : `${i.fromName} invited you to ${i.tripName}`}
              </span>
              <InviteActions invite={i} />
            </div>
          ))}
        </section>
      )}

      <div className="stats">
        <Link to="/trips" className="stat card">
          <strong>{upcoming.length}</strong>
          <span>upcoming trips</span>
        </Link>
        <Link to="/timeline" className="stat card">
          <strong>{past.length}</strong>
          <span>trips taken</span>
        </Link>
        <Link to="/wishlist" className="stat card">
          <strong>{saved.length}</strong>
          <span>places saved</span>
        </Link>
      </div>

      <div className="row between">
        <h2>Coming up</h2>
        <Link to="/trips">All trips →</Link>
      </div>
      {upcoming.length ? (
        <div className="grid">{upcoming.slice(0, 6).map((t) => <TripCard key={t.id} trip={t} />)}</div>
      ) : (
        <Empty>
          No trips planned. <Link to="/trips">Plan one</Link> or add dream destinations to your <Link to="/wishlist">wishlist</Link>.
        </Empty>
      )}
    </div>
  )
}
