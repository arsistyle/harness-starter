---
paths:
  - 'src/**/*.tsx'
  - 'src/**/*.css'
---

# Global UI conventions

> Template. Add project-specific layout, typography, shadow, page-header and table conventions here (mirror `DESIGN.md`). Only the generic sections are kept below.

## Hovers — real pointer devices only

The `hover:` variant in Tailwind is redefined in `globals.css` to **only apply when the device supports hover** (`@media (hover: hover)`).

- Never add `[@media(hover:none)]:...` manually — it is redundant and confusing.
- No exceptions: if an element needs a specific style on touch, use `[@media(pointer:coarse)]:...` or component logic.
- If an external UI library is added, verify that its hovers do not bypass this restriction with inline styles or CSS-in-JS.

## Animations — CSS first

Use CSS (`animate-in`, `transition-*`, Tailwind utilities) whenever it achieves the animation. Use Framer Motion only when the animation needs more than CSS gives (e.g. exit animations, layout/size transitions). It is a guideline, not a restriction — see ADR 0022. The only hard exception is `PageTransition` (ADR 0009, above).

## Touch targets

`DESIGN.md` requires interactive controls to be **≥44×44px on mobile and tablet** (below the `md:` breakpoint, 768px — not desktop).

**Exception — form controls switch at `lg:` (1024px), not `md:`.** `Input`, the `Select` trigger, `Combobox`, `MultiSelect` and the filter-builder inputs stay 44px tall through tablet widths (768–1023px), because tablets are touch devices; they drop to the compact desktop height only from `lg:`. `Input` and `SelectTrigger` carry `h-11 lg:h-9` in the shared component, so a form needs no class for it. `Checkbox` and `Switch` keep their look and get a 44px hit area (`after:` overlay) below `lg:`. The buttons and raw clickable elements inside a form (Cancel, Save, "Upload photo", suggestion rows) are overridden per instance with `h-11 lg:h-9` (`min-h-11 lg:min-h-0` for raw elements). Every other control keeps the `md:` rule below.

**Overriding `Input` / `SelectTrigger` height.** The `lg:h-9` in the shared component is not removed by a plain `h-8` override (tailwind-merge only drops same-variant classes), so a denser instance must restate the `lg:` height: `h-11 lg:h-8` in a form, or `h-8 lg:h-8` where touch height is not wanted (table paginator, toolbar filters, popovers). Never write `h-11 md:h-8` on them: the base `lg:h-9` would win from 1024px.

**Pattern: per-instance override, below `md:` only (form controls: `lg:`, see above).** Never change the shared `Button` component's `buttonVariants` sizes to satisfy this — see ADR 0013 (and its addendum for why form buttons use `lg:` instead of `md:`). `size="sm"`/`size="icon"` are used across 85+ files in contexts with very different density needs (dense desktop tables vs. primary mobile actions); a single global minimum doesn't serve both, and `DESIGN.md` never asks for it on desktop anyway.

```tsx
// ✅ Button-based control — bump height below `md:`, keep the original desktop size
<Button variant="outline" size="sm" className="h-11 md:h-8">
  {t('actions.cancel')}
</Button>

// ✅ Icon-only control
<Button variant="ghost" size="icon" className="h-11 w-11 md:h-7 md:w-7">
  <Trash2 className="h-3.5 w-3.5" />
</Button>

// ✅ Non-Button clickable element (e.g. a raw <button> toggle)
<button type="button" className="min-h-[44px] md:min-h-0 flex items-center gap-1">
  {t('detail.integrationData')}
</button>
```

```tsx
// ❌ Do not raise the shared component's default height to fix one page
// src/components/ui/button.tsx
sm: 'h-11 rounded-md px-3 text-xs' // breaks density everywhere else that uses size="sm"
```

If the same underlying control is a third-party default (e.g. MapLibre's `NavigationControl`) rather than something built with `Button`, and it renders in more than one feature, fix it once in `globals.css` instead of duplicating the override per consumer.
