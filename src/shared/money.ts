export const CURRENCIES = [
  'USD',
  'EUR',
  'GBP',
  'BRL',
  'ARS',
  'AUD',
  'CAD',
  'CHF',
  'CLP',
  'CNY',
  'COP',
  'CZK',
  'DKK',
  'HKD',
  'HUF',
  'ILS',
  'INR',
  'JPY',
  'KRW',
  'MXN',
  'NOK',
  'NZD',
  'PEN',
  'PLN',
  'RON',
  'SEK',
  'SGD',
  'TRY',
  'UAH',
  'UYU',
  'ZAR',
]

export function formatMoney(amount: number, currency: string): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(amount)
}

/** Short form for chart axes, such as R$2.5K. */
export function formatMoneyShort(amount: number, currency: string): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    notation: 'compact',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount)
}

/** Accepts a decimal point or comma. Null when it is not a positive number. */
export function parseAmount(text: string): number | null {
  const input = text.trim()
  const lastSeparator = Math.max(input.lastIndexOf(','), input.lastIndexOf('.'))
  const whole = lastSeparator < 0 ? input : input.slice(0, lastSeparator)
  const decimals = lastSeparator < 0 ? '' : input.slice(lastSeparator + 1)
  if (!/^(\d+|\d{1,3}([.,])\d{3}(\2\d{3})*)$/.test(whole) || !/^\d*$/.test(decimals)) return null
  // 1,234,567 has no decimals: the same separator cannot group and mark decimals.
  if (lastSeparator >= 0 && whole.includes(input[lastSeparator])) return null
  const amount = Number(`${whole.replace(/[.,]/g, '')}.${decimals || '0'}`)
  return amount > 0 ? amount : null
}
