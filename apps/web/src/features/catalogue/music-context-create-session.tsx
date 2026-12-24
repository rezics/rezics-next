import type { EditCreateTerm } from './create-terms-review';
import { useCreationHost } from './creation-host/use-creation-host';
import { useCallback, useMemo } from 'react';
import { pickText } from '@rezics/composition';
import { Button } from '@rezics/ui/shadcn/button';
import { PageHeading } from '../../shell/page-heading';
import { candidateSession } from '../../subject/candidate-lifetime';
import { useSession } from '../../session/query';
import { csrfHeaders } from '../../threads/composer';
import { m } from '../../paraglide/messages.js';
import { editorRequest } from './editor-request';
import { CreateSubjectForm, type CreateFormTransport } from './create-subject-form';
import { readCatalogueCreateEligibility, readCreatedCatalogueSubject } from './create-subject-actions';
import type { InitialSubject } from './create-subject';
import { relationTargetSearch } from './relation-editor-search';
import { createCatalogueMusicContext, loadMusicContextCreate } from './music-context-create-actions';
import {
  musicContextCreateControl,
  musicContextCreateDraft,
  musicContextCreateFields,
  musicContextCreateHolders,
  musicContextCreatePreparedFacts,
  musicContextCreateTypes,
  type MusicContextCreateFact,
  type MusicContextCreateCommand,
  type MusicContextCreateItem,
  type MusicContextCreateRead,
} from './music-context-create';
import { musicContextKind } from './music-context-profile';
import { MusicContextCreateFields } from './music-context-create-fields';
import { MusicContextCreateReview } from './music-context-create-review';

const factsId = 'music-context-initial-facts';
const formClass = 'inline-flex items-center justify-center whitespace-normal border';

function MusicContextCreateSessionLive({
  locale,
  initial,
  transport: supplied,
}: {
  locale: string;
  initial: MusicContextCreateRead;
  transport?: CreateFormTransport;
}) {
  const { state } = useSession();
  const search = useCallback(
    (text: string, signal: AbortSignal) => relationTargetSearch(text, signal, locale),
    [locale],
  );
  const host = useCreationHost<MusicContextCreateFact, ReturnType<typeof musicContextCreateHolders>>({
    initial,
    locale,
    scope: 'music-context-create',
    types: musicContextCreateTypes,
    load: () => loadMusicContextCreate({ data: true }),
    failure: <p>{m.music_context_create_unavailable({}, { locale: locale as never })}</p>,
  });
  const {
    work,
    reading,
    currentRead,
    release,
    pending,
    factsByType,
    setFactsByType,
    prepared,
    retainedTypes,
    activeTypes,
    types,
    metadata,
    metadataRevision,
    activeTypeIds,
    refreshMetadata,
  } = host;

  const transport = useMemo(
    () => ({
      eligibility: () => readCatalogueCreateEligibility(),
      submit: (command: { item: InitialSubject; key: string }) =>
        createCatalogueMusicContext({
          data: editorRequest(command as MusicContextCreateCommand, work),
          headers: csrfHeaders(),
        }),
      read: (id: string) => readCreatedCatalogueSubject({ data: id }),
    }),
    [work],
  );

  const fields = (
    type: string,
    disabled: boolean,
    canEdit: () => boolean,
    invalidate?: () => void,
    discard?: () => void,
  ) => {
    if (!release) return null;
    return (
      <MusicContextCreateFields
        type={type}
        release={release}
        locale={locale}
        search={search}
        facts={factsByType[type] ?? []}
        disabled={disabled || metadata.pending}
        canEdit={canEdit}
        invalidate={invalidate ?? (() => undefined)}
        discardTypeDraft={discard ?? (() => undefined)}
        change={(next) => {
          setFactsByType((current) => {
            const copy = { ...current };
            if (next.length) copy[type] = next;
            else delete copy[type];
            return copy;
          });
        }}
      />
    );
  };

  const profile = useMemo(
    () =>
      release
        ? {
            title: m.music_context_create_title({}, { locale: locale as never }),
            intro: m.music_context_create_intro({}, { locale: locale as never }),
            href: `/${locale}/catalogue/music-context`,
            scope: 'music-context-create',
            metadata,
            refreshMetadata,
            retainTypeDrafts: true,
            initialLanguage: '',
            reviewRevision: host.reviewRevision,
            onTypeDraftChange: host.onTypeDraftChange,
            onDiscardType: host.onDiscardType,
            canEditType: (type: string) =>
              reading.ok && activeTypeIds.has(type) && musicContextKind(reading.release, type) !== 'unsupported',
            canCreateType: (type: string) => reading.ok && activeTypeIds.has(type),
            labelLanguage: (type: string) => pickText(release.types[type]?.labels ?? {}, locale).lang ?? undefined,
            descriptionLanguage: (type: string) =>
              pickText(release.types[type]?.descriptions ?? {}, locale).lang ?? undefined,
            fields,
            prepare: (initial: InitialSubject) => {
              const facts = musicContextCreatePreparedFacts(factsByType[initial.type] ?? [], release);
              const result = musicContextCreateDraft(release, initial, facts);
              prepared.current = {
                release,
                digest: reading.ok ? reading.digest : metadataRevision,
                holders: musicContextCreateHolders(facts),
              };
              return result;
            },
            control: (pointer: string, type: string) => {
              const snapshot = prepared.current;
              if (!snapshot) return undefined;
              return musicContextCreateControl(
                pointer,
                snapshot.holders,
                factsByType[type] ?? [],
                type,
                snapshot.release,
                locale,
                factsId,
              );
            },
            review: (state: { item: InitialSubject; stale: boolean; editTerm: EditCreateTerm }) => {
              const snapshot = prepared.current;
              if (!snapshot) return null;
              return (
                <MusicContextCreateReview
                  item={state.item as MusicContextCreateItem}
                  holders={snapshot.holders}
                  release={snapshot.release}
                  locale={locale}
                  stale={state.stale || !metadata.ready || snapshot.digest !== metadataRevision}
                  editTerm={state.editTerm}
                  factsId={factsId}
                  onJump={host.jumpToField}
                />
              );
            },
          }
        : undefined,
    [activeTypeIds, factsByType, fields, locale, metadata, metadataRevision, reading, release, retainedTypes, search],
  );

  if (!release || !profile) {
    return (
      <article className="mx-auto min-w-0 w-full max-w-3xl space-y-5 p-4">
        <PageHeading>{m.music_context_create_title({}, { locale: locale as never })}</PageHeading>
        {reading.ok ? (
          <p role="status">{m.music_context_create_absent({}, { locale: locale as never })}</p>
        ) : (
          <div role="alert" className="space-y-3">
            <p>{m.music_context_create_unavailable({}, { locale: locale as never })}</p>
            <Button
              type="button"
              variant="outline"
              className={formClass}
              disabled={pending}
              onClick={() => void refreshMetadata()}
            >
              {m.correction_reload({}, { locale: locale as never })}
            </Button>
          </div>
        )}
      </article>
    );
  }

  if (reading.ok && activeTypes.length === 0 && retainedTypes.size === 0) {
    return (
      <article className="mx-auto min-w-0 w-full max-w-3xl space-y-5 p-4">
        <PageHeading>{m.music_context_create_title({}, { locale: locale as never })}</PageHeading>
        <p>{m.music_context_create_intro({}, { locale: locale as never })}</p>
        <p role="status">{m.music_context_create_absent({}, { locale: locale as never })}</p>
      </article>
    );
  }

  return (
    <>
      {reading.ok && activeTypes.length === 0 && (
        <p role="status" className="mx-auto mb-4 max-w-3xl px-4">
          {m.music_context_create_absent({}, { locale: locale as never })}
        </p>
      )}
      <CreateSubjectForm
        locale={locale}
        session={state}
        transport={supplied ?? transport}
        onNavigate={(href) => window.location.assign(href)}
        profile={profile}
      />
    </>
  );
}

export const MusicContextCreateSession = candidateSession(MusicContextCreateSessionLive);
