import { useCallback, useEffect, useMemo, useState } from 'react'
import type { DragEvent } from 'react'
import { api } from '../api/client'
import EditTaskModal from '../components/EditTaskModal'
import Navbar from '../components/Navbar'
import { addDays, dayLabel, todayDay, weekDays } from '../dates'
import type { ManagerDashboard, Property, Task } from '../types'

/** Manager week view. Drag a cleaning to another day to reschedule it (desktop),
 *  or tap it to open the edit window (works on phones too). */
export default function CalendarPage() {
  const [data, setData] = useState<ManagerDashboard | null>(null)
  const [properties, setProperties] = useState<Property[]>([])
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [anchor, setAnchor] = useState(todayDay) // any day in the visible week
  const [employeeFilter, setEmployeeFilter] = useState('')
  const [editing, setEditing] = useState<Task | null>(null)
  const [dragOver, setDragOver] = useState<string | null>(null)

  const load = useCallback(() => {
    api.managerDashboard().then(setData).catch((e: Error) => setError(e.message))
    api.properties().then(setProperties).catch(() => {})
  }, [])
  useEffect(load, [load])

  const days = useMemo(() => weekDays(anchor), [anchor])
  const today = todayDay()

  const byDay = useMemo(() => {
    const map: Record<string, Task[]> = Object.fromEntries(days.map((d) => [d, []]))
    for (const t of data?.tasks ?? []) {
      if (!(t.scheduled_date in map)) continue
      if (employeeFilter === 'unassigned' && t.assigned_to) continue
      if (employeeFilter && employeeFilter !== 'unassigned' && String(t.assigned_to?.id) !== employeeFilter) continue
      map[t.scheduled_date].push(t)
    }
    return map
  }, [data, days, employeeFilter])

  const weekCount = Object.values(byDay).reduce((n, list) => n + list.length, 0)

  const reschedule = async (taskId: number, day: string) => {
    const task = data?.tasks.find((t) => t.id === taskId)
    if (!task || task.scheduled_date === day) return
    // Move it on screen right away, then save
    setData((d) => d && { ...d, tasks: d.tasks.map((t) => (t.id === taskId ? { ...t, scheduled_date: day } : t)) })
    setError('')
    try {
      await api.updateTask(taskId, { scheduled_date: day })
      const { weekday, date } = dayLabel(day)
      setMessage(`${task.unit_name} moved to ${weekday} ${date}.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reschedule')
      load() // put it back
    }
  }

  const onDrop = (e: DragEvent, day: string) => {
    e.preventDefault()
    setDragOver(null)
    const id = Number(e.dataTransfer.getData('text/plain'))
    if (id) reschedule(id, day)
  }

  const first = dayLabel(days[0])
  const last = dayLabel(days[6])

  return (
    <>
      <Navbar />
      <main className="container wide">
        <div className="card-header">
          <h2>Calendar</h2>
          <span className="muted small">{weekCount} cleaning{weekCount === 1 ? '' : 's'} this week</span>
        </div>

        <div className="calendar-toolbar">
          <div className="team-actions">
            <button className="btn btn-outline btn-sm" onClick={() => setAnchor(addDays(anchor, -7))} aria-label="Previous week">←</button>
            <button className="btn btn-outline btn-sm" onClick={() => setAnchor(todayDay())}>This week</button>
            <button className="btn btn-outline btn-sm" onClick={() => setAnchor(addDays(anchor, 7))} aria-label="Next week">→</button>
          </div>
          <strong>{first.date} – {last.date}</strong>
          <select value={employeeFilter} onChange={(e) => setEmployeeFilter(e.target.value)}>
            <option value="">All employees</option>
            <option value="unassigned">Unassigned</option>
            {data?.employees.filter((e) => e.is_active).map((emp) => (
              <option key={emp.id} value={emp.id}>{emp.first_name} {emp.last_name}</option>
            ))}
          </select>
        </div>
        <p className="muted small">Drag a cleaning to another day to reschedule it, or tap it to edit.</p>

        {error && <p className="error">{error}</p>}
        {message && <p className="notice">{message}</p>}
        {!data && !error && <p className="muted">Loading…</p>}

        {data && (
          <div className="week-grid">
            {days.map((day) => {
              const { weekday, date } = dayLabel(day)
              return (
                <section
                  key={day}
                  className={`day-col ${day === today ? 'today' : ''} ${dragOver === day ? 'drag-over' : ''}`}
                  onDragOver={(e) => {
                    e.preventDefault()
                    setDragOver(day)
                  }}
                  onDragLeave={() => setDragOver((d) => (d === day ? null : d))}
                  onDrop={(e) => onDrop(e, day)}
                  aria-label={`${weekday} ${date}`}
                >
                  <header className="day-head">
                    <span>{weekday}</span>
                    <strong>{date}</strong>
                  </header>
                  {byDay[day].length === 0 && <p className="muted small day-empty">—</p>}
                  {byDay[day].map((t) => {
                    const done = t.checklist.filter((i) => i.done).length
                    return (
                      <button
                        key={t.id}
                        type="button"
                        className={`cal-task status-${t.status}`}
                        draggable
                        onDragStart={(e) => e.dataTransfer.setData('text/plain', String(t.id))}
                        onClick={() => setEditing(t)}
                      >
                        <strong>{t.unit_name}</strong>
                        <span className="small">
                          {t.assigned_to ? t.assigned_to.first_name : t.assignee_deleted ? 'Former employee' : 'Unassigned'}
                        </span>
                        {t.checklist.length > 0 && (
                          <span className="small muted">✅ {done}/{t.checklist.length}</span>
                        )}
                      </button>
                    )
                  })}
                </section>
              )
            })}
          </div>
        )}

        {editing && data && (
          <EditTaskModal
            task={editing}
            employees={data.employees}
            properties={properties}
            onClose={() => setEditing(null)}
            onSaved={() => {
              setEditing(null)
              setMessage('Cleaning updated.')
              load()
            }}
            onPhotosChanged={load}
          />
        )}
      </main>
    </>
  )
}
