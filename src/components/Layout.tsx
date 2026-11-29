import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useAuth, useMe } from '../lib/auth'
import { respondToInvite } from '../lib/db'
import { DEMO, leaveDemo } from '../lib/demo'
import { useIncomingInvites } from '../lib/hooks'
import type { Invite } from '../lib/types'
import { Avatar } from './ui'

const NAV = [
  { to: '/', label: 'Home', end: true },
  { to: '/trips', label: 'Trips' },
  { to: '/wishlist', label: 'Wishlist' },
  { to: '/map', label: 'Map' },
  { to: '/timeline', label: 'Timeline' },
  { to: '/friends', label: 'Friends' },
]

export default function Layout() {
  const me = useMe()
  const { signOut } = useAuth()
  return (
    <div className="app">
      <header className="topbar">
        <NavLink to="/" className="brand">
          <img src="./favicon.svg" alt="" width={26} height={26} /> Journeys
        </NavLink>
        <nav className="nav">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end}>
              {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="row">
          <Notifications />
          <button className="icon-btn" onClick={signOut} title={DEMO ? 'Demo user. Click to leave the demo.' : `Signed in as ${me.email}. Click to sign out.`}>
            <Avatar name={me.displayName} photoURL={me.photoURL} size={30} />
          </button>
        </div>
      </header>
      {DEMO && (
        <div className="demo-banner">
          You're trying a demo with made-up trips and friends. Changes vanish when you reload.{' '}
          <button className="link-btn" onClick={leaveDemo}>
            Sign in to plan your own
          </button>
        </div>
      )}
      <main className="content">
        <Outlet />
      </main>
      <Toasts />
    </div>
  )
}

function inviteText(i: Invite) {
  return i.type === 'friend' ? (
    <>
      <strong>{i.fromName}</strong> wants to be friends
    </>
  ) : (
    <>
      <strong>{i.fromName}</strong> invited you to <strong>{i.tripName}</strong>
    </>
  )
}

export function InviteActions({ invite }: { invite: Invite }) {
  const me = useMe()
  const nav = useNavigate()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const act = async (accept: boolean) => {
    setBusy(true)
    try {
      await respondToInvite(invite, me, accept)
      if (accept && invite.type === 'trip' && invite.tripId) nav(`/trips/${invite.tripId}`)
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <div className="row">
      <button className="btn small primary" disabled={busy} onClick={() => act(true)}>
        Accept
      </button>
      <button className="btn small ghost" disabled={busy} onClick={() => act(false)}>
        Decline
      </button>
      {err && <span className="error small">{err}</span>}
    </div>
  )
}

function Notifications() {
  const me = useMe()
  const { pending } = useIncomingInvites(me.email)
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])
  return (
    <div className="notif" ref={ref}>
      <button className="icon-btn bell" onClick={() => setOpen(!open)} aria-label="Notifications">
        🔔{pending.length > 0 && <span className="dot">{pending.length}</span>}
      </button>
      {open && (
        <div className="dropdown">
          <h3>Notifications</h3>
          {pending.length === 0 && <p className="muted small">You're all caught up.</p>}
          {pending.map((i) => (
            <div key={i.id} className="notif-item">
              <Avatar name={i.fromName} photoURL={i.fromPhotoURL} size={28} />
              <div className="stack tight">
                <span>{inviteText(i)}</span>
                <InviteActions invite={i} />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/** Pops a toast when a new invite arrives while the app is open. */
function Toasts() {
  const me = useMe()
  const { pending, loading } = useIncomingInvites(me.email)
  const seen = useRef<Set<string> | null>(null)
  const [toasts, setToasts] = useState<Invite[]>([])
  useEffect(() => {
    if (loading) return
    if (seen.current === null) {
      // First load: show anything pending once per browser session.
      const shown = new Set<string>(JSON.parse(sessionStorage.getItem('journeys-toasted') || '[]'))
      seen.current = shown
    }
    const fresh = pending.filter((i) => !seen.current!.has(i.id))
    if (fresh.length) {
      fresh.forEach((i) => seen.current!.add(i.id))
      try {
        sessionStorage.setItem('journeys-toasted', JSON.stringify([...seen.current]))
      } catch {
        /* ignore */
      }
      setToasts((t) => [...t, ...fresh])
      fresh.forEach((i) => setTimeout(() => setToasts((t) => t.filter((x) => x.id !== i.id)), 8000))
    }
  }, [pending, loading])
  if (!toasts.length) return null
  return (
    <div className="toasts">
      {toasts.map((i) => (
        <div key={i.id} className="toast">
          <Avatar name={i.fromName} photoURL={i.fromPhotoURL} size={28} />
          <div className="stack tight">
            <span>{inviteText(i)}</span>
            <InviteActions invite={i} />
          </div>
          <button className="icon-btn" onClick={() => setToasts((t) => t.filter((x) => x.id !== i.id))}>
            ✕
          </button>
        </div>
      ))}
    </div>
  )
}
