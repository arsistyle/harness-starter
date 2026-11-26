#!/usr/bin/env node
/**
 * Deterministic auditor for the exit checklist in `docs/EXIT_CHECKLIST.md`, plus the
 * conformance gate that guards publishing a branch (see docs/CONFORMANCE_ENFORCEMENT.md).
 *
 * Everything is measured against the **base**: the merge-base of HEAD and the
 * target branch (origin/develop, then origin/main, then HEAD). The unit under
 * audit is "what this branch changes", however many commits it took.
 *
 * Severities
 *   block — introduced by the branch. Fails the audit.
 *   warn  — likely a violation but heuristic; reported, does not fail.
 *   debt  — pre-existing at the base and not made worse. Reported for visibility.
 *
 * Modes
 *   (default)                   audit the branch diff vs the base (exit 1 on block)
 *   --base <ref>                measure against merge-base(HEAD, <ref>) instead
 *   --staged                    audit only the staged files vs HEAD (pre-commit)
 *   --files a.tsx b             audit an explicit list of files
 *   --all                       audit every tracked file, not just changed ones
 *   --json                      machine-readable output
 *   --hook                      Stop hook: block the turn on findings or a pending gate 2
 *   --publish-gate              PreToolUse(Bash) hook: deny PR creation, PR ready and push
 *                               (open PR only) without a gate 2 verdict for this branch
 *   --approve-implementation    record the implementation-auditor verdict for this branch
 *                               (--trivial "<reason>" records a declared-trivial escape)
 *   --gate-status               print base, fingerprint and verdict coverage
 *   --reset-rounds              reset the round counters
 *
 * Escape hatch: a file may opt out of a rule with a justified comment
 *   // rules-audit-ignore RULE_NAME — reason of at least 10 characters
 * An ignore without a reason is itself reported.
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

// ---------------------------------------------------------------- git helpers

function git(args, cwd = ROOT) {
  try {
    return execFileSync('git', ['-c', 'core.quotepath=false', ...args], {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      timeout: 10000,
      cwd,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
  } catch {
    return null
  }
}

const ROOT = (git(['rev-parse', '--show-toplevel'], process.cwd()) || process.cwd()).trim()

const abs = (p) => path.join(ROOT, p)
const rel = (p) => p.split(path.sep).join('/')

function read(file) {
  try {
    return readFileSync(abs(file), 'utf8')
  } catch {
    return null
  }
}

const argv = process.argv.slice(2)
const argValue = (flag) => {
  const i = argv.indexOf(flag)
  return i >= 0 ? argv[i + 1] : undefined
}
const STAGED = argv.includes('--staged')

const verifiedSha = (ref) =>
  (git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]) || '').trim()

/**
 * Commit the branch is measured against. An explicit `--base <ref>` wins; otherwise
 * the first existing of origin/develop, origin/main. Always reduced to
 * merge-base(HEAD, ref) so a base that moved after branching doesn't leak foreign
 * commits into the diff. `--staged` measures against HEAD.
 */
function resolveBase() {
  if (STAGED) return verifiedSha('HEAD') || 'HEAD'
  const candidates = [argValue('--base'), 'origin/develop', 'origin/main'].filter(Boolean)
  for (const ref of candidates) {
    if (!verifiedSha(ref)) continue
    const mergeBase = (git(['merge-base', 'HEAD', ref]) || '').trim()
    return mergeBase || verifiedSha(ref)
  }
  return verifiedSha('HEAD') || 'HEAD'
}

const BASE = resolveBase()

const baseContentCache = new Map()

function headContent(file) {
  if (!baseContentCache.has(file)) baseContentCache.set(file, git(['show', `${BASE}:${file}`]))
  return baseContentCache.get(file)
}

let statusCache = null

/** Branch changes vs the base: tracked changes (committed or not) plus untracked files. */
function branchStatus() {
  if (statusCache) return statusCache
  const entries = []
  if (STAGED) {
    const staged = git(['diff', '--cached', '--name-only', '--diff-filter=ACMR']) || ''
    for (const p of staged.split('\n')) if (p) entries.push({ status: 'M', from: p, to: p })
  } else {
    for (const line of (git(['diff', '--name-status', '-M', BASE]) || '').split('\n')) {
      if (!line) continue
      const [code, from, to] = line.split('\t')
      entries.push({ status: code[0], from, to: to ?? from })
    }
    for (const p of (git(['ls-files', '--others', '--exclude-standard']) || '').split('\n'))
      if (p) entries.push({ status: '?', from: p, to: p })
  }
  statusCache = entries
  return entries
}

function changedFiles() {
  return [...new Set(branchStatus().map((e) => e.to))]
}

function trackedSourceFiles() {
  const out = git(['ls-files', 'src', 'docs', '.claude'])
  return out == null ? [] : out.split('\n').filter(Boolean)
}

/** Line numbers added by the branch relative to the base (1-indexed, new file numbering). */
function addedLineNumbers(file) {
  if (!existsInBase(file)) {
    const body = read(file)
    if (body == null) return new Set()
    return new Set(body.split('\n').map((_, i) => i + 1))
  }
  const diff = git(['diff', BASE, '-U0', '--no-color', '--', file])
  if (!diff) return new Set()
  const added = new Set()
  let cursor = 0
  for (const line of diff.split('\n')) {
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(line)
    if (hunk) {
      cursor = Number(hunk[1])
      continue
    }
    if (line.startsWith('+') && !line.startsWith('+++')) {
      added.add(cursor)
      cursor += 1
    }
  }
  return added
}

function existsInBase(file) {
  return headContent(file) != null
}

// ------------------------------------------------------------------ findings

const findings = []

function report({ rule, dimension, severity, file, line, message, hint }) {
  findings.push({
    rule,
    dimension,
    severity,
    file,
    line: line ?? null,
    message,
    hint: hint ?? null,
  })
}

// ------------------------------------------------------------- ignore directive

const IGNORE_RE = /rules-audit-ignore[:\s]+([A-Z_,\s]+?)(?:[—\-–]\s*(.*))?$/gm

function parseIgnores(file, body) {
  const ignored = new Set()
  IGNORE_RE.lastIndex = 0
  let m
  while ((m = IGNORE_RE.exec(body)) != null) {
    const rules = m[1]
      .split(',')
      .map((r) => r.trim())
      .filter(Boolean)
    const reason = (m[2] || '').trim()
    if (reason.length < 10) {
      report({
        rule: 'IGNORE_WITHOUT_REASON',
        dimension: 'universal',
        severity: 'block',
        file,
        line: body.slice(0, m.index).split('\n').length,
        message: `\`rules-audit-ignore\` with no reason written (minimum 10 characters): ${rules.join(', ')}`,
        hint: 'Format: // rules-audit-ignore RULE_NAME — concrete reason',
      })
      continue
    }
    rules.forEach((r) => ignored.add(r))
  }
  return ignored
}

// ------------------------------------------------------------- path predicates

const isTest = (f) => /\.test\.[tj]sx?$/.test(f) || f.includes('/__tests__/')
const isStory = (f) => /\.stories\.[tj]sx?$/.test(f)
const isTsx = (f) => f.endsWith('.tsx')
const isTs = (f) => f.endsWith('.ts')
const isRoute = (f) => f.startsWith('src/routes/') && isTsx(f)
const isLocale = (f) => f.startsWith('src/locales/')
const isShadcnUi = (f) => f.startsWith('src/components/ui/')
const isMock = (f) =>
  f.includes('/_mocks/') || f.startsWith('src/routes/api/') || f.includes('mock-vite-plugin')

const isDoc = (f) => f.endsWith('.md') && (f.startsWith('.claude/') || f.startsWith('docs/'))

// ------------------------------------------------------------------- analysis

/** Root-level component-ish declarations with their span, used for organism checks. */
function rootComponents(body) {
  const lines = body.split('\n')
  const decls = []
  const declRe =
    /^(export\s+)?(?:default\s+)?(?:async\s+)?(?:function\s+([A-Z]\w*)|const\s+([A-Z]\w*)\s*[:=])/
  lines.forEach((text, i) => {
    const m = declRe.exec(text)
    if (!m) return
    const name = m[2] || m[3]
    // UPPER_SNAKE_CASE is a constant, not a component.
    if (!/[a-z]/.test(name)) return
    decls.push({ name, exported: Boolean(m[1]), start: i + 1 })
  })
  return decls
    .map((d, i) => ({
      ...d,
      end: i + 1 < decls.length ? decls[i + 1].start - 1 : lines.length,
    }))
    .map((d) => ({ ...d, size: d.end - d.start + 1 }))
    .filter((d) => {
      const slice = lines.slice(d.start - 1, d.end).join('\n')
      return /<[A-Za-z][\w.]*[\s/>]/.test(slice) // contains JSX
    })
}

function lineOf(body, index) {
  return body.slice(0, index).split('\n').length
}

// ------------------------------------------------------------------- rules

function checkFileSize(file, body, ignored) {
  const count = body.split('\n').length
  const head = headContent(file)
  const before = head == null ? 0 : head.split('\n').length
  const grew = count > before
  const sev = grew ? 'block' : 'debt'

  if (isRoute(file) && count > 80 && !ignored.has('ROUTE_TOO_LONG')) {
    report({
      rule: 'ROUTE_TOO_LONG',
      dimension: 'slim',
      severity: sev,
      file,
      line: 1,
      message: `Route with ${count} lines (limit 80). A route only orchestrates: Route + searchSchema + mounting the page.`,
      hint: 'Move JSX/columns/sheets to features/<m>/components/.',
    })
  }
  if (isTsx(file) && !isTest(file) && count > 250 && !ignored.has('TSX_TOO_LONG')) {
    report({
      rule: 'TSX_TOO_LONG',
      dimension: 'orgs',
      severity: sev,
      file,
      line: 1,
      message: `.tsx file with ${count} lines (limit 250 without written justification).`,
      hint: 'Split it, or justify it in the file with // rules-audit-ignore TSX_TOO_LONG — reason.',
    })
  }
}

function checkOrganisms(file, body, ignored, added) {
  if (!isTsx(file) || isTest(file) || isShadcnUi(file)) return
  const comps = rootComponents(body)
  const touched = (d) => [...added].some((n) => n >= d.start && n <= d.end)

  if (!ignored.has('MULTI_ORGANISM')) {
    const heavy = comps.filter((c) => c.size >= 40)
    // Two or more sizeable components = two organisms in one file. A single
    // organism plus small local helpers is fine and must not be flagged.
    if (heavy.length >= 2) {
      report({
        rule: 'MULTI_ORGANISM',
        dimension: 'orgs',
        severity: heavy.some(touched) ? 'block' : 'debt',
        file,
        line: heavy[1].start,
        message: `${heavy.length} organisms of ≥40 lines in a single file (${heavy.map((c) => `${c.name}:${c.size}L`).join(', ')}). No file defines more than one organism.`,
        hint: 'Each organism goes in its own file under features/<m>/components/ or components/blocks/.',
      })
    } else if (comps.length >= 4) {
      report({
        rule: 'MULTI_ORGANISM',
        dimension: 'orgs',
        severity: 'warn',
        file,
        line: comps[1].start,
        message: `${comps.length} components in a single file (${comps.map((c) => `${c.name}:${c.size}L`).join(', ')}).`,
        hint: 'Check whether any of them has its own reusable identity; if so, extract it.',
      })
    }
  }

  for (const c of comps) {
    if (c.exported || c.size <= 40 || ignored.has('BIG_SUBCOMPONENT')) continue
    report({
      rule: 'BIG_SUBCOMPONENT',
      dimension: 'orgs',
      severity: touched(c) ? 'block' : 'debt',
      file,
      line: c.start,
      message: `Local subcomponent \`${c.name}\` with ${c.size} lines (threshold 40).`,
      hint: 'Extract it to its own file at the appropriate atomic level.',
    })
  }

  const hookCalls = (body.match(/\buse(?:State|Effect|Ref|Memo|Callback|LayoutEffect)\(/g) || [])
    .length
  if (hookCalls > 12 && !ignored.has('HOOK_OVERLOAD')) {
    report({
      rule: 'HOOK_OVERLOAD',
      dimension: 'hooks',
      severity: 'warn',
      file,
      line: 1,
      message: `${hookCalls} React hook calls in a single file (threshold ~10).`,
      hint: 'Group them into their own hook: features/<m>/hooks/use<Name>.ts.',
    })
  }
}

function checkUtilsOrganization(file, ignored) {
  const inFeature = file.startsWith('src/features/')
  const base = path.posix.basename(file)
  const dir = path.posix.dirname(file)

  const isBarrelDir = /\/(utils|hooks)$/.test(dir)
  if (isBarrelDir && base === 'index.ts' && !ignored.has('BARREL')) {
    report({
      rule: 'BARREL',
      dimension: 'utils',
      severity: 'block',
      file,
      message:
        'Barrel `index.ts` in a utils/hooks folder. The convention is a direct import to the file.',
      hint: 'Delete the barrel and point imports to the concrete file.',
    })
  }

  const catchAll = ['utils.ts', 'helpers.ts', 'misc.ts', 'common.ts']
  if (
    inFeature &&
    (catchAll.includes(base) || /Utils\.ts$/.test(base)) &&
    !ignored.has('CATCHALL_UTIL')
  ) {
    report({
      rule: 'CATCHALL_UTIL',
      dimension: 'utils',
      severity: existsInBase(file) ? 'debt' : 'block',
      file,
      message: `\`${base}\` violates the naming convention: descriptive by domain, no \`Utils\` suffix, no catch-all files.`,
      hint: 'Rename by domain: paymentPeriod.ts, ranking.ts, filterRules.ts.',
    })
  }
}

function checkConstantsInTsx(file, body, ignored, added) {
  if (!isTsx(file) || isTest(file) || isShadcnUi(file) || ignored.has('MODULE_CONST_IN_TSX')) return
  const re = /^const ([A-Z][A-Z0-9_]{2,})\s*(?::[^=]+)?=\s*(.?)/gm
  let m
  while ((m = re.exec(body)) != null) {
    const line = lineOf(body, m.index)
    const isCollection = m[2] === '[' || m[2] === '{'
    report({
      rule: 'MODULE_CONST_IN_TSX',
      dimension: 'ct',
      severity: isCollection ? (added.has(line) ? 'block' : 'debt') : 'warn',
      file,
      line,
      message: `Constant \`${m[1]}\` declared in a .tsx file.`,
      hint: 'Move it to features/<m>/constants.ts (or src/lib/constants.ts if cross-cutting).',
    })
  }
}

function checkI18n(file, body, ignored, added) {
  if (!isTsx(file) || isTest(file) || isLocale(file) || isMock(file)) return
  // shadcn primitives ship their own English labels; domain UI is what must be translated.
  if (isShadcnUi(file)) return

  if (ignored.has('I18N_HARDCODED')) return

  const looksHuman = (s) => {
    const v = s.trim()
    if (v.length < 4) return false
    if (/^[\d\s.,:%$/-]+$/.test(v)) return false
    if (/^https?:\/\//.test(v)) return false
    if (/^[a-z0-9-]+$/.test(v)) return false // css-ish / slug
    const hasAccent = /[áéíóúñüÁÉÍÓÚÑÜ¿¡]/.test(v)
    const words = v.split(/\s+/).filter((w) => /[A-Za-zÁ-úñ]{3,}/.test(w))
    return hasAccent || words.length >= 2
  }

  // JSX text nodes without interpolation
  const textRe = />([^<>{}\n]{4,})</g
  let m
  while ((m = textRe.exec(body)) != null) {
    if (!looksHuman(m[1])) continue
    const line = lineOf(body, m.index)
    report({
      rule: 'I18N_HARDCODED',
      dimension: 'i18n',
      severity: added.has(line) ? 'block' : 'debt',
      file,
      line,
      message: `Hardcoded visible text: "${m[1].trim().slice(0, 60)}"`,
      hint: "Replace with t('key') and register the key in every locale file.",
    })
  }

  // Text-bearing props
  const propRe =
    /\b(placeholder|title|aria-label|alt|label|description|emptyMessage|tooltip)="([^"]{4,})"/g
  while ((m = propRe.exec(body)) != null) {
    if (!looksHuman(m[2])) continue
    const line = lineOf(body, m.index)
    report({
      rule: 'I18N_HARDCODED',
      dimension: 'i18n',
      severity: added.has(line) ? 'block' : 'debt',
      file,
      line,
      message: `Prop \`${m[1]}\` with hardcoded text: "${m[2].slice(0, 60)}"`,
      hint: "Replace with t('key') and register the key in every locale file.",
    })
  }
}

// ---------------------------------------------------------------- comments

/** Mechanical proxy for .claude/rules/comments.md — line-based, not semantic:
 * it cannot judge whether a comment adds value, only its volume/shape. */
const COMMENT_RATIO_THRESHOLD = 0.4
const COMMENT_BLOCK_THRESHOLD = 8

/**
 * Classifies each non-blank line as comment or code, tracking real `/* ... *\/`
 * block state (including JSX `{/* ... *\/}`) instead of guessing per line —
 * a block comment's continuation lines count as comment regardless of whether
 * they start with `*`. A run is a strictly consecutive block of comment lines;
 * a blank line outside an open block closes it, so separate comment paragraphs
 * are never merged into one oversized "block" (a blank line *inside* an open
 * block comment does not — it's the same construct).
 */
function analyzeComments(body) {
  const lines = body.split('\n')
  let commentLines = 0
  let codeLines = 0
  const runs = []
  let runStart = null
  let inBlock = false

  const closeRun = (endLine) => {
    if (runStart == null) return
    runs.push({ start: runStart, end: endLine })
    runStart = null
  }
  const markComment = (lineNo) => {
    commentLines += 1
    if (runStart == null) runStart = lineNo
  }

  lines.forEach((raw, i) => {
    const lineNo = i + 1
    const text = raw.trim()

    if (inBlock) {
      if (text !== '') markComment(lineNo)
      if (text.includes('*/')) inBlock = false
      return
    }
    if (text === '') {
      closeRun(lineNo - 1)
      return
    }
    if (/^\/\//.test(text)) {
      markComment(lineNo)
      return
    }
    if (/^\/\*/.test(text) || /^\{\s*\/\*/.test(text)) {
      markComment(lineNo)
      if (!text.includes('*/')) inBlock = true
      return
    }
    closeRun(lineNo - 1)
    codeLines += 1
  })
  closeRun(lines.length)

  return { commentLines, codeLines, runs }
}

/** Rename source path per the branch status, or null — the base has no content at the new path. */
function renameSource(file) {
  const entry = branchStatus().find((e) => e.status === 'R' && e.to === file)
  return entry ? entry.from : null
}

function headContentFollowingRename(file) {
  return headContent(file) ?? (renameSource(file) ? headContent(renameSource(file)) : null)
}

function commentRatio(body) {
  const { commentLines, codeLines } = analyzeComments(body)
  const total = commentLines + codeLines
  return total === 0 ? 0 : commentLines / total
}

function checkComments(file, body, ignored, added) {
  if (!(isTs(file) || isTsx(file))) return
  if (isTest(file) || isShadcnUi(file) || isMock(file)) return

  const { commentLines, codeLines, runs } = analyzeComments(body)
  const total = commentLines + codeLines

  if (total > 0 && !ignored.has('COMMENT_RATIO')) {
    const ratio = commentLines / total
    if (ratio > COMMENT_RATIO_THRESHOLD) {
      const head = headContentFollowingRename(file)
      const grew = head == null || ratio > commentRatio(head)
      report({
        rule: 'COMMENT_RATIO',
        dimension: 'comments',
        severity: grew ? 'warn' : 'debt',
        file,
        line: 1,
        message: `${Math.round(ratio * 100)}% of the lines are comments (threshold ${COMMENT_RATIO_THRESHOLD * 100}%, ${commentLines}/${total}).`,
        hint: 'The file reads like documentation, not code — trim it or move the detail to a separate doc.',
      })
    }
  }

  if (!ignored.has('COMMENT_BLOCK')) {
    for (const run of runs) {
      const size = run.end - run.start + 1
      if (size <= COMMENT_BLOCK_THRESHOLD) continue
      const touched = [...added].some((n) => n >= run.start && n <= run.end)
      report({
        rule: 'COMMENT_BLOCK',
        dimension: 'comments',
        severity: touched ? 'warn' : 'debt',
        file,
        line: run.start,
        message: `Comment block of ${size} lines (threshold ${COMMENT_BLOCK_THRESHOLD}).`,
        hint: "Trim it to the minimum that adds value, or move the detail to the module's documentation.",
      })
    }
  }
}

const JEST_DOM_MATCHERS =
  /\.(toBeInTheDocument|toHaveTextContent|toBeVisible|toHaveClass|toHaveAttribute|toBeDisabled|toBeEnabled|toHaveValue|toBeChecked|toHaveFocus|toHaveStyle|toBeEmptyDOMElement)\(/g

function checkTests(file, body, ignored, added) {
  if (!isTest(file)) return

  if (!ignored.has('JEST_DOM')) {
    JEST_DOM_MATCHERS.lastIndex = 0
    let m
    while ((m = JEST_DOM_MATCHERS.exec(body)) != null) {
      report({
        rule: 'JEST_DOM',
        dimension: 'tests',
        severity: 'block',
        file,
        line: lineOf(body, m.index),
        message: `jest-dom matcher \`${m[1]}\` — not installed in this project, throws "Invalid Chai property".`,
        hint: 'Use expect(screen.queryBy…()).not.toBeNull().',
      })
    }
    if (/@testing-library\/jest-dom/.test(body)) {
      report({
        rule: 'JEST_DOM',
        dimension: 'tests',
        severity: 'block',
        file,
        line: lineOf(body, body.indexOf('@testing-library/jest-dom')),
        message: "Import of `@testing-library/jest-dom` — the dependency doesn't exist.",
        hint: 'Remove the import and use Vitest/Chai assertions.',
      })
    }
  }

  if (!ignored.has('EMPTY_TEST')) {
    for (const { line } of findEmptyTests(body)) {
      report({
        rule: 'EMPTY_TEST',
        dimension: 'tests',
        severity: added.has(line) ? 'block' : 'debt',
        file,
        line,
        message: 'Test with no assertion — it passes without checking anything.',
        hint: 'Assert the behavior with expect(...), or delete the test.',
      })
    }
  }

  if (/\brender\(/.test(body) && !/\bcleanup\b/.test(body) && !ignored.has('NO_CLEANUP')) {
    report({
      rule: 'NO_CLEANUP',
      dimension: 'tests',
      severity: 'block',
      file,
      line: 1,
      message:
        "Test with render() and no cleanup — there's no setupFiles, the DOM isn't cleaned between tests.",
      hint: "Add: import { cleanup } from '@testing-library/react'; afterEach(() => cleanup())",
    })
  }
}

/** Index of the ')' closing the '(' at `open`, skipping strings and comments; -1 if unbalanced. */
function findClosingParen(body, open) {
  let depth = 0
  for (let i = open; i < body.length; i++) {
    const c = body[i]
    if (c === '"' || c === "'" || c === '`') {
      for (i++; i < body.length && body[i] !== c; i++) if (body[i] === '\\') i++
      continue
    }
    if (c === '/' && body[i + 1] === '/') {
      i = body.indexOf('\n', i)
      if (i < 0) return -1
      continue
    }
    if (c === '/' && body[i + 1] === '*') {
      i = body.indexOf('*/', i + 2)
      if (i < 0) return -1
      i++
      continue
    }
    if (c === '(') depth++
    else if (c === ')' && --depth === 0) return i
  }
  return -1
}

/** `it`/`test` calls whose callback never asserts anything. Heuristic: ignores todo/skip. */
function findEmptyTests(body) {
  const found = []
  const re = /\b(it|test)((?:\.\w+)*)\s*\(/g
  let m
  while ((m = re.exec(body)) != null) {
    if (body[m.index - 1] === '.') continue
    const mods = m[2].split('.')
    if (mods.includes('todo') || mods.includes('skip')) continue
    let open = m.index + m[0].length - 1
    let close = findClosingParen(body, open)
    if (close < 0) continue
    if (mods.includes('each')) {
      const next = /^\s*\(/.exec(body.slice(close + 1))
      if (!next) continue
      open = close + next[0].length
      close = findClosingParen(body, open)
      if (close < 0) continue
    }
    if (!/\b(?:expect\w*|assert\w*)\b/.test(body.slice(open, close)))
      found.push({ line: lineOf(body, m.index) })
  }
  return found
}

/** Sibling test lookup: any __tests__/<name>.test.* under the same feature/lib root. */
function hasSiblingTest(file) {
  const base = path.posix.basename(file).replace(/\.tsx?$/, '')
  const parts = file.split('/')
  const rootIdx = parts.indexOf('features') >= 0 ? parts.indexOf('features') + 2 : 1
  const searchRoot = parts.slice(0, rootIdx + 1).join('/')
  const stack = [searchRoot]
  while (stack.length) {
    const dir = stack.pop()
    let entries
    try {
      entries = readdirSync(abs(dir), { withFileTypes: true })
    } catch {
      continue
    }
    for (const e of entries) {
      const p = `${dir}/${e.name}`
      if (e.isDirectory()) stack.push(p)
      else if (new RegExp(`^${base}\\.test\\.[tj]sx?$`).test(e.name) && p.includes('__tests__'))
        return true
    }
  }
  return false
}

const NO_TEST_NEEDED = ['types.ts', 'constants.ts', 'api.ts', 'index.ts']

function checkMissingTest(file, ignored) {
  if (isTest(file) || ignored.has('MISSING_TEST')) return
  if (existsInBase(file)) return // only newly created files
  const base = path.posix.basename(file)
  if (NO_TEST_NEEDED.includes(base)) return

  const isUtil = /\/(utils)\/[^/]+\.ts$/.test(file) || /^src\/lib\/[^/]+\.ts$/.test(file)
  const isHook = /\/hooks\/use[A-Z]\w*\.ts$/.test(file)
  const isComponent =
    /^src\/features\/[^/]+\/components\/.*\.tsx$/.test(file) ||
    /^src\/components\/blocks\/.*\.tsx$/.test(file)
  if (!isUtil && !isHook && !isComponent) return
  if (hasSiblingTest(file)) return

  const isPage = /Page\.tsx$/.test(base)
  report({
    rule: 'MISSING_TEST',
    dimension: 'tests',
    severity: isPage ? 'warn' : 'block',
    file,
    message: `New file with no co-located test (${isUtil ? 'util' : isHook ? 'hook' : 'organism'}).`,
    hint: 'The skill requires creating the test in the same step as the extraction.',
  })
}

// ---------------------------------------------------------- language (lang.md)

const SPANISH_STOPWORDS = new Set(
  'el la los las de del que para con una por se su sus como pero cuando porque este esta esto son más ya al lo también sin entre hay'.split(
    ' ',
  ),
)

/** Heuristic: an accented/ñ character or two stopwords. Short English phrases never reach 2. */
function isSpanishText(text) {
  const lower = text.toLowerCase()
  let score = /[áéíóúñ¿¡]/.test(lower) ? 2 : 0
  for (const w of lower.match(/[a-záéíóúñü]+/g) ?? []) if (SPANISH_STOPWORDS.has(w)) score += 1
  return score >= 2
}

const quotesBalanced = (text) => ['"', "'", '`'].every((q) => (text.split(q).length - 1) % 2 === 0)

/** Comment text per line: own-line `//`, block-comment lines, and trailing `// ...`. */
function extractComments(body) {
  const out = []
  let inBlock = false
  body.split('\n').forEach((raw, i) => {
    const line = i + 1
    const text = raw.trim()
    if (inBlock) {
      out.push({ line, text })
      if (text.includes('*/')) inBlock = false
      return
    }
    if (text.startsWith('//')) {
      out.push({ line, text: text.slice(2) })
      return
    }
    if (/^\/\*/.test(text) || /^\{\s*\/\*/.test(text)) {
      out.push({ line, text })
      if (!text.includes('*/')) inBlock = true
      return
    }
    const trailing = /^(.*?\S)\s+\/\/\s(.*)$/.exec(raw)
    if (trailing && quotesBalanced(trailing[1])) out.push({ line, text: trailing[2] })
  })
  return out
}

const TEST_NAME_RE = /\b(?:describe|it|test)(?:\.\w+)*\s*\(\s*(['"`])((?:(?!\1).)*)\1/g

function testNames(body) {
  const out = []
  TEST_NAME_RE.lastIndex = 0
  let m
  while ((m = TEST_NAME_RE.exec(body)) != null)
    out.push({ line: lineOf(body, m.index), text: m[2] })
  return out
}

function checkSpanishInCode(file, body, ignored, added) {
  if (ignored.has('SPANISH_IN_CODE') || isLocale(file)) return
  const items = [...extractComments(body), ...(isTest(file) ? testNames(body) : [])]
  const hits = items.filter((h) => isSpanishText(h.text))
  const fresh = hits.filter((h) => added.has(h.line))
  const old = hits.filter((h) => !added.has(h.line))
  for (const [group, severity] of [
    [fresh, 'block'],
    [old, 'debt'],
  ]) {
    if (group.length === 0) continue
    report({
      rule: 'SPANISH_IN_CODE',
      dimension: 'lang',
      severity,
      file,
      line: group[0].line,
      message: `${group.length} comment/test-name line(s) in Spanish${severity === 'debt' ? ' (pre-existing)' : ''}: "${group[0].text.trim().slice(0, 60)}"`,
      hint: 'Comments and test names are English — see .claude/rules/lang.md.',
    })
  }
}

/** Prose lines of a markdown body: outside fenced code, non-blank. */
function proseLines(body) {
  const out = []
  let fenced = false
  body.split('\n').forEach((text, i) => {
    if (/^\s*```/.test(text)) fenced = !fenced
    else if (!fenced && text.trim()) out.push({ line: i + 1, text })
  })
  return out
}

const QUOTED_SPAN_RE = /`[^`\n]*`|"[^"\n]*"|“[^”\n]*”|«[^»\n]*»/g

/**
 * Doc-line variant of `isSpanishText`: English docs legitimately carry accented proper
 * names (table cells) and quoted UI copy, so quoted spans are ignored, accents are
 * ignored in table rows, and elsewhere an accent is one signal rather than proof.
 */
function isSpanishDocLine(text) {
  const lower = text.replace(QUOTED_SPAN_RE, ' ').toLowerCase()
  let score = !/^\s*\|/.test(text) && /[áéíóúñ¿¡]/.test(lower) ? 1 : 0
  for (const w of lower.match(/[a-záéíóúñü]+/g) ?? []) if (SPANISH_STOPWORDS.has(w)) score += 1
  return score >= 2
}

/** A doc counts as "still Spanish" when ≥20% of its prose lines at the base are Spanish. */
function isSpanishDoc(body) {
  if (body == null) return false
  const prose = proseLines(body)
  return (
    prose.length > 0 && prose.filter((p) => isSpanishDocLine(p.text)).length / prose.length >= 0.2
  )
}

function checkSpanishInDocs(file, body, ignored, added) {
  if (ignored.has('SPANISH_IN_DOCS')) return
  const hits = proseLines(body).filter((p) => isSpanishDocLine(p.text))
  const fresh = hits.filter((h) => added.has(h.line))
  const old = hits.filter((h) => !added.has(h.line))
  const claudeDoc = file.startsWith('.claude/')
  if (fresh.length) {
    report({
      rule: 'SPANISH_IN_DOCS',
      dimension: 'lang',
      severity: claudeDoc || !isSpanishDoc(headContent(file)) ? 'block' : 'warn',
      file,
      line: fresh[0].line,
      message: `${fresh.length} new line(s) in Spanish: "${fresh[0].text.trim().slice(0, 60)}"`,
      hint: 'Docs a model reads are English — see .claude/rules/lang.md.',
    })
  }
  if (old.length) {
    report({
      rule: 'SPANISH_IN_DOCS',
      dimension: 'lang',
      severity: 'debt',
      file,
      line: old[0].line,
      message: `${old.length} line(s) in Spanish, pending translation`,
    })
  }
}

// ----------------------------------------------------------------- audit run

function auditFile(file) {
  const body = read(file)
  if (body == null) return
  const ignored = parseIgnores(file, body)
  const added = addedLineNumbers(file)

  if (isDoc(file)) {
    checkSpanishInDocs(file, body, ignored, added)
    return
  }
  checkFileSize(file, body, ignored)
  checkOrganisms(file, body, ignored, added)
  checkUtilsOrganization(file, ignored)
  checkConstantsInTsx(file, body, ignored, added)
  checkI18n(file, body, ignored, added)
  checkComments(file, body, ignored, added)
  checkSpanishInCode(file, body, ignored, added)
  checkTests(file, body, ignored, added)
  checkMissingTest(file, ignored)
}

function run(files) {
  const targets = files.filter(
    (f) =>
      isDoc(f) ||
      ((f.startsWith('src/') || f === 'docker-mock-api.mjs') &&
        /\.(ts|tsx|mjs)$/.test(f) &&
        !isStory(f)),
  )
  targets.forEach(auditFile)
  return targets
}

// --------------------------------------------------------------- presentation

const SEV_ORDER = { block: 0, warn: 1, debt: 2 }
const SEV_LABEL = { block: 'BLOCK', warn: 'WARN ', debt: 'DEBT ' }

function format(targets) {
  const blocks = findings.filter((f) => f.severity === 'block')
  const warns = findings.filter((f) => f.severity === 'warn')
  const debts = findings.filter((f) => f.severity === 'debt')
  const lines = []

  lines.push(
    `Mechanical audit of the exit checklist — ${targets.length} file(s) reviewed against base ${BASE.slice(0, 8)}.`,
  )
  lines.push(
    `BLOCK: ${blocks.length}   WARN: ${warns.length}   DEBT (pre-existing): ${debts.length}`,
  )

  const sorted = [...findings].sort(
    (a, b) =>
      SEV_ORDER[a.severity] - SEV_ORDER[b.severity] ||
      a.file.localeCompare(b.file) ||
      (a.line ?? 0) - (b.line ?? 0),
  )
  for (const f of sorted) {
    lines.push('')
    lines.push(
      `[${SEV_LABEL[f.severity]}] ${f.rule} (${f.dimension})  ${f.file}${f.line ? `:${f.line}` : ''}`,
    )
    lines.push(`         ${f.message}`)
    if (f.hint) lines.push(`         → ${f.hint}`)
  }
  if (findings.length === 0) lines.push('\nNo mechanical violations.')
  return lines.join('\n')
}

// ------------------------------------------------- round limiter (anti-loop)

const GATE_DIR = '.claude/.audit-state'
const ROUNDS_FILE = `${GATE_DIR}/rounds.json`
const ROUNDS_TTL_MS = 90 * 60 * 1000

/**
 * Hard cap on how many times a gate may block before it hands control back to
 * the user. Without it, "block → fix → block" can bounce indefinitely; past it the
 * gate lets go, but loudly (a visible message), never silently.
 */
const MAX_ROUNDS = 3

const MIN_VERDICT_CHARS = 20

const NO_ROUNDS = { gate2: 0, publish: 0 }

function readRounds() {
  const raw = read(ROUNDS_FILE)
  if (raw == null) return { ...NO_ROUNDS }
  try {
    const r = JSON.parse(raw)
    const age = Date.now() - Date.parse(r.updatedAt)
    if (!Number.isFinite(age) || age > ROUNDS_TTL_MS) return { ...NO_ROUNDS }
    return { gate2: Number(r.gate2) || 0, publish: Number(r.publish) || 0 }
  } catch {
    return { ...NO_ROUNDS }
  }
}

function writeRounds(rounds) {
  mkdirSync(abs(GATE_DIR), { recursive: true })
  writeFileSync(
    abs(ROUNDS_FILE),
    `${JSON.stringify({ ...rounds, updatedAt: new Date().toISOString() }, null, 2)}\n`,
    'utf8',
  )
}

/**
 * Increment a gate's round counter. Returns the new count, or `Infinity` if the
 * counter cannot be persisted — an unwritable counter must fail open, never into
 * an unbounded blocking loop.
 */
function bumpRound(gate) {
  const rounds = readRounds()
  rounds[gate] += 1
  try {
    writeRounds(rounds)
    return rounds[gate]
  } catch {
    return Infinity
  }
}

function resetRounds(...gates) {
  const rounds = readRounds()
  for (const g of gates) rounds[g] = 0
  try {
    writeRounds(rounds)
  } catch {
    /* best effort */
  }
}

const ROUND_LIMIT_NOTICE = (gate, count) =>
  `\n\n⚠ ROUND LIMIT (${count}/${MAX_ROUNDS}) — LAST BLOCK FROM THIS GATE.\n` +
  `Don't blindly retry the same fix again. If unresolved findings remain after this round, ` +
  `STOP and report to the user: what's left, what you tried, and what decision ` +
  `you need from them. Gate ${gate} will not block again.`

const ROUND_LIMIT_PASSED = (gate) =>
  `${gate} let go after ${MAX_ROUNDS} blocks — the audit it asks for was NOT completed. ` +
  `Tell the user explicitly in your response and offer to run implementation-auditor on the branch.`

// --------------------------------------------------------- scope of gate 2

/** A change large enough to want a second auditor pass. */
const PANEL_THRESHOLD_FILES = 8

/**
 * Source files that owe the semantic audit: every .ts/.tsx under src/ except tests,
 * stories, mocks, locales and the generated route tree. See docs/CONFORMANCE_ENFORCEMENT.md.
 */
const isGateFile = (f) =>
  f.startsWith('src/') &&
  /\.(ts|tsx)$/.test(f) &&
  !isTest(f) &&
  !isStory(f) &&
  !isMock(f) &&
  !isLocale(f) &&
  !f.endsWith('routeTree.gen.ts')

/** New or renamed source files on the branch. Stories are excluded. */
function structuralChanges() {
  return branchStatus()
    .filter((e) => ['A', 'R', '?'].includes(e.status))
    .map((e) => e.to)
    .filter((p) => p.startsWith('src/') && /\.(ts|tsx)$/.test(p) && !isStory(p))
}

/** Total added+deleted lines across src/ on the branch, including untracked files. */
function changedLineCount() {
  let total = 0
  const numstat = git(['diff', BASE, '--numstat', '--', 'src']) || ''
  for (const line of numstat.split('\n')) {
    const m = /^(\d+)\s+(\d+)\s+(.+)$/.exec(line)
    if (m && !isStory(m[3])) total += Number(m[1]) + Number(m[2])
  }
  for (const f of changedFiles()) {
    if (!f.startsWith('src/') || existsInBase(f) || isStory(f)) continue
    if (git(['ls-files', '--error-unmatch', f]) != null) continue // already counted by diff
    total += (read(f) ?? '').split('\n').length
  }
  return total
}

/** What the branch changes, and therefore which gate-2 requirements apply. */
function workScope() {
  const changed = changedFiles().filter((f) => f.startsWith('src/'))
  const gateFiles = changed.filter(isGateFile)
  const touchesRoute = changed.some((f) => f.startsWith('src/routes/') || /Page\.tsx$/.test(f))
  return {
    changed,
    gateFiles,
    newFiles: structuralChanges(),
    lines: changedLineCount(),
    touchesRoute,
    owed: gateFiles.length > 0,
    needsPanel: changed.length >= PANEL_THRESHOLD_FILES,
  }
}

// -------------------------------------------------- gate 2 verdict (per branch)

const IMPL_FILE = `${GATE_DIR}/implementation-approval.json`

/**
 * Content hash of the base plus every changed file under src/. Content-based, and
 * independent of HEAD: a commit does not invalidate a verdict, an edit does.
 */
function branchFingerprint() {
  const parts = [BASE]
  for (const f of changedFiles()
    .filter((p) => p.startsWith('src/'))
    .sort())
    parts.push(f, read(f) ?? '<deleted>')
  return createHash('sha1').update(parts.join('<<<SEP>>>')).digest('hex')
}

function readImplApproval() {
  const raw = read(IMPL_FILE)
  if (raw == null) return null
  try {
    const rec = JSON.parse(raw)
    return rec.fingerprint === branchFingerprint() ? rec : null
  } catch {
    return null
  }
}

function writeImplApproval({ summary, trivial }) {
  mkdirSync(abs(GATE_DIR), { recursive: true })
  writeFileSync(
    abs(IMPL_FILE),
    `${JSON.stringify(
      {
        approvedAt: new Date().toISOString(),
        branch: (git(['rev-parse', '--abbrev-ref', 'HEAD']) || '').trim(),
        base: BASE,
        fingerprint: branchFingerprint(),
        trivial: Boolean(trivial),
        summary,
      },
      null,
      2,
    )}\n`,
    'utf8',
  )
}

// ------------------------------------------------------------ publish gate

const PUBLISH_COMMAND_RE =
  /(?:^|&&|;|\||\n|\()\s*(?:[A-Za-z_]\w*=\S*\s+)*(gh\s+pr\s+(?:create|ready)|git\s+push)(?=\s|$)/

/** 'pr' for opening/readying a pull request, 'push' for a git push, null otherwise. */
function publishCommandKind(cmd) {
  const m = PUBLISH_COMMAND_RE.exec(cmd.replace(/"[^"]*"|'[^']*'/g, ' '))
  if (!m) return null
  return m[1].startsWith('git') ? 'push' : 'pr'
}

/** RULES_AUDIT_OPEN_PR=1|0 overrides the lookup (used by the tests, which have no GitHub). */
function hasOpenPr() {
  if (process.env.RULES_AUDIT_OPEN_PR != null) return process.env.RULES_AUDIT_OPEN_PR === '1'
  try {
    const state = execFileSync('gh', ['pr', 'view', '--json', 'state', '--jq', '.state'], {
      encoding: 'utf8',
      timeout: 10000,
      cwd: ROOT,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    return state.trim() === 'OPEN'
  } catch {
    return false
  }
}

const GATE2_STEPS =
  `  1. Launch the implementation-auditor subagent (Agent tool, subagent_type: "implementation-auditor") ` +
  `pointing it at the branch diff.\n` +
  `  2. Fix what it returns as CONFIRMED. Report to the user what you dismissed and why.\n` +
  `  3. Record the verdict:\n` +
  `     node .claude/hooks/rules-audit.mjs --approve-implementation "<auditor verdict>"\n\n` +
  `If the change is genuinely trivial, tell the user and record why instead:\n` +
  `     node .claude/hooks/rules-audit.mjs --approve-implementation --trivial "<reason, ≥20 characters>"`

const PUBLISH_DENIAL = (kind, scope) =>
  `GATE 2 — the branch hasn't been audited, so it can't be published (${kind}).\n\n` +
  `The branch changes ${scope.gateFiles.length} source file(s) in src/ against ${BASE.slice(0, 8)} and no ` +
  `verdict is recorded for its current content (an edit after the verdict invalidates it).\n\n` +
  GATE2_STEPS

// ------------------------------------------------------------------ entry

const wantsJson = argv.includes('--json')
const hookMode = argv.includes('--hook')
const allMode = argv.includes('--all')
const fileFlag = argv.indexOf('--files')

/** Positional arguments: flags and the value of --base are not part of a verdict text. */
function positionalArgs() {
  const baseValueAt = argv.indexOf('--base') + 1 // 0 when --base is absent
  return argv.filter((a, i) => !a.startsWith('--') && (baseValueAt === 0 || i !== baseValueAt))
}

function resolveTargets() {
  if (fileFlag >= 0)
    return argv
      .slice(fileFlag + 1)
      .filter((a) => !a.startsWith('--'))
      .map(rel)
  if (allMode) return trackedSourceFiles()
  return changedFiles()
}

async function readStdin() {
  const chunks = []
  for await (const c of process.stdin) chunks.push(c)
  return Buffer.concat(chunks).toString('utf8')
}

const emit = (obj) => process.stdout.write(JSON.stringify(obj))

async function readPayload() {
  try {
    return JSON.parse(await readStdin())
  } catch {
    return {}
  }
}

async function main() {
  // ---- PreToolUse on Bash: nothing is published without a gate 2 verdict for the branch
  if (argv.includes('--publish-gate')) {
    const payload = await readPayload()
    const cmd = (payload.tool_input || payload).command
    const kind = typeof cmd === 'string' ? publishCommandKind(cmd) : null
    if (!kind) return
    if (kind === 'push' && !hasOpenPr()) return // WIP pushes without a PR stay free

    const scope = workScope()
    if (!scope.owed || readImplApproval()) return

    const round = bumpRound('publish')
    if (round > MAX_ROUNDS) {
      const reason = ROUND_LIMIT_PASSED('Publish gate')
      emit({
        systemMessage: reason,
        hookSpecificOutput: {
          hookEventName: 'PreToolUse',
          permissionDecision: 'allow',
          permissionDecisionReason: reason,
        },
      })
      return
    }
    emit({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason:
          PUBLISH_DENIAL(kind === 'pr' ? 'pull request' : 'push to an open PR', scope) +
          (round === MAX_ROUNDS ? ROUND_LIMIT_NOTICE('publish', round) : ''),
      },
    })
    return
  }

  if (argv.includes('--approve-implementation')) {
    const trivial = argv.includes('--trivial')
    const summary = positionalArgs().join(' ').trim()
    if (summary.length < MIN_VERDICT_CHARS) {
      process.stderr.write(
        `Missing the ${trivial ? 'reason' : 'verdict summary'} (minimum ${MIN_VERDICT_CHARS} characters).\n` +
          'Usage: --approve-implementation "<implementation-auditor verdict>"\n' +
          '       --approve-implementation --trivial "<why it is trivial>"\n',
      )
      process.exitCode = 1
      return
    }
    writeImplApproval({ summary, trivial })
    resetRounds('gate2', 'publish')
    process.stdout.write(
      trivial
        ? 'Gate 2 recorded as TRIVIAL for the current branch content — report the reason to the user.\n'
        : 'Gate 2 recorded for the current branch content.\n',
    )
    return
  }

  if (argv.includes('--reset-rounds')) {
    resetRounds('gate2', 'publish')
    process.stdout.write('Round counters reset.\n')
    return
  }

  if (argv.includes('--gate-status')) {
    const rec = readImplApproval()
    const r = readRounds()
    const s = workScope()
    const verdict = rec
      ? `RECORDED${rec.trivial ? ' (declared trivial)' : ''} ${rec.approvedAt} — ${rec.summary.slice(0, 80)}`
      : s.owed
        ? 'PENDING — required'
        : 'not required'
    process.stdout.write(
      `Base:                    ${BASE.slice(0, 12)}\n` +
        `Fingerprint:             ${branchFingerprint().slice(0, 12)}\n` +
        `Gate 2 (implementation): ${verdict}   [rounds ${r.gate2}/${MAX_ROUNDS}, publish ${r.publish}/${MAX_ROUNDS}]\n` +
        `Work scope:              ${s.gateFiles.length} gated file(s) · ${s.changed.length} in src/ · ${s.newFiles.length} new/moved · ${s.lines} line(s) changed\n` +
        `Extra requirements:      ${s.touchesRoute ? 'functional verification (touches a route/page)' : 'none'}${s.needsPanel ? ' · double panel (≥8 files)' : ''}\n`,
    )
    return
  }

  if (hookMode) {
    await readPayload() // drain stdin; the payload carries nothing we need
    const targets = run(changedFiles())
    const blocks = findings.filter((f) => f.severity === 'block')
    const scope = workScope()

    // Nothing owed at all: let the turn close without touching the counter.
    if (blocks.length === 0 && (!scope.owed || readImplApproval())) return

    // The round cap is the loop guard: per gate, persisted. Past it, let go loudly.
    const round = bumpRound('gate2')
    if (round > MAX_ROUNDS) {
      emit({ systemMessage: ROUND_LIMIT_PASSED('Gate 2') })
      return
    }

    const limitNotice = round === MAX_ROUNDS ? ROUND_LIMIT_NOTICE('2 (implementation)', round) : ''

    const extraRequirements =
      (scope.touchesRoute
        ? `\n\nFUNCTIONAL VERIFICATION REQUIRED — this branch touches a route or page. ` +
          `"Behavior unchanged" cannot be asserted from reading the diff: start the app and check it ` +
          `in the browser (Playwright MCP available). Report the URL visited, what you checked, and whether there were ` +
          `console errors. Without that evidence, the "behavior unchanged" checklist item can't be checked off.`
        : '') +
      (scope.needsPanel
        ? `\n\nDOUBLE PANEL REQUIRED — ${scope.changed.length} files in play. Launch TWO ` +
          `implementation-auditor instances in parallel with distinct focus: (a) extraction coverage and placement, ` +
          `(b) tests and behavior preservation. Cross-check the results; a single auditor over a large change ` +
          `tends to validate rather than audit.`
        : '')

    // ---- mechanical findings are clean, but the semantic audit is still owed
    if (blocks.length === 0) {
      const sample = scope.gateFiles.slice(0, 6).join(', ')
      process.stdout.write(
        JSON.stringify({
          decision: 'block',
          reason:
            `GATE 2 — the branch hasn't been audited.\n\n` +
            `The branch changes ${scope.gateFiles.length} source file(s) in src/ against ${BASE.slice(0, 8)} ` +
            `(${sample}${scope.gateFiles.length > 6 ? ', …' : ''}). ` +
            `The mechanical audit is clean, but that only covers lines, forbidden patterns, and missing tests: ` +
            `it does NOT cover whether every non-JSX function was extracted, whether each file defines a single organism, ` +
            `whether the destinations are correct, or whether the tests cover anything real.\n\n` +
            GATE2_STEPS +
            `\n\nDon't declare the work finished before that.` +
            extraRequirements +
            limitNotice,
        }),
      )
      return
    }
    if (targets.length === 0) return

    const detail = blocks
      .slice(0, 25)
      .map(
        (f) =>
          `• ${f.rule} — ${f.file}${f.line ? `:${f.line}` : ''}\n  ${f.message}${f.hint ? `\n  → ${f.hint}` : ''}`,
      )
      .join('\n')
    const extra = blocks.length > 25 ? `\n… and ${blocks.length - 25} more.` : ''

    process.stdout.write(
      JSON.stringify({
        decision: 'block',
        reason:
          `The mechanical audit of the exit checklist found ` +
          `${blocks.length} violation(s) introduced by this branch:\n\n${detail}${extra}\n\n` +
          `Don't declare the work finished yet. For each one: fix it, or — if it's a false positive — ` +
          `add "// rules-audit-ignore RULE_NAME — reason" in the file (a real reason, minimum 10 characters) ` +
          `and mention it to the user. Re-run "node .claude/hooks/rules-audit.mjs" to confirm.` +
          extraRequirements +
          limitNotice,
      }),
    )
    return
  }

  const targets = resolveTargets()
  run(targets)
  if (wantsJson) {
    process.stdout.write(JSON.stringify({ base: BASE, targets, findings }, null, 2))
  } else {
    process.stdout.write(`${format(targets)}\n`)
  }
  process.exitCode = findings.some((f) => f.severity === 'block') ? 1 : 0
}

// Only run the CLI when executed directly (`node rules-audit.mjs ...`) — importing
// the module for unit tests (see __tests__/rules-audit.test.mjs) must not trigger it.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  void main()
}

export {
  analyzeComments,
  commentRatio,
  COMMENT_RATIO_THRESHOLD,
  COMMENT_BLOCK_THRESHOLD,
  extractComments,
  findEmptyTests,
  isGateFile,
  isSpanishDoc,
  isSpanishText,
  publishCommandKind,
  testNames,
}
