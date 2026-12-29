import js from '@eslint/js';
import globals from 'globals';

export default [
  js.configs.recommended,
  {
    files: ['web/src/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.browser, SODAM_CFG: 'readonly' },
    },
    rules: {
      // 원래 코드 스타일(짧은 회로 평가로 쓰는 식) 그대로 둬요
      'no-unused-expressions': 'off',
      'no-empty': 'off',
      'no-unused-vars': ['warn', { args: 'none' }],
    },
  },
  {
    // 서버(Cloud Functions)도 같이 검사 (2026-12-10 정리 · 그전엔 빠져 있어 군더더기가 숨어 있었음)
    files: ['functions/*.js'],
    languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: { ...globals.node } },
    rules: {
      'no-unused-expressions': 'off',
      'no-empty': 'off',
      'no-control-regex': 'off', // 시트·주소 글에서 보이지 않는 글자를 일부러 지움
      'preserve-caught-error': 'off',
      'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none' }],
    },
  },
  {
    // 화면 검사: node 로 돌지만 page.evaluate 안은 브라우저
    files: ['tests/**/*.mjs'],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: 'module',
      globals: { ...globals.node, ...globals.browser },
    },
    rules: { 'no-empty': 'off' },
  },
  {
    files: ['tests/**/*.js'],
    languageOptions: { ecmaVersion: 2022, sourceType: 'module', globals: { ...globals.node } },
  },
];
