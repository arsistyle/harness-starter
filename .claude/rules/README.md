# Project rules — index

Each rule loads via its `paths:` frontmatter — only when Claude touches a matching file, not every session. This README has no `paths:`, so it always loads. Visual identity lives in `DESIGN.md` (root) — read before building UI; these rules cover **behavior**.

## When to read each rule

| You're going to…                                                        | Read                                                                                            |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Build or modify **any UI**                                              | `DESIGN.md` (root) first                                                                        |
| Decompose routes/pages/components                                       | `atomic-design.md` (on-demand — see Notes)                                                      |
| Extract non-JSX logic / constants / types / state-effect logic          | `utils-organization.md` / `constants-types-organization.md` / `hooks-extraction.md` (on-demand) |
| API data → organism/template (mapper)                                   | `view-model-mapping.md`                                                                         |
| Routing, stores, API client, i18n, permissions (overview)               | `architecture.md`                                                                               |
| Visible text / i18n keys / code language (identifiers, comments, tests) | `lang.md`                                                                                       |
| How much/when to comment                                                | `comments.md` (on-demand — see Notes)                                                           |
| Icons                                                                   | `no-text-icons.md`                                                                              |
| Consuming API data                                                      | `defensive-api-data.md`                                                                         |
| Writing or modifying tests                                              | `testing-conventions.md`                                                                        |
| Bulk action bar (multi-select in a table)                               | `component-conventions.md` § Bulk action bar                                                    |

UI detail: `ui-conventions.md` · `dark-mode-colors.md` · `component-conventions.md` (badges, edit button, select vs combobox, user hover card) · `no-text-icons.md`

## Rules enforced mechanically

The `.md` documents the "why"/pattern; each mechanical rule has exactly **one** authoritative layer. ESLint reports live (`lint-on-write.mjs` hook, `pnpm run lint`/`verify`, CI); `.claude/hooks/rules-audit.mjs` covers what ESLint cannot — diff-aware size/i18n/comment checks and cross-file checks — and runs in pre-commit (staged), pre-push, CI and the `Stop` hook, always against the merge-base.

| Rule                              | Layer         | What it checks                                                                                         |
| --------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------ |
| `no-text-icons.md`                | ESLint        | No unicode icon char in a string/JSX text/template                                                     |
| `ui-conventions.md`               | ESLint        | No `shadow-*` outside `src/components/ui/**`                                                           |
| `dark-mode-colors.md`             | ESLint        | No `dark:*-500`                                                                                        |
| `component-conventions.md`        | ESLint        | No `w-full`/`flex-1` on `Badge`; no `CommandInput` in `PopoverContent`                                 |
| `CLAUDE.md`                       | ESLint        | No native `<input type="date">`                                                                        |
| `component-conventions.md`        | ESLint        | No raw `<button disabled onClick>` — use `Button`, which owns the disabled/loading guard               |
| `lang.md`                         | ESLint        | No `defaultValue` in `t()`/`tc()`; `no-literal-string` (`warn`)                                        |
| `lang.md`                         | `rules-audit` | `SPANISH_IN_CODE` (comments, test names) · `SPANISH_IN_DOCS` (`.claude/**` block; `docs/**` debt/warn) |
| `atomic-design.md`                | both          | ESLint `max-lines` 250/80 (`warn`) · `rules-audit` size, organism and subcomponent checks              |
| `comments.md`                     | `rules-audit` | `COMMENT_RATIO` >40%, `COMMENT_BLOCK` >8 lines (both `warn`/`debt`)                                    |
| `testing-conventions.md`          | `rules-audit` | `JEST_DOM`, `NO_CLEANUP`, `EMPTY_TEST` (a test with no assertion), `MISSING_TEST`                      |

## Notes

- Trivial conventions (pnpm) live in `CLAUDE.md`, not as rules — code language is `lang.md`, a full rule.
- `atomic-design.md`, `utils-organization.md`, `constants-types-organization.md`, `hooks-extraction.md`, `comments.md` have **no `paths:`** — fully out of auto-load. Only `plan-auditor`/`implementation-auditor` (GATE 2) load them. `CLAUDE.md` has a cheat-sheet for everything else.
- `compound-components.md` anchors the generic technique from the `composition-patterns` skill. `view-model-mapping.md` formalizes "API → view model" (mentioned in passing by `utils-organization.md`) and centralizes `defensive-api-data.md` guards per entity.
