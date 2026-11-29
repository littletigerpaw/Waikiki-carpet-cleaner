import { useState } from 'react'
import { api } from '../api/client'
import { STATUS_LABELS } from '../types'
import type { PhotoKind, Task, TaskPhoto, TaskStatus } from '../types'
import PhotoGallery from './PhotoGallery'
import StatusBadge from './StatusBadge'

interface Props {
  task: Task
  onChange: (task: Task) => void
  onError: (message: string) => void
}

const PHOTO_SECTIONS: { kind: PhotoKind; title: string; hint: string }[] = [
  { kind: 'before', title: 'Before', hint: 'On arrival: any damage or mess' },
  { kind: 'after', title: 'After', hint: 'The finished unit' },
]

const errorText = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback)

/** One cleaning on the employee's homepage: details, checklist, status, before/after photos. */
export default function EmployeeTaskCard({ task, onChange, onError }: Props) {
  const [uploading, setUploading] = useState<PhotoKind | null>(null)
  const [savingItem, setSavingItem] = useState<number | null>(null)

  const left = task.checklist.filter((i) => !i.done).length
  const locked = task.status === 'completed'

  const toggleItem = async (itemId: number, done: boolean) => {
    setSavingItem(itemId)
    try {
      onChange(await api.setChecklistItem(task.id, itemId, done))
    } catch (err) {
      onError(errorText(err, 'Could not update checklist'))
    } finally {
      setSavingItem(null)
    }
  }

  const changeStatus = async (status: TaskStatus) => {
    try {
      onChange(await api.updateTaskStatus(task.id, status))
    } catch (err) {
      onError(errorText(err, 'Could not update status'))
    }
  }

  const upload = async (kind: PhotoKind, files: FileList | null) => {
    if (!files || files.length === 0) return
    setUploading(kind)
    try {
      onChange(await api.uploadPhotos(task.id, files, kind))
    } catch (err) {
      onError(errorText(err, 'Upload failed'))
    } finally {
      setUploading(null)
    }
  }

  const deletePhoto = async (photo: TaskPhoto) => {
    if (!window.confirm('Delete this photo?')) return
    try {
      onChange(await api.deletePhoto(task.id, photo.id))
    } catch (err) {
      onError(errorText(err, 'Could not delete photo'))
    }
  }

  return (
    <article className="task-card">
      <div className="task-top">
        <h4>{task.unit_name}</h4>
        <StatusBadge status={task.status} />
      </div>
      <p className="small">📍 {task.address}</p>
      <p className="small">📅 {task.scheduled_date}</p>
      {task.property?.door_code && (
        <p className="small door-code">
          🔑 Door code: <strong>{task.property.door_code}</strong>
        </p>
      )}
      {task.property?.notes && <p className="small muted">ℹ️ {task.property.notes}</p>}
      {task.description && <p className="small muted">📝 {task.description}</p>}

      {task.checklist.length > 0 && (
        <div className="checklist">
          <div className="checklist-head">
            <strong className="small">Checklist</strong>
            <span className="small muted">
              {task.checklist.length - left}/{task.checklist.length} done
            </span>
          </div>
          <ul>
            {task.checklist.map((item) => (
              <li key={item.id} className={item.done ? 'done' : ''}>
                <label>
                  <input
                    type="checkbox"
                    checked={item.done}
                    disabled={locked || savingItem === item.id}
                    onChange={(e) => toggleItem(item.id, e.target.checked)}
                  />
                  <span>{item.text}</span>
                </label>
              </li>
            ))}
          </ul>
          {locked && <p className="small muted">Set status back to In Progress to change the checklist.</p>}
        </div>
      )}

      <label className="small">
        Update status
        <select value={task.status} onChange={(e) => changeStatus(e.target.value as TaskStatus)}>
          {(Object.keys(STATUS_LABELS) as TaskStatus[]).map((s) => (
            <option key={s} value={s} disabled={s === 'completed' && left > 0 && task.status !== 'completed'}>
              {STATUS_LABELS[s]}
              {s === 'completed' && left > 0 && task.status !== 'completed' ? ` (${left} checklist left)` : ''}
            </option>
          ))}
        </select>
      </label>

      {PHOTO_SECTIONS.map(({ kind, title, hint }) => {
        const photos = task.photos.filter((p) => p.kind === kind)
        return (
          <div key={kind} className="photo-section">
            <strong className="small">
              {title} photos <span className="muted">· {hint}</span>
            </strong>
            <PhotoGallery photos={photos} onDelete={deletePhoto} />
            {uploading === kind ? (
              <p className="muted small">Uploading…</p>
            ) : (
              <div className="upload-actions">
                {/* Phones/tablets only: opens the rear camera directly */}
                <label className="btn btn-primary btn-sm upload-btn camera-only">
                  📸 Take {title.toLowerCase()} photo
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    hidden
                    onChange={(e) => {
                      upload(kind, e.target.files)
                      e.target.value = ''
                    }}
                  />
                </label>
                <label className="btn btn-outline btn-sm upload-btn">
                  🖼️ Choose
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    hidden
                    onChange={(e) => {
                      upload(kind, e.target.files)
                      e.target.value = '' // allow re-selecting the same file
                    }}
                  />
                </label>
              </div>
            )}
          </div>
        )
      })}
    </article>
  )
}
