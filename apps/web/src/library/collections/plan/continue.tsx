import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { useId, useRef, useState } from 'react';
import type { CollectionMember } from '../../reads';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { planCopy } from './copy';
import { chapterDestination } from './destination';

export function continuationTargets(members: CollectionMember[], current: string) {
  return members.flatMap(({ id, subject, subjectId, destination, readingChoice }, index) => {
    if (
      !subject ||
      !id ||
      id === current ||
      readingChoice ||
      destination?.state !== 'available' ||
      destination.originUnavailable
    )
      return [];
    const position = m.library_collection_position_on_page({ position: index + 1 });
    const chapter = chapterDestination(subjectId ?? subject.id, destination);
    return [{ value: id, label: position + ' · ' + chapter.label }];
  });
}

export function ContinuePlan({
  targets,
  busy,
  commit,
}: {
  targets: ReturnType<typeof continuationTargets>;
  busy: boolean;
  commit: (target: string) => void;
}) {
  const copy = planCopy[getLocale()];
  const [choice, choose] = useState<string | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const close = () => {
    choose(null);
    trigger.current?.focus();
  };
  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="ui-control-sm"
        ref={trigger}
        aria-expanded={choice !== null}
        aria-controls={id}
        disabled={busy}
        onClick={() => (choice === null ? choose('') : close())}
      >
        {copy.continuePlan}
      </Button>
      <div id={id} hidden={choice === null} className="min-w-0 basis-full">
        {choice !== null && (
          <div className="max-w-xl space-y-2 py-2 text-sm">
            {targets.length ? (
              <ChoiceField
                wrap
                label={copy.resumeAt}
                value={choice}
                onValueChange={choose}
                disabled={busy}
                items={[{ value: '', label: copy.chooseStep }, ...targets]}
              />
            ) : (
              <p role="status">{copy.noneLeft}</p>
            )}
            <div className="flex flex-wrap gap-2">
              {targets.length > 0 && (
                <Button
                  type="button"
                  disabled={!choice || busy}
                  className="ui-control h-auto max-w-full whitespace-normal wrap-anywhere"
                  onClick={() => choice && commit(choice)}
                >
                  {copy.moveMarker}
                </Button>
              )}
              <Button type="button" variant="ghost" className="ui-control" disabled={busy} onClick={close}>
                {m.action_cancel()}
              </Button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
