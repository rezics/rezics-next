import { websiteSignInHref } from '../../session/return-target';
import { catalogueEditor, useEditorLifetime } from './editor-lifetime';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { m } from '../../paraglide/messages.js';
import { ViewHeading } from '../pages/view-heading';
import type { CandidateTransport } from '../../subject/candidate-review';
import { EditorFailure } from './statement-editor-view';
import type { EditorRead } from './statement-editor';
import type { FactsTransport } from './subject-facts';
import { SubjectFacts } from './subject-facts-view';
import { identifierFields } from './identifiers-profile';
import type { IdentifierInspection, IdentifierVisitOrigin } from './identifier-current-visit';
import { identifierOriginHref, identifierReviewHref } from './identifier-current-visit';
import { candidateContext } from '../pages/visit-host-port';
import { pageText } from '../pages/shared';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { subjectHref } from '../../subject/subject-href';

export type IdentifiersProfileProps = {
  id: string;
  locale: string;
  session: string;
  transport: FactsTransport;
  review: (property: string, session?: string) => CandidateTransport;
  initialReview?: { property: string; candidate: string } | undefined;
  origin?: IdentifierVisitOrigin | undefined;
  initialInspection?: IdentifierInspection | undefined;
  onReviewIntent?: (() => void) | undefined;
  editorHref?: string | undefined;
  originHref?: string | undefined;
  globalHref?: string | undefined;
};

/** A scoped presentation of the ordinary fact workspace, with its native controls and commands. */
export const IdentifiersProfile = catalogueEditor(IdentifiersProfileLive);

function IdentifiersProfileLive({
  id,
  locale,
  session,
  transport,
  review,
  initialReview,
  onReviewIntent,
  origin,
  editorHref,
  originHref,
  globalHref,
}: IdentifiersProfileProps) {
  const lifetime = useEditorLifetime();
  const o = { locale: locale as never };
  const query = useQuery({
    queryKey: [
      'catalogue-identifiers',
      id,
      locale,
      origin?.context ?? null,
      origin?.realm ?? null,
      lifetime.generation,
    ],
    queryFn: transport.read,
    enabled: session === 'signed-in',
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const [retained, setRetained] = useState<Extract<EditorRead, { ok: true }> | undefined>();
  const current =
    query.data?.ok && query.data.public.subject.id === id && query.data.public.subject.context === candidateContext
      ? query.data
      : undefined;
  if (current && retained !== current) setRetained(current);
  const label = retained ? pageText(retained.public.subject.labels, locale).text : '';
  const readable = session === 'signed-in' && !query.isError && !query.isFetching && !!current;
  return (
    <section className="flex flex-col gap-4" data-slot="identifiers-profile">
      {!readable && (
        <div className="mx-auto flex w-full min-w-0 max-w-4xl flex-col gap-4 p-4 wrap-anywhere sm:p-6">
          <ViewHeading label={m.identifiers_title({}, o)} headingClassName="font-sans" />
          {session === 'signed-out' ? (
            <>
              <p role="status">{m.identifiers_intro({}, o)}</p>
              {editorHref && (
                <a
                  className="inline-flex min-h-11 items-center text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
                  href={websiteSignInHref(editorHref)}
                >
                  {m.account_sign_in({}, o)}
                </a>
              )}
            </>
          ) : session === 'unavailable' || query.isError ? (
            <EditorFailure reason="unavailable" locale={locale} />
          ) : query.data && !query.data.ok ? (
            <EditorFailure reason={query.data.reason} locale={locale} />
          ) : query.data?.ok && current === undefined ? (
            <EditorFailure reason="stale" locale={locale} />
          ) : (
            <p role="status">{m.candidate_loading({}, o)}</p>
          )}
          {session === 'signed-in' && !query.isFetching && (
            <Button
              type="button"
              variant="link"
              className="h-auto min-h-11 justify-start whitespace-normal text-start"
              onClick={() => void query.refetch()}
            >
              {m.correction_reload({}, o)}
            </Button>
          )}
        </div>
      )}
      {retained && (
        <div hidden={!readable}>
          <SubjectFacts
            initial={retained}
            locale={locale}
            transport={transport}
            review={review}
            initialReview={initialReview}
            profile={{
              properties: identifierFields,
              onReviewIntent,
              title: m.identifiers_title({}, o),
              intro: m.identifiers_intro({}, o),
              empty: m.identifiers_empty({}, o),
              path: 'identifiers',
              editorHref: editorHref ?? `${subjectHref({ id, label }, locale).href}/identifiers`,
              reviewHref: (property, candidate) =>
                identifierReviewHref(
                  editorHref ?? `${subjectHref({ id, label }, locale).href}/identifiers`,
                  property,
                  candidate,
                ),
            }}
            profileIntro={
              origin?.kind === 'realm' ? (
                <div className="space-y-2">
                  <p>{m.identifiers_global_only_notice({}, o)}</p>
                  {originHref && (
                    <a
                      className={buttonVariants({
                        variant: 'link',
                        className: 'h-auto min-h-11 justify-start whitespace-normal',
                      })}
                      href={originHref}
                    >
                      {m.identifiers_return_origin({}, o)}
                    </a>
                  )}
                </div>
              ) : origin?.kind === 'unsupported' ? (
                <div className="space-y-2">
                  <p>{m.identifiers_global_only_notice({}, o)}</p>
                  <a
                    className={buttonVariants({
                      variant: 'link',
                      className: 'h-auto min-h-11 justify-start whitespace-normal',
                    })}
                    href={globalHref ?? identifierOriginHref({ id, label }, locale)}
                  >
                    {m.identifiers_open_global_subject({}, o)}
                  </a>
                </div>
              ) : undefined
            }
          />
        </div>
      )}
    </section>
  );
}
