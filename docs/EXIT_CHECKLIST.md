# Exit checklist

Source of truth for `implementation-auditor` and `plan-auditor`. Walk it against the real code, never from memory: green `pnpm run check` / `pnpm run test` prove neither coverage nor placement.

## GATE 2 — audit the branch before declaring it done (mandatory)

1. Run the mechanical layer: `node .claude/hooks/rules-audit.mjs`
2. Launch the `implementation-auditor` subagent (`/code-check` does both steps). It returns `file:line` evidence per item below.
3. Fix every **CONFIRMED** finding; confirm or dismiss **PROBABLE** ones with evidence.
4. On **APPROVED**, record the verdict:
   ```bash
   node .claude/hooks/rules-audit.mjs --approve-implementation "<verdict>"
   ```

A `Stop` hook blocks closing the turn while the gate is pending; publishing (PR creation, push to an open PR) is denied without a verdict for the branch's current content. The gate is owed whenever the branch diff touches `src/` code (tests, stories, locales and mocks excluded). Only escape: `--approve-implementation --trivial "<reason, ≥20 chars>"`, reported to the user.

## Utils / Constants-Types / Hooks

- [ ] Every non-JSX function was extracted (or justified) — `.claude/rules/utils-organization.md`.
- [ ] Correct destination: `src/lib/` if cross-cutting, `features/<m>/utils/` if feature-scoped.
- [ ] Descriptive naming by domain, no `Utils` suffix, no catch-all files.
- [ ] No `index.ts` barrel; direct imports.
- [ ] Constants in the module's `constants.ts`, types in `types.ts`.
- [ ] Hooks extracted as `use<Name>`, one file per hook.
- [ ] Co-located tests for non-trivial utils and hooks.

## Slim routes / Pages / Organisms

- [ ] Route ≤ 80 lines: only route definition + schema + mounting the page.
- [ ] Each organism in its own file (< 250 L); no file defines more than one organism.
- [ ] Pages in `features/<m>/components/<X>Page.tsx`.
- [ ] Subfolders by domain cohesion; no literal atoms/molecules/organisms folders.
- [ ] Tests for every extracted organism/molecule with logic.

## i18n / Icons

- [ ] No hardcoded user-visible strings; everything via `t('key')`.
- [ ] All locales updated simultaneously.
- [ ] No text icons; SVG components only.

## Universal

- [ ] Identifiers, comments and test names follow `.claude/rules/lang.md`.
- [ ] Comments earn their place (`.claude/rules/comments.md`); no `COMMENT_RATIO`/`COMMENT_BLOCK` findings left unaddressed.
- [ ] `pnpm run check` green.
- [ ] `pnpm run test` green.
- [ ] Behavior unchanged from the original (refactors) — verified in a browser when a route/page is touched.
