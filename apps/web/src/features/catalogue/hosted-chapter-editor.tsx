import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldDescription, FieldError, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { useId, useState } from 'react';
import { useChapterTitle } from '../../books/reader/catalogue-contents';
import { chapterReading } from '../../books/reader/catalogue-chapters';
import { pastedChapter } from '../../books/reader/address';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { useSession } from '../../session/query';
import { browserPublicOrigin } from '../../shell/origin';
import { subjectHref } from '../../subject/subject-href';
import type { CataloguePartEditorProps } from '../pages/semantic-render-port';
import { CorrectionEntry } from './correction-entry';
import { submitFactCorrection } from './subject-facts-actions';
import type { FactResult } from './subject-facts';

export function HostedChapterEditor({ id, label, locale, context, realm }: CataloguePartEditorProps) {
  const session = useSession();
  if (context !== PAGE_GLOBAL_CONTEXT || realm) return null;
  const here = subjectHref({ id, label: label ?? '' }, locale).href;
  const action = m.book_catalogue_bind({}, { locale: locale as Locale });
  if (session.state === 'signed-out') return <CorrectionEntry returnTo={here} label={action} />;
  if (session.state !== 'signed-in' || !session.subject || !session.csrfToken) return null;
  return (
    <NativeDisclosure label={action} className="min-w-0 text-sm">
      <BindingForm
        key={JSON.stringify([id, locale, session.subject])}
        id={id}
        viewer={session.subject}
        csrf={session.csrfToken}
        locale={locale as Locale}
        here={here}
      />
    </NativeDisclosure>
  );
}

function BindingForm({
  id,
  viewer,
  csrf,
  locale,
  here,
}: {
  id: string;
  viewer: string;
  csrf: string;
  locale: Locale;
  here: string;
}) {
  const input = useId();
  const [draft, setDraft] = useState({ raw: '', key: '' });
  const [result, setResult] = useState<FactResult>();
  const [busy, setBusy] = useState(false);
  const href = draft.raw ? pastedChapter(draft.raw, browserPublicOrigin()) : undefined;
  const { title, pending, retry } = useChapterTitle(href, locale);
  const o = { locale };
  if (result?.ok)
    return (
      <p role="status" className="py-2">
        {m.correction_proposed({}, o)}{' '}
        <a
          className="underline underline-offset-4"
          href={here + '/edit?' + new URLSearchParams({ reviewProperty: chapterReading, candidate: result.candidate })}
        >
          {m.candidate_entry({}, o)}
        </a>
      </p>
    );
  const uncertain = result?.reason === 'uncertain' || result?.reason === 'unavailable';
  const invalid = !!draft.raw && !href;
  return (
    <form
      className="grid min-w-0 gap-3 py-3"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!href || !title || busy) return;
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
                qualifiers: [],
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
          disabled={busy}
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
      {result && (
        <p role="alert">
          {uncertain
            ? m.correction_unavailable({}, o)
            : result.reason === 'denied'
              ? m.correction_denied({}, o)
              : m.candidate_invalid({}, o)}
        </p>
      )}
      <Button type="submit" size="sm" className="ui-control-sm justify-self-start" disabled={!title || busy}>
        {uncertain ? m.correction_retry({}, o) : m.correction_submit({}, o)}
      </Button>
    </form>
  );
}
