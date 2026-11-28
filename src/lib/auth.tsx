import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { GoogleAuthProvider, onAuthStateChanged, signInWithCredential, signInWithPopup, signOut as fbSignOut } from 'firebase/auth'
import { auth, googleProvider } from './firebase'
import { ensureUserProfile } from './db'
import type { UserProfile } from './types'

interface AuthState {
  user: UserProfile | null
  loading: boolean
  signIn: () => Promise<void>
  /** Emulator only: sign in as a fake Google user without the popup. */
  devSignIn: (email: string, name: string) => Promise<void>
  signOut: () => Promise<void>
}

const Ctx = createContext<AuthState>(null as never)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(
    () =>
      onAuthStateChanged(auth, async (u) => {
        if (!u) {
          setUser(null)
          setLoading(false)
          return
        }
        try {
          setUser(await ensureUserProfile(u))
        } catch (e) {
          console.error('Failed to save profile', e)
          setUser({ uid: u.uid, displayName: u.displayName || 'Traveler', email: (u.email || '').toLowerCase(), photoURL: u.photoURL })
        }
        setLoading(false)
      }),
    [],
  )

  const value: AuthState = {
    user,
    loading,
    signIn: async () => {
      await signInWithPopup(auth, googleProvider)
    },
    devSignIn: async (email, name) => {
      const fakeIdToken = JSON.stringify({ sub: email, email, email_verified: true, name })
      await signInWithCredential(auth, GoogleAuthProvider.credential(fakeIdToken))
    },
    signOut: () => fbSignOut(auth),
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export const useAuth = () => useContext(Ctx)

/** Use inside signed-in routes only. */
export const useMe = () => {
  const { user } = useAuth()
  if (!user) throw new Error('useMe called while signed out')
  return user
}
