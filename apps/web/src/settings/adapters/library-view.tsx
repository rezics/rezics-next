import { lazy, type ComponentProps } from 'react';
import { loadSettingsLibraryExport } from '../../library/settings-adapter';
import { m } from '../../paraglide/messages.js';
import { CollectionPrivacySection, CollectionPrivacyView } from '../collection-privacy';
import { ShelfPreferencesCard } from '../shelf-preferences';
import { readSettingsShelfTypes } from './library.ts';

export const BoundLibraryExport = lazy(async (): ReturnType<typeof loadSettingsLibraryExport> => {
  try {
    return await loadSettingsLibraryExport();
  } catch {
    return { default: () => <p role="status">{m.library_export_unavailable()}</p> };
  }
});

/** Route composition binds Library type discovery into the existing Shelf editor. */
export function BoundShelfPreferencesCard(
  props: Omit<ComponentProps<typeof ShelfPreferencesCard>, 'readTypes'> & {
    readTypes?: ComponentProps<typeof ShelfPreferencesCard>['readTypes'];
  },
) {
  return <ShelfPreferencesCard {...props} readTypes={props.readTypes ?? readSettingsShelfTypes} />;
}

/** The same private owner inventory feeds the real Collection privacy UI. */
export function BoundCollectionPrivacySection(props: ComponentProps<typeof CollectionPrivacySection>) {
  return <CollectionPrivacySection {...props} />;
}

export function BoundCollectionPrivacyView(props: ComponentProps<typeof CollectionPrivacyView>) {
  return <CollectionPrivacyView {...props} />;
}
