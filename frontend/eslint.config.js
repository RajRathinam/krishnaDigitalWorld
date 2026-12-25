import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

// TECH-002: this config used to fail to start (typescript-eslint / typescript were not installed, and
// reactHooks.configs.flat does not exist in eslint-plugin-react-hooks 5.x) and it only covered .ts/.tsx files while the app is .jsx.
export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs['recommended-latest'],
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
      parserOptions: { ecmaVersion: 'latest', ecmaFeatures: { jsx: true }, sourceType: 'module' },
    },
    rules: {
      // no react plugin here: a lowercase JSX element such as <motion.div> would be reported as "unused"
      'no-unused-vars': ['error', { varsIgnorePattern: '^(motion|[A-Z_])', caughtErrors: 'none', argsIgnorePattern: '^[A-Z_]' }],
    },
  },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs['recommended-latest'],
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
  },
  {
    files: ['src/components/ui/**/*.{js,jsx,ts,tsx}', 'src/contexts/**/*.{js,jsx,ts,tsx}'],
    rules: { 'react-refresh/only-export-components': 'off' },
  },
  {
    files: ['vite.config.*', 'tailwind.config.*', 'postcss.config.*'],
    languageOptions: { globals: { ...globals.node } },
  },
])
