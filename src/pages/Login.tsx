import { useState } from 'react'
import { useAuth } from '../lib/auth'
import { enterDemo } from '../lib/demo'
import { firebaseConfigured } from '../lib/firebase'

export default function Login() {
  const { signIn, devSignIn } = useAuth()
  const [err, setErr] = useState<string | null>(null)
  const [devEmail, setDevEmail] = useState('')
  return (
    <div className="login">
      <div className="login-card">
        <img src="./favicon.svg" alt="" width={56} height={56} />
        <h1>Journeys</h1>
        <p className="muted">Plan trips with friends, keep a wishlist of places, and remember where you've been.</p>
        <button
          className="btn primary big"
          onClick={() => signIn().catch((e) => setErr(e.message))}
        >
          Sign in with Google
        </button>
        <button className="btn big" onClick={enterDemo}>
          Try the demo
        </button>
        <p className="muted small">The demo has made-up trips and friends, no account needed. Nothing you change is saved.</p>
        {err && <p className="error small">{err}</p>}
        {import.meta.env.VITE_USE_EMULATORS === 'true' && (
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault()
              const name = devEmail.split('@')[0].replace(/^./, (c) => c.toUpperCase())
              devSignIn(devEmail, name).catch((e) => setErr(e.message))
            }}
          >
            <input id="dev-email" type="email" required placeholder="Emulator: any email" value={devEmail} onChange={(e) => setDevEmail(e.target.value)} />
            <button className="btn">Dev sign in</button>
          </form>
        )}
      </div>
    </div>
  )
}

export function NotConfigured() {
  return (
    <div className="login">
      <div className="login-card">
        <h1>Almost there</h1>
        <p>
          Firebase isn't configured for this build. Add the <code>VITE_FIREBASE_*</code> values (see{' '}
          <code>.env.example</code> and the README) and rebuild.
        </p>
      </div>
    </div>
  )
}

export { firebaseConfigured }
