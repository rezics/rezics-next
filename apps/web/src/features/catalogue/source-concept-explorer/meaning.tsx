import { useLayoutEffect, useRef, useState } from 'react';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogClose, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { m } from '../../../paraglide/messages.js';
import type { ConceptMeaning, ConceptMeaningReader, ConceptMeaningRequest } from './index';

const readMeaning: ConceptMeaningReader = async (data) => {
  const { readConceptMeaning } = await import('./actions');
  return readConceptMeaning({ data });
};

/** Keep the originating ballot mounted, including when a read fails or the reader closes it early. */
export function ConceptMeaningDialog({
  request,
  label,
  read = readMeaning,
  contextual = false,
}: {
  request: ConceptMeaningRequest;
  label: string;
  contextual?: boolean;
  read?: ConceptMeaningReader | undefined;
}) {
  const o = { locale: request.locale as never };
  const opener = useRef<HTMLButtonElement>(null);
  const generation = useRef(0);
  const [open, setOpen] = useState(false);
  const [meaning, setMeaning] = useState<ConceptMeaning | null>();
  useLayoutEffect(
    () => () => {
      generation.current++;
    },
    [],
  );

  async function load() {
    const current = ++generation.current;
    setMeaning(undefined);
    try {
      const result = await read(request);
      if (current === generation.current) setMeaning(result?.id === request.id ? result : null);
    } catch {
      if (current === generation.current) setMeaning(null);
    }
  }

  const peers = identityPeers(
    meaning?.schemes ?? [],
    (scheme) => scheme.id,
    (scheme) => [scheme.text],
  );
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) void load();
        else generation.current++;
      }}
    >
      <DialogTrigger
        ref={opener}
        aria-label={contextual ? m.subject_classification_meaning({}, o) + ' · ' + label : undefined}
        render={
          <Button
            type="button"
            variant="link"
            className={`ui-control h-auto max-w-full justify-start px-0 text-start whitespace-normal wrap-anywhere ${contextual ? 'text-destination underline underline-offset-4' : ''}`}
          />
        }
      >
        {m.subject_classification_meaning({}, o)}
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        finalFocus={() => (opener.current?.isConnected ? opener.current : false)}
        className="max-h-[85dvh] grid-rows-[auto_minmax(0,1fr)] gap-4 sm:max-w-lg"
      >
        <div className="flex min-w-0 items-start justify-between gap-3">
          <DialogTitle className="line-clamp-2 min-w-0 self-center wrap-anywhere" dir="auto">
            {label}
          </DialogTitle>
          <DialogClose render={<Button type="button" variant="ghost" className="ui-control" />}>
            {m.subject_classification_meaning_close({}, o)}
          </DialogClose>
        </div>
        <div className="min-w-0 space-y-5 overflow-y-auto overscroll-contain wrap-anywhere" role="status">
          {meaning === undefined ? (
            m.candidate_loading({}, o)
          ) : !meaning ? (
            <div className="space-y-2">
              <p>{m.subject_classification_meaning_unavailable({}, o)}</p>
              <Button type="button" variant="outline" className="ui-control" onClick={() => void load()}>
                {m.subject_section_retry({}, o)}
              </Button>
            </div>
          ) : (
            <>
              {meaning.definition ? (
                <p lang={meaning.definition.lang ?? undefined} dir="auto" className="text-base whitespace-pre-line">
                  {meaning.definition.text}
                </p>
              ) : (
                <p>{m.subject_classification_definition_missing({}, o)}</p>
              )}
              <div className="space-y-1">
                <h3 className="text-sm font-medium text-muted-foreground">{m.concept_explore_scheme({}, o)}</h3>
                {meaning.schemes.length ? (
                  <ul className="space-y-1">
                    {meaning.schemes.map((scheme) => (
                      <li key={scheme.id}>
                        <bdi lang={scheme.lang ?? undefined}>{scheme.text}</bdi>
                        {peers.has(scheme.id) && (
                          <code dir="ltr" className="ms-2 text-xs text-muted-foreground">
                            {shortenIdentifier(scheme.id, peers.get(scheme.id))}
                          </code>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>{m.subject_classification_scheme_missing({}, o)}</p>
                )}
              </div>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
