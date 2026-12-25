import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { parseSync } from 'oxc-parser';
import { decisions, shownIn } from './component-choices';

export type UiModule = {
  entry: string;
  source: string;
  names: string[];
  story?: string;
  shownIn?: string;
};

// Read the same package entries for the offline inventory and the UI Overview.
// Never import component code or guess a Storybook ID from a filename.
export function uiInventory(): UiModule[] {
  const root = new URL('../../packages/ui/', import.meta.url);
  const manifest: { name: string; exports: Record<string, string> } = JSON.parse(
    readFileSync(new URL('package.json', root), 'utf8'),
  );
  const entries = new Map<string, UiModule>();
  for (const [key, target] of Object.entries(manifest.exports)) {
    if (!/^\.\/src\/(components|patterns|shadcn|hooks)\/.*\.tsx?$/.test(target)) continue;
    const directory = new URL('./', new URL(target, root));
    const files = target.endsWith('/*.tsx')
      ? readdirSync(directory).filter((name) => name.endsWith('.tsx') && !name.endsWith('.stories.tsx'))
      : [target.slice(target.lastIndexOf('/') + 1)];
    for (const file of files) {
      const stem = file.slice(0, file.lastIndexOf('.'));
      const entry = manifest.name + key.slice(1).replace('*', stem);
      if (entries.has(entry)) continue;
      const source = target.replace('*', stem);
      const { staticExports } = parseSync(file, readFileSync(new URL(file, directory), 'utf8')).module;
      const names = staticExports.flatMap(({ entries }) =>
        entries.flatMap(({ isType, exportName }) => (!isType && exportName.name ? [exportName.name] : [])),
      );
      const prefix = source.startsWith('./src/shadcn/') ? 'shadcn-' : '';
      const story = './src/components/' + prefix + stem + '.stories.tsx';
      const example = shownIn[entry];
      entries.set(entry, {
        entry,
        source,
        names,
        ...(example && { shownIn: example }),
        ...(existsSync(new URL(story, root)) && { story }),
      });
    }
  }
  return [...entries.values()].sort((a, b) => a.entry.localeCompare(b.entry, 'en'));
}

if (import.meta.main) console.log(JSON.stringify({ decisions, modules: uiInventory() }, null, 2));
