import {
  BaseEdge,
  getBezierPath,
  getNodesBounds,
  getViewportForBounds,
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
import { memo, useCallback, useId, useMemo, useRef, useState, type FocusEvent } from 'react';
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '@rezics/ui/shadcn/combobox';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Sheet, SheetClose, SheetContent, SheetHeader, SheetTitle } from '@rezics/ui/shadcn/sheet';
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
import { layoutNarrataMap, mapNodeSize as nodeSize } from './map-layout';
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
  readonly onBack?: (() => void) | undefined;
  readonly onDrillDown?: (node: NarrataMapNode) => void;
  readonly labels?: Partial<NarrataMapLabels>;
}

const fitOptions = { padding: '10%', maxZoom: 1 } as const;
const denseThreshold = 100;
const resultBatch = 40;
const viewportDuration = 160;

type FlowNodeData = {
  node: NarrataMapNode;
  statusLabel: string | undefined;
  onActivate: (id: string, origin: HTMLElement) => void;
  onFocus: (id: string, event: FocusEvent<HTMLButtonElement>) => void;
  onBlur: (id: string) => void;
};
type FlowNode = Node<FlowNodeData, 'passage'>;

const Passage = memo(function Passage({ data }: NodeProps<FlowNode>) {
  const { node, onActivate, onFocus, onBlur, statusLabel } = data;
  return (
    <>
      <Handle type="target" position={Position.Left} isConnectable={false} className="pointer-events-none opacity-0" />
      <Button
        variant="outline"
        aria-haspopup="dialog"
        className={cn(
          'nodrag relative flex cursor-grab select-none active:cursor-grabbing h-full w-full flex-col items-start justify-center gap-0.5 rounded-xl bg-card px-3 text-start whitespace-normal shadow-xs',
          'hover:border-[var(--narrata-choice)] hover:bg-card focus-visible:border-[var(--narrata-choice)]',
          node.status === 'ending' && 'border-[var(--narrata-ending)]',
          node.status === 'boundary' && 'border-dashed text-muted-foreground',
        )}
        onClick={(event) => onActivate(node.id, event.currentTarget)}
        onFocus={(event) => onFocus(node.id, event)}
        onBlur={() => onBlur(node.id)}
      >
        <span className="line-clamp-2 leading-tight [overflow-wrap:anywhere]">{node.title}</span>
        {statusLabel && (
          <Badge
            variant={node.status === 'ending' ? 'default' : 'secondary'}
            className="h-4 max-w-full rounded-sm px-1.5"
          >
            <span className="truncate">{statusLabel}</span>
          </Badge>
        )}
      </Button>
      <Handle type="source" position={Position.Right} isConnectable={false} className="pointer-events-none opacity-0" />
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
      : returnPath(sourceX, sourceY, targetX, targetY, data.rail, data.lane);
  return (
    <BaseEdge id={id} path={path} interactionWidth={0} {...(markerEnd && { markerEnd })} {...(style && { style })} />
  );
}

function returnPath(sourceX: number, sourceY: number, targetX: number, targetY: number, rail: number, lane: number) {
  const out = sourceX + 16 + lane * 5;
  const into = targetX - 16 - lane * 5;
  const turn = 8;
  return `M ${sourceX} ${sourceY} H ${out - turn} Q ${out} ${sourceY} ${out} ${sourceY + turn} V ${rail - turn} Q ${out} ${rail} ${out - turn} ${rail} H ${into + turn} Q ${into} ${rail} ${into} ${rail - turn} V ${targetY + turn} Q ${into} ${targetY} ${into + turn} ${targetY} H ${targetX}`;
}

const nodeTypes = { passage: Passage } satisfies NodeTypes;
const edgeTypes = { passage: PassageEdge };

export function NarrataMap(props: NarrataMapProps) {
  return (
    <ReactFlowProvider key={props.scope}>
      <MapCanvas {...props} />
    </ReactFlowProvider>
  );
}

export default NarrataMap;

function MapCanvas({
  label,
  nodes,
  edges,
  coordinates = 'reader',
  positions: placed,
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
  const search = useRef<HTMLInputElement>(null);
  const denseControls = useRef<DenseMapControls>(null);
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(resultBatch);
  const sheetTitle = useRef<HTMLHeadingElement>(null);
  const regionId = useId();
  const flow = useReactFlow<FlowNode, FlowEdge>();
  const model = useMemo(() => createMapModel(nodes, edges), [nodes, edges]);
  const dense = nodes.length >= denseThreshold || model.connections.length >= 400;
  const positions = useMemo(() => {
    if (placed) return placed;
    if (!dense) return layoutNarrataMap(nodes, model.connections, coordinates);
    const normalized = mapPositions(nodes, coordinates);
    if (coordinates === 'reader') return normalized;
    // Publication layers run on the vertical axis. Leave room for their cards after rotating the map.
    return new Map(Array.from(normalized, ([id, point]) => [id, { x: point.y * 2, y: point.x / 2 }]));
  }, [placed, dense, nodes, coordinates, model.connections]);
  const previewId = hovered ?? focused;
  const preview = previewId ? model.byId.get(previewId) : undefined;
  const selectedId = selection?.id;
  const details = useMemo(() => (selectedId ? nodeDetails(selectedId, model) : null), [selectedId, model]);
  const destinations = new Set(details?.choices.map((choice) => choice.target));
  const related = details?.adjacent.filter((node) => !destinations.has(node.id)) ?? [];
  const detailOpen = Boolean(selection?.open && details);
  const active = detailOpen ? details?.node.id : preview?.id;

  function closeDetails() {
    setSelection((current) => (current ? { ...current, open: false } : null));
  }

  const center = useCallback(
    (id: string) => {
      if (denseControls.current) {
        denseControls.current.center(id);
        return;
      }
      const point = positions.get(id);
      if (point)
        void flow.setCenter(point.x + nodeSize.width / 2, point.y + nodeSize.height / 2, {
          zoom: Math.max(flow.getZoom(), 1),
          duration: viewportDuration,
        });
    },
    [flow, positions],
  );

  const onActivate = useCallback((id: string, button: HTMLElement) => {
    origin.current = button;
    setSelection({ id, open: true });
  }, []);
  const onFocus = useCallback(
    (id: string, event: FocusEvent<HTMLButtonElement>) => {
      const element = event.currentTarget;
      if (!element.matches(':focus-visible')) return;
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
              statusLabel: node.status ? labels.status[node.status] : undefined,
              onActivate,
              onFocus,
              onBlur,
            },
          })),
    [dense, nodes, positions, labels.status, onActivate, onFocus, onBlur],
  );
  // Keep the chooser stable while panning or zooming, including while it owns focus.
  const width = useViewportStore((state) => state.width);
  const height = useViewportStore((state) => state.height);
  const needsLocator = useMemo(() => {
    if (dense || nodes.length >= 20) return true;
    if (!width || !height || nodes.length < 2) return false;
    const fit = getViewportForBounds(
      getNodesBounds(flowNodes),
      width,
      height,
      0.035,
      fitOptions.maxZoom,
      fitOptions.padding,
    );
    return nodeSize.height * fit.zoom < 44;
  }, [dense, nodes.length, flowNodes, width, height]);
  const overview = nodes.some(({ status }) => status === 'group' || status === 'section');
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
    const rankBottoms = new Map<number, number>();
    for (const { x, y } of positions.values()) rankBottoms.set(x, Math.max(rankBottoms.get(x) ?? y, y));
    const rails = new Map<number, number>();
    return model.connections.map((edge): FlowEdge => {
      const source = positions.get(edge.source)!;
      const target = positions.get(edge.target)!;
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
        rail = y + nodeSize.height + 16 + lane * 8;
      }
      const choice = Boolean(edge.label || edge.taken);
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
          strokeWidth: choice ? 2.3 : 1.6,
          opacity: choice ? 0.82 : 0.58,
          ...(returns && { strokeDasharray: '6 4' }),
        },
        markerEnd: { type: MarkerType.ArrowClosed, color },
      };
    });
  }, [dense, model.connections, positions]);
  const flowEdges = useMemo(() => {
    if (dense || !active) return baseEdges;
    const incident = new Set(model.incident.get(active)?.map((edge) => edge.id));
    return baseEdges.map((edge): FlowEdge =>
      incident.has(edge.id)
        ? {
            ...edge,
            className: 'narrata-map-edge narrata-map-edge-active',
            style: { ...edge.style, strokeWidth: 3.5, opacity: 1 },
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
    <section aria-label={label} className="min-w-0 space-y-2">
      {onBack && (
        <Button variant="ghost" onClick={onBack} className="ui-control w-fit">
          <ArrowLeftIcon data-icon="inline-start" aria-hidden />
          {labels.back}
        </Button>
      )}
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
            center(item.id);
            onActivate(item.id, search.current);
          }}
        >
          <ComboboxInput
            ref={search}
            aria-label={prompt}
            placeholder={prompt}
            className="w-full max-w-sm bg-background"
          />
          <ComboboxContent>
            <ComboboxEmpty>{overview ? labels.noMatches : labels.noChaptersFound}</ComboboxEmpty>
            <ComboboxList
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
          onKeyDown={(event) => {
            if (event.key === 'Escape' && preview) {
              setFocused(null);
              setHovered(null);
            }
          }}
        >
          <div
            role="group"
            aria-label={labels.mapControls}
            className="absolute end-2 top-2 z-10 flex flex-col gap-1 rounded-xl border bg-card p-1 shadow-xs"
          >
            <Button
              className="ui-touch-target"
              variant="ghost"
              size="icon"
              aria-label={labels.zoomIn}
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
              aria-controls={regionId}
              onClick={() =>
                dense
                  ? denseControls.current?.fitView()
                  : void flow.fitView({ ...fitOptions, duration: viewportDuration })
              }
            >
              <MaximizeIcon aria-hidden />
            </Button>
          </div>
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
                fitView
                fitViewOptions={fitOptions}
                onNodeMouseEnter={(_event, node) => setHovered(node.id)}
                onNodeMouseLeave={(_event, node) => setHovered((value) => (value === node.id ? null : value))}
              />
            )}
          </div>
          {preview && !detailOpen && (
            <div
              aria-hidden
              data-slot="narrata-node-preview"
              className="pointer-events-none absolute inset-x-2 bottom-2 z-10 flex w-fit min-w-0 max-w-[calc(100%-1rem)] flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-card px-3 py-2 text-card-foreground sm:max-w-md"
            >
              <p className="min-w-0 font-medium [overflow-wrap:anywhere]">{preview.title}</p>
              {preview.status && <Badge variant="secondary">{labels.status[preview.status]}</Badge>}
            </div>
          )}
        </div>
      )}
      {nodes.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span>{labels.mapGestures}</span>
          <div className="flex gap-x-3">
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
    </section>
  );
}
