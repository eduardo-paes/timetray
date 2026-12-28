const TIMEOUT_MS = 10_000

export interface ExchangeRate {
  rate: number
  /** Epoch milliseconds. */
  updatedAt: number
  nextUpdateAt: number
}

interface RatesResponse {
  result: string
  rates: Record<string, number>
  time_last_update_unix: number
  time_next_update_unix: number
}

/** Daily rates from ExchangeRate-API. Its open endpoint requires the attribution link in the UI. */
export class ExchangeRateClient {
  private cache = new Map<string, RatesResponse>()

  constructor(private request: typeof fetch = (...args) => fetch(...args)) {}

  async getRate(from: string, to: string, isForced = false): Promise<ExchangeRate> {
    let data = this.cache.get(from)
    if (isForced || !data || data.time_next_update_unix * 1000 <= Date.now()) {
      data = await this.load(from)
      this.cache.set(from, data)
    }
    const rate = data.rates[to]
    if (!(rate > 0)) throw new Error(`No exchange rate from ${from} to ${to}`)
    return {
      rate,
      updatedAt: data.time_last_update_unix * 1000,
      nextUpdateAt: data.time_next_update_unix * 1000,
    }
  }

  private async load(base: string): Promise<RatesResponse> {
    const response = await this.request(`https://open.er-api.com/v6/latest/${base}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!response.ok) throw new Error(`Exchange rate service answered ${response.status}`)
    const data = (await response.json()) as RatesResponse
    if (data.result !== 'success') throw new Error('Exchange rate service returned an error')
    return data
  }
}
