import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { documentTextOutsideSpoilers } from '@rezics/document';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { DocumentBody } from '../document-body';
import { m } from '../paraglide/messages.js';
import { ResourceIdentifier } from '../resource-identifier';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import { previewStudioExtension } from './draft-preview';
import type { ChapterUpdates } from './hosted-adapter';
import type { ArrangementEditor } from './manuscript-arrangement';
import { arrangementCopy } from './manuscript-arrangement-copy';
import type { ManuscriptView } from './manuscript-contract';
import { overviewCopy } from './manuscript-overview-copy';
import { updateCopy } from './manuscript-overview-updates-copy';
import { comparePassages, ComparedText } from './manuscript-text-diff';
import { Changed, Denied, type ReleaseComparison } from './release-comparison';
import { workbenchCopy } from './workbench-copy';

const control = 'ui-control min-h-11 h-auto max-w-full whitespace-normal wrap-anywhere';

function address({ catalogueId, documentId, revisionId, sha256 }: ManuscriptView) {
  return { catalogueId, documentId, revisionId, sha256 };
}

// Keep the exact pair the author reviewed and a brief reminder. The full
// documents belong only to the open comparison.
export function reviewedUpdate(
  audit: ReleaseComparison,
  occurrenceId: string,
  source: ManuscriptView,
  head: ManuscriptView,
) {
  const before = documentTextOutsideSpoilers(source.body).join('\n');
  const after = documentTextOutsideSpoilers(head.body).join('\n');
  return {
    update: { occurrenceId, before: address(source), after: address(head) },
    excerpt: before === after ? null : comparePassages(before, after, audit.locale, true, 144),
    savedTitle: head.title,
  };
}
export type ReviewedUpdate = ReturnType<typeof reviewedUpdate>;

export function ReadVersions({
  audit,
  source,
  head,
}: {
  audit: ReleaseComparison;
  source: ManuscriptView;
  head: ManuscriptView;
}) {
  const [open, setOpen] = useState(false);
  const { locale, visit } = audit;
  const desk = overviewCopy(locale);
  return (
    <NativeDisclosure
      label={updateCopy(locale).full}
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open && visit.isCurrent())}
    >
      {open && visit.isCurrent() && (
        <div className="studio-comparison">
          {[source, head].map((version, i) => (
            <section key={version.revisionId} className="min-w-0">
              <h4 className="font-semibold">
                {i === 0 ? desk.outline : desk.saved} · <bdi>{version.title}</bdi>
              </h4>
              <DocumentBody
                document={version.body}
                renderExtension={previewStudioExtension}
                locale={locale}
                visitKey={version.revisionId}
              />
            </section>
          ))}
        </div>
      )}
    </NativeDisclosure>
  );
}

type Phase = 'review' | 'saving' | 'uncertain' | 'changed' | 'denied' | 'saved';

export function ReviewUpdates({
  audit,
  organizer,
  selection,
  back,
  cancel,
}: {
  audit: ReleaseComparison;
  organizer: ArrangementEditor;
  selection: ReadonlyMap<string, ReviewedUpdate>;
  back: () => void;
  cancel: () => void;
}) {
  const { locale, visit, state } = audit;
  const options = { locale };
  const { editor, index } = organizer;
  const rows = index.rows.flatMap(({ placement }) => {
    const accepted = selection.get(placement.occurrenceId);
    return accepted ? [{ place: placement, ...accepted }] : [];
  });
  const copy = updateCopy(locale);
  const add = arrangementCopy(locale);
  const desk = overviewCopy(locale);
  const count = (n: number) => n.toLocaleString(locale);
  const [phase, setPhase] = useState<Phase>('review');
  const [problem, setProblem] = useState<string>();
  const request = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [command] = useState<ChapterUpdates>(() => ({
    catalogueId: state.owner.catalogueId,
    expectedRevision: state.owner.headRevisionId,
    idempotencyKey: crypto.randomUUID(),
    change: {
      kind: 'update-chapters',
      updates: Array.from(selection.values(), ({ update }) => update),
    },
  }));
  const uncertain = phase === 'uncertain';
  const busy = phase === 'saving';
  const obsolete = phase === 'changed' || phase === 'denied';
  const done = phase === 'saved';
  useAuthoringDeparture(
    !done && !obsolete,
    busy || uncertain,
    'update-' + state.owner.catalogueId,
    undefined,
    undefined,
    undefined,
    workbenchCopy[locale].departure,
    (location) => JSON.stringify([location.pathname, location.search]),
  );
  useEffect(() => () => request.current?.abort(), []);
  useLayoutEffect(() => {
    if (!busy) {
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView({ block: 'start' });
    }
  }, [phase, busy]);

  async function save() {
    if (request.current || !visit.isCurrent() || (phase !== 'review' && !uncertain)) return;
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    const active = () => !signal.aborted && visit.isCurrent();
    setPhase('saving');
    setProblem(undefined);
    try {
      // A retry must recover the original receipt even if it already moved the outline.
      if (!uncertain) await audit.verify(signal);
      if (!active()) return;
      const result = await editor.change(command, signal);
      if (!active()) return;
      if (result.ok) setPhase('saved');
      else if (editor.hasUnresolvedCommand()) setPhase('uncertain');
      else if (result.error.kind === 'denied' || result.error.kind === 'withdrawn') setPhase('denied');
      else if (result.error.kind === 'stale') setPhase('changed');
      else {
        setProblem(result.error.message);
        setPhase('review');
      }
    } catch (error) {
      if (!active()) return;
      if (editor.hasUnresolvedCommand()) setPhase('uncertain');
      else if (error instanceof Denied) setPhase('denied');
      else if (error instanceof Changed) setPhase('changed');
      else {
        setProblem(m.studio_workspace_unavailable({}, options));
        setPhase('review');
      }
    } finally {
      request.current = null;
    }
  }

  return (
    <section className="studio-stack" aria-label={copy.start}>
      <h2 ref={heading} tabIndex={-1} className="scroll-mt-20">
        {done ? copy.saved : copy.review} · {count(rows.length)}
      </h2>
      {obsolete ? (
        <p role="alert">{phase === 'changed' ? add.changed : m.studio_visit_ended({}, options)}</p>
      ) : (
        <>
          <p>
            {add.private} {copy.preserve}
          </p>
          <ol className="divide-y">
            {rows.map(({ place, update: { occurrenceId, before, after }, excerpt, savedTitle }) => {
              return (
                <li key={occurrenceId} className="grid gap-2 py-3 wrap-anywhere sm:grid-cols-2">
                  <h3 className="font-semibold sm:col-span-2">
                    #{count(audit.draft.rows.get(occurrenceId)!.number)} <bdi>{place.title}</bdi>
                    {place.defaultLanguage && ' · ' + place.defaultLanguage}
                  </h3>
                  {[
                    { label: copy.before, version: before, passage: excerpt?.before },
                    { label: desk.saved, version: after, passage: excerpt?.after },
                  ].map(({ label, version, passage }) => (
                    <div className="min-w-0" key={label}>
                      <div className="studio-help flex min-w-0 flex-wrap items-center gap-x-2">
                        <span>
                          {label}
                          {version === after && savedTitle !== place.title && (
                            <>
                              {' '}
                              · <bdi>{savedTitle}</bdi>
                            </>
                          )}
                        </span>
                        <ResourceIdentifier label={label} value={version.revisionId} locale={locale} />
                      </div>
                      {passage && <ComparedText runs={passage} />}
                    </div>
                  ))}
                </li>
              );
            })}
          </ol>
          {phase === 'review' && <p className="studio-help">{copy.roles}</p>}
          {busy && <p role="status">{m.studio_draft_point_loading({}, options)}</p>}
          {problem && <p role="alert">{problem}</p>}
          {uncertain && <p role="alert">{m.studio_draft_point_replay_help({}, options)}</p>}
        </>
      )}
      <div className="studio-action-row">
        {done || obsolete ? (
          <Button type="button" className={control} onClick={() => void visit.refresh()}>
            {done ? desk.back : m.studio_point_refresh({}, options)}
          </Button>
        ) : (
          <>
            <Button type="button" className={control} disabled={busy} onClick={() => void save()}>
              {uncertain ? m.studio_draft_point_replay({}, options) : copy.save}
            </Button>
            {phase === 'review' && (
              <>
                <Button type="button" className={control} variant="outline" onClick={back}>
                  {add.back}
                </Button>
                <Button type="button" className={control} variant="ghost" onClick={cancel}>
                  {m.action_cancel({}, options)}
                </Button>
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
}
