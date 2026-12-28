import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { GeoLocation, GeoScopedClusterRequest } from '@rezics/geo-contract';
import { m } from '../../paraglide/messages.js';
import { useGeoAdmission, type GeoAdmission } from './admission';
import MapCanvas, { type GeoMapCamera, type GeoMapFeature, type MapCanvasProps } from './map-canvas';
import { cameraForGeometry, internalGeoHref } from './model';
import { useScopedGeoClusters, type GeoClusterReply } from './use-scoped-geo-clusters';

export type TypeListMapRow = {
  subjectId: string;
  versionId: string;
  type: string;
  label: string;
  href: string;
};

export type ZoneTypeListClusterScope = Readonly<{
  zone: string;
  revision: string;
  target: { route: string };
  node: string;
}>;

export type TypeListMapReader = Pick<
  Extract<GeoAdmission, { state: 'ready' }>,
  'state' | 'subject' | 'revision' | 'isCurrent'
>;

export function useTypeListMapAdmission(
  cacheReader: string | null | undefined,
): TypeListMapReader | Exclude<GeoAdmission, { state: 'ready' }> {
  const reader = useGeoAdmission();
  if (reader.state !== 'ready') return reader;
  if (!reader.isCurrent() || (cacheReader && cacheReader !== reader.subject)) return { state: 'denied' };
  return reader;
}

type TypeListMapProps = {
  locale: string;
  rows: readonly TypeListMapRow[];
  reader: TypeListMapReader;
  onDenied: () => void;
  clusterScope?: ZoneTypeListClusterScope | undefined;
};

type Basemap = Exclude<MapCanvasProps['style'], string>;
const unstyledMap: Basemap = { version: 8, sources: {}, layers: [] };
type MapMark = GeoMapFeature & { href: string };
type Result =
  | { kind: 'ready'; style: Basemap | null; marks: readonly MapMark[]; camera: GeoMapCamera }
  | { kind: 'unavailable' };

function admittedMarks(rows: readonly TypeListMapRow[], locations: readonly GeoLocation[]): MapMark[] | undefined {
  const bySubject = new Map(locations.map((location) => [location.subjectId.toLowerCase(), location]));
  if (rows.length !== locations.length || bySubject.size !== rows.length) return;
  const marks: MapMark[] = [];
  const versions = new Set<string>();
  for (const row of rows) {
    const location = bySubject.get(row.subjectId.toLowerCase());
    const href = internalGeoHref(row.href);
    if (
      !href ||
      !location ||
      location.subject?.type !== row.type ||
      location.versionId !== row.versionId ||
      versions.has(row.versionId)
    )
      return;
    versions.add(row.versionId);
    marks.push({ id: row.versionId, geometry: location.geometry, label: row.label, href });
  }
  return marks;
}

/** The admitted native page supplies this exact cohort, version and destination for each marker. */
export function TypeListMap({ locale, rows, reader, onDenied, clusterScope }: TypeListMapProps) {
  const [open, setOpen] = useState(false);
  const [visit] = useState(() => ({ rows, reader, clusterScope }));
  return (
    <NativeDisclosure
      data-type-list-map
      label={m.geography_map({}, { locale: locale as never })}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      {open && <TypeListMapVisit locale={locale} {...visit} onDenied={onDenied} />}
    </NativeDisclosure>
  );
}

function TypeListMapVisit({ locale, rows, reader, onDenied, clusterScope }: TypeListMapProps) {
  const [result, setResult] = useState<Result>();
  const [clusterCamera, setClusterCamera] = useState<GeoMapCamera>();
  const viewportZoom = useRef<number>(undefined);
  const loadClusters = useMemo(() => {
    if (!clusterScope) return;
    const { zone, target } = clusterScope;
    return async (criteria: GeoScopedClusterRequest, signal: AbortSignal): Promise<GeoClusterReply> => {
      const { readGeoZoneClusters } = await import('./transport');
      if (signal.aborted || !reader.isCurrent()) return { state: 'denied' };
      const reply = await readGeoZoneClusters(
        { zone, revision: clusterScope.revision, target, locale, expectedReader: reader.subject, criteria },
        signal,
      );
      return reader.isCurrent() ? reply : { state: 'denied' };
    };
  }, [clusterScope, locale, reader]);
  const { clusters, onViewportChange, onViewportMoving } = useScopedGeoClusters({
    scopeKey: clusterScope ? JSON.stringify([reader.subject, reader.revision, clusterScope]) : undefined,
    load: loadClusters,
    onDenied,
  });
  const mapLocale = useMemo(() => {
    const options = { locale: locale as never };
    return {
      'NavigationControl.ZoomIn': m.geography_zoom_in({}, options),
      'NavigationControl.ZoomOut': m.geography_zoom_out({}, options),
      'AttributionControl.ToggleAttribution': m.geography_attribution({}, options),
    };
  }, [locale]);

  useEffect(() => {
    const request = new AbortController();
    const { signal } = request;
    void (async () => {
      try {
        const { createGeoReaderPort, readGeoPlacements } = await import('./transport');
        if (signal.aborted || !reader.isCurrent()) return;
        const placement = await readGeoPlacements(
          { expectedReader: reader.subject, locale, subjectIds: rows.map(({ subjectId }) => subjectId) },
          signal,
        );
        if (signal.aborted || !reader.isCurrent()) return;
        if (placement.state === 'denied') return onDenied();
        const marks = placement.state === 'ready' ? admittedMarks(rows, placement.data) : undefined;
        if (!marks || placement.state !== 'ready') return setResult({ kind: 'unavailable' });
        const camera = cameraForGeometry(placement.data.map(({ geometry }) => geometry));
        const style = await createGeoReaderPort(reader, locale)
          .basemap(signal, { center: [camera.longitude, camera.latitude], zoom: camera.zoom })
          .catch(() => null);
        if (!signal.aborted && reader.isCurrent()) setResult({ kind: 'ready', style, marks, camera });
      } catch {
        if (!signal.aborted && reader.isCurrent()) setResult({ kind: 'unavailable' });
      }
    })();
    return () => request.abort();
  }, [locale, onDenied, reader, rows]);

  if (!reader.isCurrent()) return null;
  const options = { locale: locale as never };
  const loading = m.geography_loading_map({}, options);
  const unavailable = m.geography_map_unavailable({}, options);
  if (result?.kind !== 'ready') return <p role="status">{result ? unavailable : loading}</p>;
  return (
    <div className="space-y-2">
      <MapCanvas
        style={result.style ?? unstyledMap}
        camera={clusterCamera ?? result.camera}
        features={result.marks}
        clusters={clusters}
        clusterLabel={(count) => m.geography_cluster_results({ count }, options)}
        label={m.geography_map({}, options)}
        unavailableLabel={unavailable}
        loadingLabel={loading}
        locale={mapLocale}
        onAccessDenied={onDenied}
        onViewportMoving={clusterScope ? onViewportMoving : undefined}
        onViewportChange={(view) => {
          if (!clusterScope) return;
          viewportZoom.current = view.camera.zoom;
          onViewportChange(view);
        }}
        onClusterSelect={
          clusterScope
            ? ({ center: [longitude, latitude] }) => {
                if (!reader.isCurrent()) return;
                const zoom = Math.min(22, Math.floor(viewportZoom.current ?? result.camera.zoom) + 2);
                setClusterCamera({ longitude, latitude, zoom });
              }
            : undefined
        }
        onSelect={(versionId) => {
          if (!reader.isCurrent()) return;
          const mark = result.marks.find(({ id }) => id === versionId);
          if (mark) window.location.assign(mark.href);
        }}
      />
      {clusters?.length ? (
        <p className="text-sm text-muted-foreground">{m.geography_cluster_scope({}, options)}</p>
      ) : null}
      {result.style === null && (
        <p role="status" className="text-sm text-muted-foreground">
          {m.geography_basemap_unavailable({}, options)}
        </p>
      )}
    </div>
  );
}
