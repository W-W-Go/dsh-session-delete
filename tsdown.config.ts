import { defineConfig } from 'tsdown'

const ID = '@w-w-go/dsh-session-delete'

export default [
  {
    // Host main module: tool/command/cache-cleanup listener.
    // (controller.ts is compiled separately by tsc — decorators aren't
    // transformed by rolldown/oxc; see tsconfig.controller.json.)
    entry: ['src/index.ts'],
    format: ['esm'],
    outDir: 'lib',
    dts: true,
    clean: true,
  },
  {
    // Client half: sidebar context-menu contribution. No runtime imports
    // (everything comes from the injected client context). dts: false
    // per the plugin-01 pattern.
    entry: { client: 'src/client/index.ts' },
    format: 'cjs',
    platform: 'browser',
    target: 'es2024',
    outDir: 'lib',
    dts: false,
    clean: false,
    outputOptions: {
      entryFileNames: 'client.js',
      banner: `window.__ModuleLoader__.load({ id: ${JSON.stringify(ID)}, factory: (require) => {`,
      footer: 'return module.exports; } });',
      intro: 'var module = { exports: {} }; var exports = module.exports;',
    },
  },
]