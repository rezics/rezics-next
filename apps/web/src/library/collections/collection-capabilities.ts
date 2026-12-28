import { parseCollectionCapabilities, type CollectionCapability } from '@rezics/definitions';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';

export function collectionCapabilities(input: unknown): CollectionCapability[] {
  const ordered = parseCollectionCapabilities(input);
  if (!ordered) throw new Error('Invalid collection capabilities');
  return ordered;
}

export function capabilityLabel(capability: CollectionCapability): string {
  switch (capability) {
    case 'playlist':
      return m.music_playback_playlist();
    case 'album':
      return m.music_release_album();
    case 'series':
      return m.manga_reader_series();
    case 'reading':
      return m.collection_capability_reading();
    case 'gallery':
      return m.subject_gallery();
  }
}

export function capabilityLabels(capabilities: readonly CollectionCapability[]): string {
  return new Intl.ListFormat(getLocale(), { type: 'unit' }).format(capabilities.map(capabilityLabel));
}
