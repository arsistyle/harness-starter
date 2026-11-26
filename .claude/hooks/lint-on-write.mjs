#!/usr/bin/env node
/**
 * PostToolUse hook (Edit|Write) — runs ESLint on the file that was just touched
 * and blocks the turn with the real ESLint output when it fails, so Claude fixes
 * it immediately instead of discovering it later at `pnpm run check`.
 *
 * This is the runtime enforcement side of the mechanical rules documented in
 * `.claude/rules/*.md` and implemented in `eslint.config.js` . It does not replace `pnpm run check`/`pnpm run lint` — it just moves
 * the same feedback earlier, to the exact edit that introduced it.
 *
 * Protocol: reads the PostToolUse payload on stdin, exits 0 (silent) when nothing
 * applies or lint is clean, exits 2 with ESLint's output on stderr when it isn't —
 * Claude Code feeds stderr back to Claude on exit code 2.
 */
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'

const LINTABLE_EXTENSIONS = new Set(['.ts', '.tsx'])

async function readStdin() {
  const chunks = []
  for await (const chunk of process.stdin) chunks.push(chunk)
  return Buffer.concat(chunks).toString('utf8')
}

/** Mirrors isNewSourceFile() in rules-audit.mjs — same repo-relative check, so the two
 * hooks agree on what counts as a source file regardless of how file_path is delivered
 * (absolute, or already relative without a leading separator). */
function isLintable(filePath) {
  if (!filePath) return false
  const normalized = filePath.replace(/\\/g, '/')
  const relPath = normalized.includes('/src/')
    ? normalized.slice(normalized.indexOf('/src/') + 1)
    : normalized.startsWith('src/')
      ? normalized
      : null
  if (!relPath) return false
  if (relPath === 'src/routeTree.gen.ts') return false
  return LINTABLE_EXTENSIONS.has(path.extname(relPath))
}

async function main() {
  let payload
  try {
    payload = JSON.parse(await readStdin())
  } catch {
    return
  }
  if (!payload || typeof payload !== 'object') return

  const filePath = (payload.tool_input || {}).file_path
  if (!isLintable(filePath) || !existsSync(filePath)) return

  try {
    execFileSync('pnpm', ['exec', 'eslint', '--no-warn-ignored', filePath], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: process.platform === 'win32',
    })
    // Clean — silent success.
  } catch (err) {
    const output = [err.stdout, err.stderr].filter(Boolean).join('\n').trim()
    if (!output) return // eslint failed to run at all (e.g. not installed yet) — don't block on that
    process.stderr.write(
      `ESLint found issues in ${filePath} — fix them before moving on:\n\n${output}\n`,
    )
    process.exitCode = 2
  }
}

await main()
