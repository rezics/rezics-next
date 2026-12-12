import type { TemplateCommand, TemplateDetail, TemplateDraft } from '@rezics/document/template-library';
import type { TemplateDefinition } from '@rezics/document/templates';
import { languageCode, templateId } from './address';

export type DraftSource = {
  initial: TemplateDefinition;
  realmId?: string | undefined;
  card?: TemplateDetail;
  fork?: boolean;
};

export function startDraft(source: DraftSource, locale: string): TemplateDraft {
  const { card, initial } = source;
  return {
    definition: initial,
    title: card?.title ?? '',
    description: card?.description ?? '',
    language: card?.language ?? locale,
    subjectIds: card?.subjectIds ?? [],
    tags: card?.tags ?? [],
  };
}

export function distinctTags(tags: readonly string[]) {
  return (
    tags.length <= 12 &&
    tags.every((t) => t.trim().length > 0 && t.trim().length <= 48) &&
    new Set(tags.map((t) => t.trim().toLowerCase())).size === tags.length
  );
}

export function metadataValid(draft: TemplateDraft) {
  const { title, description, language, tags, subjectIds } = draft;
  return (
    !!title.trim() &&
    title.length <= 120 &&
    description.length <= 2000 &&
    language.length <= 35 &&
    languageCode.test(language) &&
    distinctTags(tags) &&
    subjectIds.length <= 16 &&
    subjectIds.every((id) => templateId.test(id)) &&
    new Set(subjectIds).size === subjectIds.length
  );
}

/** Pin both the selected content and the head we saw when entering edit mode. */
export function draftCommand(source: DraftSource, input: TemplateDraft): TemplateCommand {
  if (!metadataValid(input)) throw new Error('Invalid template metadata');
  const { card, fork } = source;
  const draft = { ...input, title: input.title.trim(), tags: input.tags.map((tag) => tag.trim()) };
  if (card && !fork) return { action: 'edit', id: card.id, version: card.version, draft };
  const publicSource = card?.visibility === 'public' && card.published === card.revision;
  const realmId = card && !publicSource ? card.realmId : source.realmId;
  return {
    action: 'create',
    draft,
    ...(realmId ? { realmId } : {}),
    ...(card ? { source: { id: card.id, revision: card.revision } } : {}),
  };
}
