import Database from '@tauri-apps/plugin-sql'

export class SettingsRepository {
  constructor(private db: Database) {}

  async get(key: string): Promise<string | undefined> {
    const rows = await this.db.select<Array<{ value: string }>>(
      'SELECT value FROM settings WHERE key = ?',
      [key],
    )
    return rows[0]?.value
  }

  async set(key: string, value: string): Promise<void> {
    await this.db.execute('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [
      key,
      value,
    ])
  }
}
