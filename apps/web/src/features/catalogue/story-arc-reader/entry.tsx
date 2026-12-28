import { loadArcReader } from './actions';
import { StoryArcReader } from './view';
import { arcOverviewMode, type ArcTransport } from './model';
import { storyArcType } from '../contract/media-types';

const transport: ArcTransport = (data) => loadArcReader({ data });

type Props = Omit<Parameters<typeof StoryArcReader>[0], 'transport' | 'arcSubject' | 'discover'> & {
  subject: Parameters<typeof arcOverviewMode>[0];
  definitions: Parameters<typeof arcOverviewMode>[1];
};

export function StoryArcOverview({ subject, definitions, ...props }: Props) {
  const mode = arcOverviewMode(subject, definitions, props.locale);
  if (!mode) return null;
  return (
    <StoryArcReader
      {...props}
      transport={transport}
      arcSubject={subject.type === storyArcType}
      discover={mode === 'discover'}
    />
  );
}
