import { MyChallenges } from './reader/collection-public-reading/reading-challenges';
import { ReadingMatchChoices } from '../../features/pages/reading-matches';
import { planCopy } from './plan/copy';
import { ficEntryCopy } from '../fic/entry-copy';
import { ficEntry } from '../fic/discovery/entry';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { BookOpenText, Link2, ListChecks, Plus } from 'lucide-react';
import { useId, useRef, useState, type Ref } from 'react';
import { useRouter } from '@tanstack/react-router';
import { useOperationAdmission } from '../../kernel/exposure';
import { getLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import { PageHeading } from '../../shell/page-heading';
import { listReadingDestination } from './collection-list-link';
import { SavedReadings } from './reader/collection-public-reading/saved-readings';

function OpenReadingLink() {
  const router = useRouter();
  const field = useRef<HTMLInputElement>(null);
  const [invalid, setInvalid] = useState(false);
  const issue = useId();
  return (
    <form
      className="min-w-0 flex-1 space-y-1 sm:max-w-lg"
      aria-label={m.collection_lists_open()}
      autoComplete="off"
      onSubmit={(event) => {
        event.preventDefault();
        const destination = listReadingDestination(field.current?.value ?? '', window.location.origin, getLocale());
        if (!destination) {
          setInvalid(true);
          field.current?.focus();
          return;
        }
        void router.navigate({ href: destination });
      }}
    >
      <div className="flex min-w-0 items-center gap-2">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">{m.collection_lists_link()}</span>
          <Link2
            aria-hidden
            className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            ref={field}
            className="ui-control ps-9"
            inputMode="url"
            spellCheck={false}
            maxLength={8192}
            placeholder={m.collection_lists_link()}
            aria-invalid={invalid}
            aria-describedby={invalid ? issue : undefined}
            onChange={() => setInvalid(false)}
          />
        </label>
        <Button type="submit" variant="outline" className="ui-control">
          {m.collection_lists_go()}
        </Button>
      </div>
      {invalid && (
        <p id={issue} role="alert" className="text-sm text-destructive">
          {m.collection_lists_invalid()}
        </p>
      )}
    </form>
  );
}

export function NewListLink({ returnTo }: { returnTo?: string | undefined }) {
  const create = useOperationAdmission('collection.create');
  if (create !== 'available') return null;
  const query = new URLSearchParams({ from: 'lists' });
  if (returnTo) query.set('returnTo', returnTo);
  return (
    <a
      data-new-list
      className={buttonVariants({ className: 'ui-control' })}
      href={`/${getLocale()}/collections/new?${query}`}
    >
      <Plus aria-hidden />
      {m.collection_lists_new()}
    </a>
  );
}

export function ListsStart({
  mine = false,
  firstList = false,
  returnTo,
  headingRef,
  introductory = false,
}: {
  mine?: boolean;
  firstList?: boolean;
  returnTo?: string | undefined;
  headingRef?: Ref<HTMLHeadingElement> | undefined;
  introductory?: boolean;
}) {
  const locale = getLocale();
  return (
    <header className="min-w-0 space-y-3" data-lists-start>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <PageHeading ref={headingRef} id={mine ? 'mine-collections-directory-heading' : undefined} tabIndex={-1}>
          {mine ? (
            <a href={'/' + locale + '/collections/mine'}>{m.collection_lists_mine()}</a>
          ) : (
            m.collection_discovery_heading()
          )}
        </PageHeading>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <a
            className={buttonVariants({ variant: 'ghost', className: 'ui-control' })}
            href={'/' + locale + (mine ? '/collections' : '/collections/mine')}
          >
            {mine ? m.collection_discovery_heading() : m.collection_lists_mine()}
          </a>
          {!firstList && <NewListLink returnTo={returnTo} />}
        </div>
      </div>
      {!mine && (
        <div className="flex min-w-0 flex-col gap-3 lg:flex-row lg:items-center lg:justify-between lg:gap-8">
          {introductory && (
            <p className="max-w-md text-sm leading-relaxed text-muted-foreground">{m.collection_lists_intro()}</p>
          )}
          <OpenReadingLink />
        </div>
      )}
      <div className="flex min-w-0 flex-wrap gap-x-5 gap-y-1">
        <a
          className="ui-control-sm inline-flex items-center gap-2 text-sm font-medium hover:underline"
          href={'/' + locale + '/collections?view=plan'}
        >
          <ListChecks className="size-4" aria-hidden />
          {planCopy[locale].plan}
        </a>
        <a
          className="ui-control-sm inline-flex items-center gap-2 text-sm font-medium hover:underline"
          href={ficEntry(locale)}
        >
          <BookOpenText className="size-4" aria-hidden />
          Fic · {ficEntryCopy[locale].task}
        </a>
        <ReadingMatchChoices locale={locale} />
      </div>
      <MyChallenges />
      <SavedReadings />
    </header>
  );
}
