import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  analyzeComments,
  commentRatio,
  COMMENT_BLOCK_THRESHOLD,
  COMMENT_RATIO_THRESHOLD,
  extractComments,
  findEmptyTests,
  isGateFile,
  isSpanishDoc,
  isSpanishText,
  publishCommandKind,
  testNames,
} from '../rules-audit.mjs'

describe('analyzeComments', () => {
  it('counts a pure code file as zero comment lines', () => {
    const body = ['const a = 1', 'const b = 2', 'export const sum = a + b'].join('\n')
    const { commentLines, codeLines, runs } = analyzeComments(body)
    expect(commentLines).toBe(0)
    expect(codeLines).toBe(3)
    expect(runs).toEqual([])
  })

  it('counts single-line // comments and excludes blank lines from both totals', () => {
    const body = ['// header comment', '', 'const a = 1', '// trailing note', 'const b = 2'].join(
      '\n',
    )
    const { commentLines, codeLines } = analyzeComments(body)
    expect(commentLines).toBe(2)
    expect(codeLines).toBe(2)
  })

  it('counts JSDoc-style block comments including their `*` continuation lines', () => {
    const body = ['/**', ' * Explains the function below.', ' */', 'function f() {}'].join('\n')
    const { commentLines, codeLines, runs } = analyzeComments(body)
    expect(commentLines).toBe(3)
    expect(codeLines).toBe(1)
    expect(runs).toEqual([{ start: 1, end: 3 }])
  })

  it('closes a run at a blank line instead of merging separate comment paragraphs', () => {
    const body = ['// first block line 1', '// first block line 2', '', '// second block'].join(
      '\n',
    )
    const { runs } = analyzeComments(body)
    expect(runs).toEqual([
      { start: 1, end: 2 },
      { start: 4, end: 4 },
    ])
  })

  it('closes a run when code follows on the next line', () => {
    const body = ['// note', 'const a = 1'].join('\n')
    const { runs } = analyzeComments(body)
    expect(runs).toEqual([{ start: 1, end: 1 }])
  })

  it('reports a run that runs to end of file', () => {
    const body = ['const a = 1', '// trailing', '// comment'].join('\n')
    const { runs } = analyzeComments(body)
    expect(runs).toEqual([{ start: 2, end: 3 }])
  })

  it('counts an own-line JSX comment ({/* ... */}) as one comment line', () => {
    const body = ['<div>', '  {/* icon slot */}', '  <Icon />', '</div>'].join('\n')
    const { commentLines, codeLines } = analyzeComments(body)
    expect(commentLines).toBe(1)
    expect(codeLines).toBe(3)
  })

  it('counts a multi-line JSX comment as one run spanning every line', () => {
    const body = ['{/*', '  Multi-line explanation', '*/}', 'const a = 1'].join('\n')
    const { commentLines, codeLines, runs } = analyzeComments(body)
    expect(commentLines).toBe(3)
    expect(codeLines).toBe(1)
    expect(runs).toEqual([{ start: 1, end: 3 }])
  })

  it('counts every line of a hanging-indent block comment without a leading `*`', () => {
    const body = [
      '/* header',
      '   continues without asterisks',
      '   on every line */',
      'const x = 1',
    ].join('\n')
    const { commentLines, codeLines, runs } = analyzeComments(body)
    expect(commentLines).toBe(3)
    expect(codeLines).toBe(1)
    expect(runs).toEqual([{ start: 1, end: 3 }])
  })

  it('does not treat a blank line inside an open block comment as closing the run', () => {
    const body = ['/**', ' * First paragraph.', '', ' * Second paragraph.', ' */'].join('\n')
    const { runs } = analyzeComments(body)
    expect(runs).toEqual([{ start: 1, end: 5 }])
  })

  it('does not misclassify a bare `*` line as a comment outside a block comment', () => {
    // e.g. a leading-operator continuation style — not a block comment at all.
    const body = ['const area', '  * height', '  * width'].join('\n')
    const { commentLines, codeLines } = analyzeComments(body)
    expect(commentLines).toBe(0)
    expect(codeLines).toBe(3)
  })
})

describe('commentRatio', () => {
  it('returns 0 for a file with only code', () => {
    expect(commentRatio(['const a = 1', 'const b = 2'].join('\n'))).toBe(0)
  })

  it('returns 0 for an empty body (no code, no comments)', () => {
    expect(commentRatio('')).toBe(0)
  })

  it('computes the comment/(comment+code) ratio, ignoring blank lines', () => {
    // 2 comment lines, 2 code lines, 1 blank -> 2 / 4 = 0.5
    const body = ['// one', '// two', '', 'const a = 1', 'const b = 2'].join('\n')
    expect(commentRatio(body)).toBe(0.5)
  })
})

describe('mechanical thresholds', () => {
  it('flags a file whose comment ratio is above the documented threshold', () => {
    const commentLines = Array.from({ length: 5 }, (_, i) => `// comment ${i}`)
    const codeLines = ['const a = 1', 'const b = 2'] // 5 comments / 7 lines ≈ 0.71
    const ratio = commentRatio([...commentLines, ...codeLines].join('\n'))
    expect(ratio).toBeGreaterThan(COMMENT_RATIO_THRESHOLD)
  })

  it('does not flag a file whose comment ratio sits at or under the threshold', () => {
    // 2 comments / 5 lines = 0.4, exactly at the threshold (not "over" it)
    const body = ['// one', '// two', 'const a = 1', 'const b = 2', 'const c = 3'].join('\n')
    expect(commentRatio(body)).toBe(COMMENT_RATIO_THRESHOLD)
  })

  it('flags a comment block longer than the documented line threshold', () => {
    const block = Array.from({ length: COMMENT_BLOCK_THRESHOLD + 1 }, (_, i) => `// line ${i}`)
    const { runs } = analyzeComments(block.join('\n'))
    expect(runs[0].end - runs[0].start + 1).toBeGreaterThan(COMMENT_BLOCK_THRESHOLD)
  })

  it('does not flag a comment block at exactly the threshold', () => {
    const block = Array.from({ length: COMMENT_BLOCK_THRESHOLD }, (_, i) => `// line ${i}`)
    const { runs } = analyzeComments(block.join('\n'))
    expect(runs[0].end - runs[0].start + 1).toBe(COMMENT_BLOCK_THRESHOLD)
  })
})

describe('isSpanishText', () => {
  it('detects Spanish by accented characters', () => {
    expect(isSpanishText('Número decorativo')).toBe(true)
  })

  it('detects Spanish by stopwords when there are no accents', () => {
    expect(isSpanishText('el valor de la fila')).toBe(true)
  })

  it('does not flag plain English', () => {
    expect(isSpanishText('Retries the request once before surfacing the error')).toBe(false)
  })

  it('does not flag a single stopword', () => {
    expect(isSpanishText('uses the de-duplication pass')).toBe(false)
  })
})

describe('extractComments / testNames', () => {
  it('extracts own-line, block and trailing comments but not URLs in strings', () => {
    const body = [
      '// own line',
      'const a = 1 // trailing',
      "const u = 'http://example.com'",
      '/**',
      ' * block text',
      ' */',
    ].join('\n')
    expect(extractComments(body).map((c) => c.line)).toEqual([1, 2, 4, 5, 6])
  })

  it('reads describe/it/test names with their line', () => {
    const body = ["describe('group', () => {", "  it('does a thing', () => {})", '})'].join('\n')
    expect(testNames(body)).toEqual([
      { line: 1, text: 'group' },
      { line: 2, text: 'does a thing' },
    ])
  })
})

describe('isSpanishDoc', () => {
  it('treats a mostly-Spanish doc as still Spanish', () => {
    const body = ['# Título', 'Esto es la guía de los permisos', 'Se usa para la lectura'].join(
      '\n',
    )
    expect(isSpanishDoc(body)).toBe(true)
  })

  it('ignores Spanish inside fenced code and treats a missing base as not Spanish', () => {
    const fenced = ['English prose here', '```', 'el valor de la fila', '```'].join('\n')
    expect(isSpanishDoc(fenced)).toBe(false)
    expect(isSpanishDoc(null)).toBe(false)
  })
})

describe('findEmptyTests', () => {
  it('flags a test without assertions', () => {
    const body = ["it('renders', () => {", '  render()', '})'].join('\n')
    expect(findEmptyTests(body)).toEqual([{ line: 1 }])
  })

  it('accepts expect, assert helpers and expectTypeOf', () => {
    const body = [
      "it('a', () => { expect(1).toBe(1) })",
      "test('b', () => { assertValid(x) })",
      "it('c', () => { expectTypeOf(x).toBeString() })",
    ].join('\n')
    expect(findEmptyTests(body)).toEqual([])
  })

  it('skips todo/skip and reads the callback of it.each', () => {
    const body = [
      "it.todo('later')",
      "it.skip('off', () => {})",
      "it.each([1, 2])('n=%s', (n) => { expect(n).toBeTruthy() })",
      "it.each([1, 2])('empty %s', () => {})",
    ].join('\n')
    expect(findEmptyTests(body)).toEqual([{ line: 4 }])
  })

  it('is not fooled by parens and quotes inside strings', () => {
    const body = ["it('x) (', () => {", "  expect('a)').toBe('a)')", '})'].join('\n')
    expect(findEmptyTests(body)).toEqual([])
  })
})

describe('isGateFile', () => {
  it.each(['src/features/items/hooks/useItem.ts', 'src/routes/_dashboard.items.index.tsx'])(
    'owes the semantic audit: %s',
    (file) => expect(isGateFile(file)).toBe(true),
  )

  it.each([
    'src/features/items/utils/__tests__/ranking.test.ts',
    'src/components/ui/button.stories.tsx',
    'src/locales/es/common.json',
    'src/routes/api/_mocks/items.ts',
    'src/routeTree.gen.ts',
    'docs/README.md',
  ])('does not owe it: %s', (file) => expect(isGateFile(file)).toBe(false))
})

describe('publishCommandKind', () => {
  it.each([
    ['gh pr create --title x', 'pr'],
    ['gh pr ready', 'pr'],
    ['git push origin feat', 'push'],
    ['pnpm test && git push', 'push'],
    ['GH_TOKEN=x gh pr create', 'pr'],
  ])('detects %s', (cmd, kind) => expect(publishCommandKind(cmd)).toBe(kind))

  it.each(['git commit -m "gh pr create is next"', 'git status', 'gh pr view', "echo 'git push'"])(
    'ignores %s',
    (cmd) => expect(publishCommandKind(cmd)).toBeNull(),
  )
})

// Every case spawns node/git subprocesses; on Windows that exceeds the 5000 ms default.
describe('branch gate (integration, temp git repo)', { timeout: 30_000 }, () => {
  const script = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../rules-audit.mjs')
  let dir

  const sh = (cmd, args) =>
    execFileSync(cmd, args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  const gitc = (...args) =>
    sh('git', [
      '-c',
      'user.email=t@t.t',
      '-c',
      'user.name=t',
      '-c',
      'commit.gpgsign=false',
      ...args,
    ])
  const audit = (args, { input, env } = {}) =>
    spawnSync('node', [script, ...args], {
      cwd: dir,
      encoding: 'utf8',
      input,
      env: { ...process.env, ...env },
    })
  const publish = (command, env) =>
    audit(['--publish-gate', '--base', 'main'], {
      input: JSON.stringify({ tool_input: { command } }),
      env,
    }).stdout
  const write = (file, body) => {
    mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
    writeFileSync(path.join(dir, file), body)
  }

  beforeAll(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'rules-audit-'))
    gitc('init', '-b', 'main')
    write('src/lib/a.ts', 'export const a = 1\n')
    gitc('add', '.')
    gitc('commit', '-m', 'base')
    gitc('checkout', '-b', 'feat')
    write('src/lib/a.ts', 'export const a = 2\n')
    gitc('commit', '-am', 'change a')
  }, 30_000)

  afterAll(() => rmSync(dir, { recursive: true, force: true }))

  it('owes gate 2 for a committed branch with a clean working tree', () => {
    expect(audit(['--gate-status', '--base', 'main']).stdout).toContain('PENDING')
  })

  it('denies opening a PR without a verdict', () => {
    expect(publish('gh pr create --title t')).toContain('"permissionDecision":"deny"')
  })

  it('lets a push through when no PR is open, denies it when one is', () => {
    expect(publish('git push', { RULES_AUDIT_OPEN_PR: '0' })).toBe('')
    expect(publish('git push', { RULES_AUDIT_OPEN_PR: '1' })).toContain('"deny"')
  })

  it('allows publishing after a verdict and denies again after a later edit', () => {
    const ok = audit([
      '--approve-implementation',
      '--base',
      'main',
      'APPROVED by the auditor, no findings',
    ])
    expect(ok.status).toBe(0)
    expect(publish('gh pr create --title t')).toBe('')

    write('src/lib/a.ts', 'export const a = 3\n')
    expect(publish('gh pr create --title t')).toContain('"deny"')
  })

  it('records a trivial verdict only with a long enough reason', () => {
    const short = audit(['--approve-implementation', '--trivial', '--base', 'main', 'typo'])
    expect(short.status).toBe(1)
    const ok = audit([
      '--approve-implementation',
      '--trivial',
      '--base',
      'main',
      'one-character constant tweak, no structure',
    ])
    expect(ok.status).toBe(0)
    expect(audit(['--gate-status', '--base', 'main']).stdout).toContain('declared trivial')
  })

  it('lets go loudly after the round limit', () => {
    write('src/lib/a.ts', 'export const a = 4\n')
    audit(['--reset-rounds'])
    for (let i = 0; i < 3; i++) expect(publish('gh pr create')).toContain('"deny"')
    expect(publish('gh pr create')).toContain('systemMessage')
  })

  it('reports a Spanish comment added on the branch as a block', () => {
    write('src/lib/b.ts', '// Esto es la función de los permisos\nexport const b = 1\n')
    const res = audit(['--base', 'main', '--json'])
    const rules = JSON.parse(res.stdout).findings.map((f) => `${f.rule}:${f.severity}`)
    expect(rules).toContain('SPANISH_IN_CODE:block')
    expect(res.status).toBe(1)
  })
})

describe('SPANISH_IN_DOCS heuristic (integration, temp git repo)', { timeout: 30_000 }, () => {
  const script = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../rules-audit.mjs')
  let dir

  const gitc = (...args) =>
    execFileSync(
      'git',
      ['-c', 'user.email=t@t.t', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', ...args],
      { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    )
  const write = (file, body) => {
    mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
    writeFileSync(path.join(dir, file), body)
  }
  const docFindings = (args) => {
    const res = spawnSync('node', [script, '--json', ...args], { cwd: dir, encoding: 'utf8' })
    return JSON.parse(res.stdout).findings.filter((f) => f.rule === 'SPANISH_IN_DOCS')
  }
  const branchFindings = () => docFindings(['--base', 'main'])
  const severitiesFor = (findings, file) =>
    findings.filter((f) => f.file === file).map((f) => f.severity)

  const ENGLISH_NAMES_TABLE = [
    '# Communes covered',
    '',
    'The router assigns each order to one of these communes.',
    '',
    '| Commune | Region |',
    '| ------- | ------ |',
    '| Maipú | Región Metropolitana de Santiago |',
    '| Ñuñoa | Región Metropolitana de Santiago |',
    '| Providencia | Región Metropolitana de Santiago |',
  ].join('\n')

  const ENGLISH_QUOTED_UI = [
    '# Account screen',
    '',
    'Open the "Configuración de la cuenta" page from the sidebar.',
    'The "Número de teléfono" field is required for all couriers.',
  ].join('\n')

  const SPANISH_PROSE = [
    '# Guía de permisos',
    '',
    'Esta guía describe cómo se configuran los permisos de la cuenta.',
    'Cada rol tiene acceso a las pantallas que necesita para su trabajo.',
  ].join('\n')

  beforeAll(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'rules-audit-docs-'))
    gitc('init', '-b', 'main')
    write('docs/legacy.md', 'Este es el documento de los permisos para la operación\n')
    gitc('add', '.')
    gitc('commit', '-m', 'base')
    gitc('checkout', '-b', 'feat')
  }, 30_000)

  afterAll(() => rmSync(dir, { recursive: true, force: true }))

  it('does not flag an English doc whose table holds accented proper names', () => {
    write('docs/communes.md', ENGLISH_NAMES_TABLE)
    expect(severitiesFor(branchFindings(), 'docs/communes.md')).toEqual([])
  })

  it('does not flag UI text quoted inside English prose', () => {
    write('docs/account-screen.md', ENGLISH_QUOTED_UI)
    expect(severitiesFor(branchFindings(), 'docs/account-screen.md')).toEqual([])
  })

  it('still blocks genuine Spanish prose in a new doc', () => {
    write('docs/permissions-guide.md', SPANISH_PROSE)
    expect(severitiesFor(branchFindings(), 'docs/permissions-guide.md')).toEqual(['block'])
  })

  it('still blocks genuine Spanish prose under .claude/', () => {
    write('.claude/notes.md', SPANISH_PROSE)
    expect(severitiesFor(branchFindings(), '.claude/notes.md')).toEqual(['block'])
  })

  it('keeps warning (not blocking) when Spanish is added to a doc that is already Spanish', () => {
    write(
      'docs/legacy.md',
      'Este es el documento de los permisos para la operación\nSe agrega una línea más para la guía\n',
    )
    expect(severitiesFor(branchFindings(), 'docs/legacy.md')).toContain('warn')
  })

  it('reports the same verdict for a staged doc (pre-commit) as for the branch (pre-push, CI)', () => {
    write('docs/staged-english.md', ENGLISH_NAMES_TABLE)
    write('docs/staged-spanish.md', SPANISH_PROSE)
    gitc('add', 'docs/staged-english.md', 'docs/staged-spanish.md')
    const staged = docFindings(['--staged'])
    const branch = branchFindings()
    for (const file of ['docs/staged-english.md', 'docs/staged-spanish.md']) {
      expect(severitiesFor(staged, file)).toEqual(severitiesFor(branch, file))
    }
    expect(severitiesFor(staged, 'docs/staged-english.md')).toEqual([])
    expect(severitiesFor(staged, 'docs/staged-spanish.md')).not.toEqual([])
  })
})
