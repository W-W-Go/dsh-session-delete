import { defineConfig } from 'tsdown'

const ID = '@w-w-go/dsh-session-delete'

export default [
  {
    // Host halves: tool/command/listener module + Remote controller.
    // Type-checked (dts: true); @deepseek-ai deps resolve from devDependencies.
    entry: ['src/index.ts', 'src/controller.ts'],
    format: ['esm'],
    outDir: 'lib',
    dts: true,
    clean: true,
  },
  {
    // Client half: sidebar context-menu contribution. No runtime imports
    // (everything comes from the injected client context), so no platform
    // module externals are needed. dts: false per the plugin-01 pattern.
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