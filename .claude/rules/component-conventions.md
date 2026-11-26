---
paths:
  - 'src/**/*.tsx'
---

# Component usage conventions

> Template. Add one section per canonical component of the project (badges, edit/create buttons, bulk action bar, select vs combobox, …) — the rule is "one canonical component per interaction", enforced by ESLint where possible. The sections below are generic.

## Disabled buttons — use `Button`, never a raw `<button disabled onClick>`

`Button` (`@/components/ui/button`) and `DropdownMenuItem` drop `onClick` when `disabled`/`loading`, so the handler never runs even if the attribute is removed from the DOM or the child is a Slot (`asChild`). A raw `<button disabled onClick>` has no such guarantee for non-native cases and drifts from the shared styles; ESLint rejects it.

`disabled` does not cover a double click that lands before React re-renders. For save/delete/confirm actions wrap the async handler in `useExclusive` (`@/hooks/useExclusive`): `run(task)` drops a second call while the first is in flight.

```tsx
const { run, isPending } = useExclusive()
const handleDelete = () =>
  void run(async () => {
    await deleteRole.mutateAsync(id)
  })
```

---

## `FormField` / `FormControl` — the label must reach the real control

`FormControl` is a Slot: it hands `id`, `aria-describedby` and `aria-invalid` to its **direct child**, so `FormLabel`'s `for` points at the control. `Input`, `Textarea`, `Checkbox`, `Switch` and `Select` (the root forwards them to its trigger) work as a `render` result out of the box.

- `render` must return the control itself. Decoration (icon, currency prefix, strength meter) goes in `wrapControl` on `FormField`, never around the control inside `render`, or the `id` lands on the wrapper.
- Pickers that are not a single native element (`Combobox`, `MultiSelect`, `RadioGroupField`, `DatePicker`) read the label id with `useFormLabelId()` and use `aria-labelledby` instead.
- Using `FormItem`/`FormLabel` directly (auth pages) still needs `<FormControl>` around the input.
