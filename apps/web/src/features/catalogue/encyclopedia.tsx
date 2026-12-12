import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import {
  BookOpen,
  ChevronRight,
  FilePlus2,
  History,
  LibraryBig,
  ListChecks,
  MessagesSquare,
  TextQuote,
} from 'lucide-react';
import { useId, useState } from 'react';
import { coverSrc } from '../../media/cover-src';
import { m } from '../../paraglide/messages.js';
import type { locales } from '../../paraglide/runtime.js';
import { searchOverlayHref } from '../../search/search-overlay-address';
import { useOperation } from '../../session/reader';
import { PageHeading } from '../../shell/page-heading';
import { ShellPathLink } from '../../shell/path-link';
import { subjectHref, subjectViewHref } from '../../subject/subject-href';
import { searchContentSubjects } from '../../threads/content-subject-search';
import { CatalogueLists } from '../pages/home-catalogue';
import type { RoutePageLoad } from '../pages/route';
import { usePageVisitHost } from '../pages/visit-host-port';

type Locale = (typeof locales)[number];

const action =
  'inline-flex min-h-11 min-w-0 max-w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-sm font-medium wrap-anywhere whitespace-normal hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&_svg]:size-4 [&_svg]:shrink-0';
const primary = cn(buttonVariants({ size: 'sm' }), 'h-auto min-h-11 max-w-full whitespace-normal wrap-anywhere');

function EntryLookup({
  locale,
  signedIn,
  disabled,
  current,
}: {
  locale: Locale;
  signedIn: boolean;
  disabled: boolean;
  current: () => boolean;
}) {
  const [selection, setSelection] = useState<EntityPickerSubject[]>([]);
  const label = useId();
  const hit = selection[0];
  const options = { locale };
  const entry = hit && { id: hit.id, label: hit.title };
  return (
    <section className="min-w-0 space-y-3" aria-labelledby={label}>
      <h2 id={label} className="text-lg font-semibold">
        {m.wikidesk_find({}, options)}
      </h2>
      {disabled ? (
        <a className={primary} href={searchOverlayHref(`/${locale}/catalogue`)}>
          {m.search_heading({}, options)}
        </a>
      ) : (
        <EntityPicker
          label={m.wikidesk_find({}, options)}
          placeholder={m.wikidesk_placeholder({}, options)}
          src={coverSrc}
          search={async (text, signal) => {
            if (!current()) return [];
            const rows = await searchContentSubjects(text, signal);
            return current() && !signal.aborted ? rows : [];
          }}
          value={selection}
          onValueChange={(value) => {
            if (current()) setSelection(value);
          }}
        />
      )}
      {entry ? (
        <nav aria-labelledby={label} className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-2">
          <a className={primary} href={subjectHref(entry, locale).href}>
            <BookOpen aria-hidden="true" />
            {m.wikidesk_read({}, options)}
          </a>
          <a className={action} href={subjectViewHref(entry, locale, 'discussion')}>
            <MessagesSquare aria-hidden="true" />
            {m.subject_discussion({}, options)}
          </a>
          <a className={action} href={subjectViewHref(entry, locale, 'changes')}>
            <History aria-hidden="true" />
            {m.changes_title({}, options)}
          </a>
          <a className={action} href={subjectViewHref(entry, locale, 'sources')}>
            <TextQuote aria-hidden="true" />
            {m.subject_sources({}, options)}
          </a>
          {signedIn && (
            <a className={action} href={subjectViewHref(entry, locale, 'details') + '#candidate-review'}>
              <ListChecks aria-hidden="true" />
              {m.candidate_entry({}, options)}
            </a>
          )}
        </nav>
      ) : disabled ? null : (
        <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">{m.wikidesk_hint({}, options)}</p>
      )}
    </section>
  );
}

function EditorialLinks({ locale, signedIn }: { locale: Locale; signedIn: boolean }) {
  const create = useOperation('subject.create');
  const review = useOperation('provider_review.list');
  const options = { locale };
  return (
    <nav
      className="grid min-w-0 content-start gap-0.5 border-t border-border pt-3 lg:border-s lg:border-t-0 lg:ps-5 lg:pt-0"
      aria-label={m.contribute_title({}, options)}
    >
      {signedIn && review && (
        <ShellPathLink className={action} href={`/${locale}/imports/review`} path="/imports/review">
          <ListChecks aria-hidden="true" />
          {m.prq_title({}, options)}
          <ChevronRight className="ms-auto rtl:rotate-180" aria-hidden="true" />
        </ShellPathLink>
      )}
      {signedIn && create && (
        <ShellPathLink className={action} href={`/${locale}/catalogue/new`} path="/catalogue/new">
          <FilePlus2 aria-hidden="true" />
          {m.contribute_create({}, options)}
        </ShellPathLink>
      )}
      {signedIn && (
        <ShellPathLink className={action} href={`/${locale}/my/contexts`} path="/my/contexts">
          <LibraryBig aria-hidden="true" />
          {m.ctxw_title({}, options)}
        </ShellPathLink>
      )}
      <ShellPathLink className={action} href={`/${locale}/catalogue/definitions`} path="/catalogue/definitions">
        <BookOpen aria-hidden="true" />
        {m.guide_title({}, options)}
      </ShellPathLink>
    </nav>
  );
}

/** The chooser is ephemeral. Public lists survive a change of visitor, search results do not. */
export function Encyclopedia({ locale, result }: { locale: Locale; result: RoutePageLoad }) {
  const host = usePageVisitHost();
  const session = host.useSessionObservation();
  const visit = host.useBrowserObservation();
  const signedIn = session.state === 'signed-in' && !!visit.reader && visit.reader === session.subject;
  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl space-y-6">
      <PageHeading>{m.wikidesk_title({}, { locale })}</PageHeading>
      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(14rem,32%)] lg:gap-8">
        <EntryLookup
          key={JSON.stringify([locale, session.state, visit.reader, visit.generation, signedIn])}
          locale={locale}
          signedIn={signedIn}
          disabled={!signedIn && session.state !== 'signed-out'}
          current={visit.current}
        />
        <EditorialLinks locale={locale} signedIn={signedIn} />
      </div>
      <CatalogueLists result={result} locale={locale} hostHref={`/${locale}/catalogue`} />
    </div>
  );
}
