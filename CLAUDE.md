# <Project> — CLAUDE.md

Technical context for Claude. Link to reference docs instead of duplicating them.

## Behavior instructions for Claude

- **Before any UI/UX decision:** read `DESIGN.md` + `.claude/rules/ui-conventions.md`. New screens from scratch → `/impeccable shape` first.
- **Package manager:** `pnpm` always, never `npm` (a `PreToolUse` hook blocks `npm`).
- **Code language / user-visible text:** see `.claude/rules/lang.md`.

### Testing/review agents (complement, don't replace, the gates)

| Agent                   | When                                                      | What it does                                                                           |
| ----------------------- | --------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `user-flow-tester`      | Implementation done, before calling testing finished      | Simulates a careless multi-device user via Playwright; writes tests worth automating   |
| `ui-ux-device-reviewer` | Any route/page change, before closing the turn            | Layout check on 3 breakpoints + `/impeccable audit` on touched files (non-blocking)    |

### The conformance gate (mandatory — any `src/` change on the branch)

Measured against the **merge-base with `origin/develop`** (whole branch diff, not `HEAD`). Rationale and full model: `docs/CONFORMANCE_ENFORCEMENT.md`. Checklist: `docs/EXIT_CHECKLIST.md`.

| Layer                       | When                                                              | Do                                                                                                   |
| --------------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| **Mechanical**              | pre-commit (staged), pre-push (branch), CI on every PR            | `node .claude/hooks/rules-audit.mjs` (`--base <ref>`, `--staged`). Fails on `block` only             |
| **GATE 2 — implementation** | Branch diff touches `src/**/*.{ts,tsx}` outside tests/stories/locales/mocks | Launch `implementation-auditor` → fix CONFIRMED → `node .claude/hooks/rules-audit.mjs --approve-implementation "<verdict>"`. Shortcut `/code-check` |

- No gate before writing. `plan-auditor` / `/plan-check` are opt-in.
- `Stop` blocks while GATE 2 is pending; `PreToolUse` on `Bash` denies PR creation/ready and `git push` (only when a PR is open) without a verdict for the branch's current content.
- Route/page work also needs **functional browser verification**.
- **3 blocks per gate max**; past that, stop and escalate to the user. Status: `--gate-status`.
- Trivial change → tell the user, record `--approve-implementation --trivial "<reason, ≥20 chars>"`.
- `pnpm run verify`/`test` passing ≠ gate passed.

### Decomposition cheat-sheet

The rules `atomic-design`, `utils-organization`, `constants-types-organization`, `hooks-extraction` and `comments` have no `paths:`; they are loaded only by the auditors.

| Need to place…            | →                                                                                                                       |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Atomic Design level       | Atom `ui/` · Molecule `form/`/`blocks/` · Cross-cutting organism `blocks/` · Domain organism `features/<m>/components/` · Template `blocks/*PageLayout.tsx` · Page `features/<m>/components/<X>Page.tsx` |
| Line thresholds           | Route `.tsx` >80L split · Any `.tsx` >250L split mandatory · Subcomponent >40L or reused 2+ → own file                  |
| Pure function             | `utils/<name>.ts` (one file each)                                                                                       |
| Constant / TS type        | module's `constants.ts` / `types.ts` (consolidated)                                                                     |
| State/effect logic        | `hooks/use<Name>.ts` (3+ hooks / 20+ lines)                                                                             |
| Feature → global          | Born in `features/<m>/`; 2nd feature needs it → `src/lib/` / `src/hooks/`                                               |

## Essential commands

```bash
pnpm run dev | build | check | verify | test
```

## Code conventions

- TypeScript strict; avoid `any`.
- Pre-commit runs `lint-staged` + `rules-audit --staged` via Husky.
- Rules index: `.claude/rules/README.md`.
