import { describe, expect, it, vi } from 'vitest'
import { ExchangeRateClient } from './ExchangeRateClient'

function respond(nextUpdate: number, status = 200) {
  const body = {
    result: 'success',
    rates: { BRL: 5.5 },
    time_last_update_unix: 1000,
    time_next_update_unix: nextUpdate,
  }
  return vi.fn(async () => new Response(JSON.stringify(body), { status }))
}

const future = Math.floor(Date.now() / 1000) + 3600

describe('ExchangeRateClient', () => {
  it('asks once until the next update is due', async () => {
    const request = respond(future)
    const client = new ExchangeRateClient(request)
    await client.getRate('USD', 'BRL')
    expect(await client.getRate('USD', 'BRL')).toEqual({
      rate: 5.5,
      updatedAt: 1_000_000,
      nextUpdateAt: future * 1000,
    })
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('asks again when forced', async () => {
    const request = respond(future)
    const client = new ExchangeRateClient(request)
    await client.getRate('USD', 'BRL')
    await client.getRate('USD', 'BRL', true)
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('asks again once the rates are outdated', async () => {
    const request = respond(2000)
    const client = new ExchangeRateClient(request)
    await client.getRate('USD', 'BRL')
    await client.getRate('USD', 'BRL')
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('fails on an error status or an unknown currency', async () => {
    await expect(
      new ExchangeRateClient(respond(future, 429)).getRate('USD', 'BRL'),
    ).rejects.toThrow('429')
    await expect(new ExchangeRateClient(respond(future)).getRate('USD', 'XXX')).rejects.toThrow(
      'XXX',
    )
  })
})
