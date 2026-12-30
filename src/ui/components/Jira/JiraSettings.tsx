import { useEffect, useState } from 'react'
import { useServices } from '../../../app/providers/AppProvider'
import { useAppStore } from '../../../app/store/appStore'
import { JiraAccount } from '../../../infrastructure/jira/JiraClient'
import { ReportIdentity } from '../../../domain/timesheet/Report'
import {
  TimesheetRules,
  normalizeIssueKey,
  parseProjects,
} from '../../../domain/timesheet/Timesheet'
import { buttonCls, cardCls, inputCls, rowCardCls } from '../Settings/fieldStyles'

function Account() {
  const { jiraClient } = useServices()
  const [account, setAccount] = useState<JiraAccount | null>(null)
  const [site, setSite] = useState('')
  const [email, setEmail] = useState('')
  const [token, setToken] = useState('')
  const [isBusy, setIsBusy] = useState(true)
  const [error, setError] = useState<string | null>(null)

  async function run(action: () => Promise<JiraAccount | null>) {
    setIsBusy(true)
    setError(null)
    try {
      setAccount(await action())
      setToken('')
    } catch (e) {
      setError(String(e))
    } finally {
      setIsBusy(false)
    }
  }

  useEffect(() => {
    jiraClient
      .getAccount()
      .then(setAccount)
      .catch((e) => setError(String(e)))
      .finally(() => setIsBusy(false))
  }, [jiraClient])

  if (account) {
    return (
      <div className={rowCardCls}>
        <div>
          <div className="text-sm text-steel-secondary">{account.site}</div>
          <div className="text-[10px] text-steel-muted mt-0.5">Connected as {account.email}</div>
          {error && <p className="text-[10px] text-red-400">{error}</p>}
        </div>
        <button
          disabled={isBusy}
          onClick={() =>
            run(async () => {
              await jiraClient.disconnect()
              return null
            })
          }
          className="text-xs text-steel-muted hover:text-red-400 transition-colors"
        >
          Disconnect
        </button>
      </div>
    )
  }

  return (
    <form
      className={cardCls}
      onSubmit={(e) => {
        e.preventDefault()
        run(() => jiraClient.connect(site, email, token))
      }}
    >
      <div className="grid grid-cols-3 gap-2">
        <input
          aria-label="Site"
          placeholder="your-company.atlassian.net"
          value={site}
          onChange={(e) => setSite(e.target.value)}
          className={inputCls}
        />
        <input
          type="email"
          aria-label="Email"
          placeholder="Atlassian email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={inputCls}
        />
        <input
          type="password"
          aria-label="API token"
          placeholder="API token"
          autoComplete="off"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          className={inputCls}
        />
      </div>
      <div className="flex items-center justify-between gap-4">
        <p className="text-[10px] text-steel-muted">
          Create an API token (without scopes) at id.atlassian.com, under Security. It is kept in
          the system credential store.
        </p>
        <button type="submit" disabled={isBusy || !site || !email || !token} className={buttonCls}>
          Connect
        </button>
      </div>
      {error && <p className="text-[10px] text-red-400">{error}</p>}
    </form>
  )
}

function Rules() {
  const { timesheetService } = useServices()
  const tasks = useAppStore((s) => s.tasks)
  const [rules, setRules] = useState<TimesheetRules | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    timesheetService
      .getRules(tasks)
      .then(setRules)
      .catch((e) => setMessage(String(e)))
  }, [timesheetService, tasks])

  if (!rules) return message && <p className="text-[10px] text-red-400">{message}</p>

  function change(next: TimesheetRules) {
    setRules(next)
    setMessage(null)
  }

  const isValid = rules.generalKey === '' || normalizeIssueKey(rules.generalKey) !== null

  async function handleSave() {
    try {
      await timesheetService.saveGeneralRules(rules!, tasks)
      setMessage('Saved')
    } catch (e) {
      setMessage(String(e))
    }
  }

  return (
    <div className={`${cardCls} text-xs text-steel-secondary`}>
      <label className="flex items-center justify-between">
        Projects to recognise in descriptions
        <input
          defaultValue={rules.ticketProjects.join(', ')}
          placeholder="PROJ"
          onChange={(e) => change({ ...rules, ticketProjects: parseProjects(e.target.value) })}
          className={`${inputCls} w-28 font-mono`}
        />
      </label>
      <label className="flex items-center justify-between">
        General ticket
        <input
          placeholder="PROJ-123"
          value={rules.generalKey}
          onChange={(e) => change({ ...rules, generalKey: e.target.value.trim().toUpperCase() })}
          className={`${inputCls} w-28 font-mono`}
        />
      </label>
      <p className="text-[10px] text-steel-muted">
        Where each task's time goes is set in its Edit dialog, from the task list.
      </p>
      <div className="flex items-center justify-end gap-3">
        <span className="text-steel-muted">{message}</span>
        <button onClick={handleSave} disabled={!isValid} className={buttonCls}>
          Save
        </button>
      </div>
    </div>
  )
}

function Identity() {
  const { timesheetService } = useServices()
  const [identity, setIdentity] = useState<ReportIdentity | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    timesheetService
      .getReportIdentity()
      .then(setIdentity)
      .catch((e) => setMessage(String(e)))
  }, [timesheetService])

  if (!identity) return message && <p className="text-[10px] text-red-400">{message}</p>

  const fields = [
    { field: 'person', label: 'Who I am', placeholder: 'Jane Doe [123]' },
    { field: 'project', label: 'Project I work on', placeholder: 'Acme [45]' },
  ] as const

  return (
    <form
      className={`${cardCls} text-xs text-steel-secondary`}
      onSubmit={async (e) => {
        e.preventDefault()
        try {
          await timesheetService.saveReportIdentity(identity)
          setMessage('Saved')
        } catch (error) {
          setMessage(String(error))
        }
      }}
    >
      {fields.map(({ field, label, placeholder }) => (
        <label key={field} className="flex items-center justify-between">
          {label}
          <input
            value={identity[field]}
            placeholder={placeholder}
            onChange={(e) => {
              setIdentity({ ...identity, [field]: e.target.value })
              setMessage(null)
            }}
            className={`${inputCls} w-64`}
          />
        </label>
      ))}
      <div className="flex items-center justify-between gap-3">
        <p className="text-[10px] text-steel-muted">
          Written on every line of the exported monthly report.
        </p>
        <span className="ml-auto text-steel-muted">{message}</span>
        <button type="submit" className={buttonCls}>
          Save
        </button>
      </div>
    </form>
  )
}

export function JiraSettings() {
  return (
    <section>
      <p className="text-[10px] text-steel-disabled uppercase tracking-widest mb-3 font-medium">
        Jira
      </p>
      <div className="space-y-2">
        <Account />
        <Identity />
        <Rules />
      </div>
    </section>
  )
}
