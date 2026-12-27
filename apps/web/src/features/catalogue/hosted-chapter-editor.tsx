import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldDescription, FieldError, FieldLabel } from '@rezics/ui/shadcn/field';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useId, useState } from 'react';
import { useChapterTitle } from '../../books/reader/catalogue-contents';
import { chapterReading } from '../../books/reader/catalogue-chapters';
import { pastedChapter } from '../../books/reader/address';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { browserObservation } from '../../session';
import { useSession } from '../../session/query';
import { browserPublicOrigin } from '../../shell/origin';
import { subjectHref, subjectViewHref } from '../../subject/subject-href';
import type { HostedChapterEditorProps } from '../pages/semantic-render-port';
import { CorrectionEntry } from './correction-entry';
import { useCatalogueOutcomeFocus } from './catalogue-return-focus';
import { rememberChapterProposal } from './chapter-proposal-visit';
import { submitFactCorrection } from './subject-facts-actions';
import type { FactResult } from './subject-facts';

type Binding = Pick<HostedChapterEditorProps, 'placement' | 'allowUnqualified'>;

export function HostedChapterEditor({
  id,
  label,
  locale,
  context,
  realm,
  placement,
  allowUnqualified,
}: HostedChapterEditorProps) {
  const session = useSession();
  if (context !== PAGE_GLOBAL_CONTEXT || realm) return null;
  const here = subjectHref({ id, label: label ?? '' }, locale).href;
  const o = { locale: locale as Locale };
  const action = m.chapter_edit_single({}, o);
  const link = (property: string) =>
    subjectViewHref({ id, label: label ?? '' }, locale, 'relation-edit', new URLSearchParams({ property }).toString());
  if (session.state === 'signed-out') return <CorrectionEntry returnTo={here} label={action} />;
  if (session.state !== 'signed-in' || !session.subject || !session.csrfToken) return null;
  return (
    <NativeDisclosure label={action} className="min-w-0 text-sm">
      <div className="flex flex-wrap items-center gap-x-5 py-1 text-destination">
        <a className="ui-touch-target inline-flex items-center hover:underline" href={link('schema:keywords')}>
          {m.chapter_edit_tag({}, o)}
        </a>
        <a className="ui-touch-target inline-flex items-center hover:underline" href={link('schema:character')}>
          {m.chapter_edit_character({}, o)}
        </a>
      </div>
      <NativeDisclosure label={m.book_catalogue_bind({}, o)}>
        <BindingForm
          placement={placement}
          allowUnqualified={allowUnqualified}
          key={JSON.stringify([id, locale, session.subject])}
          id={id}
          viewer={session.subject}
          csrf={session.csrfToken}
          locale={locale as Locale}
          here={here}
        />
      </NativeDisclosure>
    </NativeDisclosure>
  );
}

function BindingForm({
  id,
  viewer,
  csrf,
  locale,
  here,
  placement,
  allowUnqualified,
}: Binding & {
  id: string;
  viewer: string;
  csrf: string;
  locale: Locale;
  here: string;
}) {
  const input = useId();
  const observation = browserObservation(useQueryClient());
  const owner = observation.getSnapshot();
  const [draft, setDraft] = useState<{ raw: string; key: string; placement?: Binding['placement'] }>({
    raw: '',
    key: '',
  });
  const [result, setResult] = useState<FactResult>();
  const [busy, setBusy] = useState(false);
  const feedback = useCatalogueOutcomeFocus(busy);
  const href = draft.raw ? pastedChapter(draft.raw, browserPublicOrigin()) : undefined;
  const { title, pending, retry } = useChapterTitle(href, locale);
  const o = { locale };
  if (result?.ok) {
    const submitted = draft.placement;
    const position = submitted?.position
      ? m.book_catalogue_position({ position: submitted.positionLabel }, o)
      : submitted?.positionLabel;
    const review =
      here + '/edit?' + new URLSearchParams({ reviewProperty: chapterReading, candidate: result.candidate });
    return (
      <div
        ref={feedback.outcome}
        tabIndex={-1}
        role="status"
        className="grid min-w-0 scroll-my-24 gap-1 rounded-sm p-3 wrap-anywhere focus-visible:outline-2 focus-visible:outline-ring"
      >
        <p className="font-medium">
          {m.facts_result_proposed({}, o)} · {m.changes_revision({ revision: String(result.revision) }, o)}
        </p>
        {submitted && (
          <p>
            <bdi>{position}</bdi> · <bdi>{submitted.label || m.subject_value_unlabelled({}, o)}</bdi>
          </p>
        )}
        {title && <bdi>{title}</bdi>}
        <p className="text-muted-foreground">{m.candidate_unresolved({}, o)}</p>
        <Link
          className="ui-touch-target inline-flex w-fit max-w-full items-center text-destination underline underline-offset-4"
          to={review as never}
          onClick={(event) => {
            if (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
            if (submitted?.recordHref && owner.state === 'signed-in' && owner.observation.subject === viewer)
              rememberChapterProposal(owner, {
                subject: id,
                candidate: result.candidate,
                locale,
                href: submitted.recordHref,
              });
          }}
        >
          {m.changes_view_proposal({}, o)}
        </Link>
      </div>
    );
  }
  const uncertain = result?.reason === 'uncertain' || result?.reason === 'unavailable';
  const invalid = !!draft.raw && !href;
  const locked = busy || uncertain;
  const current = draft.placement ?? placement;
  const changedPlacement = !!draft.placement && placement?.statement !== draft.placement.statement && !locked;
  // A replay keeps its original statement and key. A new proposal must still
  // belong to the currently disclosed entry when the choice is ambiguous.
  const needsPlacement = !allowUnqualified && !draft.placement && !uncertain;
  const canSubmit = !!title && !busy && !changedPlacement && !needsPlacement;
  return (
    <form
      className="grid min-w-0 gap-3 py-3"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!href || !canSubmit) return;
        feedback.expectResult(() => observation.getSnapshot() === owner);
        setBusy(true);
        try {
          const response = await submitFactCorrection({
            headers: { 'X-CSRF-Token': csrf },
            data: {
              expectedReader: viewer,
              id,
              key: draft.key,
              statement: {
                property: { id: chapterReading },
                value: { type: 'value', content: href },
                rank: 'normal',
                qualifiers: draft.placement
                  ? [
                      {
                        property: { id: 'rezics:chapterPlacement' },
                        value: { type: 'value', content: draft.placement.statement },
                      },
                    ]
                  : [],
                references: [
                  {
                    parts: [
                      {
                        property: { id: 'schema:url' },
                        value: { type: 'value', content: browserPublicOrigin() + href },
                      },
                    ],
                  },
                ],
              },
            },
          });
          setResult(response);
        } catch {
          setResult({ ok: false, reason: 'uncertain' });
        } finally {
          setBusy(false);
        }
      }}
    >
      <Field data-invalid={invalid}>
        <FieldLabel htmlFor={input}>{m.bd_guide_link({}, o)}</FieldLabel>
        <Input
          id={input}
          dir="ltr"
          autoComplete="off"
          spellCheck={false}
          value={draft.raw}
          disabled={locked}
          aria-invalid={invalid}
          aria-describedby={input + '-hint'}
          aria-errormessage={invalid ? input + '-error' : undefined}
          onChange={(event) => {
            setDraft({ raw: event.target.value, key: crypto.randomUUID() });
            setResult(undefined);
          }}
        />
        <FieldDescription id={input + '-hint'}>{m.book_catalogue_bind_hint({}, o)}</FieldDescription>
        {invalid && <FieldError id={input + '-error'}>{m.book_catalogue_bad_link({}, o)}</FieldError>}
      </Field>
      {href &&
        (pending ? (
          <p role="status">{m.book_reader_loading({}, o)}</p>
        ) : title ? (
          <a
            className="min-w-0 underline underline-offset-4 wrap-anywhere"
            href={href}
            target="_blank"
            rel="noopener noreferrer"
          >
            <bdi>{title}</bdi>
          </a>
        ) : (
          <div role="status">
            {m.book_reader_unavailable({}, o)}{' '}
            <Button variant="outline" type="button" size="sm" onClick={() => void retry()}>
              {m.book_reader_retry({}, o)}
            </Button>
          </div>
        ))}
      {current && title && (
        <label className="flex min-w-0 cursor-pointer items-center gap-2">
          <Checkbox
            checked={!!draft.placement}
            required={!allowUnqualified}
            disabled={locked}
            onCheckedChange={(checked) => {
              setDraft({ raw: draft.raw, key: crypto.randomUUID(), placement: checked ? current : undefined });
              setResult(undefined);
            }}
          />
          <bdi>
            {m.chapter_edit_placement(
              { book: current.label || m.subject_value_unlabelled({}, o), position: current.positionLabel },
              o,
            )}
          </bdi>
        </label>
      )}
      {title && needsPlacement && (
        <p className="text-sm text-muted-foreground" role="status">
          {m.chapter_edit_confirm_placement({}, o)}
        </p>
      )}
      {changedPlacement && <p role="alert">{m.chapter_edit_changed({}, o)}</p>}
      {result && (
        <p role="alert">
          {uncertain
            ? m.correction_unavailable({}, o)
            : result.reason === 'denied'
              ? m.correction_denied({}, o)
              : m.candidate_invalid({}, o)}
        </p>
      )}
      <Button type="submit" size="sm" className="ui-control-sm justify-self-start" disabled={!canSubmit}>
        {uncertain ? m.correction_retry({}, o) : m.correction_submit({}, o)}
      </Button>
    </form>
  );
}
