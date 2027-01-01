import { forwardCreditReturn } from '../pages/forward-credit-return';
import { ChapterAnnotations } from './chapter-annotations';
import { partAction } from './catalogue-part-editor';
import { RelationSignIn, RelationSubject } from './relation-visit';
import { subjectViewHref } from '../../subject/subject-href';
import type { SubjectFrameData } from '../pages/subject-identity-frame';
import type { SubjectPageData } from '../pages/page-model';
import { candidateSession } from '../../subject/candidate-lifetime';
import type { RelationSlot, RelationTransport } from '../../subject/relation-candidates';
import { editorRequest } from './editor-request';
import { useCatalogueLifetime } from '../../subject/candidate-lifetime';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from '@tanstack/react-router';
import { useSession } from '../../session/query';
import { csrfHeaders } from '../../session/browser-state';
import { m } from '../../paraglide/messages.js';
import { RelationEditor } from './relation-editor';
import { useCatalogueTargetSearch } from './relation-editor-search';
import { readSubjectRelationEditor, proposeSubjectRelation, confirmSubjectRelation } from './relation-editor-actions';
import { claimCreditTargetReturn, discardCreditTargetHandoff, type CreditTargetHandoff } from './credit-target-handoff';
import { claimRelatedWorkReturn, discardRelatedWorkHandoff, type RelatedWorkHandoff } from './related-work-handoff';

export const RelationEditorSession = candidateSession(RelationEditorSessionLive);

function RelationEditorSessionLive({
  id,
  locale,
  initialSlot,
  initialStatement,
  embedded,
  addArtist,
  addPart,
  chapterHolder,
  locator,
  creditHandoffToken,
  relatedWorkHandoffToken,
}: {
  id: string;
  locale: string;
  addArtist?: boolean;
  addPart?: string | undefined;
  chapterHolder?: string | undefined;
  locator?: string | undefined;
  embedded?: boolean;
  initialSlot?: RelationSlot | undefined;
  initialStatement?: string | undefined;
  creditHandoffToken?: string;
  relatedWorkHandoffToken?: string;
}) {
  const editorWork = useCatalogueLifetime('transport');
  const { state } = useSession();
  const router = useRouter();
  const [creditHandoff, setCreditHandoff] = useState<CreditTargetHandoff>();
  const [part, setPart] = useState(addPart);
  const [relatedWorkHandoff, setRelatedWorkHandoff] = useState<RelatedWorkHandoff>();
  const activeHandoff = useRef<string | undefined>(undefined);
  const activeRelatedWork = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!creditHandoffToken) {
      setCreditHandoff(undefined);
      return;
    }
    const handoff = editorWork.live() ? claimCreditTargetReturn(creditHandoffToken, id, editorWork.reader) : undefined;
    if (!handoff) {
      discardCreditTargetHandoff(creditHandoffToken);
      setCreditHandoff(undefined);
      return;
    }
    activeHandoff.current = handoff.token;
    setCreditHandoff(handoff);
    return () => {
      if (activeHandoff.current === handoff.token) {
        activeHandoff.current = undefined;
        discardCreditTargetHandoff(handoff.token);
      }
    };
  }, [creditHandoffToken, editorWork, id]);
  useEffect(() => {
    if (!relatedWorkHandoffToken) {
      setRelatedWorkHandoff(undefined);
      return;
    }
    const handoff = editorWork.live()
      ? claimRelatedWorkReturn(relatedWorkHandoffToken, id, editorWork.reader)
      : undefined;
    if (!handoff) {
      discardRelatedWorkHandoff(relatedWorkHandoffToken);
      setRelatedWorkHandoff(undefined);
      return;
    }
    if (partAction(handoff.propertyId, locale)) setPart(handoff.propertyId);
    activeRelatedWork.current = handoff.token;
    setRelatedWorkHandoff(handoff);
    return () => {
      if (activeRelatedWork.current === handoff.token) {
        activeRelatedWork.current = undefined;
        discardRelatedWorkHandoff(handoff.token);
      }
    };
  }, [relatedWorkHandoffToken, editorWork, id, locale]);
  const consumeHandoff = useCallback((token: string) => {
    if (activeHandoff.current === token) activeHandoff.current = undefined;
    setCreditHandoff(undefined);
  }, []);
  const consumeRelatedWork = useCallback((token: string) => {
    if (activeRelatedWork.current === token) activeRelatedWork.current = undefined;
    setRelatedWorkHandoff(undefined);
  }, []);
  const search = useCatalogueTargetSearch(locale);
  if (state !== 'signed-in')
    return state === 'signed-out' ? (
      <RelationSignIn title={m.relation_title()} message={m.relation_sign_in()} />
    ) : (
      <p role="status">{m.candidate_loading()}</p>
    );
  const transport = (holder: string): RelationTransport => ({
    read: (slot, cursor, session) =>
      readSubjectRelationEditor({
        data: editorRequest({ id: holder, slot, cursor, session }, editorWork),
        headers: csrfHeaders(),
      }),
    propose: (data) => proposeSubjectRelation({ data: editorRequest(data, editorWork), headers: csrfHeaders() }),
    confirm: (data) => confirmSubjectRelation({ data: editorRequest(data, editorWork), headers: csrfHeaders() }),
  });
  if (chapterHolder !== undefined && part === 'rezics:chapter')
    return (
      <ChapterAnnotations
        id={id}
        label={chapterHolder}
        locale={locale}
        search={search}
        work={editorWork}
        transport={transport}
        onSelected={() => router.invalidate()}
      />
    );
  return (
    <RelationEditor
      id={id}
      embedded={!!embedded}
      locale={locale}
      initialProperty={addArtist ? 'schema:contributor' : (part ?? initialSlot?.property)}
      initialLocator={locator}
      propertyIds={part ? [part] : undefined}
      autoOpen={
        !!(
          part ||
          addArtist ||
          initialStatement ||
          creditHandoff ||
          relatedWorkHandoff ||
          (initialSlot &&
            ['rezics:chapter', 'schema:character', 'schema:keywords', 'rezics:galleryVideo'].includes(
              initialSlot.property,
            ))
        )
      }
      initialSlot={initialSlot}
      initialStatement={initialStatement}
      handoffReader={editorWork.reader}
      handoffReaderLive={editorWork.live}
      {...(creditHandoff ? { creditTargetHandoff: creditHandoff } : {})}
      {...(relatedWorkHandoff ? { relatedWorkHandoff } : {})}
      onCreditTargetHandoffConsumed={consumeHandoff}
      onRelatedWorkHandoffConsumed={consumeRelatedWork}
      search={search}
      onSelected={() => router.invalidate()}
      transport={transport(id)}
    />
  );
}

/** A proposed part must have an editor and a property on the holder's current release. */
export function relationPartTarget(
  type: string,
  catalogue: SubjectPageData['catalogue'],
  property: string | undefined,
  locale: string,
) {
  return property &&
    (partAction(property, locale) ||
      (type === 'schema:Chapter' && (property === 'schema:keywords' || property === 'schema:character'))) &&
    catalogue?.state === 'released' &&
    catalogue.definitions?.types[type]?.properties.includes(property)
    ? property
    : undefined;
}

export function RelationEditorHeader({
  frame,
  locale,
  chapters,
  realm,
  publicReturn,
  fresh,
  via,
}: {
  frame: Pick<SubjectFrameData, 'id' | 'title'>;
  locale: string;
  chapters: boolean;
  realm: string | undefined;
  publicReturn: string | undefined;
  fresh: boolean;
  via: string | undefined;
}) {
  const generalPublicReturn =
    publicReturn && !new URL(publicReturn, 'https://rezics.invalid').searchParams.has('realm');
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-6 border-b py-1">
      {publicReturn ? (
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          <a
            className="ui-control inline-flex items-center text-primary underline underline-offset-4"
            href={publicReturn}
          >
            {generalPublicReturn ? m.relation_public_general_return() : m.relation_public_return()}
          </a>
          {fresh ? <p>{m.relation_public_fresh_notice()}</p> : null}
        </div>
      ) : via ? (
        <p>
          <a className="ui-control inline-flex items-center text-primary underline underline-offset-4" href={via}>
            {forwardCreditReturn(new URL(via, 'https://rezics.invalid').hash)
              ? m.relation_credit_return()
              : m.recording_reader_return()}
          </a>
        </p>
      ) : null}
      <RelationSubject
        title={frame.title.text}
        lang={frame.title.lang}
        href={subjectViewHref(
          { id: frame.id, label: frame.title.text },
          locale,
          chapters ? 'contents' : 'overview',
          realm ? new URLSearchParams({ realm }).toString() : '',
        )}
      />
    </div>
  );
}
