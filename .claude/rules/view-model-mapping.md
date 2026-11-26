---
paths:
  - 'src/**/mappers/**'
  - 'src/features/**/api.ts'
  - 'src/features/**/types.ts'
  - 'src/features/**/components/*Page.tsx'
---

# API → View Model Mapping (Adapter Pattern)

## Principle

**Raw API response shapes never reach an Organism, Template, or Page's JSX directly.** Every entity fetched from the API is passed through a mapper function that produces a typed, safe `ViewModel` before it is handed down to any component that renders it.

This formalizes something already implied but not enforced by two existing rules: `utils-organization.md` lists "mapping API → view model" as one example of a pure transformation to extract, and `defensive-api-data.md` requires guards (`?? ''`, `?.`) on every optional field. Without a dedicated convention, those guards get scattered across every component that happens to touch the entity. This rule centralizes them in one place per entity, written once, tested once.

---

## Where mappers live

| Scope                               | Destination                                       |
| ----------------------------------- | ------------------------------------------------- |
| Entity used only within one feature | `src/features/<m>/mappers/<entity>ToViewModel.ts` |
| Entity consumed by 2+ features      | `src/lib/mappers/<entity>ToViewModel.ts`          |

Same promotion rule as `utils-organization.md`: a mapper is born in the feature; if a second feature needs the same entity's view model, it is promoted to `src/lib/mappers/`.

Naming: `<entity>ToViewModel.ts`, camelCase, always ending in `ToViewModel` — this is the one deliberate exception to the "no suffix" naming guidance in `utils-organization.md`, because the suffix here signals a specific architectural boundary (API shape in, safe UI shape out), not a generic catch-all.

```
src/features/items/mappers/
├── itemToViewModel.ts
└── __tests__/
    └── itemToViewModel.test.ts
```

---

## What a mapper does

```ts
// features/items/mappers/itemToViewModel.ts
import type { ItemApiResponse } from '../api'
import type { ItemViewModel } from '../types'

export function itemToViewModel(raw: ItemApiResponse): ItemViewModel {
  return {
    id: raw.id,
    fullName: raw.fullName ?? '',
    address: {
      street: raw.address?.street ?? '',
      commune: raw.address?.commune ?? '',
    },
    createdAt: raw.createdAt ?? null,
    rankingScore: raw.rankingScore ?? 0,
  }
}
```

The `ViewModel` type is declared in the module's `types.ts` per `constants-types-organization.md` — it is a domain type like any other, not something new to organize.

A mapper is a pure function: input is the raw API shape, output is the `ViewModel`, no side effects, no fetching. It is called at the point where data crosses from a query/hook into the component tree — typically inside the Page (per `atomic-design.md`, Pages are "Template + real data") or immediately after the React Query `select` option.

```tsx
// features/items/components/ItemDetailPage.tsx
const { data } = useItem(id, { select: itemToViewModel })
// ItemDetailPage and everything it composes only ever sees ItemViewModel
```

---

## Relationship with other rules

- **`defensive-api-data.md`** — the checklist in that rule (strings, dates, nested objects, `.sort()`, `String(value)`) is exactly what belongs inside a mapper's body. Applying those guards is now the mapper's job, not every component's job downstream.
- **`utils-organization.md`** — a mapper is a specialization of "data transformation" utilities. It gets its own subfolder (`mappers/`) instead of living loose in `utils/` because it marks a specific architectural boundary (API in, UI-safe shape out), not a general-purpose helper.
- **`constants-types-organization.md`** — the `ViewModel` type is declared in `types.ts`, next to the raw API response type.
- **`atomic-design.md`** — Pages are the layer allowed to call mappers (they already own the data-fetching responsibility). Organisms and Templates receive only `ViewModel`s as props — never `ApiResponse` types.

---

## What NOT to do

```tsx
// ❌ Passing the raw API response straight into an organism
function ItemDetailPage() {
  const { data } = useItem(id)
  return <ItemCard member={data} /> // data is ItemApiResponse, unguarded
}

// ❌ Repeating the same optional-field guards in every component that touches the entity
function ItemCard({ member }: { member: ItemApiResponse }) {
  const street = member.address?.street ?? '' // repeated in 5 other components
}

// ❌ A mapper that fetches data or has side effects
export async function itemToViewModel(id: number) {
  const raw = await api.get(`/items/${id}`) // not a mapper — this is API + transform mixed
  return { ...raw }
}
```

## What to do

```tsx
// ✅ Page maps once, everything downstream is safe
function ItemDetailPage() {
  const { data } = useItem(id, { select: itemToViewModel })
  return <ItemCard member={data} /> // data is ItemViewModel, already guarded
}

// ✅ Organism types its props against the ViewModel, never the API response
interface ItemCardProps {
  member: ItemViewModel
}
```

---

## Testing

Mappers are pure functions extracted specifically because they concentrate the app's defensive-data logic — they are high-value test targets per `testing-conventions.md`.

`mappers/__tests__/<entity>ToViewModel.test.ts` must cover, per field group:

- Full response — all fields present.
- Missing optional nested object (`address: undefined`) — asserts fallback to `''`/`null` instead of throwing.
- Missing scalar optional field.

This test file is, in practice, the regression suite for `defensive-api-data.md` on that entity — new optional fields discovered in production get a test case added here, not a guard added ad hoc somewhere else.
