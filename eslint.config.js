// For more info, see https://github.com/storybookjs/eslint-plugin-storybook#configuration-flat-config-format
import storybook from 'eslint-plugin-storybook'

//  @ts-check

import { tanstackConfig } from '@tanstack/eslint-config'
import tsPlugin from '@typescript-eslint/eslint-plugin'
import i18next from 'eslint-plugin-i18next'

// Mechanical project rules migrated from .claude/rules/*.md.
// Each selector's rationale/exceptions are documented in the referenced rule file;
// keep the two in sync when either changes.
// Mirrors ICON_CHARS in .claude/hooks/rules-audit.mjs (GATE 2's Stop hook) so both
// enforcement layers agree on what counts as a text icon — keep them in sync.
// `•` is deliberately excluded from both: it's a legitimate masking placeholder in this
// codebase (e.g. `••••1234` for a masked bank account/CLABE —
// src/features/items/utils/maskedDisplay.ts), not a status-dot icon, and neither rule
// can tell the two uses apart.
const ICON_CHARS = '→←↑↓⇒⇐➜➔✓✔✗✘✅❌⚠★☆●○◆◇■□▲▼'
// Where a Tailwind class string can appear: a JSX className attribute, or an argument to
// cn()/clsx()/cva() (used for variant-based classes, e.g. shadcn's button.tsx). Scoping the
// shadow/dark-mode selectors to these contexts avoids flagging unrelated string literals
// that merely happen to contain the same substring (a feature-flag name, a test fixture).
const CLASSNAME_CONTEXT =
  ":matches(JSXAttribute[name.name='className'], CallExpression[callee.name=/^(cn|clsx|cva)$/])"

export default [
  { ignores: ['storybook-static/**'] },
  ...tanstackConfig,
  {
    plugins: {
      '@typescript-eslint': tsPlugin,
    },
    rules: {
      'import/no-cycle': 'off',
      'import/order': 'off',
      'sort-imports': 'off',
      '@typescript-eslint/array-type': 'off',
      '@typescript-eslint/require-await': 'off',
      'pnpm/json-enforce-catalog': 'off',
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/no-explicit-any': 'warn',
    },
  },
  {
    // All AST-selector rules below share one `no-restricted-syntax` array: ESLint flat
    // config does not merge array-valued rule options across config objects — the last
    // matching block for a given file wins outright. Splitting these into several blocks
    // with different `ignores` would silently drop selectors for any file matched by more
    // than one block. Keep every selector here, and use `ignores` only for exceptions that
    // are safe to exempt from ALL of them at once (see comments below).
    files: ['src/**/*.{ts,tsx}'],
    ignores: [
      'src/routes/api/_mocks/**',
      '**/__tests__/**',
      '**/*.test.ts',
      '**/*.test.tsx',
      // shadcn primitives ship their own elevation/markup defaults; the app-level rules
      // below (shadows, text icons, i18n `defaultValue`)
      // target feature/app UI, not the underlying component library.
      'src/components/ui/**',
    ],
    rules: {
      'no-restricted-syntax': [
        'error',
        // no-text-icons.md — unicode characters as icons.
        {
          selector: `Literal[value=/[${ICON_CHARS}]/]`,
          message:
            'Do not use a unicode character as an icon. Use a lucide-react SVG component — see .claude/rules/no-text-icons.md.',
        },
        {
          selector: `JSXText[value=/[${ICON_CHARS}]/]`,
          message:
            'Do not use a unicode character as an icon. Use a lucide-react SVG component — see .claude/rules/no-text-icons.md.',
        },
        {
          selector: `TemplateElement[value.raw=/[${ICON_CHARS}]/]`,
          message:
            'Do not use a unicode character as an icon. Use a lucide-react SVG component — see .claude/rules/no-text-icons.md.',
        },
        // ui-conventions.md — zero shadows in app/feature UI. Matches bare `shadow` too
        // (Tailwind's default box-shadow utility), not just `shadow-*` variants.
        {
          selector: `${CLASSNAME_CONTEXT} Literal[value=/\\bshadow\\b(?!-none)/]`,
          message: 'No shadows anywhere in app UI — see .claude/rules/ui-conventions.md.',
        },
        {
          selector: `${CLASSNAME_CONTEXT} TemplateElement[value.raw=/\\bshadow\\b(?!-none)/]`,
          message: 'No shadows anywhere in app UI — see .claude/rules/ui-conventions.md.',
        },
        // CLAUDE.md — native date input (adapt to your DatePicker).
        {
          selector:
            "JSXOpeningElement[name.name='input'] > JSXAttribute[name.name='type'] > Literal[value='date']",
          message:
            'Never use a native <input type="date">. Use the project's DatePicker component.',
        },
        // dark-mode-colors.md — saturated 500-scale color in a dark: variant. Allows an
        // intermediate stacked variant (dark:hover:text-green-500, dark:focus:bg-...).
        {
          selector: `${CLASSNAME_CONTEXT} Literal[value=/dark:(?:[\\w-]+:)*(text|bg|border)-\\w+-500\\b/]`,
          message:
            'dark:*-500 is too saturated for dark mode. Use the 300–400 range — see .claude/rules/dark-mode-colors.md.',
        },
        // component-conventions.md — raw <button disabled onClick>; Button owns the disabled/loading guard.
        {
          selector:
            "JSXOpeningElement[name.name='button']:has(JSXAttribute[name.name='disabled']):has(JSXAttribute[name.name='onClick'])",
          message:
            'Use <Button> from @/components/ui/button instead of a raw <button disabled onClick> — see .claude/rules/component-conventions.md.',
        },
        // lang.md — hardcoded Spanish fallback instead of adding the key to both locales.
        {
          selector: "CallExpression[callee.name=/^tc?$/] Property[key.name='defaultValue']",
          message:
            'Never pass defaultValue to t()/tc(). Add the key to both every locale file — see .claude/rules/lang.md.',
        },
      ],
    },
  },
  {
    // atomic-design.md line thresholds. `warn` until develop is measured clean — see
    // .claude/rules/atomic-design.md. Tighten to 'error' once
    // `pnpm run lint` shows zero pre-existing hits.
    files: ['src/**/*.tsx'],
    ignores: ['src/routes/**/*.tsx', '**/*.test.tsx', 'src/components/ui/**'],
    rules: {
      'max-lines': ['warn', { max: 250, skipBlankLines: true, skipComments: true }],
    },
  },
  {
    files: ['src/routes/**/*.tsx'],
    rules: {
      'max-lines': ['warn', { max: 80, skipBlankLines: true, skipComments: true }],
    },
  },
  {
    // lang.md — no hardcoded user-visible text. `warn` (not `error`) until develop is
    // measured clean. Mocks/stories/tests intentionally hardcode
    // sample data, not user-visible copy, so they're excluded.
    files: ['src/**/*.tsx'],
    ignores: ['src/routes/api/_mocks/**', '**/*.stories.tsx', '**/*.test.tsx', '**/__tests__/**'],
    plugins: { i18next },
    rules: {
      'i18next/no-literal-string': [
        'warn',
        {
          mode: 'jsx-text-only',
          'jsx-components': { exclude: ['Trans'] },
          words: { exclude: ['[0-9!-/:-@[-`{-~]+'] },
        },
      ],
    },
  },
  {
    ignores: [
      'eslint.config.js',
      'prettier.config.js',
      'node_modules/**',
      'dist/**',
      '.output/**',
      'src/routeTree.gen.ts',
      'claude-context/**',
      '.claude/**',
    ],
  },
  ...storybook.configs['flat/recommended'],
]
