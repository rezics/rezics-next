import { passageLocation } from './passage';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { ArrowLeft, ArrowLeftRight, FileDown, FolderOpen } from 'lucide-react';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import { downloadLocalBlob } from '../../../shell/local-download';
import { productName } from '../../../shell/product-navigation';
import { chapterMarkers } from './chapters';
import { comparePassages } from './history';
import { markerCopy } from './marker-copy';
import { openProject, type Row } from './project';
import { line } from './render';

type Copy = { name: string; project: Awaited<ReturnType<typeof openProject>> };
type Slot = Copy | 'loading' | 'invalid' | undefined;

type Passage = NonNullable<ReturnType<typeof comparePassages>['pairs'][number]['before']>;
export type ProjectMarker = {
  before: Copy;
  after: Copy;
  original: Passage & { marker: NonNullable<Passage['marker']> };
  revised: Passage | undefined;
  redirected: string | undefined;
};

type Locate = {
  current: ProjectMarker | undefined;
  back: string;
  action: (item: ProjectMarker) => ReactNode;
};

export function ProjectReview({ locale, close, locate }: { locale: Locale; close: () => void; locate?: Locate }) {
  const o = { locale };
  const [before, setBefore] = useState<Slot>(locate?.current?.before);
  const [after, setAfter] = useState<Slot>(locate?.current?.after);
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'start' });
  }, []);
  return (
    <section className="mx-auto grid w-full min-w-0 max-w-4xl gap-4 wrap-anywhere">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 ref={heading} tabIndex={-1} className="scroll-mt-24 text-xl font-semibold tracking-tight outline-none">
          {locate ? markerCopy[locale].title : m.cite_history_compare({}, o)}
        </h2>
        <Button type="button" variant="ghost" className="ui-control" onClick={close}>
          <ArrowLeft aria-hidden />
          {locate?.back ?? m.access_review_edit({}, o)}
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">{locate ? markerCopy[locale].files : m.cite_history_local({}, o)}</p>
      <div className="grid min-w-0 items-start gap-3 sm:grid-cols-2">
        <FileChoice label={m.collection_review_before({}, o)} slot={before} set={setBefore} locale={locale} />
        <FileChoice label={m.collection_review_after({}, o)} slot={after} set={setAfter} locale={locale} />
      </div>
      {typeof before === 'object' && typeof after === 'object' && (
        <Review
          before={before}
          after={after}
          locale={locale}
          locate={locate}
          swap={() => {
            setBefore(after);
            setAfter(before);
          }}
        />
      )}
    </section>
  );
}

function FileChoice({
  label,
  slot,
  set,
  locale,
}: {
  label: string;
  slot: Slot;
  set: (value: Slot) => void;
  locale: Locale;
}) {
  const o = { locale };
  const file = useRef<HTMLInputElement>(null);
  async function choose(input: File) {
    set('loading');
    try {
      set({ name: line(input.name), project: await openProject(input) });
    } catch {
      set('invalid');
    }
  }
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <input
        hidden
        ref={file}
        type="file"
        accept=".json,application/json"
        onChange={(event) => {
          const selected = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (selected) void choose(selected);
        }}
      />
      <Button
        className="ui-control"
        type="button"
        variant="outline"
        aria-disabled={slot === 'loading'}
        onClick={() => slot !== 'loading' && file.current?.click()}
      >
        <FolderOpen aria-hidden />
        {label}
      </Button>
      {slot === 'invalid' ? (
        <p className="text-destructive" role="alert">
          {m.cite_invalid_file({ product: productName('cite', locale) }, o)}
        </p>
      ) : (
        <span role="status" className="min-w-0 flex-1">
          {slot === 'loading' ? m.candidate_loading({}, o) : slot && <bdi>{slot.name}</bdi>}
        </span>
      )}
    </div>
  );
}

export function projectCredits(row: Row, locale: Locale) {
  const o = { locale };
  return row.authors
    ?.map((author) =>
      'literal' in author
        ? `${m.cite_author_literal({}, o)} · ${author.literal}`
        : `${m.cite_author_family({}, o)} · ${author.family} / ${m.cite_author_given({}, o)} · ${author.given}`,
    )
    .join('\n');
}

function Review({
  before,
  after,
  locale,
  swap,
  locate,
}: {
  before: Copy;
  after: Copy;
  locale: Locale;
  swap: () => void;
  locate: Locate | undefined;
}) {
  const o = { locale };
  const [failed, setFailed] = useState(false);
  const { reassigned, pairs } = comparePassages(
    before.project.citations,
    after.project.citations,
    before.project.chapters,
    after.project.chapters,
  );
  const ordered = !!before.project.chapters || !!after.project.chapters;
  function sequence({ project: { citations, chapters } }: Copy) {
    const markers = chapterMarkers(citations, chapters);
    let position = 0;
    return (chapters ?? [{ title: '', passages: citations.map((_, i) => i + 1) }])
      .flatMap(({ title, passages }, i) => [
        chapters
          ? [m.cite_draft_chapter({ number: i + 1 }, o), title].filter(Boolean).join(' · ')
          : m.cite_merge_current({}, o),
        ...passages.map((slot) => '#' + slot + ' ' + markers[position++]!.text),
      ])
      .join('\n');
  }
  const sequences = ordered ? [sequence(before), sequence(after)] : [];
  const layoutChanged = sequences[0] !== sequences[1];
  const labels = {
    uses: m.cite_draft_order({}, o),
    added: m.package_project_added({}, o),
    removed: m.package_project_removed({}, o),
    number: m.cite_history_number({}, o),
    position: m.cite_history_position({}, o),
    authors: m.cite_history_credit({}, o),
    location: m.cite_history_location({}, o),
    revision: m.cite_history_revision({}, o),
    review: m.cite_history_review({}, o),
  };
  const from = m.collection_review_before({}, o);
  const to = m.collection_review_after({}, o);
  const scope = m.cite_history_scope({}, o);
  const redirected = m.cite_history_redirected({}, o);
  const ids = reassigned.flatMap((item) => [item.before, item.after]);
  const numberChanges = reassigned.map(
    ({ number, before, after }) => `[${number}]  ${shortenIdentifier(before, ids)} → ${shortenIdentifier(after, ids)}`,
  );
  const numbering = (copy: Copy) =>
    copy.project.numbered ? m.cite_history_numbered({}, o) : m.cite_history_unnumbered({}, o);
  const preference =
    before.project.numbered !== after.project.numbered
      ? `${m.editor_preferences_plain({}, o)} · ${numbering(before)} → ${numbering(after)}`
      : '';
  const entries = pairs.map(({ before, after, differences }) => {
    const id = (before ?? after)!.id;
    const title = differences.map((key) => labels[key]).join(' · ');
    const sides = [before, after].map(
      (row, index) =>
        row && {
          label: index === 0 ? from : to,
          marker:
            row.marker?.text ??
            [m.cite_draft_unused({}, o), passageLocation(row) || m.cite_inline_whole({}, o)].join(' · '),
          detail: [
            `#${row.position}`,
            ordered && m.cite_draft_uses({ count: row.uses.length }, o),
            m.changes_revision({ revision: String(row.revision) }, o),
            row.review && m.reporter_status_pending({}, o),
          ]
            .filter(Boolean)
            .join(' · '),
          names: projectCredits(row, locale),
        },
    );
    return { id, title, sides, pending: before?.review || after?.review, original: before, revised: after };
  });
  const changed = entries.filter((entry) => entry.title || entry.pending);
  const same = entries.filter((entry) => !entry.title && !entry.pending);
  const summary =
    changed.length || preference || layoutChanged
      ? m.cite_history_check({ count: changed.length }, o)
      : m.cite_history_same({}, o);
  function download() {
    const report = [
      m.cite_history_compare({}, o),
      `${from} · ${before.name} · ${numbering(before)}`,
      `${to} · ${after.name} · ${numbering(after)}`,
      scope,
      ...sequences.map((text, i) => (i === 0 ? from : to) + ' · ' + m.cite_draft_order({}, o) + '\n' + text),
      ...(numberChanges.length
        ? [redirected, ...reassigned.map((item) => `[${item.number}] ${item.before} → ${item.after}`)]
        : []),
      summary,
      ...entries.map(({ id, title, sides }) =>
        [
          '',
          title || m.asset_versions_same({}, o),
          id,
          ...sides.map(
            (side) => side && [side.label, side.marker, side.detail, side.names].filter(Boolean).join(' · '),
          ),
        ]
          .filter((part) => part !== undefined)
          .join('\n'),
      ),
    ];
    try {
      setFailed(false);
      downloadLocalBlob(
        new Blob([report.join('\n') + '\n'], { type: 'text/plain;charset=utf-8' }),
        'citation-review.txt',
      );
    } catch {
      setFailed(true);
    }
  }
  function rows(items: typeof entries) {
    return (
      <ul className="divide-y">
        {items.map(({ id, title, sides, original, revised }, index) => (
          <li className="space-y-2 py-3" key={index}>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              {title && <h4 className="font-semibold">{title}</h4>}
              <code dir="ltr" className="font-mono text-xs text-muted-foreground select-all">
                {id}
              </code>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 sm:gap-3">
              {sides.map(
                (side, i) =>
                  side && (
                    <div key={i} className={i ? 'min-w-0 sm:col-start-2' : 'min-w-0'}>
                      <p className="flex flex-wrap items-baseline gap-x-2">
                        <span className="text-muted-foreground">{side.label}</span>
                        <bdi dir="ltr" className="text-base font-semibold whitespace-pre-wrap select-all">
                          {side.marker}
                        </bdi>
                        <span className="text-muted-foreground">{side.detail}</span>
                      </p>
                      {side.names && (
                        <p className="whitespace-pre-wrap">
                          <bdi>{side.names}</bdi>
                        </p>
                      )}
                      {i === 0 &&
                        locate &&
                        original?.marker &&
                        locate.action({
                          before,
                          after,
                          original: { ...original, marker: original.marker },
                          revised,
                          redirected: reassigned.find((entry) => entry.before === original.id)?.after,
                        })}
                    </div>
                  ),
              )}
            </div>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <div className="grid min-w-0 gap-3 text-sm">
      <div className="flex flex-wrap gap-2">
        <Button type="button" className="ui-control" onClick={download}>
          <FileDown aria-hidden />
          {m.cite_history_download({}, o)}
        </Button>
        <Button type="button" variant="ghost" className="ui-control" onClick={swap}>
          <ArrowLeftRight aria-hidden />
          {m.subject_compare_swap({}, o)}
        </Button>
      </div>
      {failed && <p role="alert">{m.literary_reader_citation_download_failed({}, o)}</p>}
      <p>{locate ? markerCopy[locale].scope : scope}</p>
      {!locate && <p className="text-muted-foreground">{markerCopy[locale].studio}</p>}
      {ordered && (
        <NativeDisclosure open={layoutChanged} label={m.cite_draft_order({}, o)}>
          <div className="grid min-w-0 gap-3 sm:grid-cols-2">
            {sequences.map((text, i) => (
              <div key={i} className="min-w-0">
                <h3 className="font-medium">{i === 0 ? from : to}</h3>
                <p className="max-h-[32dvh] overflow-y-auto whitespace-pre-wrap tabular-nums">{text}</p>
              </div>
            ))}
          </div>
        </NativeDisclosure>
      )}
      {numberChanges.length > 0 && (
        <div className="space-y-1 rounded-lg bg-muted p-3">
          <h3 className="font-semibold">{redirected}</h3>
          <ul className="grid gap-x-3 gap-y-1 font-mono text-xs sm:grid-cols-2">
            {numberChanges.map((item) => (
              <li key={item} dir="ltr">
                {item}
              </li>
            ))}
          </ul>
        </div>
      )}
      {preference && <p className="font-medium">{preference}</p>}
      <div>
        <h3 className="border-b pb-2 text-lg font-semibold" role="status">
          {summary}
        </h3>
        {rows(changed)}
        {same.length > 0 && (
          <NativeDisclosure label={m.cite_history_unchanged({ count: same.length }, o)}>{rows(same)}</NativeDisclosure>
        )}
      </div>
    </div>
  );
}
