// Small JSON files on disk: layout/limits (config.json) and table state (state.json).
// Writes are atomic (temp file then rename), and a damaged file never stops the service starting.
import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export function openStore(dir) {
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  chmodSync(dir, 0o700) // mkdir's mode only applies to a new folder
  const path = (name) => join(dir, name)
  return {
    read(name) {
      try { return JSON.parse(readFileSync(path(name), 'utf8')) } catch { return null }
    },
    write(name, data) {
      const tmp = `${path(name)}.tmp`
      writeFileSync(tmp, JSON.stringify(data), { mode: 0o600 })
      renameSync(tmp, path(name))
    },
  }
}
