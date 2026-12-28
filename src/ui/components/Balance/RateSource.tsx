import { openUrl } from '@tauri-apps/plugin-opener'

/** The free rates are licensed on the condition that this link is shown next to them. */
export function RateSource() {
  return (
    <button
      type="button"
      onClick={() => openUrl('https://www.exchangerate-api.com').catch(() => {})}
      className="text-steel-muted underline decoration-steel-disabled hover:text-steel-secondary transition-colors"
    >
      Rates By Exchange Rate API
    </button>
  )
}
