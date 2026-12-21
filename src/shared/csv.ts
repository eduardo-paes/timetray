export function escapeCsv(val: string | null | undefined): string {
  if (val === null || val === undefined) return ''
  if (/[",\r\n]/.test(val)) return `"${val.replace(/"/g, '""')}"`
  return val
}
