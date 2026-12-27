import { m } from '../../../../paraglide/messages.js';
import type { TypeChoice, PresentationChoiceState } from './model';

function choiceStateLabel(state: PresentationChoiceState) {
  return state === 'automatic' ? m.collection_choice_reset_draft() : m.collection_choice_replacement();
}

function typeChoiceLabel(choice: TypeChoice) {
  return choice.availability === 'automatic'
    ? m.library_collection_mixed_label()
    : choice.label || m.collection_choice_type_unavailable();
}

/** These descriptions concern the supplied configuration, not invented Type-specific layouts. */
export function ConfiguredAspect({ presentation }: Pick<TypeChoice, 'presentation'>) {
  if (!presentation) return null;
  return (
    <p className="text-sm text-muted-foreground">
      {presentation.imageAspect === 'landscape'
        ? m.collection_choice_landscape()
        : presentation.imageAspect === 'square'
          ? m.collection_choice_square()
          : m.collection_choice_portrait()}
    </p>
  );
}

export function TypeChoiceMeaning({ choice }: { choice: TypeChoice }) {
  return (
    <div className="grid min-w-0 gap-y-2 sm:row-span-3 sm:grid-rows-subgrid" data-draft-type-state={choice.state}>
      <p className="font-medium [overflow-wrap:anywhere]">{typeChoiceLabel(choice)}</p>
      {choice.availability === 'unavailable' ? (
        <p className="text-sm text-muted-foreground">{m.collection_choice_retained_type_help()}</p>
      ) : (
        <ConfiguredAspect presentation={choice.presentation} />
      )}
      {choice.state !== 'retained' ? (
        <p className="text-sm text-muted-foreground">{choiceStateLabel(choice.state)}</p>
      ) : null}
    </div>
  );
}
