---
paths:
  - 'src/components/blocks/**'
  - 'src/features/**/components/**'
---

# Compound Components + Custom Hooks

## Principle

When an organism has **3 or more sub-parts that must share state without prop drilling** (a trigger, a panel, a list of items, a footer that all need to know if it's open, which item is selected, etc.), it is **not** built as one component with a growing list of props. It is built as a **compound component**: a set of sub-components that share implicit state through Context, backed by a single custom hook that owns that state.

This rule is the **project-specific anchor** for the generic technique already documented in the `composition-patterns` skill (`architecture-compound-components`, `state-decouple-implementation`, `state-context-interface`, `state-lift-state`). That skill explains the _how_ in general React terms; this rule says _where it lives, how it's named, and how it relates to the other rules_ in this repo. Read the skill for the technique, read this rule for the project convention.

---

## When to use it (threshold)

| Situation                                                                                   | Approach                                                                           |
| ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| 2 or fewer sub-parts, no shared internal state                                              | Plain component with props                                                         |
| 3+ sub-parts that need to read/write shared state (open/closed, selected item, active step) | Compound component + hook                                                          |
| Sub-parts are only ever rendered together, in a fixed shape, with no state to share         | Plain component — do not force compound components where composition adds no value |

Do not reach for this pattern to solve boolean-prop proliferation alone if there's no real shared state — that case is covered by `patterns-explicit-variants` in the `composition-patterns` skill (explicit variant components), not by Context.

---

## Structure

### The hook owns the state

The state and its transitions live in a single hook, following `hooks-extraction.md` naming (`use<Name>`). The hook returns the state plus the actions that mutate it — never JSX.

```ts
// features/items/hooks/useBulkStatusSheet.ts
export function useBulkStatusSheet(initialStatus?: ItemStatus) {
  const [open, setOpen] = useState(false)
  const [selectedStatus, setSelectedStatus] = useState(initialStatus)
  // ...
  return { open, setOpen, selectedStatus, setSelectedStatus /* actions */ }
}
```

### The compound component distributes it via Context

The Context and its Provider are internal to the compound component's file — they are not exported. Only the sub-components are exported, as static properties of a single namespace object.

```tsx
// components/blocks/BulkStatusSheet/BulkStatusSheet.tsx
const BulkStatusSheetContext = createContext<ReturnType<typeof useBulkStatusSheet> | null>(null)

function useBulkStatusSheetContext() {
  const ctx = use(BulkStatusSheetContext) // React 19 — see react19-no-forwardref in composition-patterns
  if (!ctx)
    throw new Error('BulkStatusSheet sub-components must be used within <BulkStatusSheet.Root>')
  return ctx
}

function Root({ children, initialStatus }: RootProps) {
  const state = useBulkStatusSheet(initialStatus)
  return <BulkStatusSheetContext value={state}>{children}</BulkStatusSheetContext>
}

function Trigger({ children }: TriggerProps) {
  const { setOpen } = useBulkStatusSheetContext()
  return <button onClick={() => setOpen(true)}>{children}</button>
}

function Panel({ children }: PanelProps) {
  const { open } = useBulkStatusSheetContext()
  if (!open) return null
  return <div>{children}</div>
}

export const BulkStatusSheet = { Root, Trigger, Panel }
```

Usage composes the namespace, never destructures it into loose imports:

```tsx
<BulkStatusSheet.Root initialStatus="active">
  <BulkStatusSheet.Trigger>Cambiar estado</BulkStatusSheet.Trigger>
  <BulkStatusSheet.Panel>{/* ... */}</BulkStatusSheet.Panel>
</BulkStatusSheet.Root>
```

---

## File organization

Unlike `utils-organization.md` (one file per function, no barrel), a compound component's sub-parts **do live together**, because they are one conceptual unit with one public API. Use a folder named after the compound component, with an `index.tsx` **only** re-exporting the assembled namespace — never re-exporting individual internals.

```
components/blocks/BulkStatusSheet/
├── index.tsx              # export { BulkStatusSheet } — the only public surface
├── BulkStatusSheet.tsx     # Root, Trigger, Panel, Context, namespace object
└── useBulkStatusSheet.ts   # the state hook (or import from features/<m>/hooks/ if feature-specific)
```

This is the **one exception** to the no-barrel rule in `utils-organization.md`: the barrel here re-exports a single namespace object, not a grab-bag of unrelated utilities.

If the hook is feature-specific (not reusable across features), it stays in `features/<m>/hooks/use<Name>.ts` per `hooks-extraction.md` and is imported into the compound component's folder — it does not need to be duplicated inside `blocks/`.

---

## Where it lives per Atomic Design level

Follows `atomic-design.md` exactly — a compound component is still an organism, just one with an internal Context instead of explicit props:

| Type                                                  | Destination                           |
| ----------------------------------------------------- | ------------------------------------- |
| Cross-cutting compound organism (used by 2+ features) | `src/components/blocks/<Name>/`       |
| Domain-specific compound organism                     | `src/features/<m>/components/<Name>/` |

A compound component never qualifies as a Template or a Page — those levels are defined by _what they compose_, not _how they share state_, and that classification doesn't change.

---

## Relationship with other rules

- **`hooks-extraction.md`** — the state hook of a compound component is a normal extracted hook; the same thresholds and destination rules apply. What's new here is only that the hook's consumers are Context-based sub-components instead of props.
- **`atomic-design.md`** — a compound component is still an organism; the 250-line and one-organism-per-file thresholds apply to the whole folder's combined complexity, not just one file.

---

## What NOT to do

```tsx
// ❌ Exporting Root/Trigger/Panel as separate named exports — breaks the namespace contract
export { Root, Trigger, Panel }

// ❌ Exporting the Context itself — consumers should never read it directly
export {
  BulkStatusSheetContext,

  // ❌ Passing the shared state as props instead of Context once there are 3+ sub-parts
}
;<BulkStatusSheet open={open} onOpenChange={setOpen}>
  <BulkStatusSheetPanel open={open} selectedStatus={status} onSelect={setStatus} />
</BulkStatusSheet>

```

## What to do

```tsx
// ✅ Single namespace export, Context and hook stay internal
export const BulkStatusSheet = { Root, Trigger, Panel }

// ✅ State shared via compound components
<BulkStatusSheet.Root>
  <BulkStatusSheet.Trigger>...</BulkStatusSheet.Trigger>
  <BulkStatusSheet.Panel>
    <StatusOptions />
  </BulkStatusSheet.Panel>
</BulkStatusSheet.Root>
```

---

## Testing

Test the hook and the assembled component separately, per `testing-conventions.md`:

- **Hook**: `hooks/__tests__/use<Name>.test.ts` with `renderHook` — state transitions, no DOM.
- **Compound component**: `components/blocks/<Name>/__tests__/<Name>.test.tsx` — render `<Root>` with real children, assert on behavior (clicking `Trigger` opens `Panel`), not on internal Context shape. Never test the Context object directly.
