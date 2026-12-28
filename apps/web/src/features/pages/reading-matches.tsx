import { AccountAvatar } from '@rezics/ui/account-avatar';
import { initials } from '@rezics/ui/avatar-initials';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, Users } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { advanceTrail, startTrail } from '../../search/visited-pages';
import { useWorkspaceAdmission } from '../../session/reader';
import { accountLookupHref, subjectHref } from '../../subject/subject-href';
import { changeMatchChoice, readMatchPage, type MatchChange } from './reading-match-actions';
import { readingMatchLabels } from './reading-match-labels';

const operations = ['reading_match.list', 'reading_match.mine', 'reading_match.put'] as const;
type Book = { subjectId: string; title: string };
type Props = { locale: string; book?: Book };
type Admission = ReturnType<typeof useWorkspaceAdmission>;
const first = () => ({ cursor: undefined as string | undefined, trail: startTrail(undefined) });

export function ReadingMatches({ subjectId, title, locale }: Book & { locale: string }) {
  return <Entry locale={locale} book={{ subjectId, title }} />;
}

export function ReadingMatchChoices({ locale }: { locale: string }) {
  return <Entry locale={locale} />;
}

function Entry(props: Props) {
  const admission = useWorkspaceAdmission(operations);
  const { subject, observation, dispatch, allowed } = admission.value;
  if (!subject || !allowed[props.book ? 0 : 1]) return null;
  const id = JSON.stringify([subject, observation?.id, dispatch, props.locale, props.book?.subjectId]);
  return <Visit key={id} {...props} admission={admission} viewer={subject} />;
}

type VisitProps = Props & { admission: Admission; viewer: string };
function Visit(props: VisitProps) {
  const { book, locale } = props;
  const copy = readingMatchLabels(locale);
  const opener = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [mine, setMine] = useState(!book);
  const [writing, setWriting] = useState(false);
  return (
    <>
      <Button
        ref={opener}
        type="button"
        variant={book ? 'link' : 'outline'}
        className="h-auto min-h-11 max-w-full whitespace-normal wrap-anywhere"
        aria-haspopup="dialog"
        onClick={() => {
          setMine(!book);
          setOpen(true);
        }}
      >
        <Users aria-hidden="true" />
        {book ? copy.find : copy.mine}
      </Button>
      <ResponsiveDialog
        open={open}
        title={mine ? copy.mine : copy.find}
        description={mine ? copy.manage : book?.title}
        closeLabel={m.library_entry_reading_close({}, { locale: locale as never })}
        onOpenChange={(next) => {
          if (!writing) setOpen(next);
        }}
        finalFocus={() => opener.current ?? false}
      >
        {open && (
          <Panel
            key={String(mine)}
            {...props}
            mine={mine}
            switchView={() => setMine(!mine)}
            writing={writing}
            setWriting={setWriting}
          />
        )}
      </ResponsiveDialog>
    </>
  );
}

function Panel({
  book,
  locale,
  admission: { store, value },
  viewer,
  mine,
  switchView,
  writing,
  setWriting,
}: VisitProps & { mine: boolean; switchView: () => void; writing: boolean; setWriting: (busy: boolean) => void }) {
  const copy = readingMatchLabels(locale);
  const options = { locale: locale as never };
  const title = mine ? copy.mine : copy.find;
  const [page, setPage] = useState(first);
  const [notice, setNotice] = useState<'saved' | 'refused' | MatchChange>();
  const panel = useRef<HTMLDivElement>(null);
  const sending = useRef(false);
  const visitId = useId();
  const writable = value.allowed[2];
  function headers() {
    const current = store.headers(viewer);
    if (!current || store.read() !== value) throw new Error('Reader changed');
    return current;
  }
  const result = useQuery({
    queryKey: [
      'reading-matches',
      visitId,
      viewer,
      value.observation?.id,
      ...value.dispatch,
      locale,
      mine,
      book?.subjectId,
      page.cursor,
    ],
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: 'always',
    queryFn: async ({ signal }) => {
      const response = await readMatchPage({
        data: {
          viewer,
          locale,
          ...(!mine && book ? { subjectId: book.subjectId } : {}),
          ...(page.cursor ? { cursor: page.cursor } : {}),
        },
        headers: headers(),
        signal,
      });
      signal.throwIfAborted();
      if (store.read() !== value) throw new Error('Reader changed');
      return response;
    },
  });
  function reload() {
    if (page.cursor) setPage(first());
    else void result.refetch();
  }
  async function save(change: MatchChange) {
    if (sending.current || !writable || store.read() !== value) return;
    sending.current = true;
    setWriting(true);
    setNotice(undefined);
    try {
      const status = await changeMatchChoice({ data: { ...change, viewer, locale }, headers: headers() });
      if (store.read() !== value) return;
      setNotice(status === 'uncertain' ? change : status);
      if (status !== 'uncertain') reload();
    } catch {
      if (store.read() === value) setNotice(change);
    } finally {
      sending.current = false;
      setWriting(false);
      panel.current?.focus();
    }
  }
  function button(subjectId: string, revision: string, seeking: boolean, name?: string) {
    return (
      writable && (
        <Button
          type="button"
          variant={seeking ? 'default' : 'outline'}
          className="h-auto min-h-11 max-w-full whitespace-normal"
          aria-label={name ? copy.stop + ' · ' + name : undefined}
          onClick={() =>
            void save({ choice: { subjectId, seeking, expectedRevision: revision }, key: crypto.randomUUID() })
          }
        >
          {seeking ? copy.start : copy.stop}
        </Button>
      )
    );
  }
  const data = result.data;
  const peers =
    data?.kind === 'mine'
      ? identityPeers(
          data.choices,
          (item) => item.subjectId,
          (item) => [item.title],
        )
      : undefined;
  const alternate = book && value.allowed[1] && (
    <Button
      type="button"
      variant="link"
      className="h-auto min-h-11 max-w-full whitespace-normal px-1"
      onClick={switchView}
    >
      {mine ? copy.find : copy.mine}
    </Button>
  );
  return (
    <div
      ref={panel}
      tabIndex={-1}
      className="grid min-w-0 gap-3 text-sm wrap-anywhere"
      aria-busy={writing || result.isFetching}
    >
      {typeof notice === 'string' && <p role="status">{copy[notice]}</p>}
      {typeof notice === 'object' ? (
        <div role="alert" className="flex flex-wrap gap-2">
          <p>{copy.uncertain}</p>
          <Button type="button" onClick={() => void save(notice)}>
            {m.subject_section_retry({}, options)}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setNotice(undefined);
              reload();
            }}
          >
            {m.library_subject_reload({}, options)}
          </Button>
        </div>
      ) : writing || result.isFetching ? (
        <p role="status">{m.candidate_loading({}, options)}</p>
      ) : result.isError || !data ? (
        <div role="alert" className="flex flex-wrap items-center gap-2">
          {copy.unavailable}
          <Button type="button" variant="outline" onClick={reload}>
            {m.library_subject_reload({}, options)}
          </Button>
          {alternate}
        </div>
      ) : (
        <>
          {data.kind === 'mine' ? (
            data.choices.length ? (
              <ul className="min-w-0 divide-y">
                {data.choices.map(({ subjectId, revision, title }) => (
                  <li key={subjectId} className="flex min-w-0 flex-wrap items-center justify-between gap-2 py-2">
                    <div className="min-w-0 flex-1">
                      {title ? (
                        <a
                          href={subjectHref({ id: subjectId, label: title }, locale).href}
                          className="font-medium underline underline-offset-4"
                        >
                          {title}
                        </a>
                      ) : (
                        copy.missing
                      )}
                      {(!title || peers?.has(subjectId)) && (
                        <>
                          {' '}
                          · <ResourceIdentifier value={subjectId} peers={peers?.get(subjectId)} locale={locale} />
                        </>
                      )}
                    </div>
                    {button(
                      subjectId,
                      revision,
                      false,
                      title && !peers?.has(subjectId) ? title : shortenIdentifier(subjectId, peers?.get(subjectId)),
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p role="status">{copy.none}</p>
            )
          ) : (
            <>
              <p>{data.eligible ? (data.seeking ? copy.active : copy.consent) : copy.hidden}</p>
              <div className={data.seeking ? 'flex flex-wrap items-center gap-x-3' : 'grid gap-1'}>
                {(data.seeking || data.eligible) && button(data.subjectId, data.revision, !data.seeking)}
                {alternate}
              </div>
              {data.seeking &&
                data.eligible &&
                (data.records.length ? (
                  <ul aria-label={copy.find} className="min-w-0 divide-y">
                    {data.records.map(({ accountId, displayName, handle }) => {
                      const href = accountLookupHref(locale, handle);
                      return (
                        href && (
                          <li key={accountId}>
                            <a
                              href={href}
                              target="_blank"
                              rel="noreferrer"
                              className="group flex min-h-11 min-w-0 items-center gap-3 py-2"
                            >
                              <AccountAvatar accountId={accountId} size="default">
                                {initials(displayName || handle)}
                              </AccountAvatar>
                              <span className="min-w-0 flex-1">
                                {displayName && (
                                  <bdi className="me-2 font-medium group-hover:underline">{displayName}</bdi>
                                )}
                                <bdi className="text-muted-foreground">@{handle}</bdi>
                              </span>
                              <ArrowUpRight aria-hidden="true" className="size-4" />
                            </a>
                          </li>
                        )
                      );
                    })}
                  </ul>
                ) : (
                  <p role="status">{copy.empty}</p>
                ))}
            </>
          )}
          <VisitedPageNavigation
            current={page.cursor}
            offered={data.next}
            section={title}
            locale={locale}
            trail={page.trail}
            onSelect={(cursor, move) => {
              setNotice(undefined);
              setPage({ cursor, trail: advanceTrail(page.trail, page.cursor, cursor, move) });
              panel.current?.scrollIntoView({ block: 'start' });
              panel.current?.focus({ preventScroll: true });
            }}
          />
          {mine && alternate}
        </>
      )}
    </div>
  );
}
