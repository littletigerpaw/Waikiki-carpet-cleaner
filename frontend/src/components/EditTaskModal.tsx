import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { api } from '../api/client'
import { STATUS_LABELS } from '../types'
import type { Property, Task, TaskPhoto, TaskStatus, User } from '../types'
import PhotoGallery from './PhotoGallery'

interface Props {
  task: Task
  employees: User[]
  properties: Property[]
  onClose: () => void
  onSaved: () => void
  /** Called after a photo is deleted, so the dashboard can refresh in the background */
  onPhotosChanged?: () => void
}

/** Manager popup to edit, reassign, or delete a task and view its photos. */
export default function EditTaskModal({ task, employees, properties, onClose, onSaved, onPhotosChanged }: Props) {
  const [form, setForm] = useState({
    property_id: task.property ? String(task.property.id) : '',
    unit_name: task.unit_name,
    address: task.address,
    description: task.description ?? '',
    scheduled_date: task.scheduled_date,
    assigned_to_id: task.assigned_to ? String(task.assigned_to.id) : '',
    status: task.status,
  })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [photos, setPhotos] = useState(task.photos)

  const handleDeletePhoto = async (photo: TaskPhoto) => {
    if (!window.confirm('Permanently delete this photo? This cannot be undone.')) return
    setError('')
    try {
      const updated = await api.managerDeletePhoto(task.id, photo.id)
      setPhotos(updated.photos)
      onPhotosChanged?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete photo')
    }
  }

  // Close on Escape key
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const handleSave = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setSaving(true)
    try {
      await api.updateTask(task.id, {
        ...form,
        property_id: form.property_id ? Number(form.property_id) : null,
        assigned_to_id: form.assigned_to_id ? Number(form.assigned_to_id) : null,
      })
      onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save task')
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!window.confirm(`Delete "${task.unit_name}"? This also deletes its photos and cannot be undone.`)) return
    setSaving(true)
    try {
      await api.deleteTask(task.id)
      onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete task')
      setSaving(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>Edit Task</h3>
          <button className="icon-btn" aria-label="Close" onClick={onClose}>×</button>
        </div>

        <form className="form" onSubmit={handleSave}>
          <label>
            Property
            <select
              value={form.property_id}
              onChange={(e) => {
                const prop = properties.find((p) => String(p.id) === e.target.value)
                // Picking a property fills in its name and address
                setForm({
                  ...form,
                  property_id: e.target.value,
                  ...(prop ? { unit_name: prop.name, address: prop.address } : {}),
                })
              }}
            >
              <option value="">One-off (no property)</option>
              {properties.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
            {String(task.property?.id ?? '') !== form.property_id && !task.checklist.some((i) => i.done) && (
              <span className="muted small">Saving swaps in the new property's checklist.</span>
            )}
          </label>
          <label>
            Unit name
            <input required value={form.unit_name}
              onChange={(e) => setForm({ ...form, unit_name: e.target.value })} />
          </label>
          <label>
            Address
            <input required value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })} />
          </label>
          <label>
            Notes
            <textarea rows={2} value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </label>
          <div className="row">
            <label>
              Date
              <input type="date" required value={form.scheduled_date}
                onChange={(e) => setForm({ ...form, scheduled_date: e.target.value })} />
            </label>
            <label>
              Status
              <select value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as TaskStatus })}>
                {(Object.keys(STATUS_LABELS) as TaskStatus[]).map((s) => (
                  <option key={s} value={s}>{STATUS_LABELS[s]}</option>
                ))}
              </select>
            </label>
          </div>
          <label>
            Assigned to
            <select value={form.assigned_to_id}
              onChange={(e) => setForm({ ...form, assigned_to_id: e.target.value })}>
              <option value="">Unassigned</option>
              {employees
                // Only active employees, plus the current assignee so history stays visible
                .filter((emp) => emp.is_active || emp.id === task.assigned_to?.id)
                .map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.first_name} {emp.last_name}{emp.is_active ? '' : ' (deactivated)'}
                  </option>
                ))}
            </select>
          </label>

          {task.checklist.length > 0 && (
            <div className="checklist readonly">
              <div className="checklist-head">
                <strong className="small">Checklist</strong>
                <span className="small muted">
                  {task.checklist.filter((i) => i.done).length}/{task.checklist.length} done
                </span>
              </div>
              <ul>
                {task.checklist.map((item) => (
                  <li key={item.id} className={item.done ? 'done' : ''}>
                    <span aria-hidden="true">{item.done ? '✅' : '⬜'}</span> {item.text}
                    {item.done_by && <span className="muted small"> · {item.done_by}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {(['before', 'after'] as const).map((kind) => {
            const list = photos.filter((p) => p.kind === kind)
            return (
              <div key={kind}>
                <strong className="small">
                  {kind === 'before' ? 'Before' : 'After'} photos ({list.length})
                </strong>
                <PhotoGallery photos={list} onDelete={handleDeletePhoto} />
              </div>
            )
          })}

          {error && <p className="error">{error}</p>}

          <div className="modal-actions">
            <button type="button" className="btn btn-danger" onClick={handleDelete} disabled={saving}>
              Delete Task
            </button>
            <div className="spacer" />
            <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving…' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
