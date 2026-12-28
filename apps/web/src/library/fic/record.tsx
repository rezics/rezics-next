import type { FicItem } from '@rezics/operations/fic';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { ArrowDown } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { getLocale } from '../../paraglide/runtime.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { subjectHref } from '../../subject/subject-href';
import { FicCardStatus } from './community';
import { ficCopy } from './copy';
import type { ReadingMatches } from './discovery';
import { editCopy } from './edit-copy';
import { FicEditor } from './editor';
import { ficDraft, ficReadiness } from './model';
import { FicOriginalLinks, formatFicPoint } from './point';
import { Position, QuickProgress } from './quick-progress';
import { readCopy } from './read-copy';
import { ReadingHistory } from './readings';
import { ReadingTextPreview } from '../reading-text-preview';
import { sourceCopy } from './source-copy';
import { FicDestination } from './source-notice';
import { covered } from './today';
import { control, useFic, useFicEdit, useFicVersion } from './visit';

type Selection = { notes?: ReadingMatches | undefined; close: () => void };

export function FicRecord({ id, notes, close }: Selection & { id: string }) {
  const { refresh } = useFic();
  const result = useFicVersion(id);
  const locale = getLocale();
  if (!result) return <p role="status">{readCopy[locale].loading}</p>;
  if (!result.item)
    return (
      <div className="space-y-2">
        <p role="alert">{result.error}</p>
        <Button type="button" className={control} variant="outline" onClick={refresh}>
          {ficCopy[locale].retry}
        </Button>
      </div>
    );
  return <Version key={id + ':' + result.item.revision} item={result.item} notes={notes} close={close} />;
}

function Version({ item, notes, close }: Selection & { item: FicItem }) {
  const { refresh, viewer } = useFic();
  const [mode, setMode] = useState<'edit' | 'progress' | 'delete'>();
  const [show, reveal] = useState(false);
  const jumpToNotes = useRef<() => void>(null);
  const locale = getLocale();
  const text = ficCopy[locale];
  const copy = readCopy[locale];
  const edit = editCopy[locale];
  const hidden = covered(item) && !show;
  const matches = !hidden && notes?.revision === item.revision ? notes.indices : undefined;
  const back = () => setMode(undefined);
  if (mode === 'edit') return <FicEditor item={item} close={back} saved={back} reload={refresh} />;
  return (
    <section className="max-w-2xl min-w-0 space-y-5">
      <header className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="min-w-0 text-2xl font-semibold tracking-tight">
            <bdi>{hidden ? copy.held : item.label}</bdi>
          </h2>
          <ResourceIdentifier value={item.id} label={edit.own} />
        </div>
        {!hidden && (item.author || item.version) && (
          <p className="text-base">
            <bdi>{[item.author, item.version].filter(Boolean).join(' · ')}</bdi>
          </p>
        )}
        {item.waiting && (
          <div className="space-y-2 border-s-2 ps-3">
            <p className="font-medium">
              {ficReadiness(item) === 'ready' ? copy.ready : text[ficReadiness(item)]} ·{' '}
              <bdi>{formatFicPoint(item.waiting, locale)}</bdi>
            </p>
            <FicOriginalLinks waiting={item.waiting} canon={item.canon} />
            {covered(item) && (
              <Button type="button" variant="outline" className={control} onClick={() => reveal(!show)}>
                {show ? edit.hide : edit.reveal}
              </Button>
            )}
          </div>
        )}
        <Position item={item} />
        {matches ? (
          <Button type="button" variant="outline" className={control} onClick={() => jumpToNotes.current?.()}>
            {text.readingNotes} · {matches.length}
            <ArrowDown aria-hidden className="size-4" />
          </Button>
        ) : !hidden && notes ? (
          <p role="status" className="text-muted-foreground">
            {text.notesChanged}
          </p>
        ) : null}
      </header>
      {!hidden && item.reason && (
        <p className="text-base leading-relaxed whitespace-pre-wrap" dir="auto">
          {item.reason}
        </p>
      )}
      {!hidden && item.source && <FicDestination source={item.source} primary />}
      {mode === 'progress' ? (
        <QuickProgress item={item} close={back} />
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            className={control}
            variant={hidden || !item.source ? 'default' : 'outline'}
            onClick={() => setMode('progress')}
          >
            {copy.progress}
          </Button>
          {!hidden && (
            <Button type="button" className={control} variant="outline" onClick={() => setMode('edit')}>
              {copy.edit}
            </Button>
          )}
        </div>
      )}
      {viewer && !!item.postIds?.length && <Links item={item} viewer={viewer} />}
      {!hidden && (
        <>
          {(item.note || item.rating) && (
            <div className="grid min-w-0 gap-2">
              {item.note && (
                <div>
                  <h3 className="font-semibold">{text.note}</h3>
                  <p className="mt-1 leading-relaxed whitespace-pre-wrap" dir="auto">
                    {item.note}
                  </p>
                </div>
              )}
              {item.rating && (
                <p>
                  {text.rating} · {item.rating} / 5
                </p>
              )}
            </div>
          )}
          {item.source && <ThankYou />}
          <Facts item={item} />
          <ReadingHistory item={item} jumpToNotes={jumpToNotes} matches={matches} progressOpen={mode === 'progress'} />
        </>
      )}
      {mode === 'delete' ? (
        <Remove item={item} close={back} done={close} />
      ) : (
        <Button type="button" className={control} variant="ghost" onClick={() => setMode('delete')}>
          {edit.delete}
        </Button>
      )}
    </section>
  );
}

function ThankYou() {
  const { shelf } = useFic();
  const labels = sourceCopy[getLocale()];
  const [draft, write] = useState<string>(labels.greeting);
  const preview = useRef<HTMLTextAreaElement>(null);
  return (
    <NativeDisclosure label={labels.thanks}>
      <ReadingTextPreview
        label={labels.thanks}
        notice={labels.personal}
        preview={preview}
        text={draft}
        edit={write}
        current={() => shelf.isCurrent() && !!preview.current?.isConnected}
      />
    </NativeDisclosure>
  );
}

function Remove({
  item,
  done,
  close,
  postId,
}: {
  item: FicItem;
  done: () => void;
  close: () => void;
  postId?: string;
}) {
  const locale = getLocale();
  const text = ficCopy[locale];
  const copy = readCopy[locale];
  const edit = editCopy[locale];
  const { save, busy, issue, failure } = useFicEdit();
  const { refresh } = useFic();
  function confirm() {
    if (!postId) {
      void save({ item, draft: null }, done);
      return;
    }
    const { postIds, ...draft } = ficDraft(item);
    const keep = postIds?.filter((id) => id !== postId);
    void save({ item, draft: keep?.length ? { ...draft, postIds: keep } : draft }, done);
  }
  return (
    <div className="space-y-2 border-s-2 ps-3">
      <p className="font-semibold">{postId ? copy.unlink : edit.delete}</p>
      {!postId && <p className="leading-relaxed">{edit.consequence}</p>}
      {issue && (
        <p role="alert" className="text-destructive">
          {issue}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {failure === 'changed' ? (
          <Button type="button" className={control} onClick={refresh}>
            {copy.reload}
          </Button>
        ) : (
          <Button type="button" variant="destructive" className={control} disabled={busy} onClick={confirm}>
            {failure === 'unknown' ? text.retry : edit.confirm}
          </Button>
        )}
        <Button type="button" className={control} variant="outline" disabled={busy} onClick={close}>
          {text.cancel}
        </Button>
      </div>
    </div>
  );
}

function Links({ item, viewer }: { item: FicItem; viewer: string }) {
  const { shelf, openPost } = useFic();
  const [count, more] = useState(3);
  const [unlink, select] = useState<string>();
  const locale = getLocale();
  const copy = readCopy[locale];
  const ids = item.postIds ?? [];
  const cancel = () => select(undefined);
  return (
    <section className="space-y-1">
      <h3 className="font-semibold">
        {copy.groups} · {ids.length}
      </h3>
      <ul className="divide-y border-y">
        {ids.slice(0, count).map((postId) => (
          <li className="space-y-1 py-2" key={postId}>
            <FicCardStatus
              versionId={item.id}
              viewer={viewer}
              postId={postId}
              canon={item.canon}
              isCurrent={shelf.isCurrent}
              onOpen={(id) => openPost(id, item.id)}
            />
            <div className="flex flex-wrap items-center gap-2">
              <ResourceIdentifier value={postId} peers={ids} label={copy.groups} />
              {unlink === postId ? (
                <Remove item={item} postId={postId} close={cancel} done={cancel} />
              ) : (
                <Button className={control} type="button" variant="ghost" onClick={() => select(postId)}>
                  {copy.unlink}
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {ids.length > count && (
        <Button type="button" variant="outline" className={control} onClick={() => more(count + 3)}>
          {ficCopy[locale].more}
        </Button>
      )}
    </section>
  );
}

function Facts({ item }: { item: FicItem }) {
  const locale = getLocale();
  const text = ficCopy[locale];
  const edit = editCopy[locale];
  const link = (id: string, label: string) => (
    <a
      key={id}
      href={subjectHref({ id, label: '' }, locale).href}
      target="_blank"
      rel="noreferrer"
      className="ui-control me-2 inline-flex items-center text-destination underline"
    >
      {label}
    </a>
  );
  const facts: [string, ReactNode][] = [
    [text.fandom, item.fandom],
    [text.language, item.language],
    [text.completion, item.completion && text[item.completion]],
    [text.chapters, item.chapters?.toLocaleString(locale)],
    [text.words, item.words?.toLocaleString(locale)],
    [text.characters, item.characters?.join(' · ')],
    [text.relationship, item.relationship],
    [text.tags, item.tags?.join(' · ')],
    [text.warnings, item.warnings === undefined ? text.unknownWarnings : item.warnings.join(' · ') || text.noWarnings],
    [
      edit.records,
      <>
        {item.subjectId && link(item.subjectId, edit.work)}
        {item.fandomId && link(item.fandomId, edit.original)}
        {item.characterIds?.map((id, i) => link(id, edit.people + ' ' + (i + 1)))}
      </>,
    ],
  ];
  return (
    <NativeDisclosure label={edit.version + ' · ' + text.tags}>
      <dl className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] items-baseline gap-2">
        {facts.map(([label, value]) =>
          value && (label !== edit.records || item.subjectId || item.fandomId || item.characterIds?.length) ? (
            <div className="contents" key={label}>
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="min-w-0">
                <bdi>{value}</bdi>
              </dd>
            </div>
          ) : null,
        )}
      </dl>
    </NativeDisclosure>
  );
}
