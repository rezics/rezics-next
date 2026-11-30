import { expect, test } from 'bun:test';
import { createRequire } from 'node:module';
import { parseAst } from 'rolldown/parseAst';
import { devPrimitiveImports } from './dev-primitive-imports.ts';

const require = createRequire(import.meta.url);
const id = require.resolve('@rezics/ui/menu');
const source = "import { Menu as Primitive } from '@base-ui/react/menu';\n";
const entry = require.resolve('@base-ui/react/menu').replace(/\.js$/, '.mjs');

test('bundled development imports live public parts and preserves unrestricted namespaces', async () => {
  const plugin = devPrimitiveImports();
  const { transform, resolveId, load } = plugin;
  if (typeof transform !== 'function' || typeof resolveId !== 'function' || typeof load !== 'function')
    throw new Error('Expected primitive import hooks');
  const context = { parse: parseAst, resolve: () => ({ id: entry }) };
  const rewrite = (use: string) => Reflect.apply(transform, context, [source + use, id]);

  const result = await rewrite('export const controls = [Primitive.Root, Primitive.Trigger, Primitive.Root];');
  const specifier = /import \* as Primitive from "([^"]+)"/.exec(result.code)?.[1];
  expect(specifier).toBeDefined();
  const module = Reflect.apply(resolveId, context, [specifier]);
  const exports = Reflect.apply(load, context, [module]);
  expect(exports.split('\n')).toHaveLength(2);
  expect(exports).toContain('MenuRoot as Root');
  expect(exports).toContain('MenuTrigger as Trigger');

  for (const use of [
    'export const all = Primitive;',
    'export const keys = Object.keys(Primitive);',
    'export const get = key => Primitive[key];',
    'export const inner = Primitive => Primitive.Item;',
    'export const other = Primitive.FuturePart;',
    'export const call = () => Primitive.createHandle();',
    'export const tag = () => Primitive.Root`example`;',
  ])
    expect(await rewrite(use)).toBeUndefined();
});
