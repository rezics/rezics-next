import { managedDiscussionFixture } from './managed-classification';
import { interfaceRealmId } from './realm-home-interface';
import type { BoardWatchScope } from '../../threads/board-watch/contract';

/** Use the directory's own IDs, names and revision for the private watch story. */
export function storyWatchScope(ids: readonly string[]): BoardWatchScope | null {
  const { fields, policyRevision, subjects } = managedDiscussionFixture(interfaceRealmId);
  const choices = fields.flatMap((field) =>
    field.source === 'assignment'
      ? field.options.flatMap((option) => {
          if (!ids.includes(option.id)) return [];
          const name = option.label ?? subjects.find((subject) => subject.id === option.subjectId)?.name;
          return name ? [{ choiceId: option.id, name, fieldName: field.name }] : [];
        })
      : [],
  );
  return choices.length ? { choices, policyRevision, incomplete: choices.length !== ids.length } : null;
}
