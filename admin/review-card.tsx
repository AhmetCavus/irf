import { Award, ChevronDown, CircleAlert, GitPullRequest, Telescope, TrendingUp } from 'lucide-react'
import { adjustmentText, achievement, dimensions, rubric, type Score } from '../core/score'
import { External, time, type Report } from './common'

function Gauge({ score }: { score?: Score }) {
  if (!score)
    return (
      <div className="dial muted-dial" aria-hidden="true">
        <Telescope size={43} strokeWidth={1.5} />
      </div>
    )
  return (
    <div className="dial" role="img" aria-label={'Review score ' + score.total + ' out of 100'}>
      <svg viewBox="0 0 110 110" aria-hidden="true">
        <circle cx="55" cy="55" r="48" stroke="#ffffff26" />
        <circle
          className="arc"
          cx="55"
          cy="55"
          r="48"
          pathLength="100"
          stroke="currentColor"
          strokeLinecap="round"
          strokeDasharray={score.total + ' 100'}
          transform="rotate(-90 55 55)"
        />
      </svg>
      <div>
        {score.total}
        <span> / 100</span>
      </div>
    </div>
  )
}

function verdict(score?: Score) {
  if (!score) return 'No score for this revision'
  if (score.serious) return 'Inspect the high-impact risk'
  if (score.failed) return 'Check the failing scenario'
  if (score.incomplete) return 'Partial review · check coverage'
  if (score.adjustment) return 'Partial score · review incomplete'
  if (score.values.delivery !== null && score.values.delivery < 75) return 'Revisit the promised behavior'
  if (score.values.reliability !== null && score.values.reliability < 75)
    return 'Walk through the failure path'
  if (score.version === 2 && score.values.engineering === null) return 'Architecture match unrated'
  if (score.values.engineering !== null && score.values.engineering < 75)
    return 'Review the implementation trade-off'
  return 'The change supports the declared goal'
}

function Breakdown({ score }: { score: Score }) {
  return (
    <details className="breakdown">
      <summary>
        How the score works <ChevronDown size={16} />
      </summary>
      <div className="criteria">
        {(score.version ? dimensions : rubric).map(({ title, key, weight }) => {
          const value = score.values[key]
          const part = key === 'tests' ? undefined : score.parts?.[key]
          return (
            <div key={key}>
              <div className="split">
                {title}
                <strong>{part?.possible ? part.earned + '/' + part.possible : (value ?? 'Unrated')}</strong>
              </div>
              <div className="track">
                <div style={{ width: (value ?? 0) + '%' }} />
              </div>
              <small>
                {value === null
                  ? 'Unrated'
                  : (score.version === 3 ? 'Available points · ' : 'Weight · ') + weight}
              </small>
            </div>
          )
        })}
      </div>
      <small>
        {score.version === 3 ? (
          <>
            Earned {score.earned} of {score.possible} assessed points. The total is scaled to 100. Unrated
            criteria, review coverage and CI are reported separately.
          </>
        ) : score.version === 2 ? (
          score.adjustment ? (
            adjustmentText(score)
          ) : (
            'The score uses the reviewed scope. CI results are reported separately.'
          )
        ) : (
          <>
            Ratings range from 0 (broken) to 100 (strong) in steps of 25. A high-impact risk caps reliability
            at 50. Test confidence uses only trusted outcomes ({score.passed} passed, {score.failed} failed).
            Unrated categories carry no weight.
          </>
        )}
      </small>
      {score.previous !== undefined && (
        <small>
          Compared with the last scored revision with matching scope and evidence. A higher score does not
          confirm a fix.
        </small>
      )}
    </details>
  )
}

export function ReviewCard({ report: r }: { report: Report }) {
  const pull = 'https://github.com/' + r.name + '/pull/' + r.pr
  const score = r.score
  const badge = score && achievement(score)
  const change = score && score.previous !== undefined ? score.total - score.previous : undefined
  const caution =
    r.serious || (score && (score.serious || score.incomplete || score.failed > 0 || score.total < 75))
  return (
    <article className={'review-card' + (caution ? ' caution' : '')}>
      <div className="review-top">
        <Gauge score={score} />
        <div className="review-text">
          <div className="review-repo">
            <GitPullRequest size={15} />
            <External href={pull}>
              {r.name} #{r.pr}
            </External>
          </div>
          <h3>{r.serious && !score ? 'Inspect the high-impact risk · Unscored' : verdict(score)}</h3>
          <div className="review-meta">
            <span>{time(r.at)}</span>
            <span>{r.head?.slice(0, 10)}</span>
            {score?.incomplete && <strong>{score.possible} of 100 points assessed</strong>}
            {change !== undefined && (
              <strong>
                {change > 0 && <TrendingUp size={15} />} {score?.previous} → {score?.total} (
                {change > 0 ? '+' : ''}
                {change})
              </strong>
            )}
          </div>
        </div>
        {badge && (
          <div className="medal">
            <Award size={28} />
            {badge}
          </div>
        )}
      </div>
      {score && <Breakdown score={score} />}
      <div className="review-footer">
        <div>
          <strong>
            {r.examined} of {r.total} files examined
          </strong>
          <small>
            {r.state === 'incomplete' && (
              <>
                <CircleAlert size={13} /> Incomplete analysis ·{' '}
              </>
            )}
            {score?.limited ? 'Limited evidence · ' : ''}Advisory only
          </small>
          {r.issue && <small>{r.issue}</small>}
          {r.truncated && <small>Report truncated</small>}
        </div>
        <div className="row">
          <External href={pull + '/files'}>Full diff</External>
          <External href={pull + '#issuecomment-' + r.comment}>Open latest report</External>
        </div>
      </div>
    </article>
  )
}
