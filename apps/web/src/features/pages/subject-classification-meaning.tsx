import { useId, useRef } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import type { ConceptMeaning, ConceptMeaningReader, ConceptMeaningRequest } from '../catalogue/source-concept-explorer';
import { m } from '../../paraglide/messages.js';

const readMeaning: ConceptMeaningReader = async (data) => {
  const { readConceptMeaning } = await import('../catalogue/source-concept-explorer/actions');
  return readConceptMeaning({ data });
};

export type MeaningRead = { kind: 'loading' } | { kind: 'settled'; value: ConceptMeaning | null };

function MeaningResult({ result, locale, retry }: { result: MeaningRead; locale: string; retry: () => void }) {
  const o = { locale: locale as never };
  if (result.kind === 'loading') return m.candidate_loading({}, o);
  const shown = result.value;
  if (!shown) {
    return (
      <>
        <p>{m.subject_classification_meaning_unavailable({}, o)}</p>
        <Button type="button" variant="outline" className="ui-control-sm" onClick={retry}>
          {m.subject_section_retry({}, o)}
        </Button>
      </>
    );
  }
  const peers = identityPeers(
    shown.schemes,
    (scheme) => scheme.id,
    (scheme) => [scheme.text],
  );
  return (
    <>
      {shown.schemes.length > 0 && (
        <ul aria-label={m.concept_explore_scheme({}, o)} className="flex flex-wrap gap-x-3 font-semibold">
          {shown.schemes.map((scheme) => (
            <li key={scheme.id}>
              <bdi lang={scheme.lang ?? undefined}>{scheme.text}</bdi>
              {peers.has(scheme.id) && (
                <code dir="ltr" className="ms-2 text-xs">
                  {shortenIdentifier(scheme.id, peers.get(scheme.id))}
                </code>
              )}
            </li>
          ))}
        </ul>
      )}
      {shown.definition ? (
        <p dir="auto" lang={shown.definition.lang ?? undefined} className="whitespace-pre-line">
          {shown.definition.text}
        </p>
      ) : (
        <p>{m.subject_classification_definition_missing({}, o)}</p>
      )}
    </>
  );
}

/** Each explicit opening owns one read. Only the explanation waits, never the ballot. */
export function ClassificationMeaning({
  request,
  label,
  read = readMeaning,
  result,
  onChange,
}: {
  request: ConceptMeaningRequest;
  label: string;
  read?: ConceptMeaningReader | undefined;
  result: MeaningRead | undefined;
  onChange: (value: MeaningRead | undefined, expected?: MeaningRead) => void;
}) {
  const o = { locale: request.locale as never };
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  async function load() {
    try {
      const value = await read(request);
      return value?.id === request.id ? value : null;
    } catch {
      return null;
    }
  }
  function show() {
    // Only this opening may finish the read, even if the row has since moved into the ballot.
    const opening: MeaningRead = { kind: 'loading' };
    onChange(opening);
    void load().then((value) => onChange({ kind: 'settled', value }, opening));
  }
  function close() {
    onChange(undefined);
    trigger.current?.focus({ preventScroll: true });
  }
  return (
    <div
      className="contents text-sm"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && result) {
          event.preventDefault();
          event.stopPropagation();
          close();
        }
      }}
    >
      <span className="sr-only" id={id + '-name'}>
        {label}
      </span>
      <Button
        ref={trigger}
        type="button"
        variant="link"
        className="ui-control-sm h-auto max-w-full justify-start px-0 text-start whitespace-normal text-destination underline underline-offset-4"
        aria-describedby={id + '-name'}
        aria-expanded={!!result}
        aria-controls={result ? id : undefined}
        onClick={result ? close : show}
      >
        {result ? m.subject_classification_meaning_hide({}, o) : m.subject_classification_meaning_show({}, o)}
      </Button>
      {result && (
        <div
          id={id}
          role="status"
          className="max-h-56 min-w-0 basis-full space-y-1 overflow-y-auto overscroll-contain pb-2 leading-5 wrap-anywhere"
        >
          <MeaningResult result={result} locale={request.locale} retry={show} />
        </div>
      )}
    </div>
  );
}
