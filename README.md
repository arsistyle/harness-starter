# harness-starter

Conformance harness extracted from a production React app: rules, gate, agents, linters, hooks and CI.

## Install into a new project
1. Copy everything except this README, `*.snippet*` and `docs/EXIT_CHECKLIST.md`/`docs/CONFORMANCE_ENFORCEMENT.md` (copy those too — they are the gate's docs).
2. Merge `package.json.snippet.json` into `package.json`; append `.gitignore.snippet` to `.gitignore`.
3. `pnpm install`, then `pnpm exec husky` (creates `.husky/_`).
4. Edit `CLAUDE.md`, `DESIGN.md`, `CONTEXT.md`, `.claude/rules/architecture.md` for the new project.
5. In GitHub, make the `CI` job a required check on `develop`.

## What to adapt
- **Branch names:** `origin/develop` in `rules-audit.mjs`, hooks, CI, `.husky/pre-push`.
- **Layout assumptions:** `src/`, `src/routes`, `src/features/<m>`, `src/components/{ui,blocks,form}`, `src/locales`. Change the matchers at the top of `rules-audit.mjs` if the layout differs.
- **`SPANISH_IN_CODE` / `SPANISH_IN_DOCS`** encode "code in English, UI in Spanish" (`rules/lang.md`). Change the policy or remove them.
- **`component-conventions.md`, `ui-conventions.md`, `view-model-mapping.md`** are generic or templated; review `ui-conventions.md` for choices that may not fit (flat/no-shadow surfaces, form widths).
- **ESLint:** `no-restricted-syntax` selectors are the mechanical form of the rules; `max-lines` and i18n start as `warn` until the codebase measures clean.
- **CI:** pnpm 11 / Node 22; lint, prettier and tests run on changed files only.
- **Tests:** `.claude/hooks/__tests__/rules-audit.test.mjs` is a Vitest file (run `pnpm exec vitest run .claude/hooks`); its fixtures use neutral example names.
- **Plugins** (`.claude/settings.json`): mattpocock-skills, impeccable, playwright, ponytail.

## Left out on purpose
Own skills, vendored skills, deploy workflow, `docs/agents`, `docs/adr`, factory-pattern / crud-permissions / docker rules, `LOCALE_DESYNC` and `PERM_NAME_SYNC` checks, engram/graphify/shortcut/github plugins.
