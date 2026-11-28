import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { SavedItem } from '../lib/types'
import { CategoryBadge } from './ui'

export default function ItemCard({
  item,
  children,
  footer,
  onEditNotes,
  onDelete,
}: {
  item: SavedItem
  children?: ReactNode
  footer?: ReactNode
  onEditNotes?: (notes: string) => Promise<unknown>
  onDelete?: () => void
}) {
  const [editing, setEditing] = useState(false)
  const [notes, setNotes] = useState(item.notes)
  return (
    <div className="card item">
      <div className="item-head">
        <div className="stack tight grow">
          <div className="row wrap">
            <CategoryBadge category={item.category} />
            {item.provider && <span className="badge muted-badge">{item.provider}</span>}
          </div>
          <h3>
            <Link to={`/place/${item.placeKey}`}>{item.name}</Link>
          </h3>
          {item.address && <span className="muted small clamp">{item.address}</span>}
        </div>
        {children}
      </div>
      {editing ? (
        <div className="stack">
          <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
          <div className="row end">
            <button className="btn small ghost" onClick={() => setEditing(false)}>
              Cancel
            </button>
            <button
              className="btn small primary"
              onClick={async () => {
                await onEditNotes?.(notes)
                setEditing(false)
              }}
            >
              Save
            </button>
          </div>
        </div>
      ) : (
        item.notes && <p className="notes">{item.notes}</p>
      )}
      <div className="row wrap item-foot">
        {item.url && (
          <a href={item.url} target="_blank" rel="noreferrer" className="small">
            Open link ↗
          </a>
        )}
        {footer}
        <span className="grow" />
        <span className="muted small">by {item.addedByName}</span>
        {onEditNotes && !editing && (
          <button className="link-btn small" onClick={() => setEditing(true)}>
            Edit notes
          </button>
        )}
        {onDelete && (
          <button className="link-btn small danger" onClick={() => confirm(`Remove "${item.name}"?`) && onDelete()}>
            Remove
          </button>
        )}
      </div>
    </div>
  )
}
