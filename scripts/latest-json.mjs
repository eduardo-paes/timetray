// Writes the latest.json that the app's updater reads from the newest GitHub release.
// Usage: node scripts/latest-json.mjs <bundles folder> <version> <notes file>
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'

const [folder, version, notesFile] = process.argv.slice(2)
const files = readdirSync(folder, { recursive: true }).map(String)

function platform(suffix) {
  const found = files.filter((f) => f.endsWith(suffix))
  if (found.length !== 1) throw new Error(`Expected one ${suffix} file, found ${found.length}`)
  return {
    url: `https://github.com/eduardo-paes/timetray/releases/download/v${version}/${basename(found[0])}`,
    signature: readFileSync(join(folder, `${found[0]}.sig`), 'utf8').trim(),
  }
}

const latest = {
  version,
  notes: readFileSync(notesFile, 'utf8').trim(),
  pub_date: new Date().toISOString(),
  platforms: {
    'windows-x86_64-nsis': platform('-setup.exe'),
    'windows-x86_64-msi': platform('.msi'),
    'linux-x86_64-rpm': platform('.rpm'),
    'linux-x86_64-deb': platform('.deb'),
  },
}
writeFileSync(join(folder, 'latest.json'), JSON.stringify(latest, null, 2) + '\n')
