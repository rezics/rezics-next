import type { Release } from '@rezics/definitions';
import { encyclopediaProperty, encyclopediaSections } from './encyclopedia-sections';

export function authoredProperties(release: Release, type: string): string[] {
  const fields = (release.types[type]?.properties ?? []).filter(
    (id) => release.properties[id]?.datatype === 'document',
  );
  // Keep the native summary or specialist document first when adding optional encyclopedia sections.
  return [
    ...fields.filter((id) => !encyclopediaProperty(id)),
    ...Object.keys(encyclopediaSections).filter((id) => fields.includes(id)),
  ];
}
