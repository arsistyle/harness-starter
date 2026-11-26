---
description: Optional — audit a plan against the exit checklist before executing it
argument-hint: [target file(s)]
---

Audit the current plan **before** writing a single line. Nothing blocks on this; it makes the later GATE 2 cheaper.

Target: $ARGUMENTS

1. Launch the `plan-auditor` subagent (Agent tool, `subagent_type: "plan-auditor"`) with:
   - the target files,
   - the full plan as you presented it to the user (`dimension → candidate → destination` table),
   - the dimensions in scope.

2. When it returns:
   - **GAPS ENCONTRADOS** → fix the plan with every gap, show the user the corrected plan pointing out what changed, and relaunch the auditor. Don't start writing code.
   - **APROBADO** → go ahead.

3. Report to the user the gaps the auditor found, even if you already fixed them. If it was APROBADO on the first pass, say so explicitly.
