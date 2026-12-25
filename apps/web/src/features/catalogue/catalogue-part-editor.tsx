import { Plus } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import { candidateContext } from './candidate-context';
import { subjectViewHref } from '../../subject/subject-href';

export type CataloguePartEditorProps = {
  id: string;
  type: string;
  label?: string | undefined;
  locale: string;
  context: string;
  realm?: string | undefined;
};

/** Intent only. The editor admits the relation against the current holder and release again. */
export function partProperty(type: string) {
  switch (type) {
    case 'schema:Book':
    case 'bf:Instance':
    case 'schema:PublicationVolume':
      return 'rezics:chapter';
    case 'schema:MusicAlbum':
    case 'schema:MusicRelease':
      return 'schema:track';
    case 'schema:MusicRecording':
      return 'schema:recordingOf';
  }
}

export function partAction(property: string, locale: string) {
  const o = { locale: locale as never };
  switch (property) {
    case 'rezics:chapter':
      return m.catalogue_part_add_chapter({}, o);
    case 'schema:track':
      return m.catalogue_part_add_track({}, o);
    case 'schema:recordingOf':
      return m.catalogue_part_link_composition({}, o);
  }
}

export function CataloguePartEditor({ id, type, label, locale, context, realm }: CataloguePartEditorProps) {
  const property = partProperty(type);
  if (!property || context !== candidateContext || realm) return null;
  const href = subjectViewHref(
    { id, label: label ?? '' },
    locale,
    'relation-edit',
    new URLSearchParams({ property }).toString(),
  );
  return (
    <a
      className="ui-touch-target inline-flex items-center gap-1.5 text-sm font-medium text-destination hover:underline"
      href={href}
    >
      <Plus aria-hidden="true" className="size-4" />
      {partAction(property, locale)}
    </a>
  );
}
