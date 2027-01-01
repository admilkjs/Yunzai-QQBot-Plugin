module.exports = {
  env: {
    browser: true,
    node: true,
    es2021: true
  },
  extends: 'eslint:recommended',
  globals: {
    Bot: 'readonly',
    logger: 'readonly',
    segment: 'readonly',
    plugin: 'readonly',
    redis: 'readonly'
  },
  parserOptions: {
    ecmaVersion: 'latest',
    sourceType: 'module'
  },
  ignorePatterns: [
    'node_modules/**',
    'resources/script/g2plot.min.js',
    'db/**',
    'test/**'
  ],
  rules: {
    camelcase: 'off',
    'no-fallthrough': 'off',
    'no-template-curly-in-string': 'off',
    'no-empty': ['error', { allowEmptyCatch: true }],

    indent: ['error', 2, { SwitchCase: 1 }],
    quotes: ['error', 'single', { avoidEscape: true, allowTemplateLiterals: true }],
    semi: ['error', 'never'],
    'brace-style': ['error', '1tbs', { allowSingleLine: true }],
    'comma-spacing': ['error', { before: false, after: true }],
    'comma-style': ['error', 'last'],
    'object-curly-spacing': ['error', 'always'],
    'array-bracket-spacing': ['error', 'never'],
    'computed-property-spacing': ['error', 'never'],
    'key-spacing': ['error', { beforeColon: false, afterColon: true }],
    'keyword-spacing': ['error', { before: true, after: true }],
    'space-before-blocks': ['error', 'always'],
    'space-before-function-paren': ['error', 'always'],
    'space-infix-ops': 'error',
    'arrow-spacing': ['error', { before: true, after: true }],
    'spaced-comment': ['error', 'always'],
    'eol-last': ['error', 'always'],
    'no-multiple-empty-lines': ['error', { max: 1, maxEOF: 0 }],
    'no-trailing-spaces': 'error',
    'no-multi-spaces': 'error'
  },
  overrides: [
    {
      files: ['.eslintrc.cjs', '**/*.cjs'],
      parserOptions: {
        sourceType: 'script'
      }
    }
  ]
}
