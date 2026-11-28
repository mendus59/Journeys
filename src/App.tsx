import { lazy, Suspense } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import Layout from './components/Layout'
import { AuthProvider, useAuth } from './lib/auth'
import { firebaseConfigured } from './lib/firebase'
import Friends from './pages/Friends'
import Home from './pages/Home'
import Login, { NotConfigured } from './pages/Login'
import Place from './pages/Place'
import Timeline from './pages/Timeline'
import TripDetail from './pages/TripDetail'
import Trips from './pages/Trips'
import Wishlist from './pages/Wishlist'

const MapView = lazy(() => import('./pages/MapView'))

function Gate() {
  const { user, loading } = useAuth()
  if (loading) return <div className="splash">Loading…</div>
  if (!user) return <Login />
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="trips" element={<Trips />} />
        <Route path="trips/:id" element={<TripDetail />} />
        <Route path="wishlist" element={<Wishlist />} />
        <Route path="map" element={<Suspense fallback={<p className="page muted">Loading map…</p>}><MapView /></Suspense>} />
        <Route path="timeline" element={<Timeline />} />
        <Route path="friends" element={<Friends />} />
        <Route path="place/:key" element={<Place />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}

export default function App() {
  if (!firebaseConfigured) return <NotConfigured />
  return (
    <AuthProvider>
      <HashRouter>
        <Gate />
      </HashRouter>
    </AuthProvider>
  )
}
