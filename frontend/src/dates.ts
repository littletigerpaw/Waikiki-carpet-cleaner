/**
 * Date helpers for the calendar. Dates are plain "YYYY-MM-DD" strings in the
 * viewer's local time (same format the API uses), so no time-zone surprises.
 */

/** Parse "YYYY-MM-DD" as a local date (new Date("YYYY-MM-DD") would be UTC). */
export function parseDay(day: string): Date {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function formatDay(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function todayDay(): string {
  return formatDay(new Date())
}

export function addDays(day: string, n: number): string {
  const date = parseDay(day)
  date.setDate(date.getDate() + n)
  return formatDay(date)
}

/** The Monday on or before `day`. */
export function startOfWeek(day: string): string {
  const offset = (parseDay(day).getDay() + 6) % 7 // Mon=0 … Sun=6
  return addDays(day, -offset)
}

/** The 7 days (Mon–Sun) of the week containing `day`. */
export function weekDays(day: string): string[] {
  const monday = startOfWeek(day)
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i))
}

export function dayLabel(day: string): { weekday: string; date: string } {
  const date = parseDay(day)
  return {
    weekday: date.toLocaleDateString('en-US', { weekday: 'short' }),
    date: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
  }
}
