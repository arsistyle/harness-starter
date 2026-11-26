---
paths:
  - 'src/**/*.tsx'
  - 'src/**/*.css'
---

# Colors and contrast in dark mode

## Principle

In dark mode colors must be **pale and muted**, not vibrant. A saturated color on a dark background generates too much visual contrast and causes eye strain. The correct pattern is to use light tones from the scale (300–400) on semi-transparent backgrounds from the opposite end (900/30).

---

## 1. Brand colors (primary / secondary / tertiary)

### Always prefer CSS variables

Brand variables already adapt their tone automatically in dark mode:

| CSS variable      | Light          | Dark           |
| ----------------- | -------------- | -------------- |
| `--color-primary` | `primary-700`  | `primary-400`  |
| `text-primary`    | ✅ auto-adapts | ✅ auto-adapts |
| `bg-primary`      | ✅ auto-adapts | ✅ auto-adapts |
| `border-primary`  | ✅ auto-adapts | ✅ auto-adapts |

**Rule:** use `text-primary`, `bg-primary`, `border-primary` instead of `text-primary-700`, `bg-primary-700`, etc. CSS variables already have dark mode resolved.

> `secondary` and `tertiary` **do not have a global CSS variable** that adapts automatically. When hardcoded scale values from those scales are used, always add an explicit `dark:`.

### When using hardcoded brand scale values

Apply the same shift rule:

| Use                       | Light   | Dark            |
| ------------------------- | ------- | --------------- |
| Primary brand text        | `*-700` | `dark:*-400`    |
| Secondary text / icon     | `*-600` | `dark:*-400`    |
| Subtle tinted background  | `*-100` | `dark:*-900/30` |
| Text on tinted background | `*-800` | `dark:*-400`    |

Examples:

```
text-primary-700 dark:text-primary-400
bg-primary-100 dark:bg-primary-900/30
text-secondary-600 dark:text-secondary-400
bg-tertiary-100 dark:bg-tertiary-900/30 text-tertiary-800 dark:text-tertiary-400
```

---

## 2. Semantic status colors (success / warning / destructive / info)

### Badges and status chips

Standard pattern without exception:

```
bg-{color}-100 text-{color}-800 dark:bg-{color}-900/30 dark:text-{color}-400
```

| Status      | Full classes                                                               |
| ----------- | -------------------------------------------------------------------------- |
| success     | `bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400`     |
| warning     | `bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400` |
| destructive | `bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400`             |
| info        | `bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400`         |
| neutral     | `bg-gray-100 text-gray-600 dark:bg-gray-700/60 dark:text-gray-300`         |

**Never** use `bg-destructive text-white` for badges — it has no appropriate dark variant.

### Semantic text color (values, metrics, indicators)

```
text-{color}-600 dark:text-{color}-400
```

| Semantics | Full classes                         |
| --------- | ------------------------------------ |
| positive  | `text-green-600 dark:text-green-400` |
| alert     | `text-amber-600 dark:text-amber-400` |
| negative  | `text-red-600 dark:text-red-400`     |

---

## 3. General scale table

| Use                    | Light   | Dark    |
| ---------------------- | ------- | ------- |
| Primary colored text   | 600–700 | 400     |
| Secondary colored text | 500     | 300–400 |
| Badge/chip background  | 100     | 900/30  |
| Text on badge/chip     | 800     | 400     |
| Colored icon           | 600     | 400     |

---

## 4. What NOT to do

- `dark:text-*-500` — 500 in dark mode is still too saturated; use 400
- `bg-destructive text-white` — no dark variant, excessive contrast
- `text-primary-700` without `dark:` — 700 on dark background is aggressive
- `text-secondary-600` without `dark:` — secondary has no global CSS variable that adapts
- Omitting the `dark:` modifier on any hardcoded scale color class

---

## 5. Variable reference in `globals.css`

```css
/* Primary auto-adapts */
.dark {
  --color-primary: var(--color-primary-400);
}

/* Secondary and tertiary have NO override → always explicit dark: */
```
