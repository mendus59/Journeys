import { useMemo, useState } from 'react'
import AddItemForm from '../components/AddItemForm'
import ItemCard from '../components/ItemCard'
import { Empty, Modal } from '../components/ui'
import { useMe } from '../lib/auth'
import { addSavedItem, addTripItem, deleteSavedItem, updateSavedItem } from '../lib/db'
import { useMyTrips, useSaved } from '../lib/hooks'
import { CATEGORIES, tripStatus, type Category, type SavedItem } from '../lib/types'

export default function Wishlist() {
  const me = useMe()
  const { data: items, loading } = useSaved(me.uid)
  const [adding, setAdding] = useState<{ category: Category; destId: string | null } | null>(null)
  const [filter, setFilter] = useState<Category | 'all'>('all')
  const [toTrip, setToTrip] = useState<SavedItem | null>(null)

  const destinations = items.filter((i) => i.category === 'destination')
  const shown = items.filter((i) => filter === 'all' || i.category === filter)
  const grouped = useMemo(() => {
    const byDest = new Map<string, SavedItem[]>()
    const loose: SavedItem[] = []
    for (const i of shown) {
      if (i.category === 'destination') continue
      if (i.nearDestinationId && destinations.some((d) => d.id === i.nearDestinationId)) {
        byDest.set(i.nearDestinationId, [...(byDest.get(i.nearDestinationId) ?? []), i])
      } else loose.push(i)
    }
    return { byDest, loose }
  }, [shown, destinations])

  const card = (i: SavedItem) => (
    <ItemCard
      key={i.id}
      item={i}
      onEditNotes={(notes) => updateSavedItem(me.uid, i.id, { notes })}
      onDelete={() => deleteSavedItem(me.uid, i.id)}
      footer={
        <button className="link-btn small" onClick={() => setToTrip(i)}>
          + Add to a trip
        </button>
      }
    />
  )

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Wishlist</h1>
          <p className="muted">Places you want to go someday, and the things to do, eat, and stay at around them.</p>
        </div>
        <div className="row">
          <button className="btn" onClick={() => setAdding({ category: 'destination', destId: null })}>
            + Destination
          </button>
          <button className="btn primary" onClick={() => setAdding({ category: 'attraction', destId: null })}>
            + Place
          </button>
        </div>
      </div>

      <div className="chips">
        <button className={`chip ${filter === 'all' ? 'active' : ''}`} onClick={() => setFilter('all')}>
          All
        </button>
        {CATEGORIES.map((c) => (
          <button key={c.id} className={`chip ${filter === c.id ? 'active' : ''}`} onClick={() => setFilter(c.id)}>
            {c.emoji} {c.label}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="muted">Loading…</p>
      ) : items.length === 0 ? (
        <Empty>
          Nothing saved yet. Start with a destination you dream about, then add attractions, restaurants and stays around it.
        </Empty>
      ) : (
        <div className="stack big-gap">
          {destinations
            .filter((d) => filter === 'all' || filter === 'destination' || grouped.byDest.has(d.id))
            .map((d) => (
              <section key={d.id} className="dest-group">
                {card(d)}
                <div className="dest-children">
                  {(grouped.byDest.get(d.id) ?? []).map(card)}
                  <button className="btn ghost small" onClick={() => setAdding({ category: 'attraction', destId: d.id })}>
                    + Add something near {d.name}
                  </button>
                </div>
              </section>
            ))}
          {grouped.loose.length > 0 && (
            <section>
              <h2>Other saved places</h2>
              <div className="grid">{grouped.loose.map(card)}</div>
            </section>
          )}
        </div>
      )}

      {adding && (
        <Modal title="Save to wishlist" onClose={() => setAdding(null)}>
          <AddItemForm
            defaultCategory={adding.category}
            destinations={destinations.map((d) => ({ id: d.id, name: d.name }))}
            defaultDestinationId={adding.destId}
            near={(() => {
              const d = destinations.find((x) => x.id === adding.destId)
              return d?.lat != null && d.lng != null ? { lat: d.lat, lng: d.lng } : null
            })()}
            onSubmit={(item) => addSavedItem(me, item)}
            onDone={() => setAdding(null)}
          />
        </Modal>
      )}
      {toTrip && <AddToTrip item={toTrip} onClose={() => setToTrip(null)} />}
    </div>
  )
}

function AddToTrip({ item, onClose }: { item: SavedItem; onClose: () => void }) {
  const me = useMe()
  const { data: trips } = useMyTrips(me.uid)
  const [done, setDone] = useState<string | null>(null)
  const options = trips.filter((t) => tripStatus(t) !== 'past')
  return (
    <Modal title={`Add "${item.name}" to a trip`} onClose={onClose}>
      {done ? (
        <p>Added to {done} ✓</p>
      ) : options.length === 0 ? (
        <Empty>No upcoming trips yet. Create one on the Trips page.</Empty>
      ) : (
        <ul className="pick-list">
          {options.map((t) => (
            <li key={t.id}>
              <button
                onClick={async () => {
                  const { id: _id, placeKey: _pk, addedBy: _a, addedByName: _n, createdAt: _c, ...rest } = item
                  await addTripItem(me, t.id, rest)
                  setDone(t.name)
                }}
              >
                <strong>{t.name}</strong> <span className="muted small">{t.destination}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  )
}
