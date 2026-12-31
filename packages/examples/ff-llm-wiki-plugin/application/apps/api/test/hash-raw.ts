import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { RAW_DIR } from '../src/wiki/paths.js'

/** Hash every raw Markdown source file for source-layer immutability checks. */
export function hashRaw(): { files: number; digest: string } {
  const files = readdirSync(RAW_DIR)
    .filter(file => file.endsWith('.md'))
    .sort()
  const hash = createHash('sha256')
  for (const file of files) {
    hash.update(file)
    hash.update(readFileSync(join(RAW_DIR, file), 'utf8'))
  }
  return { files: files.length, digest: hash.digest('hex') }
}
