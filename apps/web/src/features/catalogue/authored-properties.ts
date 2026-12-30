import type { Release } from '@rezics/definitions';
import { encyclopediaProperty, encyclopediaSections } from './encyclopedia-sections';

export function authoredProperties(release: Release, type: string): string[] {
  const fields = (release.types[type]?.properties ?? []).filter(
    (id) => release.properties[id]?.datatype === 'document',
  );
  // A quotation opens on the quoted text even when it also has a Description.
  return [
    ...fields.filter((id) => id === 'schema:text'),
    ...fields.filter((id) => id !== 'schema:text' && !encyclopediaProperty(id)),
    ...Object.keys(encyclopediaSections).filter((id) => fields.includes(id)),
  ];
}
