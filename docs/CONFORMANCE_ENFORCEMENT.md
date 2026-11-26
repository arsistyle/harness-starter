# Conformance enforcement — a guide to replicating it

How to make a project's conventions hold up under AI-agent work: what to check, at which moments, and who is bound by each check.

This guide is **stack-agnostic**. It assumes Claude Code and a git repository, nothing else. Everything tied to a specific stack lives in the [appendix](#appendix-how-this-repo-does-it). The decision record is the "Decision record" section at the end.

---

## The problem

An agent finishes a task, runs the linter and the tests, sees green, and declares the work done. Green linter and tests do not prove:

- that **everything** that should have been extracted was extracted,
- that each piece ended up in the **right place**,
- that the new tests **assert something real**,
- that nothing was **duplicated** that already existed in the repo.

Asking the agent to "remember to review the checklist" does not work: when the work looks finished, the checklist is walked from memory. The fix has to come from the harness, not from the agent's discipline.

---

## Guiding principle

**Every rule that can be verified mechanically is verified mechanically. Judgment (a subagent) is reserved for what a machine cannot measure.**

Classify a rule with one question: _can it be written as a predicate over text, syntax tree or diff with fewer than 5% false positives?_

- **Yes → mechanical.** It runs in a deterministic script, binds humans and agents alike, and costs nothing per run.
- **No → judgment.** It goes to the auditor subagent, which declares its **named blind spots** (see [The auditor subagent](#the-auditor-subagent)).

Mechanical checks are cheaper, faster and reproducible. Judgment is slower, costs tokens and can be wrong. Never spend judgment on something a predicate can decide.

---

## Unit of measure

**Audit the branch diff against the merge-base with the target branch — never the working tree against `HEAD`.**

Measuring against `HEAD` lets a commit launder pending work: after `git commit` the working tree is clean, so the audit sees nothing, and a branch with five commits reaches publication with "nothing to audit". The merge-base is stable: "what this branch changes" is the same before and after every commit.

- Default base: `git merge-base HEAD <target-branch>` (fall back to the repo's main branch if the target does not exist locally).
- Every script mode that audits takes an explicit `--base <ref>` override, for CI, where the base is the pull request's target.
- A staged-files mode (`--staged`) is the one exception, for the commit hook: it audits only what is about to be committed.

---

## The four trigger points

Enforcement happens at four moments. Each has a different audience and a different reach.

| #   | Trigger                   | Binds                             | Verifies                                                                                                                                                             | Cannot verify                                                                                                                                                 |
| --- | ------------------------- | --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **On edit**               | Agent                             | The linter, run on the file just written                                                                                                                             | Anything cross-file; anything the linter has no rule for; diff-aware checks (size growth, new Spanish text)                                                   |
| 2   | **On commit and on push** | Agent and human                   | The mechanical layer: staged files at commit, branch vs. merge-base at push. Fails on `block` only                                                                   | Semantics: coverage, placement, real test quality. Also bypassable with `--no-verify`, which is why trigger 4 repeats it                                      |
| 3   | **On finishing the turn** | Agent                             | Mechanical layer **plus** the semantic auditor, whenever the branch diff touches application code                                                                    | Whether the app actually works: UI behavior still needs a real functional check by the agent                                                                  |
| 4   | **On publish**            | Agent (hard block) and human (CI) | Agent: the publish command is denied without a semantic verdict recorded for the branch's current content. CI: the mechanical layer on every pull request, read-only | The semantic verdict cannot run in CI (it is an artifact only an agent session produces), so humans without the agent are bound by the mechanical layer alone |

How each trigger behaves:

**1. On edit.** A post-write hook runs the project linter on the touched file and feeds the output back to the agent in the same turn. Cheap and immediate. It deliberately does _not_ run the full audit script per edit: noise during an in-progress change trains the agent to ignore it.

**2. On commit and push.** Hooks in the git client run the audit script. `commit` checks staged files; `push` checks the whole branch against the merge-base. Commits stay cheap checkpoints and are never blocked on a semantic verdict — blocking them pushes people to accumulate uncommitted work.

**3. On finishing the turn.** The harness's end-of-turn hook runs the script and, when the branch diff touches application code (not tests, stories, translation files or mocks), also requires a recorded semantic verdict. Two independent reasons to block:

1. Mechanical findings of severity `block` — list them with file, line and how to fix.
2. Semantic audit pending — the script is clean but nobody launched the auditor. This is the case that justifies the whole system: tell the agent explicitly what the mechanical layer does **not** cover.

The semantic audit is **always owed** when the diff touches application code. The only way out is a recorded _trivial_ declaration with a written reason (see [Escape hatches](#escape-hatches)).

Optional extra requirements by scope, worth their cost:

- If the change touches user interface, require real functional verification with evidence of what was tried. "Behavior unchanged" cannot be asserted from a diff.
- If many files are in play (a rule of thumb: eight or more), require two auditors in parallel with distinct focus. One auditor on a large change tends to validate instead of audit.

**4. On publish.** Two independent pieces:

- A harness hook on the commands that publish work (open a pull request, mark it ready, and push to a branch that already has an open pull request) **denies** the command unless a semantic verdict is recorded for the branch's _current_ content. An edit after the verdict invalidates it. Pushes to branches without a pull request stay free, so work-in-progress backups are never blocked.
- CI runs the mechanical layer on every pull request to the target branches, **read-only** (no auto-fix flags) and with full git history so the merge-base exists.

The deny message is the only thing the agent will read: it must say exactly which subagent to launch and which command records the verdict. Explaining the problem is not enough.

---

## The three layers

The layers are the building blocks; the trigger points above say when each one runs.

| Layer                       | Role                                                                       | Why it is not enough alone                                |
| --------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------- |
| **1. Deterministic script** | Measures what is objective: sizes, forbidden patterns, files without tests | Does not understand semantics                             |
| **2. Auditor subagent**     | Judgment: coverage, placement, real test quality                           | An agent you must remember to invoke does not get invoked |
| **3. Harness hooks**        | Actually block                                                             | Without layers 1 and 2 they have nothing to verify        |

Layer 3 is what solves the problem. The other two are its content.

### Layer 1 — the script

A single executable with no external dependencies, in whatever language the team already has. Modes it needs:

| Mode                                   | Purpose                                                                 |
| -------------------------------------- | ----------------------------------------------------------------------- |
| no flags                               | Audit the branch diff against the merge-base (manual use)               |
| `--base <ref>`                         | Override the base (CI passes the pull request's target)                 |
| `--staged`                             | Audit only staged files (commit hook)                                   |
| `--all`                                | Audit the whole repo (initial calibration)                              |
| `--json`                               | Machine-readable output (agents consume it)                             |
| end-of-turn mode                       | Decide whether the turn may close                                       |
| publish mode                           | Read the command from the hook payload; decide whether it may run       |
| `--approve-implementation "<verdict>"` | Record the semantic verdict (and `--trivial "<reason>"` for the escape) |
| `--gate-status`                        | Show state and counters                                                 |
| `--reset-rounds`                       | Reset counters by hand                                                  |

#### Severities

| Severity | Meaning                                           | Blocks? |
| -------- | ------------------------------------------------- | ------- |
| `block`  | Introduced by the branch's changes                | Yes     |
| `warn`   | Probable, but detection is heuristic              | No      |
| `debt`   | Already existed on the base and did not get worse | No      |

**Without this distinction the system is unusable.** A repo with years of debt would produce hundreds of blocks on day one and the team would disable the hooks within a week. For content rules, compare against the **added lines** of the diff. For size rules, compare the current size to the base's and mark `block` only if the file is new or grew.

**Mandatory calibration before enabling anything:** run the script with `--base <target branch>` on a clean checkout of the target branch itself, and tune the heuristics until it reports **0 `block`**. Everything pre-existing must land in `debt`. That is the baseline.

#### Escape hatches

Every rule needs a way out, or the team will disable the whole system over one false positive.

**Per-line, mechanical rules.** A comment in the file:

```
<comment> audit-ignore RULE_NAME — concrete reason
```

Two non-negotiable conditions: the reason is **mandatory** (roughly 10 characters minimum), and if it is missing **the ignore itself is reported as a violation**. Without that, the escape becomes the easy path.

**Semantic audit.** A _trivial_ declaration recorded with the verdict command and a written reason (at least ~20 characters). The agent must **always report it to the person** in its final message. It is for changes that genuinely do not warrant an audit, never for dodging structural work.

#### Choosing your own rules

Do not copy another project's rules. The criterion: **conventions the team already wrote down and the linter cannot verify.** Start with **3 to 5 rules**, the ones that hurt most, and grow later.

Families that apply in almost any stack:

| Family            | Example rule                                                                                                                         |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Size              | File over N lines; function over M lines; more than one exported unit per file                                                       |
| Organization      | Catch-all files (`utils`, `helpers`, `misc`, `common`); re-exports that hide the origin; constants declared where they do not belong |
| Tests             | New file without a sibling test; use of a matcher/library the project does not have installed; no cleanup between tests              |
| Text              | User-visible strings embedded in code; translation catalogs out of sync between languages                                            |
| House conventions | Whatever is in the team style guide and the linter does not cover                                                                    |

Candidates that are usually **mechanizable** but many teams still leave to judgment — check these before sending them to the auditor:

- Language of comments and test names (a dictionary or character-class check on added lines).
- Tests with no assertions.
- Translation catalogs out of sync (compare key sets).
- A new source file with no test.
- Constants and types declared outside the module's designated file.

### Layer 2 — the auditor subagent

#### The auditor subagent

One file in `.claude/agents/`. Design rules that hold in any stack:

**No write permission.** In the frontmatter, only read and execute tools (`Read`, `Grep`, `Glob`, `Bash`). Separation of powers: whoever audits does not fix. An auditor with edit permission tends to "fix" silently instead of reporting.

**Independent inventory, not review.** The auditor must not read the diff and opine: it builds its own list of what the files contain and **then** compares. If it only reviews, it validates. The explicit instruction: _"your job is to find what is missing, not to validate what is there."_

**Evidence per item.** Every checklist item is reported with `file:line`, command output or a finding number. An item marked correct without evidence counts as a failed audit. Without this rule the agent returns all-green checklists.

**Named blind spots.** The most valuable section: the list of mistakes **already made** in this project, each with an instruction to check it by name and state the finding. This list is team-specific and grows over time.

**Try to refute before reporting.** The auditor tries to knock down each candidate finding once, and classifies the result as CONFIRMED or PLAUSIBLE. A false finding costs trust and sends work down the wrong path.

**Fixed output format.** A binary verdict first (`APPROVED` / `GAPS FOUND`), then findings, then the checklist item by item. The main agent can decide without interpreting prose.

**Plan auditor: optional.** A second, plan-level auditor is useful on large refactors, where correcting a table costs less than rewriting code. It is **never blocking**: nothing in the harness waits for it, and no state records it.

### Layer 3 — the hooks

Registered in the harness settings file. One hook per trigger that needs the agent: post-write (trigger 1), end-of-turn (trigger 3), pre-command on publish (trigger 4). The git client hooks (trigger 2) and the CI workflow (trigger 4) are ordinary tooling and do not depend on the harness.

The hooks are thin: they call the script in the matching mode and translate its decision into the harness's allow/deny/block format.

---

## State and anti-loop

In a gitignored runtime directory, a few small JSON files:

| File                   | Contents                                                                                         |
| ---------------------- | ------------------------------------------------------------------------------------------------ |
| Implementation verdict | Timestamp, branch, **content hash of the branch diff**, verdict, whether it was declared trivial |
| Round counters         | Blocks issued per gate (end-of-turn and publish tracked separately)                              |

There is **one** verdict (implementation). No plan verdict exists.

### Three decisions to get right

**1. The hash must cover content, not git state.** A list of modified files does not change when an untracked file is edited, so an approval would survive later edits. Hash the content of every file in the branch diff — committed, staged, unstaged and untracked — against the merge-base. Then an edit after the verdict invalidates it, and a commit that changes nothing does not. _(This was a real bug, found by testing the system.)_

**2. Round limit, mandatory.** Without it, "block → fix → block" can bounce forever. A maximum of **3 blocks per gate**. On the last block the message does not ask for another attempt: it **orders the agent to stop and escalate to the person** — what is pending, what was tried, what decision is needed. Past the limit the gate stops blocking, **loudly**: it lets the work through with a visible notice that the audit was not completed, which the agent must report. Never silently.

**3. Counters fail open — noisily.** If a counter cannot be persisted (permissions, disk), treat it as limit reached and let work pass, **and say so**. A broken counter must not become an infinite block, and it must not hide that the gate stopped working.

Also: give approvals and counters a bounded lifetime (for example 90 minutes) and reset a gate's counter when its verdict is recorded.

---

## Implementation order

1. **Script with 3–5 rules**, the three severities, and base = merge-base from the first commit. Calibrate with `--base <target branch>` on the clean target until it reports 0 `block`.
2. **CI on pull requests to the target branch**, read-only, with full git history. Humans are now bound, with zero agent involvement.
3. **Git hooks, commit and push.** Same script, `--staged` and branch modes.
4. **End-of-turn hook**, with the round counter built in from the start — before any gate blocks for real, not after.
5. **Publish hook**, with the content-hash verdict state.
6. **Auditor subagent**, when the script hits what it cannot see.
7. **A rule in the project's instructions file** (`CLAUDE.md` or equivalent), so the gates apply to all work and not just one workflow.

---

## Mistakes to avoid

| Mistake                                                            | Consequence                                                                                                                                      |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Measuring against `HEAD`                                           | Every commit launders pending work; the audit sees nothing                                                                                       |
| Blocking before the first write (a plan gate)                      | Fires on the wrong signal — a new file, not "a plan exists" — and is the part teams experience as friction; considered and discarded in ADR 0021 |
| CI that only runs on a branch nobody opens pull requests against   | The pipeline exists and checks nothing                                                                                                           |
| `--fix` / `--write` in CI                                          | CI "passes" by silently rewriting the code under test                                                                                            |
| Requiring a human to produce an artifact only an agent can produce | Humans are blocked by a gate they cannot satisfy; keep the semantic verdict out of anything that binds humans                                    |
| Treating existing debt as a new violation                          | Hundreds of blocks on day one; the team disables the hooks                                                                                       |
| Escape hatch without a mandatory reason                            | It becomes the easy path and the rules stop meaning anything                                                                                     |
| Auditors with write permission                                     | They "fix" silently instead of reporting                                                                                                         |
| Checklist without required evidence                                | The agent returns all green                                                                                                                      |
| No round limit                                                     | Block loops                                                                                                                                      |
| Counter that fails closed                                          | A disk error blocks the entire session                                                                                                           |
| Counter or gate that fails open silently                           | Nobody learns the gate stopped working                                                                                                           |
| Block messages that explain the problem but not the way out        | The agent improvises                                                                                                                             |
| Careless non-ASCII characters in the script                        | A null byte makes git treat the file as binary and diffs become unreadable                                                                       |

---

## Real cost

The model costs one auditor run per session that touches application code, or one written reason for skipping it. The mechanical layer costs nothing per run and runs everywhere. Nothing in the design adds paid usage outside the local session: running the semantic auditor in CI was considered and rejected because it adds per-pull-request API cost and needs false-positive calibration before it may block anyone.

For reference, an earlier design that also audited the _plan_ before the first write cost about 190k subagent tokens over three rounds on a single file's plan. It caught 16 real gaps — including two pieces of code about to be duplicated, a misplaced file, a visual regression and an accessibility regression — but it fired on a weak signal and was the main source of friction. The current model moves that cost to the end of the work, where it is paid once per session and the output is a verdict on code that exists.

Be explicit with the team about the asymmetry: humans without the agent get the full mechanical layer and none of the semantic one.

---

## Appendix: how this repo does it

The only part of this document tied to a stack. Everything above is the contract; this is one implementation of it.

**Stack:** TypeScript/React, pnpm, ESLint, Vitest, Husky, GitHub Actions. Target branches: `develop` (default) and `main`.

| Piece                                        | Where                                                              |
| -------------------------------------------- | ------------------------------------------------------------------ |
| Audit script (all modes)                     | `.claude/hooks/rules-audit.mjs` (Node, no dependencies)            |
| Auditor subagent                             | `.claude/agents/implementation-auditor.md`, shortcut `/code-check` |
| Optional plan auditor                        | `.claude/agents/plan-auditor.md`, shortcut `/plan-check`           |
| Hook registration                            | `.claude/settings.json`                                            |
| Verdict and counters                         | `.claude/.audit-state/` (gitignored)                               |
| Project instructions rule                    | `CLAUDE.md`, section "The conformance gate"                        |
| Rule documents the script and linter enforce | `.claude/rules/` (index in `.claude/rules/README.md`)              |

**The four triggers here:**

| #   | Trigger       | Implementation                                                                                                                                                                                                                                                                                                                                                                           |
| --- | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | On edit       | `PostToolUse` on `Edit`/`Write` → `.claude/hooks/lint-on-write.mjs` (ESLint on the touched file)                                                                                                                                                                                                                                                                                         |
| 2   | Commit / push | `.husky/pre-commit` → `lint-staged` + `rules-audit.mjs --staged`; `.husky/pre-push` → `rules-audit.mjs --base origin/develop`                                                                                                                                                                                                                                                            |
| 3   | End of turn   | `Stop` hook → `rules-audit.mjs --hook`. Semantic audit owed when the branch diff touches `src/**/*.{ts,tsx}` outside tests, stories, locales and mocks                                                                                                                                                                                                                                   |
| 4   | Publish       | `PreToolUse` on `Bash` → `rules-audit.mjs --publish-gate`, denying `gh pr create`, `gh pr ready` and `git push` (only when a pull request is already open, detected with `gh pr view`) without a verdict. CI: `.github/workflows/ci.yml` runs `rules-audit.mjs --base origin/${{ github.base_ref }}` on every pull request to `develop` and `main`, with `fetch-depth: 0` and no `--fix` |

**Commands:**

```bash
node .claude/hooks/rules-audit.mjs                       # branch vs. merge-base with origin/develop
node .claude/hooks/rules-audit.mjs --base <ref>          # explicit base
node .claude/hooks/rules-audit.mjs --staged              # staged files only
node .claude/hooks/rules-audit.mjs --gate-status         # verdict and round counters
node .claude/hooks/rules-audit.mjs --approve-implementation "<verdict>"
node .claude/hooks/rules-audit.mjs --approve-implementation --trivial "<reason, ≥20 characters>"
```

**Rule layering.** Each mechanical rule has exactly one authoritative implementation. Rules the linter already enforces at `error` with zero debt (inline country checks, shadows, native date inputs, text icons, `defaultValue` in translation calls) live only in ESLint. The audit script keeps what the linter cannot do: diff-aware size, i18n and comment checks, and cross-file checks (locale sync, permission-registry sync, missing test). See `.claude/rules/README.md` for the table.

**Round limit.** 3 blocks per gate, 90-minute lifetime for approvals and counters. Past the limit the gate lets go with a visible message; if findings remain, the agent stops and escalates to the person.

---

## Decision record

Enforcement happens when work is finished and published, not before the first write, and everything is measured against the merge-base with the target branch (not `HEAD`), so the unit under audit is "what this branch changes" however many commits it took.

- **No gate before writing.** `plan-auditor` and `/plan-check` are an optional opt-in; nothing blocks on them.
- **The semantic audit is always owed** when the branch diff touches `src/` code outside tests, stories, locales and mocks. Only escape: `--approve-implementation --trivial "<reason>"`, reported to the user.
- **Blocking at publish.** A `PreToolUse` hook denies opening or readying a pull request and `git push` (the latter only when a PR is already open) without a verdict for the branch's current content fingerprint. Commits and WIP pushes stay free.
- **The mechanical layer binds humans too:** husky pre-commit (staged) and pre-push (branch vs merge-base), and CI on every PR. Fails on `block` only.
- **One rule, one implementation.** What ESLint enforces as `error` does not repeat in `rules-audit.mjs`, which keeps what ESLint cannot do (diff-aware size/i18n/comment checks, cross-file checks).
- **Rejected:** keeping a pre-write plan gate (wrong signal, friction); blocking `git commit` (pushes people to accumulate uncommitted work); running the semantic auditor in CI (paid usage and false positives that would block people).
- **Accepted asymmetry:** humans without Claude Code get the mechanical layer only; the semantic verdict is an artifact only an agent session can produce.
