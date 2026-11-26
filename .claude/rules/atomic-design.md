# Atomic Design: decomposing components, pages, and routes

> Judgment-based rule, no `paths:` — not auto-loaded. Loaded explicitly by the `implementation-auditor` and `plan-auditor` (GATE 2) via `docs/EXIT_CHECKLIST.md`. See the cheat-sheet in `CLAUDE.md` for a quick reference on everything else.

## Principle

Components and routes must not grow without limit. This rule is the **complement of `utils-organization`**: that one moves non-JSX logic out to utilities; this one organizes the **JSX** into Atomic Design levels.

A UI file should read as a **composition of lower-level components + hooks + imported utilities**, never as a wall of JSX where table, filters, sheets, dropdowns, and state are mixed in one place.

> No folders are renamed. Atomic Design is mapped onto the **existing** project structure and works as a decision criterion + decomposition thresholds.

---

## The 5 levels mapped to the current structure

| Level         | What it is                                                                                  | Where it lives in this repo                                                                   |
| ------------- | ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| **Atoms**     | Primitives without domain logic: `button`, `input`, `badge`, `select`, `avatar`, `checkbox` | `src/components/ui/` (shadcn)                                                                 |
| **Molecules** | 2–3 atoms with a simple reusable purpose, **without business state**                        | `src/components/form/` and `src/components/blocks/` (cross-cutting)                           |
| **Organisms** | Composed block with its own structure and/or state                                          | `src/components/blocks/` if cross-cutting · `src/features/<m>/components/` if domain-specific |
| **Templates** | Page layout **without data**: where header, filters, table, pagination go                   | `src/components/blocks/*PageLayout.tsx` and `src/components/layout/`                          |
| **Pages**     | Template + **real data** (hooks, queries, route state)                                      | `src/features/<m>/components/<Domain><View>Page.tsx`, mounted by the route                    |

Examples of each level already present in the repo:

- **Atoms:** `ui/button.tsx`, `ui/badge.tsx`, `ui/star-rating.tsx`.
- **Molecules:** `form/FormField.tsx`, `form/RadioGroupField.tsx`, `blocks/StatsCard.tsx`, `blocks/filter-builder/FilterRuleRow.tsx`.
- **Cross-cutting organisms:** `blocks/DataTable.tsx`, `blocks/FilterBuilder.tsx`, `blocks/BulkActionBar.tsx`.
- **Domain organisms:** `features/items/components/ItemForm.tsx`, `features/orders/components/OrderInfoPanel.tsx`, `sections/`.
- **Templates:** `blocks/ListPageLayout.tsx`, `blocks/FormPageLayout.tsx`, `blocks/DetailPageLayout.tsx`.
- **Pages:** the component the route mounts that connects `useItems()`, state, etc.

**Location key:** atoms, molecules and templates are **global** (cross-cutting). Organisms are cross-cutting (`blocks/`) **or** domain-specific (`features/<m>/components/`). Pages are **always** domain-specific.

---

## Golden rule of composition

A **level N** component only composes components of **level < N** (imported) + hooks + utils. It **never defines inline** a component that:

- has its own reusable identity, or
- exceeds the thresholds below.

---

## Line thresholds (mandatory triggers)

| Situation                                                                 | Action                                                       |
| ------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `.tsx` file **> 150 lines**                                               | Review for splitting                                         |
| `.tsx` file **> 250 lines**                                               | Split **mandatory**, unless justified in writing in the file |
| **More than one organism** defined in the same file                       | Each organism to its own file                                |
| Subcomponent (function returning JSX) **> 40 lines** or used **2+ times** | Extract to its own file, at the appropriate level            |
| Page with **> 1 inline organism** or **> ~10 state hooks**                | Organisms move to `features/<m>/components/`                 |

> **Order of operations:** first extract non-JSX logic (rule `utils-organization`), **then** decompose the JSX (this rule). Often the file shrinks enough just from extracting utilities — measure before splitting JSX.

---

## Rules for routes / pages (`src/routes/`)

The route is **orchestration, not UI**. A file in `src/routes/` is limited to:

- `createFileRoute` + search params validation (`zod`) + `loader` / `beforeLoad`.
- Mounting **one** page (`component: ItemIndexPage`) imported from `features/<m>/components/`.
- **Nothing** in terms of `ColumnDef`, sheets, dropdowns, or inline domain JSX.

Goal: routes read in **< ~80 lines**. Heavy JSX lives in the feature.

```tsx
// ✅ _app.items.index.tsx — orchestration only
export const Route = createFileRoute('/_app/items/')({
  validateSearch: itemSearchSchema,
  component: ItemIndexPage, // imported from features/items/components
})
```

---

## Real example ❌ → ✅

### ❌ Before: `src/routes/_app.items.index.tsx` (1404 lines)

Mixes in a single route file:

- 4 pure utilities (`parseLocalDate`, `upsertFilterRule`, `removeFilterRuleByField`, `extractDateRangeFromRules`).
- 5 `Bulk*Sheet` organisms (`BulkStatusSheet`, `BulkOwnerSheet`, `BulkTagSheet`, `BulkGroupSheet`, `BulkCategorySheet`).
- The `ItemIndexPage` with `ColumnDef` defined inline and ~27 state hooks.

### ✅ Goal

```
src/routes/_app.items.index.tsx          # ~60 lines: Route + searchSchema + <ItemIndexPage/>
src/features/items/components/
├── ItemIndexPage.tsx                          # page: hooks + composes organisms
├── ItemBulkEditModals.tsx                     # domain organism
├── itemColumns.tsx                            # ColumnDef factory (not page JSX)
└── bulk/
    ├── BulkStatusSheet.tsx                     # organism
    ├── BulkOwnerSheet.tsx
    ├── BulkTagSheet.tsx
    ├── BulkGroupSheet.tsx
    └── BulkCategorySheet.tsx
src/features/items/utils/filterRules.ts         # parseLocalDate, upsert… (rule utils-organization)
```

### ✅ Good existing example in the repo

`ItemForm.tsx` **does not** put fields inline: it composes lazy-loaded sections (`ProfileSection`, `AddressSection`, `BillingSection`, …) that live in `sections/`. It is exactly an organism (the form) composing smaller organisms (the sections). **Replicate that pattern.**

---

## Naming

- **Pages:** `<Domain><View>Page.tsx` → `ItemIndexPage`, `ItemDetailPage`, `UserNewPage`.
- **Domain organisms:** descriptive PascalCase → `BulkStatusSheet`, `OrderInfoPanel`.
- **Configuration factories** that return config instead of page JSX (column defs): `<domain>Columns.tsx` → `itemColumns.tsx`.
- **Subfolders within the feature:** group by **domain cohesion** (`bulk/`, `sections/`), **not** by atomic level. Do not create literal `atoms/`, `molecules/`, `organisms/` folders — the agreement is to map onto the existing structure.

---

## Decision table: which level does it belong to?

| Question                                                        | Level → destination                                 |
| --------------------------------------------------------------- | --------------------------------------------------- |
| Is it a shadcn primitive with no domain?                        | Atom → already in `ui/`, do not touch               |
| Combines 2–3 atoms, no business state, reusable in any feature? | Molecule → `components/form` or `components/blocks` |
| Has its own state/structure and is cross-cutting?               | Cross-cutting organism → `components/blocks`        |
| Has its own state/structure but belongs to a domain?            | Domain organism → `features/<m>/components`         |
| Defines the page layout without data?                           | Template → `components/blocks/*PageLayout`          |
| Connects data (hooks/queries) with the template?                | Page → `features/<m>/components/<X>Page`            |
| Is it in `src/routes/`?                                         | Orchestration only; mounts the Page                 |

---

## Quick checklist

- [ ] No `.tsx` exceeds 250 lines without written justification in the file.
- [ ] Routes in `src/routes/` only orchestrate (Route + mount the page).
- [ ] No file defines more than one organism.
- [ ] Subcomponents > 40 lines or reused 2+ times are extracted to their own file.
- [ ] Each component composes lower levels; it does not recreate inline something that deserves its own file.
- [ ] Atoms / molecules / templates in global folders; domain organisms and pages in the feature.
- [ ] Non-JSX logic was extracted first (`utils-organization`), then the JSX was decomposed.

---

## Refactoring existing files

To clean up files that were already born large, apply this rule one file at a time: first extract non-JSX logic, then decompose the JSX.

See also: `utils-organization.md` (non-JSX logic) and `architecture.md` (routing).
