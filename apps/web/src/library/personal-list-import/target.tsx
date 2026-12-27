import type { EntityPickerSubject } from '@rezics/ui/entity-picker';
import { CopyEditionPicker } from '../copy-edition-picker';
import { m } from '../../paraglide/messages.js';

export function VndbTargetSearch({
  needsMatch,
  disabled,
  value,
  onChange,
}: {
  needsMatch: boolean;
  disabled: boolean;
  value: EntityPickerSubject | null;
  onChange: (target: EntityPickerSubject | null) => void;
}) {
  return (
    <div className="space-y-2">
      <h4 className="font-medium">{m.library_vndb_action_match()}</h4>
      {needsMatch ? <p className="text-sm text-muted-foreground">{m.library_vndb_target_help()}</p> : null}
      <CopyEditionPicker label={m.library_vndb_target_search()} value={value} disabled={disabled} onChange={onChange} />
    </div>
  );
}
