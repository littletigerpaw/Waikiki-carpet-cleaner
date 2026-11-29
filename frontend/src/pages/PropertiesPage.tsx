import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { api } from '../api/client'
import Navbar from '../components/Navbar'
import type { Property, PropertyInput } from '../types'

const empty = { name: '', address: '', door_code: '', notes: '', checklist: '' }
type Form = typeof empty

const SUGGESTED_CHECKLIST = [
  'Strip beds and make with fresh linens',
  'Clean and sanitize bathrooms',
  'Wipe kitchen counters, sink and appliances',
  'Empty dishwasher and all trash bins',
  'Vacuum and mop floors',
  'Restock toilet paper, soap and coffee',
  'Check for damage or missing items',
  'Lock up and return key',
].join('\n')

const toForm = (p: Property): Form => ({
  name: p.name,
  address: p.address,
  door_code: p.door_code ?? '',
  notes: p.notes ?? '',
  checklist: p.checklist.join('\n'),
})

const toInput = (f: Form): PropertyInput => ({
  name: f.name,
  address: f.address,
  door_code: f.door_code,
  notes: f.notes,
  checklist: f.checklist.split('\n').map((s) => s.trim()).filter(Boolean),
})

/** Manager page: the units the company cleans, each with its standard checklist. */
export default function PropertiesPage() {
  const [properties, setProperties] = useState<Property[] | null>(null)
  const [editingId, setEditingId] = useState<number | 'new' | null>(null)
  const [form, setForm] = useState<Form>(empty)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const load = useCallback(() => {
    api.properties().then(setProperties).catch((e: Error) => setError(e.message))
  }, [])
  useEffect(load, [load])

  const startNew = () => {
    setEditingId('new')
    setForm({ ...empty, checklist: SUGGESTED_CHECKLIST })
    setMessage('')
    setError('')
  }

  const startEdit = (p: Property) => {
    setEditingId(p.id)
    setForm(toForm(p))
    setMessage('')
    setError('')
  }

  const save = async (e: FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError('')
    try {
      if (editingId === 'new') {
        const created = await api.createProperty(toInput(form))
        setMessage(`${created.name} added.`)
      } else if (editingId !== null) {
        const updated = await api.updateProperty(editingId, toInput(form))
        setMessage(`${updated.name} saved. New cleanings will use the updated checklist.`)
      }
      setEditingId(null)
      load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save property')
    } finally {
      setSaving(false)
    }
  }

  const remove = async (p: Property) => {
    if (!window.confirm(`Delete ${p.name}?\n\nIts past and scheduled cleanings are kept, just no longer linked to it.`))
      return
    try {
      const res = await api.deleteProperty(p.id)
      setMessage(res.message + '.')
      if (editingId === p.id) setEditingId(null)
      load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete property')
    }
  }

  const editor = (
    <form className="form card property-form" onSubmit={save}>
      <h3>{editingId === 'new' ? 'Add Property' : 'Edit Property'}</h3>
      <div className="row">
        <label>
          Name
          <input required value={form.name} placeholder="Ocean View Studio 1204"
            onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </label>
        <label>
          Door / lockbox code
          <input value={form.door_code} placeholder="e.g. 4821#"
            onChange={(e) => setForm({ ...form, door_code: e.target.value })} />
        </label>
      </div>
      <label>
        Address
        <input required value={form.address} placeholder="2410 Koa Ave, Honolulu"
          onChange={(e) => setForm({ ...form, address: e.target.value })} />
      </label>
      <label>
        Notes for cleaners
        <textarea rows={2} value={form.notes} placeholder="Parking, Wi-Fi, where supplies are…"
          onChange={(e) => setForm({ ...form, notes: e.target.value })} />
      </label>
      <label>
        Cleaning checklist <span className="muted small">(one item per line)</span>
        <textarea rows={8} value={form.checklist}
          onChange={(e) => setForm({ ...form, checklist: e.target.value })} />
        <span className="muted small">
          Cleaners must tick every item before they can mark a cleaning Completed.
          Changes apply to cleanings scheduled from now on.
        </span>
      </label>
      {error && <p className="error">{error}</p>}
      <div className="modal-actions">
        <div className="spacer" />
        <button type="button" className="btn btn-outline" onClick={() => setEditingId(null)}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? 'Saving…' : 'Save Property'}
        </button>
      </div>
    </form>
  )

  return (
    <>
      <Navbar />
      <main className="container">
        <div className="card-header">
          <h2>Properties</h2>
          {editingId === null && <button className="btn btn-primary" onClick={startNew}>+ Add Property</button>}
        </div>
        <p className="muted">Each unit's address, door code, notes and standard checklist, stored once.</p>

        {message && <p className="notice">{message}</p>}
        {error && editingId === null && <p className="error">{error}</p>}
        {editingId === 'new' && editor}

        {!properties && !error && <p className="muted">Loading…</p>}
        {properties && properties.length === 0 && editingId === null && (
          <p className="muted">No properties yet. Add your first unit to start using checklists.</p>
        )}

        <div className="property-grid">
          {properties?.map((p) =>
            editingId === p.id ? (
              <div key={p.id}>{editor}</div>
            ) : (
              <article key={p.id} className="card property-card">
                <div className="task-top">
                  <h3>{p.name}</h3>
                  <div className="team-actions">
                    <button className="btn btn-outline btn-sm" onClick={() => startEdit(p)}>Edit</button>
                    <button className="btn btn-danger btn-sm" onClick={() => remove(p)}>Delete</button>
                  </div>
                </div>
                <p className="small">📍 {p.address}</p>
                {p.door_code && <p className="small">🔑 {p.door_code}</p>}
                {p.notes && <p className="small muted">ℹ️ {p.notes}</p>}
                <p className="small muted">
                  {p.checklist.length > 0 ? `✅ ${p.checklist.length}-item checklist` : 'No checklist yet'}
                </p>
              </article>
            ),
          )}
        </div>
      </main>
    </>
  )
}
