import type { PageContinuation } from '@rezics/composition';
import type { RelationDefinition } from '../../../subject/relations';
import type { Related, Subject } from '../../../subject/types';
import type { Reader } from '../../../subject/reader';
import { defaultReader } from '../../../subject/reader';
import type { PageLink } from '../../pages/shared';
import type { ProfileRelationWindow } from '../../pages/views';
import { mangaReaderAddress } from './navigation';
import { mangaCurrentAddress, mangaSelectedAddress } from './navigation';
import { subjectVisitReturn } from '../../pages/subject-visit-navigation';
import type { WorkReadingPort } from '../work-reading-port';
import type { MangaPropertyLabels } from './evidence';
import { MangaReader } from './view';

export function MangaReaderEntry({
  source,
  subject,
  related,
  label,
  locale,
  view,
  context,
  realm,
  continuation,
  viewer,
  admission,
  currentHref,
  release,
  propertyLabels,
  definitions,
  windows,
  reader = defaultReader,
  link,
  reading,
}: {
  source: object;
  subject: Subject;
  related?: Related | undefined;
  label: string;
  locale: string;
  view: string;
  context: string | null;
  realm?: string | undefined;
  continuation?: PageContinuation | undefined;
  viewer: string | null;
  admission?: string | undefined;
  currentHref?: string | undefined;
  release?: object | undefined;
  propertyLabels?: MangaPropertyLabels | undefined;
  definitions: Record<string, RelationDefinition>;
  windows: readonly ProfileRelationWindow[];
  reader: Reader;
  link?: PageLink;
  reading?: WorkReadingPort;
}) {
  const address = mangaReaderAddress({
    id: subject.id,
    label,
    locale,
    view,
    realm,
    continuation,
  });
  const currentAddress = mangaCurrentAddress(subjectVisitReturn(currentHref, locale), address);
  return (
    <MangaReader
      subject={subject}
      related={related}
      locale={locale}
      view={view}
      windows={windows}
      definitions={definitions}
      reader={reader}
      observation={{
        source,
        release: release ?? definitions,
        subject: subject.id,
        context,
        locale,
        viewer,
        view,
        window: continuation ? `${continuation.node}\u0000${continuation.cursor}` : null,
        realm,
        admission,
        address: mangaSelectedAddress(currentAddress),
      }}
      recoveryHref={mangaSelectedAddress(currentAddress)}
      currentHref={currentAddress}
      propertyLabels={propertyLabels}
      {...(link ? { link } : {})}
      {...(reading ? { reading } : {})}
    />
  );
}
