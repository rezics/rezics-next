import type { SubjectMap } from '@rezics/document';
import { useEffect, useRef, useState } from 'react';
import { useAtlasSession } from '../../atlas/reader-session';
import { postExplorationId, useExploration } from '../../atlas/progress';
import { MapExplorer, MapFrame } from './map-reader';
import { initialMapView, linkedMapView, type MapSource, type MapViewport } from './map-reading';

type Props = { map: SubjectMap; source?: MapSource | undefined; immutable?: boolean; editing?: boolean };

export function MapReader(props: Props) {
  const { identity } = useAtlasSession();
  return <Explore key={JSON.stringify([identity, props.source])} {...props} />;
}

function Explore({ map, source, immutable, editing }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const position = useRef<MapViewport | null>(null);
  const [view, change] = useState(() => initialMapView(map));
  const active = source && !editing ? postExplorationId(source) : null;
  const progress = useExploration(active);

  useEffect(() => {
    if (!immutable || !source) return;
    const follow = () => {
      const linked = linkedMapView(source, map, window.location.hash);
      if (!linked) return;
      change(linked);
      root.current?.scrollIntoView?.({ block: 'center' });
    };
    follow();
    window.addEventListener('hashchange', follow);
    return () => window.removeEventListener('hashchange', follow);
  }, [immutable, source?.occurrenceId, map]);

  return (
    <MapFrame title={map.title} root={root}>
      {(expanded) => (
        <>
          <MapExplorer
            map={map}
            source={source}
            editing={editing}
            expanded={expanded}
            view={view}
            position={position}
            onChange={change}
            progress={active ? progress : undefined}
            details={(marker) => progress.note(marker.key)}
          />
          {progress.controls}
        </>
      )}
    </MapFrame>
  );
}
