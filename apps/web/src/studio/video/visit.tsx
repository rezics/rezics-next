import { readRealmPublicationScope } from '../../community/realm-picker';
import { lazy, Suspense, useContext, useRef } from 'react';
import { useBlocker } from '@tanstack/react-router';
import { getLocale } from '../../paraglide/runtime.js';
import { useReaderVisit } from '../../reader/lifetime/index';
import { searchSubjectChoices } from '../../subject/choice-search';
import { videoClient } from '../../video/client';
import { CreatorCenter } from '../creator-center';
import { StudioPreparing } from '../visit-state';
import { videoCopy } from './copy';
import { VideoServicesContext } from './session';
import { VideoStudio, type VideoVisitProps } from './workspace';

const Review = lazy(() => import('../../video/view').then(({ VideoReview }) => ({ default: VideoReview })));
const producer = () => import('../../video/producer');

export default function VideoVisit(props: VideoVisitProps) {
  const visit = useReaderVisit(JSON.stringify(props.address), props.locale, getLocale);
  const services = useContext(VideoServicesContext) ?? {
    client: videoClient,
    searchWorks: searchSubjectChoices,
    releaseRealm: readRealmPublicationScope,
  };
  const dirty = useRef(false);
  const current = () => visit.current() && props.current();
  const guarded = () => dirty.current && current();
  useBlocker({
    shouldBlockFn: () => guarded() && !window.confirm(videoCopy(props.locale).leave),
    enableBeforeUnload: guarded,
  });
  return (
    <CreatorCenter section="video">
      <VideoStudio
        {...props}
        current={current}
        {...services}
        producer={producer}
        dirty={dirty}
        preview={(playback, title) => (
          <Suspense fallback={<StudioPreparing />}>
            <Review playback={playback} title={title} locale={props.locale} incarnation={playback} />
          </Suspense>
        )}
      />
    </CreatorCenter>
  );
}
