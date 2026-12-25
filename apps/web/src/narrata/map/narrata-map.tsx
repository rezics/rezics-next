import {
  BaseEdge,
  getBezierPath,
  useViewportStore,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
  type NodeTypes,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowUpRightIcon,
  MaximizeIcon,
  MinusIcon,
  PlusIcon,
  XIcon,
} from 'lucide-react';
import {
  memo,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FocusEvent,
} from 'react';
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from '@rezics/ui/shadcn/combobox';
import { InputGroupButton } from '@rezics/ui/shadcn/input-group';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Sheet, SheetClose, SheetContent, SheetHeader, SheetTitle } from '@rezics/ui/shadcn/sheet';
import { m } from '../../paraglide/messages.js';
import { cn } from '@rezics/ui/utils';
import {
  createMapModel,
  mapPositions,
  nodeDetails,
  type NarrataMapCoordinates,
  type NarrataMapEdge,
  type NarrataMapNode,
} from './map-model';
import { DenseMapCanvas, type DenseMapControls, type DenseMapGroup } from './dense-map-canvas';
import { layoutNarrataMap, readingLayout, mapNodeSize } from './map-layout';
import { defaultNarrataMapLabels, type NarrataMapLabels } from './map-copy';

export type { NarrataMapLabels } from './map-copy';
export type {
  NarrataMapChoice,
  NarrataMapChoiceStatus,
  NarrataMapCoordinates,
  NarrataMapEdge,
  NarrataMapNode,
  NarrataMapStatus,
} from './map-model';

type Point = { x: number; y: number };

export interface NarrataMapProps {
  readonly label: string;
  readonly nodes: readonly NarrataMapNode[];
  readonly edges: readonly NarrataMapEdge[];
  readonly coordinates?: NarrataMapCoordinates;
  readonly positions?: ReadonlyMap<string, Point>;
  readonly groups?: readonly DenseMapGroup[];
  /** Change with the graph view or saved execution identity. */
  readonly scope?: string;
  readonly currentNode?: string | undefined;
  readonly onBack?: (() => void) | undefined;
  readonly onDrillDown?: (node: NarrataMapNode) => void;
  readonly labels?: Partial<NarrataMapLabels>;
}

const denseThreshold = 100;
const resultBatch = 40;
const viewportDuration = 160;

type FlowNodeData = {
  node: NarrataMapNode;
  vertical: boolean;
  current: boolean;
  statusLabel: string | undefined;
  onActivate: (id: string, origin: HTMLElement) => void;
  onFocus: (id: string, event: FocusEvent<HTMLButtonElement>) => void;
  onBlur: (id: string) => void;
};
type FlowNode = Node<FlowNodeData, 'passage'>;

const Passage = memo(function Passage({ data }: NodeProps<FlowNode>) {
  const { node, onActivate, onFocus, onBlur, statusLabel } = data;
  const branch = node.status === 'section' || node.status === 'group';
  return (
    <>
      <Handle
        type="target"
        position={data.vertical ? Position.Top : Position.Left}
        isConnectable={false}
        className="pointer-events-none opacity-0"
      />
      <Button
        variant="outline"
        aria-haspopup="dialog"
        aria-current={data.current ? 'location' : undefined}
        className={cn(
          'nodrag relative flex select-none h-full w-full flex-col items-start justify-center gap-0.5 rounded-xl bg-card px-3 text-start whitespace-normal shadow-xs',
          branch && 'items-center px-1.5 text-center text-[15px] font-semibold',
          'hover:border-[var(--narrata-choice)] hover:bg-card focus-visible:border-[var(--narrata-choice)]',
          data.current && 'ring-2 ring-[var(--narrata-choice)] ring-offset-2',
          node.status === 'ending' && 'border-[var(--narrata-ending)]',
          node.status === 'boundary' && 'border-dashed text-muted-foreground',
        )}
        onClick={(event) => onActivate(node.id, event.currentTarget)}
        onFocus={(event) => onFocus(node.id, event)}
        onBlur={() => onBlur(node.id)}
      >
        <span
          className={cn(
            'leading-tight text-pretty [overflow-wrap:anywhere]',
            branch || (data.vertical && node.status !== 'chapter') ? 'line-clamp-2' : 'line-clamp-3',
          )}
        >
          {node.title}
        </span>
        {branch || node.status === 'chapter' ? (
          <span className="sr-only">{statusLabel}</span>
        ) : (
          statusLabel && (
            <Badge
              variant={node.status === 'ending' ? 'default' : 'secondary'}
              className="h-4 max-w-full rounded-sm px-1.5"
            >
              <span className="truncate">{statusLabel}</span>
            </Badge>
          )
        )}
      </Button>
      <Handle
        type="source"
        position={data.vertical ? Position.Bottom : Position.Right}
        isConnectable={false}
        className="pointer-events-none opacity-0"
      />
    </>
  );
});

type FlowEdge = Edge<{ rail?: number; lane: number }, 'passage'>;

function PassageEdge({
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  id,
  data,
  markerEnd,
  style,
}: EdgeProps<FlowEdge>) {
  const path =
    data?.rail === undefined
      ? getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition })[0]
      : returnPath(sourceX, sourceY, targetX, targetY, data.rail, data.lane, sourcePosition === Position.Bottom);
  return (
    <BaseEdge id={id} path={path} interactionWidth={0} {...(markerEnd && { markerEnd })} {...(style && { style })} />
  );
}

function returnPath(
  sourceX: number,
  sourceY: number,
  targetX: number,
  targetY: number,
  rail: number,
  lane: number,
  vertical: boolean,
) {
  const gap = 9 + lane * 2;
  // Return arrows enter away from the forward arrow, even when both share a passage.
  const offset = vertical ? 28 : 14;
  if (vertical)
    return `M ${sourceX + offset} ${sourceY} v ${gap} H ${rail} V ${targetY - gap} H ${targetX + offset} v ${gap}`;
  return `M ${sourceX} ${sourceY + offset} h ${gap} V ${rail} H ${targetX - gap} V ${targetY + offset} h ${gap}`;
}

const nodeTypes = { passage: Passage } satisfies NodeTypes;
const edgeTypes = { passage: PassageEdge };

export function NarrataMap(props: NarrataMapProps) {
  const [branches, setBranches] = useState<ReadonlyMap<string, string>>(() => new Map());
  const { scope, onDrillDown } = props;
  const region = useRef<HTMLElement>(null);
  const previousScope = useRef(scope);
  useEffect(() => {
    // A drill or Back removes the focused control along with the previous diagram.
    if (previousScope.current !== scope && onDrillDown && document.activeElement === document.body)
      region.current?.focus({ preventScroll: true });
    previousScope.current = scope;
  }, [scope, onDrillDown]);
  return (
    <section ref={region} tabIndex={-1} aria-label={props.label} className="min-w-0 space-y-2">
      <ReactFlowProvider key={scope}>
        <MapCanvas
          {...props}
          currentNode={props.currentNode ?? (scope ? branches.get(scope) : undefined)}
          {...(scope &&
            onDrillDown && {
              onDrillDown: (node: NarrataMapNode) => {
                setBranches((previous) => new Map(previous).set(scope, node.id));
                onDrillDown(node);
              },
            })}
        />
      </ReactFlowProvider>
    </section>
  );
}

export default NarrataMap;

function MapCanvas({
  label,
  nodes,
  edges,
  coordinates = 'reader',
  positions: placed,
  currentNode,
  groups,
  onBack,
  onDrillDown,
  labels: customLabels,
}: NarrataMapProps) {
  const labels = useMemo(() => ({ ...defaultNarrataMapLabels, ...customLabels }), [customLabels]);
  const [hovered, setHovered] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const [selection, setSelection] = useState<{ id: string; open: boolean } | null>(null);
  const origin = useRef<HTMLElement>(null);
  const chapterReturn = useRef<HTMLElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const denseControls = useRef<DenseMapControls>(null);
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(resultBatch);
  const sheetTitle = useRef<HTMLHeadingElement>(null);
  const regionId = useId();
  const flow = useReactFlow<FlowNode, FlowEdge>();
  const model = useMemo(() => createMapModel(nodes, edges), [nodes, edges]);
  const dense = nodes.length >= denseThreshold || model.connections.length >= 400;
  const width = useViewportStore((state) => state.width);
  const height = useViewportStore((state) => state.height);
  const overview = nodes.some(({ status }) => status === 'group' || status === 'section');
  const layout = useMemo(() => {
    if (placed) return placed;
    if (!dense) return layoutNarrataMap(nodes, model.connections, coordinates);
    const normalized = mapPositions(nodes, coordinates);
    if (coordinates === 'reader') return normalized;
    // Publication layers run on the vertical axis. Leave room for their cards after rotating the map.
    return new Map(Array.from(normalized, ([id, point]) => [id, { x: point.y * 2, y: point.x / 2 }]));
  }, [placed, dense, nodes, coordinates, model.connections]);
  const diagram = useMemo(
    () => (dense || placed ? null : readingLayout(layout, width, overview)),
    [dense, placed, layout, width, overview],
  );
  const positions = diagram?.positions ?? layout;
  const nodeSize = diagram?.size ?? mapNodeSize;
  const vertical = diagram?.vertical ?? false;
  const previewId = hovered ?? focused;
  const preview = previewId ? model.byId.get(previewId) : undefined;
  const selectedId = selection?.id;
  const details = useMemo(() => (selectedId ? nodeDetails(selectedId, model) : null), [selectedId, model]);
  const destinations = new Set(details?.choices.map((choice) => choice.target));
  const related = details?.adjacent.filter((node) => !destinations.has(node.id)) ?? [];
  const detailOpen = Boolean(selection?.open && details);
  const active = detailOpen ? details?.node.id : (preview?.id ?? selectedId ?? currentNode);

  useEffect(() => {
    const href = details?.node.href;
    if (!href?.startsWith('#')) return;
    function returnToMap(event: HashChangeEvent) {
      if (!event.oldURL || window.location.hash || new URL(event.oldURL).hash !== href) return;
      chapterReturn.current?.focus({ preventScroll: true });
      chapterReturn.current = null;
    }
    window.addEventListener('hashchange', returnToMap);
    return () => window.removeEventListener('hashchange', returnToMap);
  }, [details?.node.href]);

  function closeDetails() {
    setSelection((current) => (current ? { ...current, open: false } : null));
  }

  // Initial framing should leave a readable passage and a way into its branches.
  // Fit remains available when seeing all connections matters more than reading names.
  const bounds = useMemo(() => {
    if (dense || !positions.size) return null;
    const points = [...positions.values()];
    const left = Math.min(...points.map((p) => p.x));
    const top = Math.min(...points.map((p) => p.y));
    const right = Math.max(...points.map((p) => p.x)) + nodeSize.width;
    const bottom = Math.max(...points.map((p) => p.y)) + nodeSize.height;
    return { left, top, width: right - left + (vertical ? 8 : 0), height: bottom - top + (vertical ? 0 : 24) };
  }, [dense, positions, nodeSize, vertical]);
  const entry = nodes.find((node) => node.status !== 'boundary')?.id;
  const frame = useCallback(
    (fit: boolean, focus?: string, duration = 0) => {
      if (!width || !height || !bounds) return;
      const zoom = fit ? Math.min(1, (width - 32) / bounds.width, (height - 32) / bounds.height) : 1;
      const point = positions.get(focus ?? entry ?? '') ?? positions.values().next().value;
      if (!point) return;
      const axis = (space: number, start: number, span: number, position: number, size: number, primary: boolean) => {
        const centered = (space - span * zoom) / 2 - start * zoom;
        if (fit || space >= span) return centered;
        const offset = !focus && primary ? 16 - position : (space - size) / 2 - position;
        return Math.min(16 - start, Math.max(space - 16 - start - span, offset));
      };
      void flow.setViewport(
        {
          zoom,
          x: axis(width, bounds.left, bounds.width, point.x, nodeSize.width, !vertical),
          y: axis(height, bounds.top, bounds.height, point.y, nodeSize.height, vertical),
        },
        { duration },
      );
    },
    [flow, width, height, bounds, positions, nodeSize, vertical, entry],
  );
  const framed = useRef('');
  useLayoutEffect(() => {
    if (!flow.viewportInitialized || !bounds || !width || !height) return;
    const key = [width, height, bounds.width, bounds.height, vertical].join('/');
    if (framed.current === key) return;
    framed.current = key;
    frame(false, selectedId ?? currentNode);
  }, [flow.viewportInitialized, bounds, width, height, vertical, frame, selectedId, currentNode]);
  const center = useCallback(
    (id: string) => {
      if (denseControls.current) {
        denseControls.current.center(id);
        return;
      }
      if (flow.getZoom() <= 1) {
        frame(false, id, viewportDuration);
        return;
      }
      const point = positions.get(id);
      if (point)
        void flow.setCenter(point.x + nodeSize.width / 2, point.y + nodeSize.height / 2, {
          zoom: Math.max(flow.getZoom(), 1),
          duration: viewportDuration,
        });
    },
    [flow, positions, nodeSize, frame],
  );

  const onActivate = useCallback(
    (id: string, button: HTMLElement) => {
      origin.current = button;
      if (button === search.current || (!dense && flow.getZoom() < 1)) center(id);
      setSelection({ id, open: true });
    },
    [center, dense, flow],
  );
  const onFocus = useCallback(
    (id: string, event: FocusEvent<HTMLButtonElement>) => {
      const element = event.currentTarget;
      if (!element.matches(':focus-visible')) return;
      setHovered(null);
      setFocused(id);
      const container = element.closest('.react-flow');
      const rect = element.getBoundingClientRect();
      const bounds = container?.getBoundingClientRect();
      if (
        !bounds ||
        (rect.height >= 44 &&
          rect.left >= bounds.left &&
          rect.top >= bounds.top &&
          rect.right <= bounds.right &&
          rect.bottom <= bounds.bottom)
      )
        return;
      center(id);
    },
    [center],
  );
  const onBlur = useCallback((id: string) => setFocused((value) => (value === id ? null : value)), []);
  const flowNodes = useMemo(
    () =>
      dense
        ? []
        : nodes.map((node): FlowNode => ({
            id: node.id,
            ...nodeSize,
            type: 'passage',
            position: positions.get(node.id)!,
            data: {
              node,
              vertical,
              current: node.id === (selectedId ?? currentNode),
              statusLabel: node.status ? labels.status[node.status] : undefined,
              onActivate,
              onFocus,
              onBlur,
            },
          })),
    [dense, nodes, positions, labels.status, onActivate, onFocus, onBlur, vertical, nodeSize, selectedId, currentNode],
  );
  const needsLocator = nodes.length > 1;
  const browse = overview ? labels.browseMap : labels.browseChapters;
  const prompt = overview ? labels.findOnMap : labels.findChapter;
  const searchable = useMemo(
    () => (needsLocator ? nodes.map(({ id, title }) => ({ id, title, index: title.toLocaleLowerCase() })) : []),
    [needsLocator, nodes],
  );
  const filtered = useMemo(() => {
    const text = query.trim().toLocaleLowerCase();
    return searchable.filter(({ index }) => index.includes(text));
  }, [query, searchable]);
  const matches = useMemo(() => filtered.slice(0, limit), [filtered, limit]);
  const showMore = () => {
    if (limit < filtered.length) setLimit(limit + resultBatch);
  };
  const baseEdges = useMemo(() => {
    if (dense) return [];
    const ranks = vertical ? new Map([...positions].map(([id, { x, y }]) => [id, { x: y, y: x }])) : positions;
    const rankBottoms = new Map<number, number>();
    for (const { x, y } of ranks.values()) rankBottoms.set(x, Math.max(rankBottoms.get(x) ?? y, y));
    const rails = new Map<number, number>();
    // Several returns can share a corridor. Keep the forward choices readable until inspection.
    const returnOpacity = model.connections.length > 24 ? 0.16 : 0.5;
    return model.connections.map((edge): FlowEdge => {
      const source = ranks.get(edge.source)!;
      const target = ranks.get(edge.target)!;
      const returns = target.x <= source.x;
      let lane = 0;
      let rail: number | undefined;
      if (returns) {
        let y = Math.max(source.y, target.y);
        for (const [x, bottom] of rankBottoms) {
          if (x >= target.x && x <= source.x) y = Math.max(y, bottom);
        }
        lane = (rails.get(y) ?? 0) % 4;
        rails.set(y, lane + 1);
        rail = y + (vertical ? nodeSize.width + 8 + lane * 4 : nodeSize.height + 10 + lane * 6);
      }
      const choice = Boolean(overview || edge.label || edge.taken);
      const color = returns ? 'var(--narrata-return)' : choice ? 'var(--narrata-choice)' : 'var(--muted-foreground)';
      return {
        id: edge.id,
        source: edge.source,
        target: edge.target,
        type: 'passage',
        data: { lane, ...(rail !== undefined && { rail }) },
        className: 'narrata-map-edge',
        style: {
          stroke: color,
          strokeWidth: returns ? 1.5 : choice ? 2.3 : 1.6,
          opacity: returns ? returnOpacity : choice ? 0.82 : 0.58,
          ...(returns && { strokeDasharray: '6 4' }),
        },
        markerEnd: { type: MarkerType.ArrowClosed, color },
      };
    });
  }, [dense, model.connections, positions, overview, nodeSize, vertical]);
  const flowEdges = useMemo(() => {
    if (dense || !active) return baseEdges;
    const incident = new Set(model.incident.get(active)?.map((edge) => edge.id));
    return baseEdges.map((edge): FlowEdge =>
      incident.has(edge.id)
        ? {
            ...edge,
            className: 'narrata-map-edge narrata-map-edge-active',
            style: { ...edge.style, strokeWidth: edge.data?.rail !== undefined ? 2.5 : 3, opacity: 1 },
            zIndex: 1,
          }
        : edge,
    );
  }, [active, baseEdges, dense, model.incident]);

  function showAdjacent(id: string) {
    setSelection({ id, open: true });
    sheetTitle.current?.focus();
    center(id);
  }

  return (
    <>
      {onBack && (
        <div className="flex min-w-0 items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            onClick={onBack}
            className="ui-touch-target shrink-0"
            aria-label={labels.back}
            title={labels.back}
          >
            <ArrowLeftIcon className="rtl:rotate-180" aria-hidden />
          </Button>
          <h2 className="min-w-0 font-heading text-lg font-semibold wrap-anywhere">{label}</h2>
        </div>
      )}
      {nodes.length > 0 && (
        <div className="flex min-w-0 items-center gap-1">
          {needsLocator && (
            <Combobox<(typeof matches)[number]>
              items={matches}
              value={null}
              inputValue={query}
              filter={null}
              itemToStringLabel={(item) => item.title}
              itemToStringValue={(item) => item.id}
              onInputValueChange={(text, details) => {
                if (details.reason === 'input-change' || details.reason === 'input-clear') {
                  setQuery(text);
                  setLimit(resultBatch);
                }
              }}
              onItemHighlighted={(item) => {
                if (item && item === matches.at(-1)) showMore();
              }}
              onValueChange={(item) => {
                if (!item || !search.current) return;
                setQuery('');
                setLimit(resultBatch);
                onActivate(item.id, search.current);
              }}
            >
              <ComboboxInput
                ref={search}
                aria-label={prompt}
                placeholder={prompt}
                className="min-w-0 flex-1 max-w-sm bg-background"
                showTrigger={false}
              >
                <InputGroupButton
                  size="icon-xs"
                  aria-label={browse}
                  render={<ComboboxTrigger />}
                  className="ui-touch-target -me-1 data-pressed:bg-transparent"
                />
              </ComboboxInput>
              <ComboboxContent className="min-w-[min(22rem,calc(100vw-2rem))]">
                <ComboboxEmpty>{overview ? labels.noMatches : labels.noChaptersFound}</ComboboxEmpty>
                <ComboboxList
                  aria-label={browse}
                  onScroll={({ currentTarget: list }) => {
                    if (list.scrollHeight - list.scrollTop - list.clientHeight < 80) showMore();
                  }}
                >
                  {(item: (typeof matches)[number]) => (
                    <ComboboxItem
                      key={item.id}
                      value={item}
                      className="min-h-11 wrap-anywhere"
                      aria-setsize={filtered.length}
                    >
                      {item.title}
                    </ComboboxItem>
                  )}
                </ComboboxList>
              </ComboboxContent>
            </Combobox>
          )}
          <div role="group" aria-label={labels.mapControls} className="ms-auto flex shrink-0">
            <Button
              className="ui-touch-target"
              variant="ghost"
              size="icon"
              aria-label={labels.zoomIn}
              title={labels.zoomIn}
              aria-controls={regionId}
              onClick={() =>
                dense ? denseControls.current?.zoomIn() : void flow.zoomIn({ duration: viewportDuration })
              }
            >
              <PlusIcon aria-hidden />
            </Button>
            <Button
              className="ui-touch-target"
              variant="ghost"
              size="icon"
              aria-label={labels.zoomOut}
              title={labels.zoomOut}
              aria-controls={regionId}
              onClick={() =>
                dense ? denseControls.current?.zoomOut() : void flow.zoomOut({ duration: viewportDuration })
              }
            >
              <MinusIcon aria-hidden />
            </Button>
            <Button
              className="ui-touch-target"
              variant="ghost"
              size="icon"
              aria-label={labels.fitView}
              title={labels.fitView}
              aria-controls={regionId}
              onClick={() => (dense ? denseControls.current?.fitView() : frame(true, undefined, viewportDuration))}
            >
              <MaximizeIcon aria-hidden />
            </Button>
          </div>
        </div>
      )}
      {nodes.length === 0 ? (
        <p className="py-3 text-sm text-muted-foreground">{labels.empty}</p>
      ) : (
        <div
          className={cn(
            'relative isolate w-full overflow-hidden rounded-xl border bg-muted/25',
            nodes.length <= 8
              ? 'h-[clamp(18rem,42dvh,32rem)]'
              : 'h-[clamp(21rem,48dvh,27rem)] sm:h-[clamp(22rem,65dvh,48rem)]',
            '[--narrata-choice:#2563a8] [--narrata-return:#9d561f] [--narrata-ending:#187555]',
            'dark:[--narrata-choice:#82b7f6] dark:[--narrata-return:#e6a572] dark:[--narrata-ending:#6ac7a3]',
          )}
          style={
            diagram
              ? { height: `clamp(11rem, ${diagram.contentHeight + (vertical ? 44 : 84)}px, max(24rem, 62dvh))` }
              : undefined
          }
          onKeyDown={(event) => {
            if (event.key === 'Escape' && preview) {
              setFocused(null);
              setHovered(null);
            }
          }}
        >
          <div
            id={regionId}
            className="size-full bg-[radial-gradient(circle,var(--border)_1px,transparent_1px)] bg-size-[20px_20px]"
          >
            {dense ? (
              <DenseMapCanvas
                nodes={nodes}
                connections={model.connections}
                positions={positions}
                {...(groups && { groups })}
                active={active}
                currentNode={selectedId ?? currentNode}
                label={label}
                onHover={setHovered}
                onActivate={onActivate}
                controllerRef={denseControls}
              />
            ) : (
              <ReactFlow
                nodes={flowNodes}
                edges={flowEdges}
                nodeTypes={nodeTypes}
                edgeTypes={edgeTypes}
                nodesDraggable={false}
                nodesConnectable={false}
                nodesFocusable={false}
                edgesFocusable={false}
                elementsSelectable={false}
                zoomOnScroll
                preventScrolling
                zoomOnDoubleClick={false}
                panOnDrag
                paneDragThreshold={4}
                panActivationKeyCode={null}
                minZoom={0.035}
                maxZoom={2}
                onNodeMouseMove={(_event, node) => setHovered(node.id)}
                onNodeMouseLeave={(_event, node) => setHovered((value) => (value === node.id ? null : value))}
              />
            )}
          </div>
        </div>
      )}
      {nodes.length > 0 && (
        <div className="relative flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span className={cn(preview && !detailOpen && 'invisible')}>{labels.mapGestures}</span>
          {preview && !detailOpen && (
            <div
              aria-hidden
              data-slot="narrata-node-preview"
              className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex min-w-0 items-center gap-2 rounded-lg bg-background py-1 text-sm text-foreground"
            >
              <span className="line-clamp-3 min-w-0 font-medium [overflow-wrap:anywhere]">{preview.title}</span>
              {preview.status && <Badge variant="secondary">{labels.status[preview.status]}</Badge>}
            </div>
          )}
          <div className={cn('flex gap-x-3', preview && !detailOpen && 'invisible')}>
            <span className="flex items-center gap-1.5">
              <span className="w-4 border-t-2 border-[#2563a8] dark:border-[#82b7f6]" aria-hidden />
              {labels.choiceEdge}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-4 border-t-2 border-dashed border-[#9d561f] dark:border-[#e6a572]" aria-hidden />
              {labels.returnEdge}
            </span>
          </div>
        </div>
      )}
      <Sheet
        open={detailOpen}
        onOpenChange={(open) => {
          if (!open) closeDetails();
        }}
      >
        {details && (
          <SheetContent
            showCloseButton={false}
            initialFocus={sheetTitle}
            finalFocus={() => origin.current ?? false}
            className="w-full overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-md"
          >
            <SheetHeader className="border-b pe-16">
              <SheetTitle
                ref={sheetTitle}
                tabIndex={-1}
                className="text-xl focus:outline-none [overflow-wrap:anywhere]"
              >
                {details.node.title}
              </SheetTitle>
              {details.node.status && (
                <Badge variant={details.node.status === 'ending' ? 'default' : 'secondary'}>
                  {labels.status[details.node.status]}
                </Badge>
              )}
              <SheetClose
                render={
                  <Button
                    variant="ghost"
                    size="icon"
                    className="ui-touch-target absolute end-3 top-3"
                    aria-label={labels.close}
                  />
                }
              >
                <XIcon aria-hidden />
              </SheetClose>
            </SheetHeader>
            <div className="space-y-6 px-6 py-5">
              {(details.node.href || (details.node.enter && onDrillDown)) && (
                <div className="flex flex-wrap gap-2">
                  {details.node.href && (
                    <a
                      href={details.node.href}
                      {...(!details.node.href.startsWith('#') && {
                        target: '_blank',
                        rel: 'noopener',
                        'aria-description': m.revision_history_new_tab(),
                        title: m.revision_history_new_tab(),
                      })}
                      className={buttonVariants({ className: 'ui-control' })}
                      onClick={(event) => {
                        if (
                          details.node.href?.startsWith('#') &&
                          !event.metaKey &&
                          !event.ctrlKey &&
                          !event.shiftKey &&
                          !event.altKey
                        ) {
                          // Let the local chapter receive focus instead of returning to the pin.
                          chapterReturn.current = origin.current;
                          origin.current = null;
                          closeDetails();
                        }
                      }}
                    >
                      {labels.openChapter}
                      <ArrowUpRightIcon data-icon="inline-end" aria-hidden />
                    </a>
                  )}
                  {details.node.enter && onDrillDown && (
                    <Button
                      className="ui-control"
                      variant={details.node.href ? 'outline' : 'default'}
                      onClick={() => {
                        closeDetails();
                        onDrillDown(details.node);
                      }}
                    >
                      {labels.drillDown}
                    </Button>
                  )}
                </div>
              )}
              {details.node.href === null && (
                <p className="text-sm text-muted-foreground">{labels.chapterUnavailable}</p>
              )}
              {details.choices.length > 0 && (
                <div className="space-y-2">
                  <h3 className="font-heading font-medium">{labels.choices}</h3>
                  <ul className="divide-y divide-border border-y border-border">
                    {details.choices.map((choice) => {
                      const target = choice.target ? model.byId.get(choice.target) : undefined;
                      return (
                        <li key={choice.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                          <span className="min-w-0 [overflow-wrap:anywhere]">{choice.label}</span>
                          {choice.status && (
                            <Badge variant={choice.status === 'taken' ? 'default' : 'secondary'}>
                              {labels.choiceStatus[choice.status]}
                            </Badge>
                          )}
                          {target && target.id !== details.node.id && (
                            <Button
                              variant="ghost"
                              className="ui-control h-auto w-full justify-start px-0 text-start whitespace-normal [overflow-wrap:anywhere]"
                              onClick={() => showAdjacent(target.id)}
                            >
                              <ArrowRightIcon aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
                              <bdi>{target.title}</bdi>
                            </Button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
              {related.length > 0 && (
                <div className="space-y-2">
                  <h3 className="font-heading font-medium">{labels.related}</h3>
                  <ul className="divide-y divide-border border-y border-border">
                    {related.map((node) => (
                      <li key={node.id}>
                        <Button
                          variant="ghost"
                          className="h-auto w-full justify-start rounded-none px-3 py-2.5 text-start whitespace-normal [overflow-wrap:anywhere]"
                          onClick={() => showAdjacent(node.id)}
                        >
                          <ArrowRightIcon aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
                          <bdi>{node.title}</bdi>
                        </Button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </SheetContent>
        )}
      </Sheet>
    </>
  );
}
