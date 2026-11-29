export type Role = 'manager' | 'employee'

export type TaskStatus = 'pending' | 'in_progress' | 'completed'

export type PhotoKind = 'before' | 'after'

export interface User {
  id: number
  first_name: string
  last_name: string
  email: string
  phone: string | null
  role: Role
  is_active: boolean
}

export interface TaskPhoto {
  id: number
  url: string
  kind: PhotoKind
  uploaded_by: string | null
  created_at: string | null
}

export interface Property {
  id: number
  name: string
  address: string
  door_code: string | null
  notes: string | null
  /** Standard checklist copied onto each new cleaning for this property */
  checklist: string[]
}

export type PropertyInput = Omit<Property, 'id'>

/** What a task carries about its property */
export interface PropertySummary {
  id: number
  name: string
  door_code: string | null
  notes: string | null
}

export interface ChecklistItem {
  id: number
  text: string
  done: boolean
  done_at: string | null
  done_by: string | null
}

export interface Task {
  id: number
  unit_name: string
  address: string
  description: string | null
  scheduled_date: string
  status: TaskStatus
  assigned_to: User | null
  /** True when the employee who did this task was permanently deleted */
  assignee_deleted: boolean
  property: PropertySummary | null
  checklist: ChecklistItem[]
  photos: TaskPhoto[]
}

export interface TaskInput {
  /** Pick a property to fill in the unit, address and checklist automatically */
  property_id?: number | null
  unit_name?: string
  address?: string
  description: string
  scheduled_date: string
  assigned_to_id: number | null
  status?: TaskStatus
}

export interface CleanupSummary {
  days: number
  cutoff: string
  tasks: number
  photos: number
}

export interface ManagerDashboard {
  employees: User[]
  tasks: Task[]
  stats: Record<TaskStatus, number>
}

export const STATUS_LABELS: Record<TaskStatus, string> = {
  pending: 'Pending',
  in_progress: 'In Progress',
  completed: 'Completed',
}
