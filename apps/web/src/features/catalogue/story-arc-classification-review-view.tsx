import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { workSectionTarget } from './work-sections';
import type { EntityPickerSearch } from '@rezics/ui/entity-picker';
import { m } from '../../paraglide/messages.js';
import type { CandidateTransport } from '../../subject/candidate-review';
import { CharacterClassifications } from './character-profile-classification';
import { useCurrentReadingActive } from './editor-lifetime';
import type { EditorRead } from './statement-editor';
import type { FactsCurrent, FactsTransport } from './subject-facts';
import { storyArcClassificationFields, storyArcClassificationTransport } from './story-arc-classification-review';

export function StoryArcClassificationReview({
  read,
  locale,
  search,
  transport,
  review,
  observe,
  headingId,
  handoffToken,
  handoffReader,
  handoffReaderLive,
}: {
  read: FactsCurrent;
  locale: string;
  search: EntityPickerSearch;
  transport: FactsTransport;
  review: (property: string, session?: string) => CandidateTransport;
  observe: (next: EditorRead) => void;
  headingId?: string;
  handoffToken?: string;
  handoffReader?: string;
  handoffReaderLive?: () => boolean;
}) {
  const active = useCurrentReadingActive();
  const o = { locale: locale as never };
  const properties = storyArcClassificationFields(read.release);
  const facts = storyArcClassificationTransport(transport, active, observe);
  return (
    <section className="min-w-0 space-y-4" aria-label={m.story_arc_classification({}, o)}>
      <h2
        id={headingId}
        tabIndex={-1}
        className={`${workSectionTarget} border-t border-border pt-5 text-xl font-semibold`}
      >
        {m.story_arc_classification({}, o)}
      </h2>
      <p className="text-sm text-muted-foreground">{m.story_arc_classification_help({}, o)}</p>
      <NativeDisclosure label={m.rw_works_scope({}, o)}>
        <div className="max-w-prose space-y-2">
          <p className="text-sm text-muted-foreground">{m.story_arc_classification_work({}, o)}</p>
          <p className="text-sm text-muted-foreground">{m.story_arc_classification_independent({}, o)}</p>
          <p className="text-sm text-muted-foreground">{m.story_arc_classification_copy({}, o)}</p>
        </div>
      </NativeDisclosure>
      <CharacterClassifications
        changedSetReview
        properties={properties}
        read={read}
        locale={locale}
        search={search}
        transport={facts}
        review={review}
        {...(handoffToken ? { handoffToken } : {})}
        {...(handoffReader ? { handoffReader } : {})}
        {...(handoffReaderLive ? { handoffReaderLive } : {})}
      />
    </section>
  );
}
