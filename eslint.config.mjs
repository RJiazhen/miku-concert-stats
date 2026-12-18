import js from '@eslint/js'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    ignores: ['node_modules/**', '.nuxt/**', '.output/**', '.wrangler/**', 'public/**', 'data/cache/**', '**/*.vue'],
  },
  {
    rules: {
      /*
       * A leading underscore marks intentionally unused bindings (callback
       * arity, omitted rest keys, unused options) — the convention already
       * used across `shared/`, `server/`, and `modules/`.
       */
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
          ignoreRestSiblings: true,
        },
      ],
      // Arrows cannot yield or replace constructors, prototype methods or accessors.
      'no-restricted-syntax': [
        'error',
        {
          selector: 'FunctionDeclaration[generator=false]',
          message: 'Use an arrow function assigned to a const.',
        },
        {
          selector: "FunctionExpression[generator=false]:not(MethodDefinition > FunctionExpression):not(Property[kind=/^(get|set)$/] > FunctionExpression)",
          message: 'Use an arrow function.',
        },
      ],
    },
  },
)
