# Custom hook extraction

> Judgment-based rule, no `paths:` — not auto-loaded. Loaded explicitly by the `implementation-auditor` and `plan-auditor` (GATE 2) via `docs/EXIT_CHECKLIST.md`. See the cheat-sheet in `CLAUDE.md` for a quick reference on everything else.

## Principle

State and effect logic that is sufficiently autonomous or reusable **does not live inline in the component** — it is extracted to a `use<Name>.ts` hook. A component should read as a composition of JSX + imported hooks + imported utils, not as a block of 30 `useState`/`useEffect` calls mixed with the render.

---

## When to extract a hook

Extract when **at least one** of these conditions is met:

- The state logic block uses **3 or more** React hook calls (`useState`, `useEffect`, `useRef`, `useCallback`, `useMemo`…) and forms a conceptual unit of its own.
- The same logic is needed in **2 or more** components.
- The block exceeds **~20 lines** and can be described with its own name (`useOrderTableLayout`, `useColumnPinning`, `useItemSearch`).
- It manages an effect with cleanup (`addEventListener` + `removeEventListener`, observers, timers).

**Do not extract** if:

- The logic is a single `useState` with its setter — does not justify a new file.
- It directly depends on JSX props and the resulting hook would be a single-use wrapper with no real abstraction.
- The logic block is < 10 lines and is not reused.

---

## Where each hook lives

| Scope                                | Destination                                |
| ------------------------------------ | ------------------------------------------ |
| Used in 2+ features or cross-cutting | `src/hooks/use<Name>.ts`                   |
| Only makes sense within a feature    | `src/features/<module>/hooks/use<Name>.ts` |

Promotion rule: born in the feature; if needed in another, promoted to `src/hooks/`.

---

## Naming and structure conventions

```
src/features/<module>/hooks/
└── use<Name>.ts    # one hook per file, camelCase with use prefix

src/hooks/
└── use<Name>.ts    # cross-cutting hooks
```

- Name: `use` + PascalCase describing the domain → `useOrderTableLayout`, `useItemSearch`, `useColumnPinning`.
- One file per hook. Do not group unrelated hooks in a single file.
- No `index.ts` barrel; import directly from the file.

---

## Example

```tsx
// ❌ Layout and pinning logic inline in OrderTable.tsx (40+ lines of hooks)
function OrderTable() {
  const theadRef = useRef<HTMLTableSectionElement>(null)
  const tableRef = useRef<HTMLTableElement>(null)
  const [pinnedColumns, setPinnedColumns] = useState<Set<string>>(new Set())

  useLayoutEffect(() => {
    const onScroll = () => {
      if (theadRef.current && tableRef.current) {
        theadRef.current.style.transform = `translateY(${window.scrollY}px)`
      }
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // ... more pinning logic
}

// ✅ Extracted to features/orders/hooks/useOrderTableLayout.ts
import { useOrderTableLayout } from '../hooks/useOrderTableLayout'

function OrderTable() {
  const { theadRef, tableRef, hp, cp, displayCols } = useOrderTableLayout({
    selectable,
    columnVisibility,
    data,
  })
  // component stays clean
}
```

---

## Hook tests

Extracted hooks with non-trivial logic must have tests in `hooks/__tests__/use<Name>.test.ts`.

- For hooks with pure logic (transformations, calculations without effects): test directly.
- For hooks with DOM effects: use `@testing-library/react` with `renderHook`.
- Do not test hooks that are thin wrappers around a single React Query call.
