import { ZONE_HISTORY_EVENT_TYPES } from '../history/contract/index.ts';
import {
  CANONICAL_GENERATION_COMMITTED,
  CANONICAL_GENERATION_CONTINUATION,
  CREDIT_HOLDER_REFRESH,
  IDENTITY_EPOCH_BOOTSTRAP,
  IDENTITY_EPOCH_BOOTSTRAP_SCHEDULED,
  IDENTITY_RATING_REPAIR_CHECKPOINT,
  LINKS_MOVING,
  RECORD_DELETED,
  RECORD_RESTORED,
  SEMANTIC_EVENTS,
  SEMANTIC_LOCATOR_SCHEDULED,
  SUBJECT_ADOPTED,
  SUBJECT_MERGED,
  SUBJECT_REVISED,
} from './events.ts';

export const subjectCreated = 'com.rezics.subject.created.v1';
export const subjectVisibilityChanged = 'com.rezics.subject.visibility_changed.v1';
export const statementVisibilityChanged = 'com.rezics.subject.statement_visibility_changed.v1';
export const contextCreated = 'com.rezics.semantic.context.created.v1';

// Both delivery and retirement use these exact subscriptions.
export function semanticLocatorTypes(): string[] {
  return [
    ...Object.keys(SEMANTIC_EVENTS).filter(
      (type) =>
        !type.startsWith('com.rezics.semantic.erasure.') &&
        // These Source commands only schedule delivery. The receiving commands
        // still have locator coverage for any work committed by the receiver.
        type !== CREDIT_HOLDER_REFRESH &&
        type !== IDENTITY_RATING_REPAIR_CHECKPOINT &&
        type !== CANONICAL_GENERATION_COMMITTED &&
        type !== CANONICAL_GENERATION_CONTINUATION,
    ),
    SEMANTIC_LOCATOR_SCHEDULED,
    'com.rezics.access.role-grant.create.v1',
    'com.rezics.access.role-grant.change.v1',
    'com.rezics.access.role-grant.revoke.v1',
    'com.rezics.access.context-role-delivery-advanced.v1',
    subjectCreated,
    contextCreated,
    'com.rezics.semantic.context-directory.changed.v1',
    'com.rezics.definitions.published.v1',
    'com.rezics.definitions.activated.v1',
    subjectVisibilityChanged,
    statementVisibilityChanged,
    ...ZONE_HISTORY_EVENT_TYPES,
  ];
}

export function semanticBootstrapTypes(): string[] {
  return [
    IDENTITY_EPOCH_BOOTSTRAP,
    IDENTITY_EPOCH_BOOTSTRAP_SCHEDULED,
    SUBJECT_MERGED,
    SUBJECT_REVISED,
    LINKS_MOVING,
    subjectCreated,
  ];
}

export function semanticBookCardTypes(): string[] {
  return [
    subjectCreated,
    SUBJECT_REVISED,
    SUBJECT_ADOPTED,
    SUBJECT_MERGED,
    subjectVisibilityChanged,
    statementVisibilityChanged,
  ];
}

export function semanticDirectoryTypes(): string[] {
  return [contextCreated, RECORD_DELETED, RECORD_RESTORED];
}
