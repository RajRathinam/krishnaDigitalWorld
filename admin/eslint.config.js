import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
      parserOptions: {
        ecmaVersion: 'latest',
        ecmaFeatures: { jsx: true },
        sourceType: 'module',
      },
    },
    rules: {
      // TECH-002: this config has no react plugin, so a lowercase JSX element such as <motion.div> would be reported as "unused";
      // `motion` (framer-motion) is allowed. An unused catch variable (catch (e) {}) is not reported.
      'no-unused-vars': ['error', { varsIgnorePattern: '^(motion|[A-Z_])', caughtErrors: 'none', argsIgnorePattern: '^[A-Z_]' }],
    },
  },
  {
    // shadcn-style files export components together with variants, hooks and contexts on purpose
    files: ['src/components/ui/**/*.{js,jsx}', 'src/contexts/**/*.{js,jsx}'],
    rules: { 'react-refresh/only-export-components': 'off' },
  },
  {
    // Node-side config files
    files: ['vite.config.js', 'tailwind.config.js', 'postcss.config.js'],
    languageOptions: { globals: { ...globals.node } },
  },
])
