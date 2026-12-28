import { useId } from 'react';
import { useSubjectLabels } from '../subject/public-labels';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import {
  knowledgeTemplateKinds,
  type KnowledgeAuthoringDestination,
  type KnowledgePlacementChoice,
  type KnowledgeTemplateKind,
} from './authoring.ts';
import {
  KnowledgeDetails,
  KnowledgeIdentity,
  KnowledgeSubjectIds,
  knowledgeControl as controlClass,
  knowledgeSummary,
} from './workspace';

function localeOptions(locale: string) {
  return { locale: locale as never };
}

export function knowledgeTemplateCopy(kind: KnowledgeTemplateKind, locale: string) {
  const options = localeOptions(locale);
  switch (kind) {
    case 'inspiration':
      return {
        kind,
        title: m.knowledge_private_template_inspiration_title({}, options),
        body: m.knowledge_private_template_inspiration_body({}, options),
      };
    case 'arc':
      return {
        kind,
        title: m.knowledge_private_template_arc_title({}, options),
        body: m.knowledge_private_template_arc_body({}, options),
      };
    case 'scene':
      return {
        kind,
        title: m.knowledge_private_template_scene_title({}, options),
        body: m.knowledge_private_template_scene_body({}, options),
      };
  }
}

export function KnowledgePlacementChoiceBar({
  locale,
  choice,
  disabled,
  onChange,
}: {
  locale: string;
  choice: KnowledgePlacementChoice;
  disabled: boolean;
  onChange: (choice: KnowledgePlacementChoice) => void;
}) {
  const options = localeOptions(locale);
  return (
    <div
      role="group"
      aria-label={m.knowledge_private_choose_notebook({}, options)}
      className="flex min-w-0 flex-wrap gap-3"
    >
      <Button
        type="button"
        variant={choice === 'new-notebook' ? 'default' : 'outline'}
        className={controlClass}
        aria-pressed={choice === 'new-notebook'}
        disabled={disabled}
        onClick={() => onChange('new-notebook')}
      >
        {m.knowledge_private_new_notebook({}, options)}
      </Button>
      <Button
        type="button"
        variant={choice === 'existing-notebook' ? 'default' : 'outline'}
        className={controlClass}
        aria-pressed={choice === 'existing-notebook'}
        disabled={disabled}
        onClick={() => onChange('existing-notebook')}
      >
        {m.knowledge_private_existing_notebook({}, options)}
      </Button>
    </div>
  );
}

export function KnowledgeTemplatePicker({
  locale,
  disabled,
  onSelect,
}: {
  locale: string;
  disabled: boolean;
  onSelect: (kind: KnowledgeTemplateKind) => void;
}) {
  const options = localeOptions(locale);
  const label = (kind: KnowledgeTemplateKind) =>
    kind === 'inspiration'
      ? m.knowledge_private_template_inspiration({}, options)
      : kind === 'arc'
        ? m.knowledge_private_template_arc({}, options)
        : m.knowledge_private_template_scene({}, options);
  return (
    <details className="min-w-0">
      <NativeDisclosureSummary className={knowledgeSummary}>
        {m.knowledge_private_template({}, options)}
      </NativeDisclosureSummary>
      <div role="group" aria-label={m.knowledge_private_template({}, options)} className="flex min-w-0 flex-wrap gap-3">
        {knowledgeTemplateKinds.map((kind) => (
          <Button
            key={kind}
            type="button"
            variant="outline"
            className={controlClass}
            disabled={disabled}
            onClick={() => onSelect(kind)}
          >
            {label(kind)}
          </Button>
        ))}
      </div>
    </details>
  );
}

export function KnowledgeDestinationReview({
  locale,
  destination,
  detail,
  subjectIds,
  showSubject = false,
  selectedSubject,
  sourceRevisionId,
  documentId,
}: {
  documentId?: string;
  sourceRevisionId?: string;
  showSubject?: boolean;
  selectedSubject?: { id: string; title: string } | undefined;
  locale: string;
  destination: KnowledgeAuthoringDestination;
  detail?: string | undefined;
  subjectIds: readonly string[];
}) {
  const options = localeOptions(locale);
  const heading = useId();
  const selected = selectedSubject?.id === destination.subjectId ? selectedSubject.title : undefined;
  const labels = useSubjectLabels(showSubject && !selected ? [destination.subjectId] : []);
  const label = selected ?? labels.get(destination.subjectId);
  const parent =
    destination.parentPlacementId === null
      ? m.knowledge_private_destination_root({}, options)
      : (destination.parentTitle ?? shortenIdentifier(destination.parentPlacementId));
  return (
    <section className="min-w-0 space-y-1" aria-labelledby={heading}>
      <h2 id={heading} className="text-sm text-muted-foreground">
        {m.knowledge_private_review_destination({}, options)}
      </h2>
      <dl className="flex min-w-0 flex-wrap items-baseline gap-x-2 font-medium">
        <div className="min-w-0">
          <dt className="sr-only">{m.knowledge_private_notebook_title({}, options)}</dt>
          <dd>
            <bdi>{destination.notebookTitle}</bdi>
            {detail && <bdi className="ms-2 text-sm font-normal text-muted-foreground">{detail}</bdi>}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="sr-only">{(documentId ? m.knowledge_workspace_saved_title : m.knowledge_private_destination_parent)({}, options)}</dt>
          <dd>
            <span aria-hidden className="me-2 text-muted-foreground">
              /
            </span>
            <bdi>{parent}</bdi>
          </dd>
        </div>
      </dl>
      {showSubject && (
        <p className="text-sm text-muted-foreground">
          {m.knowledge_private_subject({}, options)} · <bdi>{label ?? shortenIdentifier(destination.subjectId)}</bdi>
        </p>
      )}
      <KnowledgeDetails label={m.knowledge_workspace_notebook_details({}, options)}>
        <dl className="grid min-w-0 gap-4 sm:grid-cols-2">
          <KnowledgeIdentity
            label={m.knowledge_private_notebook_id({}, options)}
            value={destination.notebookId}
            locale={locale}
          />
          <KnowledgeIdentity
            label={m.knowledge_private_structure_revision({}, options)}
            value={destination.structureRevisionId}
            locale={locale}
          />
          {documentId && (
            <KnowledgeIdentity label={m.knowledge_private_document_id({}, options)} value={documentId} locale={locale} />
          )}
          {sourceRevisionId && (
            <KnowledgeIdentity
              label={m.knowledge_backlinks_source_revision({}, options)}
              value={sourceRevisionId}
              locale={locale}
            />
          )}
          <KnowledgeSubjectIds label={m.knowledge_private_subject_ids({}, options)} ids={subjectIds} locale={locale} />
        </dl>
      </KnowledgeDetails>
    </section>
  );
}
