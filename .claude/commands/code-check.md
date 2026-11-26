---
description: GATE 2 — audit the branch against the exit checklist before closing or publishing
argument-hint: [files or scope]
---

Audit the implementation **before** declaring the work finished or publishing the branch.

Scope: $ARGUMENTS (if empty, the whole branch diff against the merge-base with `origin/develop`)

1. Run the mechanical layer:

   ```
   node .claude/hooks/rules-audit.mjs
   ```

2. Launch the `implementation-auditor` subagent (Agent tool, `subagent_type: "implementation-auditor"`) with the scope. It walks the exit checklist item by item against the real code, not against your memory of what you did.

3. When it returns:
   - **CORRECCIONES REQUERIDAS** → fix every CONFIRMED finding. For PROBABLE ones, confirm or dismiss them with evidence and say which. Relaunch the auditor.
   - **APROBADO** → record the verdict:
     ```
     node .claude/hooks/rules-audit.mjs --approve-implementation "<auditor verdict>"
     ```
     A genuinely trivial change may instead be recorded with `--approve-implementation --trivial "<reason, at least 20 characters>"`; tell the user when you do.

4. Report to the user, plainly: what the auditor found, what you fixed, what you dismissed and why. If `pnpm run verify` or `pnpm run test` failed, say so with the real output.

Don't declare the work finished before step 3.
