---
paths:
  - 'src/features/**'
  - 'src/lib/api.ts'
  - 'src/components/blocks/**'
---

# Defensive API data — never crash on a missing field

## Golden rule

**The app must never crash because a field is missing from an endpoint response.** API shapes are partial and untrusted: any nested object or optional field may be `undefined` at runtime, even inside a branch where the parent looks truthy.

---

## Mandatory checklist when consuming API data

1. **Strings** — never call `.split()`, `.trim()`, `.charAt()`, `.slice()`, `.toLowerCase()`, `.length` on a value that may be `undefined`. Use `(value ?? '')` first, or `value?.method()`.
2. **Dates** — never pass an optional field straight into `new Date()`, `parseISO()`, `format()`, `formatDistanceToNow()`. Guard that it exists first, or wrap in try/catch.
3. **Nested objects** — `member.address.street` → `member.address?.street ?? ''`. Applies to `address`, `banking`, `vehicle`, `billing`, `recipient`, `role`, `actor`, `servicePreferences`, etc.
4. **`truncate(value, n)`** — calls `.length` internally; always pass `value ?? ''`.
5. **`.sort()` with dates** — `new Date(x).getTime()` is `NaN` when `x` is missing/invalid, silently corrupting order. Use `(new Date(x).getTime() || 0)`.
6. **`String(value)`** — produces the literal `"undefined"`. Use `value != null ? String(value) : ''`.
7. **Form mappers** (`memberToFormValues`, etc.) — every field of an optional object (`address`, `banking`, …) needs `?. ?? ''`, even when the parent object is already in a truthy branch (it may exist with partial fields).

---

## Pattern for arrays of items with a date (activity, timeline, …)

```tsx
const items = [
  member.updatedAt ? { label: '...', date: member.updatedAt } : null,
  member.createdAt ? { label: '...', date: member.createdAt } : null,
].filter(Boolean) as { label: string; date: string }[]
```

---

## Why a guard, not a fix later

A missing-field crash is a white screen for the user. The cost of `?? ''` is one operator; the cost of skipping it is a production incident. Default to the guarded form everywhere data crosses the API boundary — it is cheaper than auditing which fields the backend "always" returns.
