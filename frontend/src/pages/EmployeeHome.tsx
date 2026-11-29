import { useEffect, useState } from 'react'
import { api } from '../api/client'
import EmployeeTaskCard from '../components/EmployeeTaskCard'
import Navbar from '../components/Navbar'
import { useAuth } from '../context/AuthContext'
import type { Task } from '../types'

export default function EmployeeHome() {
  const { user } = useAuth()
  const [tasks, setTasks] = useState<Task[] | null>(null)
  const [error, setError] = useState('')
  const [today] = useState(() => new Date().toLocaleDateString('en-CA')) // YYYY-MM-DD, local time

  useEffect(() => {
    api.myTasks().then(setTasks).catch((e: Error) => setError(e.message))
  }, [])

  const replaceTask = (updated: Task) => {
    setError('')
    setTasks((prev) => prev?.map((t) => (t.id === updated.id ? updated : t)) ?? null)
  }

  const todays = tasks?.filter((t) => t.scheduled_date === today) ?? []
  const upcoming = tasks?.filter((t) => t.scheduled_date !== today) ?? []

  const renderTasks = (list: Task[], emptyText: string) =>
    list.length === 0 ? (
      <p className="muted">{emptyText}</p>
    ) : (
      <div className="task-grid">
        {list.map((t) => (
          <EmployeeTaskCard key={t.id} task={t} onChange={replaceTask} onError={setError} />
        ))}
      </div>
    )

  return (
    <>
      <Navbar />
      <main className="container">
        <h2>Aloha, {user?.first_name} 🌺</h2>
        <p className="muted">Here are your assigned cleanings.</p>

        {error && <p className="error">{error}</p>}
        {!tasks && !error && <p className="muted">Loading…</p>}

        {tasks && (
          <>
            <section className="card">
              <h3>Today</h3>
              {renderTasks(todays, 'No cleanings scheduled for today.')}
            </section>
            <section className="card">
              <h3>Upcoming &amp; Past</h3>
              {renderTasks(upcoming, 'Nothing else on your schedule.')}
            </section>
          </>
        )}
      </main>
    </>
  )
}
