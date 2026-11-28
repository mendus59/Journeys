import { useState } from 'react'
import { InviteActions } from '../components/Layout'
import { Avatar, Empty } from '../components/ui'
import { useMe } from '../lib/auth'
import { deleteInvite, sendFriendInvite } from '../lib/db'
import { useFriends, useIncomingInvites, useSentInvites } from '../lib/hooks'

export default function Friends() {
  const me = useMe()
  const { friends } = useFriends(me.uid)
  const { pending: incoming } = useIncomingInvites(me.email)
  const { data: sent } = useSentInvites(me.uid)
  const [email, setEmail] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  const incomingFriends = incoming.filter((i) => i.type === 'friend')
  const sentPending = sent.filter((i) => i.type === 'friend' && i.status !== 'accepted')
  const shareLink = window.location.href.split('#')[0]

  async function add(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMsg(null)
    try {
      const { existingUser, alreadyAccepted } = await sendFriendInvite(me, email)
      setMsg({
        ok: true,
        text: alreadyAccepted
          ? "You're already friends."
          : existingUser
            ? `Request sent! ${existingUser.displayName} will get a notification in Journeys.`
            : `${email} isn't on Journeys yet. Your request is saved, and they'll see it when they sign in with that Google account. Share this link: ${shareLink}`,
      })
      setEmail('')
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message })
    }
    setBusy(false)
  }

  return (
    <div className="page narrow">
      <h1>Friends</h1>
      <form className="card row" onSubmit={add}>
        <input className="grow" type="email" required placeholder="Friend's email (the one they use for Google)" value={email} onChange={(e) => setEmail(e.target.value)} />
        <button className="btn primary" disabled={busy}>
          Add friend
        </button>
      </form>
      {msg && <p className={msg.ok ? 'success' : 'error'}>{msg.text}</p>}

      {incomingFriends.length > 0 && (
        <>
          <h2>Requests</h2>
          <ul className="people card">
            {incomingFriends.map((i) => (
              <li key={i.id}>
                <Avatar name={i.fromName} photoURL={i.fromPhotoURL} />
                <span className="grow">
                  {i.fromName} <span className="muted small">{i.fromEmail}</span>
                </span>
                <InviteActions invite={i} />
              </li>
            ))}
          </ul>
        </>
      )}

      <h2>Your friends</h2>
      {friends.length === 0 ? (
        <Empty>No friends yet. Add someone by email above.</Empty>
      ) : (
        <ul className="people card">
          {friends.map((f) => (
            <li key={f.uid}>
              <Avatar name={f.name} photoURL={f.photoURL} />
              <span className="grow">
                {f.name} <span className="muted small">{f.email}</span>
              </span>
              <button className="link-btn small danger" onClick={() => confirm(`Remove ${f.name}?`) && deleteInvite(f.inviteId)}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}

      {sentPending.length > 0 && (
        <>
          <h2>Sent requests</h2>
          <ul className="people card">
            {sentPending.map((i) => (
              <li key={i.id}>
                <span className="grow">
                  {i.toEmail} <span className="muted small">{i.status === 'declined' ? 'declined' : 'waiting'}</span>
                </span>
                <button className="link-btn small" onClick={() => deleteInvite(i.id)}>
                  Cancel
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
