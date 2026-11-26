---
paths:
  - 'src/**/*.ts'
  - 'src/**/*.tsx'
  - 'src/locales/**'
  - '.claude/**/*.md'
  - 'docs/**/*.md'
---

# lang — where each language lives

## Principle

Two rules, one axis: **user-visible text lives only in `src/locales/**` JSON values**, and **everything else a developer or an AI agent reads is English** — identifiers, comments, test names/descriptions, and any `.md` file under `.claude/` or `docs/` (anything a model is expected to read). Applies going forward, to files created or modified from here on — existing Spanish content elsewhere is not retroactively rewritten by this rule.

For _how much_/_when_ to comment (independent of language), see `.claude/rules/comments.md`.

---

## User-visible text

No user-visible text can be hardcoded in a component. All UI text comes exclusively from `useTranslation()`. No exceptions for Spanish.

```tsx
// ✅ Import the correct namespace
const { t } = useTranslation('orders')
const { t: tc } = useTranslation('common')

// ✅ Use the t() function for all visible text
<Button>{tc('confirm')}</Button>
<p>{t('table.loadError')}</p>
<span>{t('bulkEdit.assignOwner.title', { count: selectedCount })}</span>
```

```tsx
// ❌ Hardcoded string in Spanish
<Button>Confirmar</Button>
<p>No se pudo cargar la información</p>

// ❌ defaultValue with Spanish text — defaultValue is an anti-pattern
t('confirm', { defaultValue: 'Confirmar' })
t('cancel', { ns: 'common', defaultValue: 'Cancelar' })

// ❌ Template literal with hardcoded text
`${count} pedidos seleccionados`

// ❌ Concatenation with hardcoded text
'Mostrando ' + total + ' resultados'
```

### Locale maintenance rules

1. **Always update every locale simultaneously**: `src/locales/<locale>/<ns>.json`. Never add a key to only one locale.
2. **Namespace per module**: `common` (cross-cutting text) plus one per domain module. Do not mix namespaces.
3. **Nested PascalCase key structure**: follow the existing hierarchy of the JSON file — do not use flat keys if the namespace already has nesting.

```json
// ✅ Correct — nested key in the orders namespace
{
  "table": {
    "loadError": "No se pudo cargar la información",
    "loadErrorHint": "Revisa tu conexión e intenta de nuevo"
  }
}

// ❌ Incorrect — flat key that breaks the hierarchy
{
  "tableLoadError": "No se pudo cargar la información"
}
```

**Only the JSON _values_ under `src/locales/**` are Spanish.** Keys stay English (as everywhere else); a locale file is not exempt from the rest of this rule just because it lives under `src/locales/`.

### When to add new keys

Every time a new component with visible text is written:

1. Identify the correct namespace for that key.
2. Add the key in `src/locales/<locale>/<ns>.json` for every locale, with an equivalent translation.
4. Use `t('the.new.key')` in the component.

Merging code with a Spanish `defaultValue` as a "temporary solution" is not allowed.

---

## Everything else: English

Identifiers, code comments, and test names/descriptions (`describe`/`it`) are English — no exceptions for comments. This also applies to `.claude/**/*.md` and `docs/**/*.md`: any file a model is expected to read is written in English, the same as source code.

```ts
// ✅ English identifier and comment
// Retries the request once before surfacing the error to the caller.
function retryOnce(request: () => Promise<Response>) {}

// ❌ Spanish identifier or comment
// Reintenta la petición una vez antes de mostrar el error.
function reintentarUnaVez(peticion: () => Promise<Response>) {}
```

```ts
// ✅ English test name
describe('retryOnce', () => {
  it('retries exactly once before rejecting', () => {})
})

// ❌ Spanish test name
describe('retryOnce', () => {
  it('reintenta una sola vez antes de rechazar', () => {})
})
```

### Allowed exceptions

Spanish is still allowed in:

- Messages in `console.log` / `console.error` aimed at developers (never at users).
- Mock values in development files (`MOCK_ITEMS`, etc.) — realistic sample data, not code prose.
- Test-file content used specifically for testing (fixtures/sample data exercising locale-specific behavior) — not the test names/descriptions themselves, which stay English.
- Commit messages, GitHub issues, Shortcut tickets, and PRs — team-communication artifacts, not code.

Everything else — identifiers, comments, test names/descriptions, `.claude/**/*.md`, `docs/**/*.md` — is English, with no further exceptions.
