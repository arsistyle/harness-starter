---
paths:
  - '**/*.test.ts'
  - '**/*.test.tsx'
  - '**/__tests__/**'
  - 'vitest.config.*'
---

# Testing conventions

Project-specific Vitest + React Testing Library setup. Follow these before writing component tests — the environment differs from a default RTL project.

## No `@testing-library/jest-dom`

`@testing-library/jest-dom` is **not installed**. The matchers `toBeInTheDocument()`, `toHaveTextContent()`, etc. throw `Invalid Chai property`. Assert with plain Vitest/Chai instead:

```tsx
// ❌ jest-dom matcher — not available
expect(screen.getByText('Activo')).toBeInTheDocument()

// ✅ queryBy + null check
expect(screen.queryByText('Activo')).not.toBeNull()
expect(screen.queryByRole('button', { name: /editar/i })).not.toBeNull()
```

## No automatic cleanup

There is **no `setupFiles`** in `vitest.config.ts`, so RTL does not auto-clean the DOM between tests. Clean up explicitly:

```tsx
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach } from 'vitest'

afterEach(() => cleanup())
```

## What is worth testing

- **Pure utilities** (`src/**/utils/*.ts`) — the highest-value target. Test directly; co-locate in `utils/__tests__/<name>.test.ts`.
- **Extracted hooks** with non-trivial logic — `renderHook` from `@testing-library/react`; co-locate in `hooks/__tests__/use<Name>.test.ts`.
- **Do not test** thin wrappers around a single React Query call or trivial single-`useState` hooks.

## Running

```bash
pnpm run test        # vitest run (one-shot)
```
