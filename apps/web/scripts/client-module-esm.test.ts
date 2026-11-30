import { expect, test } from 'bun:test';
import { build } from 'vite';
import { clientPackageConditions } from './client-module-esm.ts';

test('bundled client resolves only the configured React DOM implementation through its public entry', async () => {
  for (const mode of ['development', 'production']) {
    const result = await build({
      configFile: false,
      logLevel: 'silent',
      define: { 'process.env.NODE_ENV': JSON.stringify(mode) },
      plugins: [clientPackageConditions()],
      build: {
        write: false,
        minify: false,
        rolldownOptions: { input: 'react-dom/client', treeshake: false },
      },
    });
    const modules = (Array.isArray(result) ? result : [result]).flatMap((bundle) =>
      'output' in bundle ? bundle.output.flatMap((entry) => (entry.type === 'chunk' ? entry.moduleIds : [])) : [],
    );
    const implementations = modules.filter((id) => /\/react-dom\/cjs\/react-dom-client\.(development|production)\.js$/.test(id));
    expect(implementations).toHaveLength(1);
    expect(implementations[0]).toEndWith('/react-dom-client.' + mode + '.js');
  }
});
