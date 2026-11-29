import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import AddItemForm from '../components/AddItemForm'
import ItemCard from '../components/ItemCard'
import ReviewForm from '../components/ReviewForm'
import TimelineImport from '../components/TimelineImport'
import TripForm from '../components/TripForm'
import { Avatar, Empty, Modal, fmtRange } from '../components/ui'
import { useMe } from '../lib/auth'
import {
  addTripItem,
  deleteInvite,
  deleteTrip,
  deleteTripItem,
  leaveTrip,
  sendTripInvite,
  updateTrip,
  updateTripItem,
  vote,
} from '../lib/db'
import { useDoc, useFriends, useSaved, useSentInvites, useTripItems } from '../lib/hooks'
import { CATEGORIES, tripStatus, type Category, type Trip, type TripItem } from '../lib/types'

const score = (i: TripItem) => Object.values(i.votes ?? {}).reduce<number>((a, b) => a + b, 0)

export default function TripDetail() {
  const { id = '' } = useParams()
  const me = useMe()
  const nav = useNavigate()
  const { data: trip, loading } = useDoc<Trip>(`trips/${id}`)
  const { data: items } = useTripItems(id)
  const [tab, setTab] = useState<Category | 'all'>('all')
  const [adding, setAdding] = useState(false)
  const [fromWishlist, setFromWishlist] = useState(false)
  const [fromTimeline, setFromTimeline] = useState(false)
  const [editing, setEditing] = useState(false)
  const [inviting, setInviting] = useState(false)
  const [reviewing, setReviewing] = useState<TripItem | null>(null)

  const sorted = useMemo(
    () => items.filter((i) => tab === 'all' || i.category === tab).sort((a, b) => score(b) - score(a)),
    [items, tab],
  )

  if (loading) return <p className="page muted">Loading…</p>
  if (!trip || !trip.memberUids.includes(me.uid))
    return (
      <div className="page">
        <Empty>
          This trip doesn't exist or you're not a member. <Link to="/trips">Back to trips</Link>
        </Empty>
      </div>
    )

  const status = tripStatus(trip)
  const isOwner = trip.ownerUid === me.uid
  const near = trip.lat != null && trip.lng != null ? { lat: trip.lat, lng: trip.lng } : null

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <Link to="/trips" className="small">
            ← Trips
          </Link>
          <h1>{trip.name}</h1>
          <p className="muted">
            {trip.destination && <>{trip.destination} · </>}
            {fmtRange(trip.startDate, trip.endDate)}
          </p>
          {trip.description && <p>{trip.description}</p>}
        </div>
        <div className="row wrap">
          <button className="btn" onClick={() => setEditing(true)}>
            Edit
          </button>
          {isOwner ? (
            <button
              className="btn ghost danger"
              onClick={async () => {
                if (!confirm('Delete this trip for everyone?')) return
                await deleteTrip(trip.id)
                nav('/trips')
              }}
            >
              Delete
            </button>
          ) : (
            <button
              className="btn ghost danger"
              onClick={async () => {
                if (!confirm('Leave this trip?')) return
                await leaveTrip(trip.id, me.uid)
                nav('/trips')
              }}
            >
              Leave
            </button>
          )}
        </div>
      </div>

      <div className="trip-layout">
        <div className="stack">
          <div className="row between wrap">
            <div className="chips">
              <button className={`chip ${tab === 'all' ? 'active' : ''}`} onClick={() => setTab('all')}>
                All ({items.length})
              </button>
              {CATEGORIES.filter((c) => c.id !== 'destination').map((c) => {
                const n = items.filter((i) => i.category === c.id).length
                return (
                  <button key={c.id} className={`chip ${tab === c.id ? 'active' : ''}`} onClick={() => setTab(c.id)}>
                    {c.emoji} {c.label} {n > 0 && `(${n})`}
                  </button>
                )
              })}
            </div>
            <div className="row wrap">
              {status !== 'upcoming' && (
                <button className="btn" onClick={() => setFromTimeline(true)} title="Suggest places from your Google Maps Timeline">
                  📍 From Timeline
                </button>
              )}
              <button className="btn" onClick={() => setFromWishlist(true)}>
                From wishlist
              </button>
              <button className="btn primary" onClick={() => setAdding(true)}>
                + Add idea
              </button>
            </div>
          </div>

          {sorted.length === 0 ? (
            <Empty>
              {status === 'past'
                ? 'Add the places you went, ate at and stayed. Then leave notes and reviews.'
                : 'Add things you want to do, places to stay and restaurants. Everyone on the trip can vote 👍 or 👎.'}
            </Empty>
          ) : (
            sorted.map((i) => (
              <ItemCard
                key={i.id}
                item={i}
                onEditNotes={(notes) => updateTripItem(trip.id, i.id, { notes })}
                onDelete={i.addedBy === me.uid || isOwner ? () => deleteTripItem(trip.id, i.id) : undefined}
                footer={
                  status !== 'upcoming' && (
                    <>
                      <label className="check small">
                        <input
                          type="checkbox"
                          checked={!!i.visited}
                          onChange={(e) => updateTripItem(trip.id, i.id, { visited: e.target.checked })}
                        />
                        We did this
                      </label>
                      <button className="link-btn small" onClick={() => setReviewing(i)}>
                        ✍️ Review
                      </button>
                    </>
                  )
                }
              >
                <Votes trip={trip} item={i} />
              </ItemCard>
            ))
          )}
        </div>

        <aside className="stack">
          <div className="card">
            <div className="row between">
              <h3>Travelers</h3>
              <button className="btn small" onClick={() => setInviting(true)}>
                + Invite
              </button>
            </div>
            <ul className="people">
              {Object.entries(trip.members).map(([uid, m]) => (
                <li key={uid}>
                  <Avatar name={m.name} photoURL={m.photoURL} size={28} />
                  <span>
                    {m.name}
                    {uid === trip.ownerUid && <span className="muted small"> · organizer</span>}
                  </span>
                </li>
              ))}
            </ul>
            <PendingTripInvites tripId={trip.id} />
          </div>
          <Journal trip={trip} />
        </aside>
      </div>

      {adding && (
        <Modal title="Add an idea" onClose={() => setAdding(false)}>
          <AddItemForm
            near={near}
            onSubmit={(item) => addTripItem(me, trip.id, { ...item, visited: status === 'past' })}
            onDone={() => setAdding(false)}
          />
        </Modal>
      )}
      {fromTimeline && <TimelineImport trip={trip} existing={items} onClose={() => setFromTimeline(false)} />}
      {fromWishlist && <FromWishlist trip={trip} existing={items} onClose={() => setFromWishlist(false)} />}
      {editing && (
        <Modal title="Edit trip" onClose={() => setEditing(false)}>
          <TripForm
            initial={trip}
            onCancel={() => setEditing(false)}
            onSubmit={async (t) => {
              await updateTrip(trip.id, t)
              setEditing(false)
            }}
          />
        </Modal>
      )}
      {inviting && <InviteToTrip trip={trip} onClose={() => setInviting(false)} />}
      {reviewing && (
        <Modal title={`Review: ${reviewing.name}`} onClose={() => setReviewing(null)}>
          <ReviewForm
            placeKey={reviewing.placeKey}
            placeName={reviewing.name}
            category={reviewing.category}
            tripId={trip.id}
            visitedOn={trip.startDate}
            onDone={() => setReviewing(null)}
          />
          <p className="muted small">
            Reviews are saved to the place itself so they can be shared across trips. <Link to={`/place/${reviewing.placeKey}`}>See all reviews</Link>
          </p>
        </Modal>
      )}
    </div>
  )
}

function Votes({ trip, item }: { trip: Trip; item: TripItem }) {
  const me = useMe()
  const votes = item.votes ?? {}
  const ups = Object.entries(votes).filter(([, v]) => v === 1)
  const downs = Object.entries(votes).filter(([, v]) => v === -1)
  const names = (list: [string, number][]) => list.map(([uid]) => trip.members[uid]?.name ?? 'Former member').join(', ')
  return (
    <div className="votes">
      <button
        className={`vote ${votes[me.uid] === 1 ? 'on up' : ''}`}
        onClick={() => vote(trip.id, item, me.uid, 1)}
        title={names(ups) || 'Thumbs up'}
      >
        👍 {ups.length}
      </button>
      <button
        className={`vote ${votes[me.uid] === -1 ? 'on down' : ''}`}
        onClick={() => vote(trip.id, item, me.uid, -1)}
        title={names(downs) || 'Thumbs down'}
      >
        👎 {downs.length}
      </button>
    </div>
  )
}

function Journal({ trip }: { trip: Trip }) {
  const [text, setText] = useState(trip.journal ?? '')
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle')
  useEffect(() => setText(trip.journal ?? ''), [trip.journal])
  const save = async () => {
    if (text === (trip.journal ?? '')) return
    setState('saving')
    await updateTrip(trip.id, { journal: text })
    setState('saved')
  }
  return (
    <div className="card stack">
      <div className="row between">
        <h3>Trip notes</h3>
        <span className="muted small">{state === 'saving' ? 'Saving…' : state === 'saved' ? 'Saved ✓' : ''}</span>
      </div>
      <textarea
        rows={8}
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          setState('idle')
        }}
        onBlur={save}
        placeholder={tripStatus(trip) === 'past' ? 'What happened, highlights, things to remember…' : 'Packing list, flight details, ideas…'}
      />
    </div>
  )
}

function PendingTripInvites({ tripId }: { tripId: string }) {
  const me = useMe()
  const { data } = useSentInvites(me.uid)
  const pending = data.filter((i) => i.type === 'trip' && i.tripId === tripId && i.status !== 'accepted')
  if (!pending.length) return null
  return (
    <div className="stack tight pending">
      <span className="muted small">Invited by you</span>
      {pending.map((i) => (
        <div key={i.id} className="row between small">
          <span>
            {i.toEmail} {i.status === 'declined' && <span className="muted">(declined)</span>}
          </span>
          <button className="link-btn small" onClick={() => deleteInvite(i.id)}>
            Cancel
          </button>
        </div>
      ))}
    </div>
  )
}

function InviteToTrip({ trip, onClose }: { trip: Trip; onClose: () => void }) {
  const me = useMe()
  const { friends } = useFriends(me.uid)
  const [email, setEmail] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const candidates = friends.filter((f) => !trip.memberUids.includes(f.uid))

  async function invite(addr: string) {
    setBusy(true)
    setMsg(null)
    try {
      const { existingUser, alreadyAccepted } = await sendTripInvite(me, trip, addr)
      setMsg({
        ok: true,
        text: alreadyAccepted
          ? `${addr} already accepted an invite.`
          : existingUser
            ? `Invite sent. ${existingUser.displayName} will see it in their notifications.`
            : `Invite saved. ${addr} isn't on Journeys yet, so they'll see it as soon as they sign in with that Google account. Send them the link!`,
      })
      setEmail('')
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message })
    }
    setBusy(false)
  }

  return (
    <Modal title={`Invite to ${trip.name}`} onClose={onClose}>
      <div className="stack">
        {candidates.length > 0 && (
          <>
            <span className="muted small">Your friends</span>
            <ul className="people">
              {candidates.map((f) => (
                <li key={f.uid}>
                  <Avatar name={f.name} photoURL={f.photoURL} size={28} />
                  <span className="grow">{f.name}</span>
                  <button className="btn small" disabled={busy} onClick={() => invite(f.email)}>
                    Invite
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault()
            invite(email)
          }}
        >
          <input className="grow" type="email" required placeholder="friend@gmail.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          <button className="btn primary" disabled={busy}>
            Invite
          </button>
        </form>
        {msg && <p className={msg.ok ? 'success' : 'error'}>{msg.text}</p>}
      </div>
    </Modal>
  )
}

function FromWishlist({ trip, existing, onClose }: { trip: Trip; existing: TripItem[]; onClose: () => void }) {
  const me = useMe()
  const { data: saved } = useSaved(me.uid)
  const [added, setAdded] = useState<Set<string>>(new Set())
  const already = new Set(existing.map((i) => i.placeKey))
  const options = saved.filter((s) => s.category !== 'destination')
  return (
    <Modal title="Add from your wishlist" onClose={onClose}>
      {options.length === 0 ? (
        <Empty>Your wishlist is empty.</Empty>
      ) : (
        <ul className="pick-list">
          {options.map((s) => {
            const done = already.has(s.placeKey) || added.has(s.id)
            return (
              <li key={s.id}>
                <button
                  disabled={done}
                  onClick={async () => {
                    const { id: _id, placeKey: _pk, addedBy: _a, addedByName: _n, createdAt: _c, ...rest } = s
                    await addTripItem(me, trip.id, { ...rest, visited: tripStatus(trip) === 'past' })
                    setAdded((prev) => new Set(prev).add(s.id))
                  }}
                >
                  <strong>{s.name}</strong> <span className="muted small">{done ? 'Added ✓' : s.address}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </Modal>
  )
}
