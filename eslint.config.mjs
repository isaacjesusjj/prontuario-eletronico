// Lint do Vinculum (ESLint 9, instalado em testes/: cd testes && npm install).
// Rodar na raiz do projeto:  testes/node_modules/.bin/eslint .
// No GitHub, roda a cada envio junto com os três testes (.github/workflows/testes.yml).
//
// O que ele confere, sem rodar o site:
// - erros de verdade: variável que não existe (no-undef), variável ou função esquecida (no-unused-vars),
//   chave repetida num objeto, código que nunca roda, comparação com NaN;
// - segurança: nada de eval, new Function ou setTimeout com texto (rodariam texto como código);
// - o padrão do site: scripts clássicos em ES5 (var e function), pendurados no objeto global PEP,
//   sem build. Seta (=>), let/const e crase (template) ficam de fora do site.
// A configuração não importa nenhum pacote: as regras estão escritas aqui, para o grupo ler.

const REGRAS = {
  'no-undef': 'error',
  'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none' }],
  'no-redeclare': 'error',
  'no-dupe-keys': 'error',
  'no-dupe-args': 'error',
  'no-dupe-else-if': 'error',
  'no-duplicate-case': 'error',
  'no-unreachable': 'error',
  'no-func-assign': 'error',
  'no-const-assign': 'error',
  'no-cond-assign': 'error',
  'no-self-assign': 'error',
  'no-unsafe-finally': 'error',
  'no-unsafe-negation': 'error',
  'no-sparse-arrays': 'error',
  'no-empty': ['error', { allowEmptyCatch: true }],
  'no-irregular-whitespace': 'error',
  'no-loss-of-precision': 'error',
  'use-isnan': 'error',
  'valid-typeof': 'error',
  // Segurança
  'no-eval': 'error',
  'no-implied-eval': 'error',
  'no-new-func': 'error',
  'no-script-url': 'error',
};

// O que o navegador oferece e o site usa
const NAVEGADOR = Object.fromEntries([
  'window', 'document', 'navigator', 'location', 'history', 'screen', 'console', 'localStorage', 'sessionStorage', 'indexedDB',
  'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'requestAnimationFrame', 'cancelAnimationFrame', 'queueMicrotask',
  'fetch', 'Request', 'Response', 'Headers', 'URL', 'URLSearchParams', 'Blob', 'File', 'FileReader', 'FormData',
  'TextEncoder', 'TextDecoder', 'crypto', 'atob', 'btoa', 'performance', 'matchMedia', 'getComputedStyle', 'alert', 'confirm', 'prompt',
  'Event', 'CustomEvent', 'KeyboardEvent', 'MouseEvent', 'MutationObserver', 'IntersectionObserver', 'ResizeObserver',
  'HTMLElement', 'Element', 'Node', 'NodeFilter', 'DOMParser', 'Image', 'Intl', 'Promise', 'Map', 'Set', 'WeakMap', 'Symbol',
  'Uint8Array', 'Uint32Array', 'ArrayBuffer', 'DataView', 'Notification', 'BroadcastChannel', 'structuredClone', 'caches',
  'self', 'clients', 'globalThis',
].map((n) => [n, 'readonly']));

const NODE = Object.fromEntries(['process', 'console', 'Buffer', 'URL', 'TextEncoder', 'TextDecoder', 'setTimeout', 'clearTimeout',
  'crypto', 'fetch', 'globalThis', 'structuredClone'].map((n) => [n, 'readonly']));

export default [
  { ignores: ['**/node_modules/**', 'testes/resultado-*', 'banco/dados-demo.sql'] },
  {
    // O site: scripts clássicos, em ES5, com o objeto global PEP
    files: ['js/**/*.js', 'sw.js', 'apresentacao/**/*.js'],
    languageOptions: { ecmaVersion: 2020, sourceType: 'script', globals: NAVEGADOR },   // cada arquivo declara o PEP: var PEP = window.PEP || {}
    rules: {
      ...REGRAS,
      'no-restricted-syntax': ['error',
        { selector: 'ArrowFunctionExpression', message: 'O site é ES5: use function (sem =>).' },
        { selector: "VariableDeclaration[kind!='var']", message: 'O site é ES5: use var (sem let/const).' },
        { selector: 'TemplateLiteral', message: "O site é ES5: junte textos com + (sem crase)." }],
    },
  },
  {
    // Testes e ferramentas em Node (módulos)
    files: ['**/*.mjs'],
    languageOptions: { ecmaVersion: 2022, sourceType: 'module', globals: NODE },
    rules: REGRAS,
  },
];
