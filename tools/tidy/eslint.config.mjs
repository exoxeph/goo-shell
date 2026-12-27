const names = ['global', 'globalThis', 'console', 'log', 'logError', 'print', 'printerr', 'TextDecoder', 'TextEncoder', 'setTimeout', 'clearTimeout',
    'setInterval', 'clearInterval', 'imports', 'URL', 'ARGV', '_', 'C_', 'ngettext', 'structuredClone'];
const node = ['process', 'Buffer', 'fetch', 'AbortSignal', 'performance'];
const known = list => Object.fromEntries(list.map(name => [name, 'readonly']));
const rules = {'no-undef': 'error', 'no-unused-vars': ['error', {args: 'none', caughtErrors: 'none', ignoreRestSiblings: true}], 'no-unreachable': 'error', 'no-dupe-keys': 'error'};

export default [
    {files: ['**/*.js'], languageOptions: {ecmaVersion: 'latest', sourceType: 'module', globals: known(names)}, rules},
    {files: ['**/*.mjs'], languageOptions: {ecmaVersion: 'latest', sourceType: 'module', globals: known([...names, ...node])}, rules},
];
