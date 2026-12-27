import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Cover, parseListPresentation } from '@rezics/ui/cover';
import { m } from '../../../../paraglide/messages.js';
import { coverSrc } from '../../../../media/cover-src';
import type { CollectionListPresentations, CollectionTypeOption } from '../../collection-presentation';
import { collectionMemberRatio } from '../../collection-presentation';
import { ConfiguredAspect } from './choice-summary';

/** Supplied release choices can be corrected in place without changing the preview's occurrence Types. */
export function ReleasedTypeChoices({
  types,
  kind,
  listPresentations,
  disabled,
  onChange,
  name,
}: {
  types: readonly CollectionTypeOption[] | null | undefined;
  kind: string | null;
  listPresentations: CollectionListPresentations | undefined;
  disabled: boolean;
  onChange: (kind: string | null) => void;
  name: string;
}) {
  if (!types?.length) return null;
  return (
    <NativeDisclosure label={m.collection_choice_released_options()} className="bg-transparent">
      <fieldset className="min-w-0 space-y-3" disabled={disabled} data-released-type-choices>
        <legend className="sr-only">{m.library_collection_kind()}</legend>
        <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3 has-[:checked]:border-primary has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/30">
          <input
            type="radio"
            name={name}
            value=""
            checked={kind === null}
            onChange={() => onChange(null)}
            className="mt-1 size-4 shrink-0 accent-primary"
          />
          <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{m.library_collection_mixed_label()}</span>
        </label>
        <ul className="grid min-w-0 gap-3 sm:grid-cols-2">
          {types.map((type) => {
            const presentation = parseListPresentation(listPresentations?.[type.id]);
            return (
              <li key={type.id} className="min-w-0 rounded-lg border border-border p-3 has-[:checked]:border-primary">
                <div className="flex min-w-0 items-start gap-3">
                  {presentation ? (
                    <div className="w-16 shrink-0" aria-hidden="true" data-type-frame-example>
                      <Cover
                        subject={{ id: `type-frame:${type.id}`, title: type.label, types: [type.id] }}
                        cover={null}
                        size="fill"
                        src={coverSrc}
                        ratio={collectionMemberRatio({ type: type.id }, undefined, listPresentations)}
                        listPresentation={presentation}
                        decorative
                      />
                    </div>
                  ) : null}
                  <div className="min-w-0 flex-1 space-y-2 [overflow-wrap:anywhere]">
                    <label className="flex cursor-pointer items-start gap-2 rounded-sm py-1 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/30">
                      <input
                        type="radio"
                        name={name}
                        value={type.id}
                        checked={kind === type.id}
                        onChange={() => onChange(type.id)}
                        className="mt-1 size-4 shrink-0 accent-primary"
                      />
                      <span className="font-medium">{type.label || m.collection_choice_type_unavailable()}</span>
                    </label>
                    <ConfiguredAspect presentation={presentation} />
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </fieldset>
    </NativeDisclosure>
  );
}
