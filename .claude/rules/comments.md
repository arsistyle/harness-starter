# Comments — value, not volume

> Judgment-based rule, no `paths:` — not auto-loaded. Loaded explicitly by the `implementation-auditor` and `plan-auditor` (GATE 2) via `docs/EXIT_CHECKLIST.md`. See the cheat-sheet in `CLAUDE.md` for a quick reference on everything else.

This rule is orthogonal to `.claude/rules/lang.md`: `lang.md` governs _what language_ a comment is in; this rule governs _how much_/_when_ to write one at all. A file should read as code with the occasional comment earning its place, never as documentation with code interleaved in it.

---

## Principle

A comment justifies its own existence by adding something the code doesn't already say: the _why_, a non-obvious constraint, a gotcha a future reader would otherwise rediscover the hard way. A comment that restates what the next line already says is noise, not documentation.

```ts
// ❌ Restates the code — adds nothing
// Increment the counter by one
counter += 1

// ✅ Explains the why — a constraint the code alone doesn't carry
// Stripe caps batch size at 100; splitting larger batches avoids a 400.
const BATCH_SIZE = 100
```

Keep what earns its place as short as it can be. A comment that needs several paragraphs to justify a few lines of code is a sign the code itself needs a better name, a smaller function, or its own doc — not a longer comment.

---

## Mechanical backstop

Two proxies are enforced automatically by `.claude/hooks/rules-audit.mjs` (see `.claude/rules/README.md` § "Rules enforced mechanically") — they cannot judge whether a comment _adds value_, only its _volume/shape_, so treat a finding as a prompt to look, not an automatic verdict:

- **`COMMENT_RATIO`** — a file whose comment-to-code line ratio exceeds 40%.
- **`COMMENT_BLOCK`** — a single comment block longer than 8 lines.

Both report at `warn` (introduced/worsened by the diff) or `debt` (pre-existing). A justified exception uses the same escape hatch as every other mechanical rule: `// rules-audit-ignore COMMENT_RATIO — reason` (minimum 10 characters).

## Judgment layer

What the mechanical checks can't see — and what the GATE 2 auditor weighs instead:

- Does the comment say _why_, or does it narrate _what_ the next line already shows?
- Would a better identifier or a smaller function make the comment unnecessary?
- Is a large block comment actually documentation that belongs in a `docs/` file, an ADR, or a rule — not inline?
