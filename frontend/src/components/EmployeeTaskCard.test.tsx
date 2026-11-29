import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api/client'
import type { Task } from '../types'
import EmployeeTaskCard from './EmployeeTaskCard'

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>()
  return {
    ...actual,
    api: { ...actual.api, setChecklistItem: vi.fn(), updateTaskStatus: vi.fn(), uploadPhotos: vi.fn() },
  }
})

const makeTask = (overrides: Partial<Task> = {}): Task => ({
  id: 7,
  unit_name: 'Ocean View 1204',
  address: '2410 Koa Ave',
  description: null,
  scheduled_date: '2026-12-05',
  status: 'pending',
  assigned_to: null,
  assignee_deleted: false,
  property: { id: 1, name: 'Ocean View 1204', door_code: '4821#', notes: 'Park in stall 12' },
  checklist: [
    { id: 1, text: 'Beds', done: true, done_at: null, done_by: 'Lei' },
    { id: 2, text: 'Bathrooms', done: false, done_at: null, done_by: null },
  ],
  photos: [],
  ...overrides,
})

describe('EmployeeTaskCard', () => {
  beforeEach(() => vi.clearAllMocks())

  it('shows the door code, notes and checklist progress', () => {
    render(<EmployeeTaskCard task={makeTask()} onChange={vi.fn()} onError={vi.fn()} />)
    expect(screen.getByText('4821#')).toBeInTheDocument()
    expect(screen.getByText(/Park in stall 12/)).toBeInTheDocument()
    expect(screen.getByText('1/2 done')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Beds' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Bathrooms' })).not.toBeChecked()
  })

  it('blocks "Completed" until the checklist is done', () => {
    render(<EmployeeTaskCard task={makeTask()} onChange={vi.fn()} onError={vi.fn()} />)
    expect(screen.getByRole('option', { name: /Completed \(1 checklist left\)/ })).toBeDisabled()
  })

  it('allows "Completed" once every item is ticked', () => {
    const task = makeTask({ checklist: makeTask().checklist.map((i) => ({ ...i, done: true })) })
    render(<EmployeeTaskCard task={task} onChange={vi.fn()} onError={vi.fn()} />)
    expect(screen.getByRole('option', { name: 'Completed' })).toBeEnabled()
  })

  it('ticking an item saves it and passes the updated task up', async () => {
    const updated = makeTask({ status: 'in_progress' })
    vi.mocked(api.setChecklistItem).mockResolvedValue(updated)
    const onChange = vi.fn()
    render(<EmployeeTaskCard task={makeTask()} onChange={onChange} onError={vi.fn()} />)

    await userEvent.setup().click(screen.getByRole('checkbox', { name: 'Bathrooms' }))

    expect(api.setChecklistItem).toHaveBeenCalledWith(7, 2, true)
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(updated))
  })

  it('locks the checklist on completed cleanings', () => {
    const task = makeTask({ status: 'completed', checklist: makeTask().checklist.map((i) => ({ ...i, done: true })) })
    render(<EmployeeTaskCard task={task} onChange={vi.fn()} onError={vi.fn()} />)
    expect(screen.getByRole('checkbox', { name: 'Beds' })).toBeDisabled()
    expect(screen.getByText(/Set status back to In Progress/)).toBeInTheDocument()
  })

  it('splits photos into Before and After', () => {
    const task = makeTask({
      photos: [
        { id: 1, url: '/api/uploads/a.jpg', kind: 'before', uploaded_by: 'Lei', created_at: null },
        { id: 2, url: '/api/uploads/b.jpg', kind: 'after', uploaded_by: 'Lei', created_at: null },
        { id: 3, url: '/api/uploads/c.jpg', kind: 'after', uploaded_by: 'Lei', created_at: null },
      ],
    })
    const { container } = render(<EmployeeTaskCard task={task} onChange={vi.fn()} onError={vi.fn()} />)
    const sections = container.querySelectorAll('.photo-section')
    expect(sections[0].textContent).toMatch(/Before photos/)
    expect(sections[0].querySelectorAll('img')).toHaveLength(1)
    expect(sections[1].textContent).toMatch(/After photos/)
    expect(sections[1].querySelectorAll('img')).toHaveLength(2)
  })

  it('reports server errors (e.g. checklist not finished)', async () => {
    vi.mocked(api.setChecklistItem).mockRejectedValue(new Error('Checklist item not found'))
    const onError = vi.fn()
    render(<EmployeeTaskCard task={makeTask()} onChange={vi.fn()} onError={onError} />)
    await userEvent.setup().click(screen.getByRole('checkbox', { name: 'Bathrooms' }))
    await waitFor(() => expect(onError).toHaveBeenCalledWith('Checklist item not found'))
  })
})
