#!/usr/bin/env node
/**
 * PreToolUse hook (Bash) — denies a command that invokes `npm` instead of `pnpm`.
 * See CLAUDE.md § Code conventions.
 *
 * This can't do real shell parsing, so it works on the raw command text with two
 * mitigations against false positives:
 *   1. Quoted regions (' or ") are masked out before matching, so `npm` mentioned inside
 *      a string literal — a commit message, test fixture, or doc-generation script — is
 *      not mistaken for an actual invocation. Verified against the exact false positive
 *      hit during development: `python3 -c "cmd = 'foo && npm install'"` no longer denies.
 *   2. `npm` must be followed by whitespace or end-of-string, not just a word boundary,
 *      so `npm-check-updates` (a distinct, legitimate CLI tool) is not caught.
 *
 * Known limitation: heredoc bodies (`<<'EOF' ... EOF`) are not quote-delimited syntax, so
 * example npm commands written inside one (as in this hook's own test fixtures) can still
 * false-positive. Full shell parsing would be needed to close that gap; not worth it here.
 */

function maskQuotedRegions(cmd) {
  let out = ''
  let inSingle = false
  let inDouble = false
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i]
    const escaped = cmd[i - 1] === '\\'
    if (c === "'" && !inDouble && !escaped) {
      inSingle = !inSingle
      out += ' '
      continue
    }
    if (c === '"' && !inSingle && !escaped) {
      inDouble = !inDouble
      out += ' '
      continue
    }
    out += inSingle || inDouble ? ' ' : c
  }
  return out
}

// Anchors a "new command" position: string start, a chain operator, a newline (a
// multi-line script), or an opening subshell paren. Optional env-var assignments
// (NODE_ENV=production npm run build) may sit between the anchor and `npm`.
const NPM_INVOCATION = /(?:^|&&|;|\||\n|\()\s*(?:[A-Za-z_]\w*=\S*\s+)*npm(?=\s|$)/

async function readStdin() {
  const chunks = []
  for await (const chunk of process.stdin) chunks.push(chunk)
  return Buffer.concat(chunks).toString('utf8')
}

async function main() {
  let payload
  try {
    payload = JSON.parse(await readStdin())
  } catch {
    return
  }
  if (!payload || typeof payload !== 'object') return

  const cmd = (payload.tool_input || payload || {}).command
  if (typeof cmd !== 'string' || !cmd) return

  if (!NPM_INVOCATION.test(maskQuotedRegions(cmd))) return

  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason:
          'This project uses pnpm, never npm. Translate: npm i -> pnpm i, ' +
          'npm run X -> pnpm run X, npm ci -> pnpm install --frozen-lockfile.',
      },
    }),
  )
}

await main()
