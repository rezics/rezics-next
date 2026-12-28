import type { PageContinuation } from '@rezics/composition';
import type { RelationDefinition } from '../../../subject/relations';
import type { Related, Subject } from '../../../subject/read-contract';
import type { Reader } from '../../../subject/reader';
import { defaultReader } from '../../../subject/reader';
import type { PageLink } from '../../pages/shared';
import type { ProfileRelationWindow } from '../../pages/profile-relation-windows';
import { ArrowDown, ArrowLeft } from 'lucide-react';
import { m } from '../../../paraglide/messages.js';
import { mangaCurrentAddress, mangaReaderAddress, mangaSelectedAddress } from './navigation';
import { mangaReaderRows, volumeShelf } from './model';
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
  returnSeries,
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
  returnSeries?: string | undefined;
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
      returnSeries={returnSeries}
      propertyLabels={propertyLabels}
      {...(link ? { link } : {})}
      {...(reading ? { reading } : {})}
    />
  );
}

export function MangaSeriesNavigation({
  subject,
  locale,
  returnTo,
  windows,
  definitions,
  reader,
  showOverview,
}: {
  subject: Subject;
  locale: string;
  returnTo?: string | undefined;
  windows: readonly ProfileRelationWindow[];
  definitions: Record<string, RelationDefinition>;
  reader: Reader;
  showOverview: () => void;
}) {
  const o = { locale: locale as never };
  const action =
    'ui-touch-target inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline';
  if (returnTo)
    return (
      <a href={returnTo} className={action}>
        <ArrowLeft aria-hidden="true" className="size-4 rtl:rotate-180" />
        {m.literary_series_return({}, o)}
      </a>
    );
  if (
    subject.type !== 'schema:ComicSeries' ||
    !windows.some((window) => volumeShelf(mangaReaderRows([window], definitions, locale, reader, subject)))
  )
    return null;
  function jump() {
    showOverview();
    requestAnimationFrame(() => {
      const heading =
        document.querySelector<HTMLElement>('#manga-reader [data-volume-heading]') ??
        document.getElementById('manga-reader-title');
      heading?.focus({ preventScroll: true });
      heading?.scrollIntoView({ block: 'start' });
    });
  }
  return (
    <button type="button" className={action} onClick={jump}>
      {m.book_contents_published_volumes({}, o)}
      <ArrowDown aria-hidden="true" className="size-4" />
    </button>
  );
}
