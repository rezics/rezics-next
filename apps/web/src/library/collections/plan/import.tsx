import { ProgressPicker, type ProgressPickerSubject } from '../../activity/progress/progress-picker';
import { subjectViewHref, subjectHref } from '../../../subject/subject-href';
import { publicCollectionDirectoryHref } from '../../../search/contracts/collection-directory';
import { atlasListHref } from '../../../atlas/address';
import type { PresentedReadingDestination } from '@rezics/operations/resource';
import { PageHeading } from '../../../shell/page-heading';
import { Input } from '@rezics/ui/shadcn/input';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { useRef, useState } from 'react';
import * as v from 'valibot';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { useSession } from '../../../session/query';
import { useCollectionCurrentAdmission, type CollectionAdmission } from '../reader/collection-current-admission';
import { planFile, type PlanEntry } from './contract';
import { planCopy } from './copy';
import { previewPlan } from './commands';
import { ChapterDestination, chapterDestination } from './destination';
import { PlanOrder } from './order';
import { PlanActions } from './save';

function PlanStart({ isCurrent }: { isCurrent: () => boolean }) {
  const [selection, select] = useState<ProgressPickerSubject[]>([]);
  const item = selection[0];
  const locale = getLocale();
  const manga = item?.type === 'schema:ComicSeries' || item?.type === 'schema:PublicationVolume';
  const contents = manga || item?.types.some((type) => type === 'schema:Book' || type === 'schema:BookSeries');
  const book = item && { id: item.id, label: item.title };
  const link = buttonVariants({ variant: 'outline', className: 'ui-control' });
  return (
    <div className="min-w-0 space-y-2">
      <h2 className="font-medium">{m.book_curate_search()}</h2>
      <ProgressPicker
        label={m.book_curate_search()}
        value={selection}
        isCurrent={isCurrent}
        onValueChange={(next) => select(next.slice(-1))}
      />
      {book && (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {manga && (
            <a className={link} href={subjectHref(book, locale).href + '#after-the-anime'}>
              {m.manga_after_title()}
            </a>
          )}
          {contents && (
            <a className={link} href={subjectViewHref(book, locale, 'contents') + '#literary-reader'}>
              {m.book_reader_contents()}
            </a>
          )}
          {!contents && (
            <a className={link} href={subjectHref(book, locale).href}>
              {m.subject_compare_chapter_open()}
            </a>
          )}
          <a className={link} href={publicCollectionDirectoryHref(locale, { subject: book.id })}>
            {m.collection_discovery_heading()} · {m.collection_discovery_subject_label()}
          </a>
          <a className={link} href={atlasListHref({ scope: 'public', subjectId: book.id })}>
            {m.atlas_entry_subject()}
          </a>
        </div>
      )}
    </div>
  );
}

export function ReadingPlanPage() {
  const locale = getLocale();
  const copy = planCopy[locale];
  const session = useSession();
  const viewer = session.state === 'signed-in' ? (session.subject ?? null) : null;
  const admission = useCollectionCurrentAdmission('open-reading-plan');
  return (
    <article className="mx-auto w-full min-w-0 max-w-2xl space-y-6 text-sm text-foreground">
      <header className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <PageHeading>{copy.plan}</PageHeading>
          <a
            href={'/' + locale + '/collections/mine'}
            className={buttonVariants({ variant: 'outline', className: 'ui-control' })}
          >
            {m.collection_lists_mine()}
          </a>
        </div>
        <p className="max-w-prose leading-relaxed text-muted-foreground">{copy.start}</p>
      </header>
      <PlanStart key={admission.owner} isCurrent={admission.retained} />
      <Import key={JSON.stringify([viewer, admission.owner])} viewer={viewer} admission={admission} />
      <a
        href={'/' + locale + '/collections?view=series'}
        className="ui-control-sm me-5 inline-flex items-center text-primary underline underline-offset-4"
      >
        {m.series_review_title()}
      </a>
      <a
        href={publicCollectionDirectoryHref(locale)}
        className="ui-control-sm inline-flex items-center text-primary underline underline-offset-4"
      >
        {m.collection_discovery_heading()}
      </a>
    </article>
  );
}

type Item = { entry: PlanEntry; reviewed?: PresentedReadingDestination };
function Import({ viewer, admission }: { viewer: string | null; admission: CollectionAdmission }) {
  const copy = planCopy[getLocale()];
  const [items, setItems] = useState<Item[]>([]);
  const [issue, setIssue] = useState<string>();
  const [pending, setPending] = useState(false);
  const episode = useRef(0);
  const plan = items.map((item) => item.entry);
  const canVerify = viewer && admission.current('collection.plan_preview');
  async function read(file: File) {
    const ticket = ++episode.current;
    setIssue(undefined);
    setItems([]);
    try {
      if (!file.size || file.size >= 32768) throw new Error('Invalid plan size');
      const raw = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
      const parsed = v.parse(planFile, JSON.parse(raw), { abortEarly: true });
      if (ticket === episode.current && admission.retained()) setItems(parsed.plan.map((entry) => ({ entry })));
    } catch {
      if (ticket === episode.current && admission.retained()) setIssue(copy.badFile);
    }
  }
  async function review() {
    const csrf = admission.csrf('collection.plan_preview');
    if (!viewer || !csrf || pending) return;
    const ticket = ++episode.current;
    setIssue(undefined);
    setPending(true);
    try {
      const verified = await previewPlan({ data: { viewer, plan }, headers: { 'X-CSRF-Token': csrf } });
      if (!admission.observed() || ticket !== episode.current) return;
      if (!verified) {
        setIssue(m.subject_section_failed());
        return;
      }
      setItems(items.map(({ entry }, index) => ({ entry, reviewed: verified[index]! })));
    } catch {
      if (ticket === episode.current && admission.retained()) setIssue(m.subject_section_failed());
    } finally {
      if (admission.retained()) setPending(false);
    }
  }
  const holders = plan.map(({ destination }) => destination.holderId);
  const statements = plan.map(({ destination }) => destination.statement);
  const name = ({ entry }: Item) =>
    shortenIdentifier(entry.destination.holderId, holders) +
    ' · ' +
    shortenIdentifier(entry.destination.statement, statements);
  const peers = identityPeers(
    items.flatMap(({ entry, reviewed }) =>
      reviewed?.state === 'available'
        ? [{ statement: reviewed.statement, label: chapterDestination(entry.subjectId, reviewed).label }]
        : [],
    ),
    (item) => item.statement,
    (item) => [item.label],
  );
  return (
    <section className="min-w-0 space-y-3 border-t pt-5">
      <h2 className="font-medium">{copy.importPlan}</h2>
      <p className="text-muted-foreground">{copy.intro}</p>
      <Input
        type="file"
        accept=".json,application/json"
        aria-label={copy.importPlan}
        disabled={pending}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          if (file) void read(file);
          else {
            episode.current++;
            setItems([]);
            setIssue(undefined);
          }
        }}
      />
      {issue && <p role="alert">{issue}</p>}
      {!!items.length && (
        <fieldset disabled={pending} className="min-w-0 space-y-2">
          <PlanOrder
            items={items}
            name={name}
            change={setItems}
            render={(item) => {
              if (!item.reviewed) return <bdi>{name(item)}</bdi>;
              const statement = item.reviewed.state === 'available' && item.reviewed.statement;
              const matches = statement && peers.get(statement);
              return (
                <>
                  <ChapterDestination subjectId={item.entry.subjectId} destination={item.reviewed} />
                  {statement && matches && (
                    <span className="text-xs text-muted-foreground">
                      {m.catalogue_statement_id()} · <bdi>{shortenIdentifier(statement, matches)}</bdi>
                    </span>
                  )}
                </>
              );
            }}
          />
          {!canVerify ? (
            <p>{viewer ? copy.blocked : copy.guest}</p>
          ) : items.every((item) => item.reviewed?.state === 'available' && !item.reviewed.originUnavailable) ? (
            <PlanActions
              plan={plan}
              viewer={viewer}
              title={
                items[0]?.reviewed?.state === 'available' ? (items[0].reviewed.holderTitle ?? copy.plan) : copy.plan
              }
            />
          ) : (
            <Button className="ui-control" type="button" onClick={review}>
              {m.collection_plan_review({ count: items.length })}
            </Button>
          )}
        </fieldset>
      )}
    </section>
  );
}
