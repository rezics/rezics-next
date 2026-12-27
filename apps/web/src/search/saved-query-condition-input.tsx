import { useSession } from '../session/query';
import type { SavedQueryConditionInputProps } from '../library/collections/editor/rules/saved-query-editor/presentation';
import { ConditionEditor } from './condition-editor';
import { searchSessionOwner } from './search-session-owner';

/** Entity reads take only the released property targets and public Subject operand. Owner leaves stay local. */
export function SavedQueryConditionInput(props: SavedQueryConditionInputProps) {
  const session = useSession();
  const reader = session.state === 'signed-in' ? searchSessionOwner(session) : null;
  const release = props.metadata.digest;
  return (
    <ConditionEditor
      {...props}
      embedded
      framed={false}
      showHeading={false}
      entityLookup={
        release ? { locale: props.locale, release, ...(reader ? { reader } : {}), available: !!reader } : undefined
      }
    />
  );
}
