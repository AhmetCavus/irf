import { Button } from '@mui/material'
import { ArrowUpRight, ChevronLeft, ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Onboarding } from '../server/services/onboarding'
import type { Entry, Preferences } from '../server/services/account'
import type { Activity } from '../server/services/activity'
import type { Target } from '../server/repositories/github-app'

export type { Preferences, Target }
export type Page = 'Dashboard' | 'Connection' | 'Repositories' | 'Reviews' | 'Activity' | 'Settings'
export type Status = ReturnType<Onboarding['status']>
export type Repository = Entry & { last?: number; problem?: string }
export type EventRow = Activity & { name?: string }
export type Report = {
  name: string
  pr: number
  head?: string
  at: number
  state: string
  comment?: number
  total?: number
  examined?: number
  gaps?: number
  truncated?: boolean
  attempt?: number
}
export type View<T = EventRow> = {
  status: Status
  items?: T[]
  more?: boolean
  last?: number
  waiting?: number
  reports?: number
  failures?: number
}
export type Preview = {
  confirmation: string
  settings?: Preferences
  overrides?: Partial<Preferences>
  affected: string[]
  configureHook: boolean
  enabled: boolean
  url: string
  selection?: {
    policy: {
      repository: string
      repositoryId: number
      operatorId: number
      botId: number
      installationId: number
    }
  }
}
export type Query = { page: Page; filter: string; search: string; offset: number }
export type Action = (body: object, after?: (result: Preview) => void) => void
export type Props = { status: Status; go: (page: Page) => void; act: Action; busy: boolean; error?: string }
export function time(value?: string | number | null) {
  if (value == null) return '—'
  return new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}
export function Badge({ children, tone = '' }: { children: ReactNode; tone?: string }) {
  return <span className={'badge ' + tone}>{children}</span>
}
export function External({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a target="_blank" rel="noreferrer" href={href}>
      {children} <ArrowUpRight size={14} />
    </a>
  )
}
export function Pager({ query, set, more }: { query: Query; set: (query: Query) => void; more?: boolean }) {
  if (!more && !query.offset) return null
  return (
    <div className="pager">
      <Button disabled={!query.offset} onClick={() => set({ ...query, offset: query.offset - 10 })}>
        <ChevronLeft />
        Previous
      </Button>
      Page {query.offset / 10 + 1}
      <Button disabled={!more} onClick={() => set({ ...query, offset: query.offset + 10 })}>
        Next
        <ChevronRight />
      </Button>
    </div>
  )
}
export class SafeError extends Error {}
export async function post<T>(body: object, path = '/setup/api'): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (session.token) headers.Authorization = 'Bearer ' + session.token
  const res = await fetch(path, { method: 'POST', headers, body: JSON.stringify(body), redirect: 'error' })
  if (path === '/setup/api' && [401, 403].includes(res.status)) {
    session.token = ''
    session.expire()
    throw new SafeError('Sign in with a current administrator account.')
  }
  if (!res.ok && path !== '/setup/api') throw new SafeError('Sign-in failed. Check your credentials.')
  const result = await res.json()
  if (!res.ok) throw new SafeError(result.error || 'Request failed. Please retry.')
  return result
}
export function reason(error: unknown) {
  return error instanceof SafeError ? error.message : 'Connection unavailable. Check the service and retry.'
}
export const session = { token: '', expire: () => {} }
