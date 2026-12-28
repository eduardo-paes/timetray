import { describe, expect, it } from 'vitest'
import { CURRENCIES, formatMoney, formatMoneyShort, parseAmount } from './money'

describe('parseAmount', () => {
  it.each([
    ['25', 25],
    ['5.43', 5.43],
    ['5,43', 5.43],
    [' 5,4321 ', 5.4321],
    ['1.234,56', 1234.56],
    ['1,234.56', 1234.56],
  ])('reads %s', (text, amount) => {
    expect(parseAmount(text)).toBe(amount)
  })

  it.each(['', '0', '-5', 'abc', '5 USD', '1e3', '1,234,567', ',5'])('rejects "%s"', (text) => {
    expect(parseAmount(text)).toBeNull()
  })
})

describe('formatMoney', () => {
  it('uses the decimals of the currency', () => {
    expect(formatMoney(1234.5, 'BRL')).toBe('R$1,234.50')
    expect(formatMoney(1234.5, 'JPY')).toBe('¥1,235')
    expect(formatMoneyShort(2500, 'USD')).toBe('$2.5K')
  })

  it('knows every offered currency', () => {
    for (const code of CURRENCIES) expect(() => formatMoney(1, code)).not.toThrow()
  })
})
