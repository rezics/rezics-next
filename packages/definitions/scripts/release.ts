import { writeFileSync } from 'node:fs';
import { completedUnitDisplay, libraryStateDisplay } from '../src/library-state-display.ts';
import { compileCatalogue } from '../src/compile.ts';
import { bundledSources } from '../src/bundled.ts';

const { root, schemas, presentation, contexts, filters } = bundledSources();
const release = await compileCatalogue({ root, schemas, presentation, contexts, filters });
writeFileSync(new URL('../release/rezics.json', import.meta.url), `${JSON.stringify(release, null, 2)}\n`);

const display = {
  collectionProfiles: Object.fromEntries(
    Object.entries(release.types).flatMap(([id, type]) => (type.collection ? [[id, type.collection]] : [])),
  ),
  typeDescriptions: Object.fromEntries(
    Object.entries(release.types).flatMap(([id, type]) => (type.descriptions ? [[id, type.descriptions]] : [])),
  ),
  libraryStateLabels: libraryStateDisplay(release),
  completedUnits: completedUnitDisplay(release),
};
writeFileSync(new URL('../release/display.json', import.meta.url), `${JSON.stringify(display, null, 2)}\n`);
