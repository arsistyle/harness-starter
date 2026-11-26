---
paths:
  - 'src/**/*.tsx'
---

# No text icons — use SVG components

## Principle

**No visual icon can be a text character.** Visual indicators (arrows, checkmarks, crosses, dots, stars, etc.) are always implemented with **Lucide React** SVG components.

Using unicode characters as icons is fragile: they do not scale, do not support `className`, cannot be dimensioned with `h-4 w-4`, are not accessible, and produce visual inconsistencies across operating systems and fonts.

---

## What NOT to do

```tsx
// ❌ Unicode characters as icons
<span>→ destino</span>
<p>↑ {origin.street}</p>
<p>↓ {destination.street}</p>
<span>✓ completado</span>
<span>✗ cancelado</span>
<span>• activo</span>
<span>◆ destacado</span>

// ❌ Emoji as UI icons
<button>🔍 Buscar</button>
<span>⚠️ Error</span>

// ❌ Special direction characters
`${order.distanceKm} km · ${packages} items`  // · is acceptable as a text separator
↑ {origin}  // ← this is NOT acceptable
```

---

## What to do

```tsx
import { ArrowRight, ArrowUp, ArrowDown, Check, X, Circle, ChevronRight } from 'lucide-react'

// ✅ SVG component with explicit size
<ArrowUp className="h-3 w-3 shrink-0" />
<span>{origin.street}</span>

<ArrowDown className="h-3 w-3 shrink-0" />
<span>{destination.street}</span>

// ✅ Icon with semantic color
<Check className="h-4 w-4 text-green-600 dark:text-green-400" />
<X className="h-4 w-4 text-red-600 dark:text-red-400" />

// ✅ Invisible icon as alignment spacer
<ArrowDown className="h-3 w-3 shrink-0 opacity-0" />
```

---

## Common icon reference

> Use the standard Lucide name for each concept: `ArrowUp`/`ArrowDown` (origin/destination), `ArrowRight`/`ChevronRight` (navigate), `Check`/`CheckCircle` (success), `X`/`XCircle` (error), `AlertTriangle` (warning), `Circle` (status dot, fill via CSS), `Pencil` (edit), `Trash2` (delete), `Search`, `Filter`, `MapPin`. Full catalog at lucide.dev.

---

## Exceptions

- **API data**: if the backend returns a string that contains a special character as part of the data (company name with `→`, description with `•`), render it as-is — the source cannot be controlled.
- **Text separators**: using `·` or `/` as a separator between text values is acceptable (`15 km · 3 paquetes`), as long as it does not act as a visual status icon.
- **Rendered markdown** from the API: if external markdown is rendered, the characters in it are not the component's responsibility.
