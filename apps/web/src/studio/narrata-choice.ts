import { documentText, type DocumentNode, type DocumentSnapshot, type JsonValue } from '@rezics/document';
import type { ExactDocument, StudioResult } from './contract';

const definition = 'narrata-choice';
const version = '1';
const choicePointPattern = /^choice-point:[0-9a-f]{32}$/;
const optionPattern = /^option:[0-9a-f]{32}$/;

export type NarrataChoiceContext = Readonly<{
  projectId: string;
  chapterOccurrenceId: string;
  document: ExactDocument;
  language: string;
}>;

export type NarrataChoiceOption = Readonly<{
  id?: string;
  label: string;
  destinationId: string;
  visibleIf?: JsonValue;
  enabledIf?: JsonValue;
  effects?: JsonValue[];
}>;

export type NarrataChoice = Readonly<{
  id: string;
  markerId: string;
  options: readonly NarrataChoiceOption[];
}>;

export type NarrataChoiceSource = Readonly<{
  revision: string;
  destinations: readonly { id: string; label: string }[];
  choices: readonly NarrataChoice[];
}>;

export type NarrataChoiceCommand = Readonly<{
  context: NarrataChoiceContext;
  expectedAuthorRevision: string;
  commandId: string;
  markerId: string;
  choicePointId?: string;
  afterBlockId?: string;
  options: readonly NarrataChoiceOption[];
}>;

/**
 * The owner admits the exact native chapter and language on every request.
 * A save checks the complete record using Narrata and commits it under the supplied author revision and command ID.
 * A newly created point remains staged until a native draft carrying that marker is saved.
 */
export type NarrataChoicePort = Readonly<{
  load: (context: NarrataChoiceContext, signal: AbortSignal) => Promise<StudioResult<NarrataChoiceSource>>;
  save: (
    command: NarrataChoiceCommand,
    signal: AbortSignal,
  ) => Promise<StudioResult<{ revision: string; choice: NarrataChoice }>>;
}>;

export type NarrataChoiceBinding = Readonly<{
  chapterOccurrenceId: string;
  language: string;
  port: NarrataChoicePort;
}>;

function pointId(block: DocumentNode): string | undefined {
  const { definition: blockDefinition, version: blockVersion, payload } = block.attrs ?? {};
  if (block.type !== 'extensionBlock' || blockDefinition !== definition || blockVersion !== version) return undefined;
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) || Object.keys(payload).length !== 1)
    return undefined;
  const id = payload.choicePointId;
  return typeof id === 'string' && choicePointPattern.test(id) ? id : undefined;
}

export function chapterChoiceMarkers(body: DocumentSnapshot): ReadonlyMap<string, string> {
  const markers = new Map<string, string>();
  for (const block of body.doc.content ?? []) {
    const id = pointId(block);
    const marker = block.attrs?.id;
    if (id && typeof marker === 'string') markers.set(marker, id);
  }
  return markers;
}

export function chapterChoiceAnchors(body: DocumentSnapshot) {
  return (body.doc.content ?? []).flatMap((block, index) => {
    const id = block.attrs?.id;
    if (typeof id !== 'string' || pointId(block)) return [];
    const label = documentText({ ...body, doc: { type: 'doc', content: [block] } })
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, 100);
    return [{ id, label, position: index + 1 }];
  });
}

export function choiceMarkerBlock(markerId: string, choicePointId: string, fallback: string): DocumentNode | null {
  if (!markerId || !choicePointPattern.test(choicePointId)) return null;
  return {
    type: 'extensionBlock',
    attrs: { id: markerId, definition, version, payload: { choicePointId }, fallback },
  };
}

export function savedChoiceMatches(command: NarrataChoiceCommand, choice: NarrataChoice): boolean {
  return (
    choice.markerId === command.markerId &&
    choicePointPattern.test(choice.id) &&
    (command.choicePointId === undefined || command.choicePointId === choice.id) &&
    choice.options.length === command.options.length &&
    new Set(choice.options.map((option) => option.id)).size === choice.options.length &&
    choice.options.every(
      (option, index) =>
        typeof option.id === 'string' &&
        optionPattern.test(option.id) &&
        (command.options[index]?.id === undefined || command.options[index]?.id === option.id),
    )
  );
}
