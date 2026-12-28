import { EntityPicker } from '@rezics/ui/entity-picker';
import { coverSrc } from '../../media/cover-src';
import { m } from '../../paraglide/messages.js';
import { searchSubjectChoices } from '../../subject/choice-search';

export function PickSubject({ choose }: { choose: (id: string) => void }) {
  return (
    <EntityPicker
      search={searchSubjectChoices}
      src={coverSrc}
      label={m.search_label()}
      placeholder={m.board_preview_search()}
      onValueChange={(items) => {
        if (items[0]) choose(items[0].id);
      }}
    />
  );
}
