import { mapExtent, type MapLayer, type MapMarker, type MapPoint, type SubjectMap } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { Box, Flag, House, LocateFixed, MapPin, Minus, NotebookPen, Plus, Shrink, Star, UserRound } from 'lucide-react';
import { useCallback, useContext, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { PreviewImages } from '../../editor/preview-images';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { DocumentImageCaption } from '../document-image-credit';
import type { DocumentImagePresentation } from '../document-media';
import { selectDocumentImageInspectionVariant } from '../document-image-inspection';
import { markerGroups } from './map-reading';
import { useRetainedImage } from './preview-scope';

export function MapSymbol({ icon }: { icon: MapLayer['icon'] }) {
  const Icon = { pin: MapPin, star: Star, flag: Flag, home: House, chest: Box, person: UserRound }[icon];
  return <Icon aria-hidden className="size-4 shrink-0" />;
}

// Coordinates are fractions of this sheet's drawing. A visit keeps no image or annotations.
export type MapViewport = { zoom: number; center: { x: number; y: number }; selected: string | null };

type Props = {
  position?: RefObject<MapViewport | null> | undefined;
  map: SubjectMap;
  selected: string | null;
  onSelect: (key: string) => void;
  onPlace?: ((point: MapPoint) => void) | undefined;
  label: (marker: MapMarker) => string;
  localImage?: string | undefined;
  expanded?: boolean;
  visited?: ReadonlySet<string>;
  noted?: ReadonlySet<string>;
  onGroup?: (markers: MapMarker[]) => void;
};

export function MapCanvas(props: Props) {
  const lookup = useContext(PreviewImages);
  const { upload } = props.map;
  const retained = useRetainedImage(upload);
  const image = upload ? lookup(upload) : null;
  const src = image ? selectDocumentImageInspectionVariant(image)?.src : (props.localImage ?? retained);
  if (!src)
    return (
      <div className="rounded-xl bg-muted p-4 text-sm text-muted-foreground">
        {m.content_edition_image_unavailable()}
      </div>
    );
  return <Drawing key={JSON.stringify([src, image?.digest])} {...props} src={src} image={image} />;
}

const percent = (n: number) => `${(100 * n) / mapExtent}%`;
const position = (point: MapPoint) => ({ left: percent(point.x), top: percent(point.y) });

// Native scrolling keeps keyboard and touch panning available without intercepting page gestures.
function Drawing({
  map,
  selected,
  onSelect,
  onPlace,
  label,
  src,
  image,
  expanded,
  visited,
  noted,
  onGroup,
  position: savedPosition,
}: Props & { src: string; image: DocumentImagePresentation | null }) {
  const viewport = useRef<HTMLDivElement>(null);
  const plane = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; left: number; top: number; moved: boolean } | null>(null);
  const [restored] = useState(() => savedPosition?.current);
  const [zoom, setZoom] = useState(restored?.zoom ?? 1);
  const [ratio, loaded] = useState<number | null>(null);
  const [size, resize] = useState({ width: 0, height: 0 });
  const failed = ratio === 0;
  const layers = new Map(map.layers.map((layer) => [layer.key, layer]));
  const current = map.markers.find((marker) => marker.key === selected)?.points[0];
  const width = Math.max(0, Math.min(size.width - 44, (size.height - 44) * (ratio ?? 1))) * zoom;
  const height = ratio ? width / ratio : 0;
  const indexed = !!onGroup;
  const pins = indexed ? markerGroups(map.markers, selected, width, height) : map.markers.map((marker) => [marker]);
  useLayoutEffect(() => {
    const root = viewport.current;
    if (!root) return;
    const measure = () => resize({ width: root.clientWidth, height: root.clientHeight });
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => observer.disconnect();
  }, [failed]);

  const center = useRef(restored?.center ?? { x: 0.5, y: 0.5 });
  const previousSelection = useRef<string | null>(restored?.selected ?? null);
  const previousWidth = useRef(0);
  useLayoutEffect(() => {
    const root = viewport.current;
    const drawing = plane.current;
    if (!root || !drawing || !width || !height) return;
    const focusChanged = !!current && selected !== previousSelection.current;
    previousSelection.current = selected;
    const resized = previousWidth.current !== width;
    previousWidth.current = width;
    if (!focusChanged && !resized) return;
    if (focusChanged) center.current = { x: current.x / mapExtent, y: current.y / mapExtent };

    const focus = center.current;
    root.scrollLeft = drawing.offsetLeft + width * focus.x - root.clientWidth / 2;
    root.scrollTop = drawing.offsetTop + height * focus.y - root.clientHeight / 2;
    if (savedPosition) savedPosition.current = { center: focus, zoom, selected };
  }, [width, height, selected, current?.x, current?.y, savedPosition, zoom]);

  function rememberPan() {
    const root = viewport.current;
    const drawing = plane.current;
    if (!root || !drawing || !width || !height) return;
    center.current = {
      x: (root.scrollLeft + root.clientWidth / 2 - drawing.offsetLeft) / width,
      y: (root.scrollTop + root.clientHeight / 2 - drawing.offsetTop) / height,
    };
    if (savedPosition) savedPosition.current = { center: center.current, zoom, selected };
  }

  function magnify(scale: number) {
    if (zoom === 1 && current) center.current = { x: current.x / mapExtent, y: current.y / mapExtent };
    else rememberPan();
    setZoom(scale);
  }
  function locate() {
    const root = viewport.current;
    const drawing = plane.current;
    if (!root || !drawing || !current) return;
    const point = { x: current.x / mapExtent, y: current.y / mapExtent };
    center.current = point;
    if (zoom < 2) setZoom(2);
    else {
      root.scrollLeft = drawing.offsetLeft + width * point.x - root.clientWidth / 2;
      root.scrollTop = drawing.offsetTop + height * point.y - root.clientHeight / 2;
      rememberPan();
    }
    root.focus({ preventScroll: true });
    root.scrollIntoView({ block: 'nearest' });
  }
  const cached = useCallback((img: HTMLImageElement | null) => {
    if (img?.complete) loaded(img.naturalHeight ? img.naturalWidth / img.naturalHeight : 0);
  }, []);
  if (failed)
    return (
      <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
        {m.content_edition_image_unavailable()}
        <Button className="ui-control-sm" type="button" size="sm" variant="outline" onClick={() => loaded(null)}>
          {m.document_image_retry()}
        </Button>
      </div>
    );
  return (
    <div className="min-w-0 space-y-1" data-slot="map-drawing">
      <div
        ref={viewport}
        onScroll={savedPosition ? rememberPan : undefined}
        role="region"
        aria-label={map.title || m.subject_map_title()}
        tabIndex={0}
        dir="ltr"
        className={`relative isolate scroll-mt-24 overflow-auto rounded-xl bg-muted outline-offset-2 select-none focus-visible:outline-2 focus-visible:outline-ring ${expanded ? 'h-[65dvh]' : indexed ? 'h-[clamp(14rem,63cqw,26rem)]' : 'h-[clamp(14rem,42dvh,28rem)]'} ${onPlace ? 'cursor-crosshair' : zoom > 1 ? 'cursor-grab active:cursor-grabbing' : ''}`}
        onPointerDown={(event) => {
          drag.current = null;
          if (event.pointerType !== 'mouse' || event.button !== 0 || zoom === 1) return;
          drag.current = {
            x: event.clientX,
            y: event.clientY,
            left: event.currentTarget.scrollLeft,
            top: event.currentTarget.scrollTop,
            moved: false,
          };
        }}
        onPointerMove={(event) => {
          const start = drag.current;
          if (!start || !(event.buttons & 1)) return;
          const dx = event.clientX - start.x;
          const dy = event.clientY - start.y;
          if (!start.moved && Math.hypot(dx, dy) < 5) return;
          start.moved = true;
          event.currentTarget.setPointerCapture(event.pointerId);
          event.currentTarget.scrollLeft = start.left - dx;
          event.currentTarget.scrollTop = start.top - dy;
        }}
        onClickCapture={(event) => {
          if (event.detail && drag.current?.moved) event.stopPropagation();
          drag.current = null;
        }}
      >
        <div className="grid min-h-full min-w-full w-max place-items-center p-[22px]">
          <div
            ref={plane}
            className="relative"
            style={ratio ? { width, height } : { width: 1, height: 1 }}
            onClick={(event) => {
              if (!onPlace || !ratio || !event.detail) return;
              const rect = event.currentTarget.getBoundingClientRect();
              const x = Math.round(((event.clientX - rect.left) / rect.width) * mapExtent);
              const y = Math.round(((event.clientY - rect.top) / rect.height) * mapExtent);
              if (x >= 0 && y >= 0 && x <= mapExtent && y <= mapExtent) onPlace({ x, y });
            }}
          >
            <img
              ref={cached}
              src={src}
              alt={map.title}
              draggable={false}
              loading="lazy"
              decoding="async"
              style={{ display: 'block', width: '100%', height: '100%', maxWidth: 'none', margin: 0, borderRadius: 0 }}
              onLoad={(event) => loaded(event.currentTarget.naturalWidth / event.currentTarget.naturalHeight)}
              onError={() => loaded(0)}
            />
            {ratio ? (
              <>
                <svg
                  viewBox={`0 0 ${mapExtent} ${mapExtent}`}
                  preserveAspectRatio="none"
                  aria-hidden
                  className="pointer-events-none absolute inset-0 size-full overflow-visible"
                >
                  {map.markers.map((marker) => {
                    if (marker.points.length < 2) return null;
                    const Shape = marker.shape === 'area' ? 'polygon' : 'polyline';
                    const active = marker.key === selected;
                    const color = layers.get(marker.layer)?.color;
                    return (
                      <Shape
                        key={marker.key}
                        points={marker.points.map((p) => `${p.x},${p.y}`).join(' ')}
                        fill={marker.shape === 'area' ? color : 'none'}
                        fillOpacity={active ? 0.38 : 0.2}
                        stroke={color}
                        strokeWidth={active ? 5 : 3}
                        strokeLinejoin="round"
                        vectorEffect="non-scaling-stroke"
                        opacity={visited?.has(marker.key) && !active ? 0.5 : 1}
                        className={onPlace ? '' : 'pointer-events-auto cursor-pointer'}
                        onClick={onPlace ? undefined : () => onSelect(marker.key)}
                      />
                    );
                  })}
                </svg>
                {pins.map((group) => {
                  const marker = group[0]!;
                  const point = marker.points[0];
                  const layer = layers.get(marker.layer);
                  if (!point || !layer) return null;
                  const active = marker.key === selected;
                  const cluster = group.length > 1;
                  const title = cluster ? m.subject_map_nearby({ count: group.length }) : label(marker);
                  const color =
                    cluster && group.some((item) => item.layer !== marker.layer) ? 'var(--foreground)' : layer.color;
                  return (
                    <Button
                      key={marker.key}
                      type="button"
                      variant="ghost"
                      size="icon"
                      className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] pointer-coarse:size-11 bg-background text-foreground shadow-md hover:z-10 hover:bg-background focus-visible:z-20 ${active ? 'z-10 ring-[3px] ring-foreground ring-offset-2' : group.every((item) => visited?.has(item.key)) ? 'opacity-60' : ''}`}
                      style={{ ...position(point), borderColor: color }}
                      tabIndex={indexed ? -1 : undefined}
                      title={title}
                      aria-label={title}
                      aria-pressed={active}
                      onClick={(event) => {
                        event.stopPropagation();
                        if (cluster && onGroup) onGroup(group);
                        else if (onPlace && selected && !active) onPlace(point);
                        else onSelect(marker.key);
                      }}
                    >
                      {cluster && !active ? (
                        <span className="font-semibold text-base tabular-nums">{group.length}</span>
                      ) : (
                        <MapSymbol icon={layer.icon} />
                      )}
                      {noted?.has(marker.key) ? (
                        <span
                          aria-hidden
                          className="absolute -end-2 -top-2 grid size-5 place-items-center rounded-full border border-background bg-foreground text-background"
                        >
                          <NotebookPen className="size-3" />
                        </span>
                      ) : null}
                    </Button>
                  );
                })}
                {onPlace &&
                  map.markers
                    .find((marker) => marker.key === selected)
                    ?.points.slice(1)
                    .map((p, i) => (
                      <span
                        className="pointer-events-none absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background bg-foreground shadow"
                        key={i}
                        style={position(p)}
                      />
                    ))}
              </>
            ) : null}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <Button
          className="ui-touch-target"
          type="button"
          size="icon"
          variant="ghost"
          disabled={!ratio || zoom <= 1}
          aria-label={m.geography_zoom_out()}
          onClick={() => magnify(zoom / 2)}
        >
          <Minus aria-hidden />
        </Button>
        <span className="min-w-12 text-center text-xs tabular-nums">{zoom * 100}%</span>
        <Button
          className="ui-touch-target"
          type="button"
          size="icon"
          variant="ghost"
          disabled={!ratio || zoom >= 8}
          aria-label={m.geography_zoom_in()}
          onClick={() => magnify(zoom * 2)}
        >
          <Plus aria-hidden />
        </Button>
        <Button
          className="ui-control-sm px-2"
          type="button"
          size="sm"
          variant="ghost"
          aria-label={m.document_image_inspection_fit()}
          title={m.document_image_inspection_fit()}
          onClick={() => magnify(1)}
        >
          <Shrink aria-hidden />
          {m.board_preview_fit()}
        </Button>
        {indexed && current ? (
          <Button
            className="ui-control-sm ms-auto"
            type="button"
            variant="outline"
            size="sm"
            disabled={!ratio}
            onClick={locate}
          >
            <LocateFixed aria-hidden />
            {m.subject_map_locate()}
          </Button>
        ) : null}
        {!ratio && (
          <span role="status" className={indexed && current ? 'sr-only' : 'text-xs'}>
            {m.candidate_loading()}
          </span>
        )}
      </div>
      {ratio && image?.credit ? (
        <figure className="m-0">
          <DocumentImageCaption description={map.title} credit={image.credit} locale={getLocale()} stage={false} />
        </figure>
      ) : null}
    </div>
  );
}
