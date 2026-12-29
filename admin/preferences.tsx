import { useState } from 'react'
import {
  MenuItem,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  TextField,
  Checkbox,
  FormControlLabel,
  Alert,
} from '@mui/material'
import { Badge, type Props, type Preview, type Preferences, type Repository } from './common'

const titles = {
  protectedPrefixes: 'Protected paths',
  scopePrefixes: 'Expected scope',
  retentionDays: 'Retention in days',
  model: 'Yoster agent',
}
function agentLabel(value: string) {
  if (!value) return 'Disabled'
  return value.startsWith('agent/') ? value.slice(6) : 'Legacy model · ' + value
}
const fields = Object.keys(titles) as (keyof Preferences)[]
type EditorProps = Props & { repository?: Repository; done?: () => void }
export function Confirmation({
  preview,
  close,
  act,
  busy,
  done,
}: EditorProps & {
  preview: Preview
  close: () => void
}) {
  const { settings, overrides } = preview
  const policy = preview.selection?.policy
  return (
    <Dialog open fullWidth onClose={close}>
      <DialogTitle>
        {policy ? 'Confirm ' + policy.repository : settings ? 'Confirm account defaults' : 'Resume account'}
      </DialogTitle>
      <DialogContent>
        {policy && (
          <p>
            Repository {policy.repositoryId} · Installation {policy.installationId} · Operator{' '}
            {policy.operatorId} · Bot {policy.botId}
          </p>
        )}
        {settings && (
          <dl>
            {fields.map((field) => (
              <div className="pair" key={field}>
                <dt>{titles[field]}</dt>
                <dd>
                  {field === 'model'
                    ? agentLabel(settings.model)
                    : (Array.isArray(settings[field])
                        ? settings[field]
                            .map((s) => s.trim())
                            .filter(Boolean)
                            .join(', ')
                        : String(settings[field]).trim()) || 'None'}{' '}
                  <Badge>{overrides && field in overrides ? 'Override' : 'Account'}</Badge>
                </dd>
              </div>
            ))}
          </dl>
        )}
        {settings?.model && (
          <Alert severity="warning">
            Selected repositories will send review context and changed lines to {agentLabel(settings.model)}.
            Use only a trusted local connection.
          </Alert>
        )}
        {preview.configureHook && (
          <Alert severity="warning">
            IRF will set the App webhook to {preview.url} and replace its signing secret.
          </Alert>
        )}
        <h3>Affected repositories ({preview.affected.length})</h3>
        <p>{preview.affected.join(', ') || 'No existing repositories change.'}</p>
        <p>
          {preview.enabled
            ? 'Only enabled repositories accept manual reviews.'
            : 'Account reviews will stay paused.'}
        </p>
      </DialogContent>
      <DialogActions>
        <Button onClick={close}>Cancel</Button>
        <Button
          disabled={busy}
          variant="contained"
          onClick={() => {
            act({ action: 'enable', confirmation: preview.confirmation })
            close()
            done?.()
          }}
        >
          Confirm changes
        </Button>
      </DialogActions>
    </Dialog>
  )
}

export function PreferencesEditor(props: EditorProps) {
  const { repository: r, status, act, busy, done } = props
  const defaults = status.account!.defaults
  const [draft, setDraft] = useState({ ...defaults, ...r?.overrides })
  const [custom, setCustom] = useState(Object.keys(r?.overrides ?? {}))
  const [preview, setPreview] = useState<Preview>()
  const overrides = r
    ? Object.fromEntries(custom.map((field) => [field, draft[field as keyof Preferences]]))
    : undefined
  const settings = r ? { ...defaults, ...overrides } : draft
  const form = (
    <div className="stack">
      <p>
        {r
          ? 'Use account defaults or override individual fields. Confirming enables this repository.'
          : 'These defaults apply to new repositories and to fields that inherit from the account.'}
      </p>
      {fields.map((field) => {
        const value = settings[field]
        const list = Array.isArray(value)
        const inherited = !!r && !custom.includes(field)
        return (
          <div key={field}>
            {r && (
              <FormControlLabel
                control={
                  <Checkbox
                    size="small"
                    checked={inherited}
                    onChange={() =>
                      setCustom(inherited ? [...custom, field] : custom.filter((key) => key !== field))
                    }
                  />
                }
                label={'Inherit ' + titles[field].toLowerCase()}
              />
            )}
            {field === 'model' ? (
              <TextField
                select
                label={titles.model}
                disabled={inherited}
                value={settings.model}
                slotProps={{ inputLabel: { shrink: true }, select: { displayEmpty: true } }}
                helperText={
                  status.agents.length
                    ? 'Choose a connected agent or disable inference.'
                    : 'In Yoster, open IRF → Agents → Connect to agent. Then refresh IRF.'
                }
                onChange={(e) => setDraft({ ...draft, model: e.target.value })}
              >
                <MenuItem value="">Disabled</MenuItem>
                {settings.model && !status.agents.some((name) => 'agent/' + name === settings.model) && (
                  <MenuItem disabled value={settings.model}>
                    {agentLabel(settings.model)}
                    {settings.model.startsWith('agent/') ? ' · Disconnected' : ''}
                  </MenuItem>
                )}
                {status.agents.map((name) => (
                  <MenuItem key={name} value={'agent/' + name}>
                    {name}
                  </MenuItem>
                ))}
              </TextField>
            ) : (
              <TextField
                label={titles[field]}
                multiline={list}
                minRows={list ? 2 : undefined}
                type={field === 'retentionDays' ? 'number' : 'text'}
                disabled={inherited}
                value={list ? value.join('\n') : value}
                slotProps={{ htmlInput: field === 'retentionDays' ? { min: 1, max: 365 } : {} }}
                helperText={list ? 'One path prefix per line' : '1–365 days for new records'}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    [field]: list
                      ? e.target.value.split('\n')
                      : field === 'retentionDays'
                        ? Number(e.target.value)
                        : e.target.value,
                  })
                }
              />
            )}
          </div>
        )
      })}
      <div className="row">
        <Button
          variant="contained"
          disabled={busy}
          onClick={() => {
            const clean = (prefs: Partial<Preferences>) =>
              Object.fromEntries(
                Object.entries(prefs).map(([field, v]) => [
                  field,
                  Array.isArray(v)
                    ? v.map((s) => s.trim()).filter(Boolean)
                    : typeof v === 'string'
                      ? v.trim()
                      : v,
                ]),
              )
            act(
              r
                ? { action: 'preview', repositoryId: r.id, overrides: clean(overrides!) }
                : { action: 'defaults', settings: clean(settings) },
              setPreview,
            )
          }}
        >
          {r ? 'Preview and enable' : 'Preview defaults'}
        </Button>
        {done && <Button onClick={done}>Cancel</Button>}
      </div>
      {preview && <Confirmation {...props} preview={preview} close={() => setPreview(undefined)} />}
    </div>
  )
  return r ? (
    <Dialog open fullWidth onClose={done}>
      <DialogTitle>{r.name}</DialogTitle>
      <DialogContent>
        {props.error && <Alert severity="error">{props.error}</Alert>}
        {form}
      </DialogContent>
    </Dialog>
  ) : (
    <section>
      <h2>Account defaults</h2>
      {form}
    </section>
  )
}
