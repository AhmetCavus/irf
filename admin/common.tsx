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
  serious?: boolean
  score?: import('../core/score').Score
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
  issue?: Activity['issue']
  progress?: import('../core/passes').Progress
  attempt?: number
}
export type View<T = EventRow> = {
  status: Status
  items?: T[]
  more?: boolean
  last?: number
  active?: Report
  waiting?: number
  reports?: number
  latestReview?: Report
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
