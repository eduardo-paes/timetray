import { useEffect, useState } from 'react'
import { useServices } from '../../../app/providers/AppProvider'
import { useAppStore } from '../../../app/store/appStore'
import { JiraAccount } from '../../../infrastructure/jira/JiraClient'
import { ReportIdentity } from '../../../domain/timesheet/Report'
import {
  TaskRule,
  TimesheetRules,
  normalizeIssueKey,
  parseProjects,
} from '../../../domain/timesheet/Timesheet'

const inputCls =
  'bg-obs-700 border border-obs-500 text-steel-secondary text-xs rounded-[6px] px-2 py-1.5 focus:outline-none focus:border-copper/60'
const buttonCls =
  'px-3 py-1.5 text-xs bg-copper/20 border border-copper/40 text-copper-bright hover:bg-copper/30 rounded-[6px] transition-colors disabled:opacity-40'
const cardCls = 'px-4 py-3 rounded-[10px] bg-obs-800 border border-obs-500 space-y-3'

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
      <div className={`${cardCls} flex items-center justify-between`}>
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

  function changeTask(taskId: string, rule: TaskRule) {
    change({ ...rules!, tasks: { ...rules!.tasks, [taskId]: rule } })
  }

  const isValid =
    (rules.generalKey === '' || normalizeIssueKey(rules.generalKey) !== null) &&
    Object.values(rules.tasks).every((r) => r.kind !== 'issue' || normalizeIssueKey(r.issueKey))

  async function handleSave() {
    try {
      await timesheetService.saveRules(rules!)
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
      {tasks.map((task) => {
        const rule = rules.tasks[task.id] ?? { kind: 'general' }
        return (
          <div key={task.id} className="flex items-center gap-2">
            <span
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: task.color ?? '#7B8794' }}
            />
            <span className="flex-1">{task.name}</span>
            {rule.kind === 'issue' && (
              <input
                aria-label={`Ticket for ${task.name}`}
                placeholder="PROJ-123"
                value={rule.issueKey}
                onChange={(e) =>
                  changeTask(task.id, {
                    kind: 'issue',
                    issueKey: e.target.value.trim().toUpperCase(),
                  })
                }
                className={`${inputCls} w-28 font-mono`}
              />
            )}
            <select
              aria-label={`Rule for ${task.name}`}
              value={rule.kind}
              onChange={(e) => {
                const kind = e.target.value as TaskRule['kind']
                changeTask(task.id, kind === 'issue' ? { kind, issueKey: '' } : { kind })
              }}
              className={`${inputCls} w-36`}
            >
              <option value="general">General ticket</option>
              <option value="issue">Specific ticket</option>
              <option value="ask">Ask for a ticket</option>
              <option value="skip">Never log</option>
            </select>
          </div>
        )
      })}
      <div className="flex items-center justify-end gap-3">
        <span className="text-steel-muted">{message}</span>
        <button onClick={handleSave} disabled={!isValid} className={buttonCls}>
          Save rules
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
