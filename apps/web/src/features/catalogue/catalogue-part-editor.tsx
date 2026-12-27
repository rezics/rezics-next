import { workLinkProperty } from './work-lists';
import { PencilLine, Plus } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import { candidateContext } from './candidate-context';
import { subjectViewHref } from '../../subject/subject-href';
import type { CataloguePartEditorProps } from '../pages/semantic-render-port';

/** Intent only. The editor admits the relation against the current holder and release again. */
export function partProperty(type: string) {
  switch (type) {
    case 'schema:Episode':
    case 'schema:TVSeason':
      return 'schema:isPartOf';
    case 'schema:ComicSeries':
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
    case 'schema:isPartOf':
      return m.screen_episode_membership_title({}, o);
    case 'rezics:chapter':
      return m.catalogue_part_add_chapter({}, o);
    case 'schema:track':
      return m.catalogue_part_add_track({}, o);
    case 'schema:recordingOf':
      return m.catalogue_part_link_composition({}, o);
    default:
      return workLinkProperty(property) ? m.work_parts_link({}, o) : undefined;
  }
}

export function CataloguePartEditor({ id, type, label, locale, context, realm }: CataloguePartEditorProps) {
  const property = partProperty(type);
  if (!property || context !== candidateContext || realm) return null;
  const chapters = property === 'rezics:chapter';
  const Icon = chapters ? PencilLine : Plus;
  const href = subjectViewHref(
    { id, label: label ?? '' },
    locale,
    'relation-edit',
    new URLSearchParams({ property, ...(chapters ? { chapters: 'edit' } : {}) }).toString(),
  );
  return (
    <a
      className="ui-touch-target inline-flex items-center gap-1.5 text-sm font-medium text-destination hover:underline"
      href={href}
    >
      <Icon aria-hidden="true" className="size-4" />
      {chapters
        ? m.chapter_edit_manage({}, { locale: locale as never })
        : type === 'schema:TVSeason'
          ? m.screen_season_parent({}, { locale: locale as never })
          : partAction(property, locale)}
    </a>
  );
}
