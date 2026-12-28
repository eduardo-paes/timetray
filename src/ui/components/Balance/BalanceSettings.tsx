import { useEffect, useState } from 'react'
import { useServices } from '../../../app/providers/AppProvider'
import { useAppStore } from '../../../app/store/appStore'
import { BalanceSettings as Settings, toSource, toTarget } from '../../../domain/balance/Balance'
import { ExchangeRate } from '../../../infrastructure/rates/ExchangeRateClient'
import { CURRENCIES, formatMoney, parseAmount } from '../../../shared/money'
import { RateSource } from './RateSource'
import { RefreshRateButton } from './RefreshRateButton'
import { buttonCls, cardCls, inputCls } from '../Settings/fieldStyles'

const HOUR = 3600
const currencyNames = new Intl.DisplayNames('en-US', { type: 'currency' })

const MANUAL_RATE = { isAutoRate: false, rateUpdatedAt: 0, rateNextUpdateAt: 0 }

interface Draft extends Omit<Settings, 'hourlyRate' | 'conversionRate'> {
  hourlyRate: string
  conversionRate: string
}

function CurrencySelect(props: { label: string; value: string; onChange: (code: string) => void }) {
  return (
    <select
      aria-label={props.label}
      value={props.value}
      onChange={(e) => props.onChange(e.target.value)}
      className={`${inputCls} w-52`}
    >
      {CURRENCIES.map((code) => (
        <option key={code} value={code}>
          {code} · {currencyNames.of(code)}
        </option>
      ))}
    </select>
  )
}

function withRate(draft: Draft, { rate, updatedAt, nextUpdateAt }: ExchangeRate): Draft {
  return {
    ...draft,
    conversionRate: String(rate),
    rateUpdatedAt: updatedAt,
    rateNextUpdateAt: nextUpdateAt,
  }
}

export function BalanceSettings() {
  const { balanceService } = useServices()
  const tasks = useAppStore((s) => s.tasks)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [rateError, setRateError] = useState<string | null>(null)

  useEffect(() => {
    balanceService
      .getSettings(tasks)
      .then((s) =>
        setDraft({
          ...s,
          hourlyRate: s.hourlyRate > 0 ? String(s.hourlyRate) : '',
          conversionRate: s.sourceCurrency === s.targetCurrency ? '' : String(s.conversionRate),
        }),
      )
      .catch((e) => setMessage(String(e)))
  }, [balanceService, tasks])

  const from = draft?.sourceCurrency
  const to = draft?.targetCurrency
  const isAutoRate = draft?.isAutoRate

  useEffect(() => {
    if (!from || !to || from === to || !isAutoRate) return
    let isStale = false
    balanceService
      .getRate(from, to)
      .then((found) => {
        if (isStale) return
        setRateError(null)
        setDraft((d) => d && withRate(d, found))
      })
      .catch((e) => {
        if (isStale) return
        console.warn('[TimeTray] Exchange rate request failed:', e)
        setRateError('Could not get the current rate. Check your connection or type one instead.')
      })
    return () => {
      isStale = true
    }
  }, [balanceService, from, to, isAutoRate])

  async function refreshRate(from: string, to: string) {
    const found = await balanceService.getRate(from, to, true)
    setRateError(null)
    setMessage(null)
    setDraft((d) =>
      d && d.sourceCurrency === from && d.targetCurrency === to ? withRate(d, found) : d,
    )
  }

  return (
    <section>
      <p className="text-[10px] text-steel-disabled uppercase tracking-widest mb-3 font-medium">
        Balance
      </p>
      {draft ? form(draft) : message && <p className="text-[10px] text-red-400">{message}</p>}
    </section>
  )

  function form(draft: Draft) {
    const { sourceCurrency, targetCurrency } = draft
    const isSame = sourceCurrency === targetCurrency
    const hourlyRate = parseAmount(draft.hourlyRate)
    const conversionRate = isSame ? 1 : parseAmount(draft.conversionRate)
    const settings =
      hourlyRate !== null && conversionRate !== null
        ? { ...draft, hourlyRate, conversionRate }
        : null

    function change(next: Partial<Draft>) {
      setDraft({ ...draft, ...next })
      setMessage(null)
      setRateError(null)
    }

    return (
      <form
        className={`${cardCls} text-xs text-steel-secondary`}
        onSubmit={async (e) => {
          e.preventDefault()
          if (!settings) return
          try {
            await balanceService.saveSettings(settings)
            setMessage('Saved')
          } catch (error) {
            setMessage(String(error))
          }
        }}
      >
        <div className="flex items-center gap-2">
          <span className="flex-1">I earn per hour</span>
          <input
            aria-label="Hourly rate"
            inputMode="decimal"
            placeholder="25.00"
            value={draft.hourlyRate}
            onChange={(e) => change({ hourlyRate: e.target.value })}
            className={`${inputCls} w-24 font-mono text-right`}
          />
          <CurrencySelect
            label="Currency I am paid in"
            value={sourceCurrency}
            onChange={(code) => change({ sourceCurrency: code, conversionRate: '' })}
          />
        </div>
        <div className="flex items-center gap-2">
          <span className="flex-1">Show my balance in</span>
          <CurrencySelect
            label="Currency to convert to"
            value={targetCurrency}
            onChange={(code) => change({ targetCurrency: code, conversionRate: '' })}
          />
        </div>
        {!isSame && (
          <div className="flex items-center gap-2">
            <span>Conversion rate</span>
            <label className="flex items-center gap-1.5 ml-3 mr-auto text-steel-muted cursor-pointer">
              <input
                type="checkbox"
                checked={draft.isAutoRate}
                onChange={(e) => change({ ...MANUAL_RATE, isAutoRate: e.target.checked })}
                className="accent-copper"
              />
              Update from the web every day
            </label>
            <span className="font-mono text-steel-muted">1 {sourceCurrency} =</span>
            <input
              aria-label="Conversion rate"
              inputMode="decimal"
              placeholder={draft.isAutoRate && !rateError ? 'Loading…' : '0.00'}
              readOnly={draft.isAutoRate && !rateError}
              value={draft.conversionRate}
              onChange={(e) => change({ conversionRate: e.target.value, ...MANUAL_RATE })}
              className={`${inputCls} w-24 font-mono text-right read-only:text-steel-muted`}
            />
            <span className="font-mono text-steel-muted w-8">{targetCurrency}</span>
            <RefreshRateButton
              key={`${sourceCurrency}:${targetCurrency}`}
              onRefresh={() => refreshRate(sourceCurrency, targetCurrency)}
            />
          </div>
        )}
        {!isSame && (draft.isAutoRate || draft.rateUpdatedAt > 0) && (
          <div className="text-[10px] text-right">
            {rateError ? <span className="text-red-400">{rateError}</span> : <RateSource />}
          </div>
        )}

        <div className="pt-3 border-t border-obs-500">
          <p className="mb-2">Paid tasks</p>
          <div className="flex flex-wrap gap-2">
            {tasks.map((task) => {
              const isPaid = draft.paidTasks[task.id] ?? true
              return (
                <label
                  key={task.id}
                  className={`flex items-center gap-2 px-2.5 py-1.5 rounded-[6px] border cursor-pointer transition-colors ${
                    isPaid
                      ? 'bg-copper/10 border-copper/40 text-steel-primary'
                      : 'border-obs-500 text-steel-muted hover:text-steel-secondary'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={isPaid}
                    onChange={(e) =>
                      change({ paidTasks: { ...draft.paidTasks, [task.id]: e.target.checked } })
                    }
                    className="accent-copper"
                  />
                  {task.name}
                </label>
              )
            })}
          </div>
        </div>

        <div className="flex items-center gap-3 pt-3 border-t border-obs-500">
          <p className="text-steel-muted">
            {settings ? (
              <>
                8 hours ={' '}
                {!isSame && `${formatMoney(toSource(8 * HOUR, settings), sourceCurrency)} = `}
                <b className="text-steel-primary">
                  {formatMoney(toTarget(8 * HOUR, settings), targetCurrency)}
                </b>
              </>
            ) : (
              'Fill in amounts above zero to save.'
            )}
          </p>
          <span className="ml-auto text-steel-muted">{message}</span>
          <button type="submit" disabled={!settings} className={buttonCls}>
            Save
          </button>
        </div>
      </form>
    )
  }
}
