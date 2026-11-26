import { configDefaults, defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tsconfigPaths from 'vite-tsconfig-paths'

export default defineConfig({
  plugins: [tsconfigPaths(), react()],
  test: {
    environment: 'jsdom',
    // Agent worktrees under .claude/worktrees carry their own copy of the suite, without
    // node_modules.
    exclude: [...configDefaults.exclude, '.claude/worktrees/**'],
  },
})
