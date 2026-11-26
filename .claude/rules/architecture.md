---
paths:
  - 'src/routes/**'
  - 'src/store/**'
  - 'src/lib/api.ts'
---

# Technical architecture

> Template — fill in for the new project. Keep it to decisions a reader cannot derive from the code.

## Routing

- Router, root layouts, which routes are public/protected, where the auth guard lives.
- Always use route constants for navigation, never hardcoded strings.

## State

| Store | Persistence | Content |
| ----- | ----------- | ------- |
| …     | …           | …       |

## API client

- Base URL, timeout, interceptors (auth header, error handling, 401 behavior).

## i18n

- Locale layout, namespace policy, how a key is added (see `lang.md`).
