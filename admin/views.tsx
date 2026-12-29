import { useState } from 'react'
import { Button, LinearProgress, MenuItem, TextField } from '@mui/material'
import { ArrowRight, BookOpen, CircleAlert, Clock3, GitPullRequest, Plug, ScrollText } from 'lucide-react'
import {
  Badge,
  External,
  Pager,
  time,
  type View,
  type Props,
  type Query,
  type Repository,
  type Report,
  type EventRow,
} from './common'
import { ReviewCard } from './review-card'
import { PreferencesEditor } from './preferences'

function Events({ items }: { items: EventRow[] }) {
  return items.map((item, index) => {
    const Icon = { connection: Plug, configuration: BookOpen, delivery: ScrollText, review: GitPullRequest }[
      item.kind
    ]
    const alert = ['failed', 'rejected', 'access removed', 'retry', 'incomplete'].includes(item.outcome)
    return (
      <div className="line" key={index}>
        <span className="icon">
          <Icon size={17} />
        </span>
        <div className="wide">
          <strong>
            {item.name || 'Account'} {item.pr ? '#' + item.pr : ''}
          </strong>
          <small>
            {item.stage ?? item.issue ?? item.kind}
            {item.httpStatus && ' · HTTP ' + item.httpStatus}
          </small>
          {item.stage === 'Posting GitHub comment' && [403, 422].includes(item.httpStatus ?? 0) && (
            <small>Check Pull requests write access on the GitHub App and its installation.</small>
          )}
        </div>
        <Badge tone={alert ? 'warn' : 'good'}>{item.outcome}</Badge>
        <small>{time(item.at)}</small>
      </div>
    )
  })
}

export function Dashboard({ status, go, view }: Props & { view: View }) {
  const { account, app } = status
  if (!account)
    return (
      <section className="welcome">
        <span className="icon">
          <Plug />
        </span>
        <h2>
          {status.migrationPending
            ? 'Verify the saved installation'
            : app
              ? 'Choose an installation'
              : 'Connect your GitHub account'}
        </h2>
        <p>
          {status.migrationPending
            ? 'Reviews will stay off until the previous connection can be verified.'
            : 'Connect one GitHub account and choose which repositories can receive manual Observe reviews.'}
        </p>
        <Button variant="contained" endIcon={<ArrowRight size={17} />} onClick={() => go('Connection')}>
          Open Connection
        </Button>
      </section>
    )
  const stats = [
    { icon: BookOpen, title: 'Enabled repositories', value: account.enabled + ' / ' + account.total },
    { icon: Clock3, title: 'Pending reviews', value: view.waiting },
    { icon: GitPullRequest, title: 'Retained reports', value: view.reports },
    { icon: CircleAlert, title: 'Failures · 24h', value: view.failures },
  ]
  return (
    <>
      <div className="stats">
        {stats.map(({ icon: Icon, title, value }) => (
          <section key={title}>
            <span className="icon">
              <Icon size={18} />
            </span>
            <strong>{value ?? '—'}</strong>
            <small>{title}</small>
          </section>
        ))}
      </div>
      {view.active?.progress && (
        <section>
          <div className="split">
            <h2>Review in progress</h2>
            <External href={'https://github.com/' + view.active.name + '/pull/' + view.active.pr}>
              {view.active.name} #{view.active.pr}
            </External>
          </div>
          <PassProgress value={view.active.progress} />
        </section>
      )}
      {view.latestReview && (
        <div>
          <div className="split">
            <h2>Latest review</h2>
            <Button onClick={() => go('Reviews')}>All reviews</Button>
          </div>
          <ReviewCard key={view.latestReview.at} report={view.latestReview} />
        </div>
      )}
      <div className="overview">
        <section>
          <div className="split">
            <h2>Recent activity</h2>
            <Button onClick={() => go('Activity')}>View all</Button>
          </div>
          {view.items?.length ? <Events items={view.items} /> : <p>No retained activity yet.</p>}
        </section>
        <section>
          <h2>GitHub connection</h2>
          <p>
            <strong>@{account.login}</strong>
            <br />
            {account.grant === 'all' ? 'All repositories' : 'Selected repositories'}
          </p>
          <small>Last signed delivery</small>
          <p>{time(view.last)}</p>
          <Button variant="outlined" onClick={() => go('Connection')}>
            Connection details
          </Button>
        </section>
      </div>
      <section className="split">
        <div>
          <h2>{account.enabled ? 'Request a review' : 'Enable your first repository'}</h2>
          <p>
            {account.enabled ? (
              <>
                Comment <code>/irf review</code> as @{account.operator} on an eligible pull request.
              </>
            ) : (
              'New repositories stay disabled until you review their settings.'
            )}
          </p>
        </div>
        <Button variant="contained" onClick={() => go('Repositories')}>
          Manage repositories
        </Button>
      </section>
    </>
  )
}

function Inventory({ items, ...props }: Props & { items: Repository[] }) {
  const [edit, setEdit] = useState<Repository>()
  return (
    <>
      {items.map((r) => (
        <div key={r.id} className="line">
          <div className="wide">
            <strong>{r.name}</strong>
            <small>
              Updated {time(r.updated)} · Last review {time(r.last)}
            </small>
            <small>
              {Object.keys(r.overrides).length ? 'Custom settings' : 'Account defaults'} {r.problem}
            </small>
          </div>
          <Badge tone={r.problem || r.access !== 'available' ? 'warn' : r.enabled ? 'good' : ''}>
            {r.problem
              ? 'Check access'
              : r.access !== 'available'
                ? r.access
                : r.enabled
                  ? 'Enabled'
                  : 'Disabled'}
          </Badge>
          <div className="row">
            {r.enabled && (
              <Button
                disabled={props.busy}
                onClick={() => props.act({ action: 'pause', repositoryId: r.id })}
              >
                Pause
              </Button>
            )}
            {r.access === 'available' && (
              <Button
                variant="outlined"
                disabled={props.busy || props.status.account?.suspended}
                onClick={() => setEdit(r)}
              >
                {r.enabled ? 'Configure' : 'Enable'}
              </Button>
            )}
          </div>
        </div>
      ))}
      {edit && <PreferencesEditor {...props} repository={edit} done={() => setEdit(undefined)} />}
    </>
  )
}
function PassProgress({ value }: { value: NonNullable<Report['progress']> }) {
  const { current, total, stage } = value
  return (
    <div role="status" style={{ marginBlock: '0.65rem' }}>
      <div className="split">
        <strong>{stage}</strong>
        <small>
          Pass {current} of {total}
        </small>
      </div>
      <LinearProgress
        variant="determinate"
        aria-label="Completed review passes"
        value={(100 * (current - 1)) / total}
        sx={{ mt: 1, height: 6, borderRadius: 4 }}
      />
    </div>
  )
}

function Reports({ items }: { items: Report[] }) {
  return items.map((r, i) => {
    if (r.comment) return <ReviewCard key={r.name + '-' + r.at + '-' + r.pr} report={r} />
    const pull = 'https://github.com/' + r.name + '/pull/' + r.pr
    return (
      <div className="line" key={i}>
        <div className="wide">
          <External href={pull}>
            {r.name} #{r.pr}
          </External>
          <small>
            {time(r.at)} · {r.head?.slice(0, 10) || 'Revision unavailable'}
          </small>
          {r.progress && <PassProgress value={r.progress} />}
          {r.issue && <small>{r.issue}</small>}
          {r.attempt !== undefined && <small>Attempts so far · {r.attempt}</small>}
          {r.total !== undefined && (
            <small>
              {r.examined} of {r.total} files examined · {r.gaps} gaps{' '}
              {r.truncated ? '· Report truncated' : ''}
            </small>
          )}
        </div>
        <Badge tone={r.progress ? 'good' : 'warn'}>{r.progress ? 'Reviewing' : r.state}</Badge>
        <div className="row">
          {r.comment && <External href={pull + '#issuecomment-' + r.comment}>Report</External>}
          <External href={pull + '/files'}>Full diff</External>
        </div>
      </div>
    )
  })
}
export function Collection({
  query,
  set,
  view,
  ...props
}: Props & { query: Query; set: (q: Query) => void; view: View<Repository | Report | EventRow> }) {
  const { page, filter, search } = query
  const inventory = page === 'Repositories'
  const reports = page === 'Reviews'
  const filters = inventory
    ? ['all', 'enabled', 'disabled', 'unavailable']
    : reports
      ? ['published', 'pending']
      : ['all', 'connection', 'configuration', 'delivery', 'review']
  const items = view.items ?? []
  return (
    <section>
      <div className="tools">
        <TextField
          type="search"
          label="Search repositories"
          value={search}
          slotProps={{ htmlInput: { maxLength: 120 } }}
          onChange={(e) => set({ ...query, offset: 0, search: e.target.value })}
        />
        <TextField
          select
          label={reports ? 'Review status' : inventory ? 'Review access' : 'Event category'}
          value={filter}
          onChange={(e) => set({ ...query, offset: 0, filter: e.target.value })}
        >
          {filters.map((value) => (
            <MenuItem key={value} value={value}>
              {value === 'published' ? 'Report history' : value[0].toUpperCase() + value.slice(1)}
            </MenuItem>
          ))}
        </TextField>
      </div>
      {items.length === 0 ? (
        <p className="empty">
          {search || (filter !== 'all' && !reports)
            ? 'No matching results.'
            : inventory
              ? 'No repositories yet. Check GitHub access and refresh.'
              : reports
                ? 'No retained reviews in this view.'
                : 'No retained activity.'}
        </p>
      ) : inventory ? (
        <Inventory key={props.status.revision} {...props} items={items as Repository[]} />
      ) : reports ? (
        <Reports items={items as Report[]} />
      ) : (
        <Events items={items as EventRow[]} />
      )}
      <Pager query={query} set={set} more={view.more} />
    </section>
  )
}
