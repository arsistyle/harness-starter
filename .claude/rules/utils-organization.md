# Utility organization: one file per utility

> Judgment-based rule, no `paths:` — not auto-loaded. Loaded explicitly by the `implementation-auditor` and `plan-auditor` (GATE 2) via `docs/EXIT_CHECKLIST.md`. See the cheat-sheet in `CLAUDE.md` for a quick reference on everything else.

## Principle

Components and routes must not accumulate logic. **Every function that does not return JSX lives outside the component, in its own utility file, and is imported for use.** Regardless of whether it is used only once today.

The goal is to keep files short and readable: a component should read as a composition of JSX + hooks + imported utilities, not as a wall where transformations, calculations, parsing, and formatting are mixed with the render.

---

## What to extract (strict rule)

Any function that **does not return JSX** is extracted to a utility file. This includes:

- Data transformations (mapping API → view model, grouping, sorting).
- Calculations (totals, periods, ranges, percentages).
- Parsing and formatting (dates, amounts, IDs, strings).
- Predicates and filters (`isExpired`, `matchesQuery`).
- Payload or query param builders.

**Do not extract** what is intrinsically part of the component: handlers that only orchestrate state/effects (`onClick`, `onSubmit`) and hooks. If a handler contains transformation or calculation logic, that logic is extracted and the handler calls it.

```tsx
// ❌ Logic embedded in the component
function PaymentCard({ payment }: Props) {
  const period =
    payment.startDate && payment.endDate
      ? `${format(payment.startDate, 'dd MMM')} – ${format(payment.endDate, 'dd MMM')}`
      : '—'
  const net = payment.gross - payment.fees - payment.retentions
  return (
    <div>
      {period}: {net}
    </div>
  )
}

// ✅ Logic in utilities, component only composes
import { formatPaymentPeriod } from '../utils/paymentPeriod'
import { calcNetIncome } from '../utils/income'

function PaymentCard({ payment }: Props) {
  const period = formatPaymentPeriod(payment)
  const net = calcNetIncome(payment)
  return (
    <div>
      {period}: {net}
    </div>
  )
}
```

---

## Where each utility lives

### Global → `src/lib`

If the utility serves more than one feature (or is cross-cutting by nature: dates, strings, formatting, country, security), it goes in `src/lib/<name>.ts`.

```
src/lib/isoWeek.ts
src/lib/cropImage.ts
src/lib/country.ts
```

### Feature scope → `src/features/<module>/utils/`

If the utility only makes sense within a feature, create (if it does not exist) the `utils/` folder inside the feature and the file lives there.

```
src/features/items/utils/paymentPeriod.ts
src/features/items/utils/ranking.ts
```

**Promotion rule:** a utility is born in the feature. If it is later needed in a second feature, it is promoted to `src/lib` — never import a feature utility from another feature.

---

## Name convention: descriptive by domain

The file name describes **what it does or what it operates on**, in camelCase, without a `Utils` suffix.

| ✅ Correct         | ❌ Avoid          |
| ------------------ | ----------------- |
| `paymentPeriod.ts` | `paymentUtils.ts` |
| `income.ts`        | `incomeUtils.ts`  |
| `ranking.ts`       | `rankingUtils.ts` |
| `isoWeek.ts`       | `helpers.ts`      |

- One file groups a function or a cohesive set of functions from the same domain. Do not mix different domains in the same file.
- No catch-all files (`utils.ts`, `helpers.ts`, `misc.ts`) inside a feature.

> Existing files with a `Utils` suffix (`commentUtils.ts`, `historyUtils.ts`) remain as minor debt; rename them only if that file is already being touched. All new files follow the descriptive convention.

---

## No barrel (`index.ts`)

No `index.ts` is created in `utils/` folders. Each utility is imported from its concrete file.

```ts
// ✅ Direct import to the file
import { formatPaymentPeriod } from '../utils/paymentPeriod'

// ❌ Barrel re-exporting everything
import { formatPaymentPeriod } from '../utils'
```

This avoids circular imports, keeps tree-shaking clean, and makes it explicit where each function comes from.

---

## Tests

Utility tests live next to the folder, in `utils/__tests__/<name>.test.ts`, replicating the name of the file they test. The extracted pure logic is exactly what is worth testing.

```
src/features/items/utils/paymentPeriod.ts
src/features/items/utils/__tests__/paymentPeriod.test.ts
```

---

## Quick checklist

| Situation                                        | Action                                   |
| ------------------------------------------------ | ---------------------------------------- |
| Function that does not return JSX in a component | Extract to a utility file                |
| Serves 2+ features                               | `src/lib/<name>.ts`                      |
| Only serves one feature                          | `src/features/<module>/utils/<name>.ts`  |
| Feature utility needed in another feature        | Promote to `src/lib`                     |
| File name                                        | Descriptive by domain, no `Utils` suffix |
| `index.ts` in `utils/`                           | Do not create                            |
