# Constants and TypeScript types organization

> Judgment-based rule, no `paths:` — not auto-loaded. Loaded explicitly by the `implementation-auditor` and `plan-auditor` (GATE 2) via `docs/EXIT_CHECKLIST.md`. See the cheat-sheet in `CLAUDE.md` for a quick reference on everything else.

## Principle

Constants (non-JSX values declared outside a component) and TypeScript types that do not belong to a single component **are never left inline in route or component files**. They are extracted to `constants.ts` or `types.ts` as appropriate.

Unlike utilities (where each function goes in its own file), constants and types are consolidated in **a single file per module**: not one file per constant.

---

## Where each constant / type lives

| Scope                                          | Destination                                       |
| ---------------------------------------------- | ------------------------------------------------- |
| Used in 2+ features or cross-cutting by nature | `src/lib/constants.ts` / `src/types/index.ts`     |
| Only makes sense within a feature              | `src/features/<module>/constants.ts` / `types.ts` |

The promotion rule is the same as in `utils-organization`: born in the feature; if needed in a second feature, promoted to `src/lib/` or `src/types/`.

---

## What to extract

### Constants (`constants.ts`)

- Option arrays (`ORDER_STATUS`, `SERVICE_TYPE_OPTIONS`, `MOCK_ITEMS`).
- Configuration maps (`OPTIONAL_COLS`, `COUNTRY_CONFIG`).
- Scalar values with semantic names (`CHECKBOX_WIDTH`, `ID_WIDTH`, `DEFAULT_PAGE_SIZE`).
- Any `UPPER_SNAKE_CASE` value declared outside a hook or component.

### Types (`types.ts`)

- Domain interfaces and types (`Order`, `Item`, `FilterRule`).
- Component props that are reused across files.
- Enumeration or domain union types.

**Do not extract** types that are purely local to a component and not used in any other file (inline props `{ open: boolean }` of an internal handler, for example).

---

## Expected structure per feature

```
src/features/<module>/
├── types.ts        # feature domain types
├── constants.ts    # feature constants
├── api.ts
└── components/
    └── ...
```

For global utilities:

```
src/
├── types/
│   └── index.ts    # types shared across features
└── lib/
    └── constants.ts  # cross-cutting constants (if applicable)
```

---

## What NOT to do

```ts
// ❌ Domain constant defined inline in a component
function OrderTable() {
  const CHECKBOX_WIDTH = 40
  const OPTIONAL_COLS = [{ id: 'status', width: 140 }, ...]
  // ...
}

// ❌ Domain type defined in a route file
// src/routes/_app.orders.index.tsx
interface Order {
  id: number
  statusId: number
  // ...
}

// ❌ One file per constant
// src/features/orders/constants/checkboxWidth.ts  → NO
// src/features/orders/constants/optionalCols.ts   → NO
```

## What to do

```ts
// ✅ Constant in features/orders/constants.ts
export const CHECKBOX_WIDTH = 40
export const ID_WIDTH = 120
export const OPTIONAL_COLS: OptionalCol[] = [
  { id: 'status', width: 140, labelKey: 'columns.status' },
  // ...
]

// ✅ Type in features/orders/types.ts
export interface Order {
  id: number
  statusId: number
  // ...
}

// ✅ Direct import, no barrel
import { CHECKBOX_WIDTH, OPTIONAL_COLS } from '@/features/orders/constants'
import type { Order } from '@/features/orders/types'
```

---

## Relationship with `utils-organization`

| What it is                     | Where it goes                |
| ------------------------------ | ---------------------------- |
| Pure function                  | `utils/<name>.ts` (own file) |
| Constant / configuration value | `constants.ts` of the module |
| Type / TS interface            | `types.ts` of the module     |

Functions follow the one-file-per-domain rule. Constants and types are consolidated in a single file per module.
