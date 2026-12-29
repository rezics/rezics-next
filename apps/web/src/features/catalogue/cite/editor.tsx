import type { VideoReference } from '@rezics/document/snapshot';
import { PassageFields } from '../../../video/passage-fields';
import { passageReference, type Passage } from '../../../video/passage';
import { hasVideoFragment, pastedVideoLink, videoLinkChoice, type VideoChoice } from '../../../video/pasted-link';
import { passageKey, passagePath, videoSource } from './passage';
import { useId, useState, type ReactNode } from 'react';
import { EntityPicker } from '@rezics/ui/entity-picker';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { ArrowUpRight, Plus } from 'lucide-react';
import { coverSrc } from '../../../media/cover-src';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import { entryFeedback, entryInput, type EntryChoice, type EntryFeedback } from '../entry-lookup';
import { AuthorFields } from './author-fields';
import { prepareAuthors, type Author } from './authors';
import type { Filter, Finder } from './find';
import { editionLength, formatCitation, line, needsAuthors, validLocation } from './format';
import { CitationPreview, LocationField } from './preview';
import type { Row } from './project';
import type { Source } from './source';

export function FinderField({
  locale,
  find,
  choose,
  action,
}: {
  locale: Locale;
  action?: ReactNode;
  find: Finder;
  choose: (id: string, isbn?: string, video?: VideoReference) => void;
}) {
  const o = { locale };
  const id = useId();
  const [filter, setFilter] = useState<Filter>('all');
  const [feedback, setFeedback] = useState<EntryFeedback>();
  return (
    <div className="grid min-w-0 gap-3">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold tracking-tight">
          <label htmlFor={id}>{m.cite_find({}, o)}</label>
        </h2>
        {action}
      </div>
      <div className="flex flex-wrap gap-1">
        {(['all', 'bf:Instance', 'schema:MusicRecording', 'video'] as const).map((kind) => (
          <Button
            key={kind}
            variant={kind === filter ? 'secondary' : 'ghost'}
            size="sm"
            className="ui-control-sm"
            type="button"
            aria-pressed={filter === kind}
            onClick={() => {
              if (kind !== filter) setFeedback(undefined);
              setFilter(kind);
              requestAnimationFrame(() => document.getElementById(id)?.focus());
            }}
          >
            {kind === 'all'
              ? m.library_state_all({}, o)
              : kind === 'bf:Instance'
                ? m.bd_list_edition({}, o)
                : kind === 'video'
                  ? m.subject_gallery_video({}, o)
                  : m.discovery_work_context_kind_recording({}, o)}
          </Button>
        ))}
      </div>
      <div className="min-w-0" onChange={() => setFeedback(undefined)}>
        <EntityPicker
          key={filter}
          inlineResults
          inputId={id}
          validationMessage={feedback?.validation}
          label={m.cite_find({}, o)}
          placeholder={filter === 'video' ? m.document_video_find({}, o) : m.cite_hint({}, o)}
          value={[]}
          src={coverSrc}
          className="[&_[role=option]_.line-clamp-2]:line-clamp-none"
          canSearchAll={(text) => !hasVideoFragment(text) && entryInput(text).kind === 'name'}
          searchPage={find.page && ((text, signal, cursor) => find.page!(text, signal, cursor, filter))}
          search={async (text, signal) => {
            const link = hasVideoFragment(text) ? pastedVideoLink(text) : undefined;
            if (link === null) {
              setFeedback({ validation: m.document_video_link_invalid({}, o) });
              return [];
            }
            const result = await find(link?.subjectId ?? text, filter, signal);
            signal.throwIfAborted();
            const editions = result.kind === 'ready' && result.items.length > 1 && result.items[0]?.isbn;
            const message = entryFeedback(result, locale);
            setFeedback(message ?? (editions ? { notice: m.literary_edition_choose({}, o) } : undefined));
            if (message?.validation) return [];
            if (result.kind !== 'ready') throw new Error('Citation lookup unavailable');
            if (link) {
              const choice = videoLinkChoice(result.items[0], link);
              if (choice) return [choice];
              setFeedback({ validation: m.document_video_unavailable({}, o) });
              return [];
            }
            return result.items;
          }}
          onValueChange={([choice]: (EntryChoice & VideoChoice)[]) => {
            if (!choice) return;
            // Explicitly choosing the whole work also replaces a previous pin on that same work.
            const video = choice.video ?? (choice.types.some(videoSource) ? { subjectId: choice.id } : undefined);
            choose(choice.id, choice.isbn, video);
          }}
        />
      </div>
      {feedback?.notice && (
        <p className="text-sm" role="status">
          {feedback.notice}
        </p>
      )}
      {!feedback && (
        <p className="text-sm text-muted-foreground">
          {filter === 'video' ? m.cite_video_search_help({}, o) : m.cite_search_help({}, o)}
        </p>
      )}
    </div>
  );
}

function Evidence({ source, locale }: { source: Source; locale: Locale }) {
  const o = { locale };
  const tab = (
    <>
      <ArrowUpRight aria-hidden className="size-4" />
      <span className="sr-only">{m.catalogue_context_new_tab({}, o)}</span>
    </>
  );
  return (
    <div className="min-w-0 space-y-1 text-sm">
      <div className="flex flex-wrap items-center gap-x-4">
        <a
          href={source.path}
          target="_blank"
          rel="noopener noreferrer"
          className="ui-touch-target inline-flex items-center gap-1 underline underline-offset-4"
        >
          {m.identity_intake_open({}, o)}
          {tab}
        </a>
        <a
          href={source.sourcesHref}
          target="_blank"
          rel="noopener noreferrer"
          className="ui-touch-target inline-flex items-center gap-1 underline underline-offset-4"
        >
          {m.subject_sources({}, o)}
          {tab}
        </a>
      </div>
      {source.missing.length > 0 && (
        <p className="text-muted-foreground">
          {m.cite_missing(
            { fields: new Intl.ListFormat(locale).format(source.missing.map((field) => field.label)) },
            o,
          )}
        </p>
      )}
      {source.evidence.length > 0 && (
        <NativeDisclosure label={m.cite_evidence({}, o)}>
          <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2 gap-y-1">
            {source.evidence.map(({ label, supported, total }, index) => (
              <div key={index} className="contents">
                <dt>{label}</dt>
                <dd className="tabular-nums">
                  {supported} / {total}
                </dd>
              </div>
            ))}
          </dl>
        </NativeDisclosure>
      )}
    </div>
  );
}

export type ExportReturn = 'csl' | 'bib' | { position: number; focus: 'authors' | 'location'; bibliography?: boolean };

export type Draft = {
  id: string;
  isbn?: string | undefined;
  source?: Source | null;
  location: string;
  locationSource: string;
  passage?: Passage | undefined;
  position: number | null;
  authors: Author[];
  returnTo?: ExportReturn | undefined;
};

export function Editor({
  locale,
  origin,
  draft,
  rows,
  change,
  changeAuthors,
  changePassage,
  save,
  replace,
  cancel,
  retry,
}: {
  locale: Locale;
  origin: string;
  draft: Draft;
  rows: Row[];
  change: (location: string) => void;
  changeAuthors: (authors: Author[]) => void;
  changePassage?: (passage?: Passage) => void;
  save: (source: Source, location: string, authors: Author[], video?: VideoReference) => void;
  replace?: () => void;
  cancel: () => void;
  retry: () => void;
}) {
  const o = { locale };
  const { source, location, position, passage } = draft;
  const playable = !!source && videoSource(source.subjectType);
  const video = passage ? (playable ? passageReference(draft.id, passage) : null) : undefined;
  const transferred = draft.locationSource !== draft.id && !!line(location);
  const authors = prepareAuthors(draft.authors);
  const changed =
    JSON.stringify(draft.authors) !== JSON.stringify(rows.find((row) => row.id === draft.id)?.authors ?? []);
  const conflict = !!source && !!draft.authors.length && !needsAuthors(source);
  const incomplete = draft.authors.some((a) => ('literal' in a ? !line(a.literal) : !line(a.family) || !line(a.given)));
  const preview =
    source &&
    !transferred &&
    !conflict &&
    authors &&
    video !== null &&
    formatCitation(source, location, locale, origin, authors, video);
  const duplicate = rows.some(
    (row, index) =>
      index !== position &&
      passageKey(row) === passageKey({ id: draft.id, location: line(location), video: video ?? undefined }),
  );
  const submit = () => {
    if (source && preview && authors && video !== null && !duplicate) save(source, line(location), authors, video);
  };
  const previous = position === null ? undefined : rows[position];
  return (
    <section className="grid min-w-0 gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-2 text-sm">
        <span className="text-muted-foreground">
          {source && [source.type, editionLength(source, locale)].filter(Boolean).join(' · ') + ' · '}
          <bdi className="font-mono">
            {shortenIdentifier(
              draft.id,
              rows.map((row) => row.id),
            )}
          </bdi>
        </span>
        <Button className="ui-control-sm" variant="ghost" type="button" size="sm" onClick={cancel}>
          {m.action_cancel({}, o)}
        </Button>
      </div>
      {source ? (
        <>
          <h2 className="text-xl leading-snug font-semibold tracking-tight">
            <bdi>{source.title}</bdi>
          </h2>
          {previous?.review && source.id === previous.id && (
            <p role="status" className="text-sm font-medium">
              {m.cite_changed({}, o)}
            </p>
          )}
          <Evidence source={video ? { ...source, path: passagePath(source.path, video) } : source} locale={locale} />
          {playable && changePassage && (
            <PassageFields key={draft.id} subjectId={draft.id} use="watch" value={passage} change={changePassage} />
          )}
          {passage && !playable && <p role="alert">{m.document_video_unavailable({}, o)}</p>}
        </>
      ) : (
        <div className="space-y-2">
          <p role="alert">{m.cite_unavailable({}, o)}</p>
          <Button type="button" className="ui-control" variant="outline" onClick={retry}>
            {m.asset_model_retry({}, o)}
          </Button>
        </div>
      )}
      <LocationField locale={locale} location={location} onChange={change} onEnter={submit} />
      {conflict && source?.details && <bdi className="whitespace-pre-line text-sm">{source.details}</bdi>}
      {source && (needsAuthors(source) || conflict) && (
        <AuthorFields
          locale={locale}
          entries={draft.authors}
          change={changeAuthors}
          conflict={conflict}
          oversized={!authors && !incomplete}
        />
      )}
      {source && transferred && (
        <div className="grid gap-2 text-sm">
          {source.details && <bdi className="whitespace-pre-line">{source.details}</bdi>}
          <p role="status">{m.cite_location_check({}, o)}</p>
          {!duplicate && validLocation(location) && (
            <Button type="button" variant="outline" className="ui-control w-fit" onClick={() => change(location)}>
              {m.cite_location_keep({}, o)}
            </Button>
          )}
        </div>
      )}
      {source && video !== null && !transferred && !conflict && authors && !preview && validLocation(location) && (
        <p role="alert">{m.subject_citation_unavailable({}, o)}</p>
      )}
      {duplicate && (
        <p role="status" className="text-sm">
          {m.cite_duplicate({}, o)}
        </p>
      )}
      {preview && (
        <CitationPreview
          {...preview}
          locale={locale}
          actions={
            <Button className="ui-control" type="button" disabled={duplicate} onClick={submit}>
              {position === null ? (
                <>
                  <Plus aria-hidden />
                  {m.cite_add({}, o)}
                </>
              ) : (
                m.book_count_save({}, o)
              )}
            </Button>
          }
        />
      )}
      {changed
        ? (authors || incomplete) && (
            <p className="text-sm text-muted-foreground">
              {incomplete ? m.cite_author_required({}, o) : m.cite_author_switch({}, o)}
            </p>
          )
        : replace && (
            <Button type="button" className="ui-control-sm w-fit" variant="link" onClick={replace}>
              {m.geo_annotations_change({}, o)}
            </Button>
          )}
    </section>
  );
}
