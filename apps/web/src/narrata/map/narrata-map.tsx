import {
  Background,
  BaseEdge,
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
import { ArrowLeftIcon, ArrowUpRightIcon, MaximizeIcon, MinusIcon, PlusIcon, XIcon } from 'lucide-react';
import { memo, useCallback, useId, useMemo, useRef, useState, type FocusEvent } from 'react';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Card, CardContent } from '@rezics/ui/shadcn/card';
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

export interface NarrataMapProps {
  readonly label: string;
  readonly nodes: readonly NarrataMapNode[];
  readonly edges: readonly NarrataMapEdge[];
  readonly coordinates?: NarrataMapCoordinates;
  /** Change with the graph view or saved execution identity. */
  readonly scope?: string;
  readonly onBack?: (() => void) | undefined;
  readonly onDrillDown?: (node: NarrataMapNode) => void;
  readonly labels?: Partial<NarrataMapLabels>;
}

const nodeSize = { width: 180, height: 68 };
const fitOptions = { padding: 0.18, maxZoom: 1 };
const viewportDuration = 160;

type FlowNodeData = {
  node: NarrataMapNode;
  statusLabel: string | undefined;
  coordinates: NarrataMapCoordinates;
  onActivate: (id: string, origin: HTMLButtonElement) => void;
  onFocus: (id: string, event: FocusEvent<HTMLButtonElement>) => void;
  onBlur: (id: string) => void;
};
type FlowNode = Node<FlowNodeData, 'passage'>;

const Passage = memo(function Passage({ data }: NodeProps<FlowNode>) {
  const { node, coordinates, onActivate, onFocus, onBlur, statusLabel } = data;
  const vertical = coordinates === 'publication';
  return (
    <>
      <Handle type="target" position={vertical ? Position.Top : Position.Left} isConnectable={false} />
      <Button
        variant="outline"
        aria-haspopup="dialog"
        className={cn(
          'nodrag nopan relative flex h-full w-full flex-col items-start justify-center gap-0.5 rounded-xl bg-card px-3 text-start whitespace-normal shadow-xs',
          'hover:border-primary/65 hover:bg-card focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/40',
          node.status === 'ending' && 'border-primary/55',
          node.status === 'boundary' && 'border-dashed',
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
      <Handle type="source" position={vertical ? Position.Bottom : Position.Right} isConnectable={false} />
    </>
  );
});

function Loop({ sourceX, sourceY, targetX, targetY, id, markerEnd, style }: EdgeProps) {
  const x = Math.max(sourceX, targetX) + 46;
  const y = Math.min(sourceY, targetY) - 36;
  const path = `M ${sourceX},${sourceY} C ${x},${sourceY + 18} ${x},${y} ${x},${y} S ${targetX - 18},${y} ${targetX},${targetY}`;
  return <BaseEdge id={id} path={path} {...(markerEnd && { markerEnd })} {...(style && { style })} />;
}

const nodeTypes = { passage: Passage } satisfies NodeTypes;
const edgeTypes = { loop: Loop };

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
  onBack,
  onDrillDown,
  labels: customLabels,
}: NarrataMapProps) {
  const labels = useMemo(() => ({ ...defaultNarrataMapLabels, ...customLabels }), [customLabels]);
  const [hovered, setHovered] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const [selection, setSelection] = useState<{ id: string; open: boolean } | null>(null);
  const origin = useRef<HTMLButtonElement>(null);
  const sheetTitle = useRef<HTMLHeadingElement>(null);
  const regionId = useId();
  const flow = useReactFlow<FlowNode, Edge>();
  const model = useMemo(() => createMapModel(nodes, edges), [nodes, edges]);
  const positions = useMemo(() => mapPositions(nodes, coordinates), [nodes, coordinates]);
  const previewId = hovered ?? focused;
  const preview = previewId ? model.byId.get(previewId) : undefined;
  const details = selection ? nodeDetails(selection.id, model) : null;
  const detailOpen = Boolean(selection?.open && details);
  const active = preview?.id ?? (detailOpen ? details?.node.id : null);

  function closeDetails() {
    setSelection((current) => (current ? { ...current, open: false } : null));
  }

  const onActivate = useCallback((id: string, button: HTMLButtonElement) => {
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
        (rect.width >= 80 &&
          rect.left >= bounds.left &&
          rect.top >= bounds.top &&
          rect.right <= bounds.right &&
          rect.bottom <= bounds.bottom)
      )
        return;
      const graphNode = flow.getNode(id);
      if (graphNode) {
        void flow.setCenter(graphNode.position.x + nodeSize.width / 2, graphNode.position.y + nodeSize.height / 2, {
          zoom: Math.max(flow.getZoom(), 0.65),
          duration: viewportDuration,
        });
      }
    },
    [flow],
  );
  const onBlur = useCallback((id: string) => setFocused((value) => (value === id ? null : value)), []);
  const flowNodes = useMemo(
    () =>
      nodes.map((node): FlowNode => ({
        id: node.id,
        ...nodeSize,
        type: 'passage',
        position: positions.get(node.id)!,
        data: {
          node,
          statusLabel: node.status ? labels.status[node.status] : undefined,
          coordinates,
          onActivate,
          onFocus,
          onBlur,
        },
      })),
    [nodes, coordinates, positions, labels.status, onActivate, onFocus, onBlur],
  );
  const baseEdges = useMemo(
    () =>
      model.connections.map((edge): Edge => {
        const color = edge.taken ? 'var(--primary)' : 'var(--muted-foreground)';
        return {
          id: edge.id,
          source: edge.source,
          target: edge.target,
          type: edge.source === edge.target ? 'loop' : 'smoothstep',
          className: 'narrata-map-edge',
          style: { stroke: color, strokeWidth: edge.taken ? 2 : 1.25, opacity: edge.taken ? 0.78 : 0.62 },
          markerEnd: { type: MarkerType.ArrowClosed, color },
        };
      }),
    [model.connections],
  );
  const flowEdges = useMemo(() => {
    if (!active) return baseEdges;
    const incident = new Set(model.incident.get(active)?.map((edge) => edge.id));
    return baseEdges.map((edge): Edge =>
      incident.has(edge.id)
        ? {
            ...edge,
            className: 'narrata-map-edge narrata-map-edge-active',
            style: { stroke: 'var(--primary)', strokeWidth: 3, vectorEffect: 'non-scaling-stroke' },
            markerEnd: { type: MarkerType.ArrowClosed, color: 'var(--primary)' },
            zIndex: 1,
          }
        : edge,
    );
  }, [active, baseEdges, model.incident]);

  function showAdjacent(id: string) {
    setSelection({ id, open: true });
    sheetTitle.current?.focus();
    const node = flow.getNode(id);
    if (!node) return;
    void flow.setCenter(node.position.x + nodeSize.width / 2, node.position.y + nodeSize.height / 2, {
      zoom: Math.max(flow.getZoom(), 0.65),
      duration: viewportDuration,
    });
  }

  return (
    <section aria-label={label} className="min-w-0 space-y-2">
      {onBack && (
        <Button variant="ghost" onClick={onBack} className="w-fit">
          <ArrowLeftIcon data-icon="inline-start" aria-hidden />
          {labels.back}
        </Button>
      )}
      {nodes.length === 0 ? (
        <p className="rounded-xl border bg-muted/25 p-5 text-sm text-muted-foreground">{labels.empty}</p>
      ) : (
        <div
          className="relative isolate h-[clamp(19rem,56dvh,40rem)] w-full overflow-hidden rounded-xl border bg-muted/25"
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
              variant="ghost"
              size="icon"
              aria-label={labels.zoomIn}
              aria-controls={regionId}
              onClick={() => void flow.zoomIn({ duration: viewportDuration })}
            >
              <PlusIcon aria-hidden />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label={labels.zoomOut}
              aria-controls={regionId}
              onClick={() => void flow.zoomOut({ duration: viewportDuration })}
            >
              <MinusIcon aria-hidden />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label={labels.fitView}
              aria-controls={regionId}
              onClick={() => void flow.fitView({ ...fitOptions, duration: viewportDuration })}
            >
              <MaximizeIcon aria-hidden />
            </Button>
          </div>
          <div id={regionId} className="size-full">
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
              zoomOnScroll={false}
              zoomOnDoubleClick={false}
              panActivationKeyCode={null}
              minZoom={0.01}
              maxZoom={2}
              fitView
              fitViewOptions={fitOptions}
              onNodeMouseEnter={(_event, node) => setHovered(node.id)}
              onNodeMouseLeave={(_event, node) => setHovered((value) => (value === node.id ? null : value))}
            >
              <Background gap={20} color="color-mix(in oklch, var(--muted-foreground) 20%, transparent)" />
            </ReactFlow>
          </div>
          {preview && !detailOpen && (
            <Card
              aria-hidden
              data-slot="narrata-node-preview"
              className="pointer-events-none absolute inset-x-2 bottom-2 z-10 w-fit max-w-[calc(100%-1rem)] gap-0 rounded-xl py-0 shadow-sm"
            >
              <CardContent className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 sm:max-w-md">
                <p className="min-w-0 font-medium [overflow-wrap:anywhere]">{preview.title}</p>
                {preview.status && <Badge variant="secondary">{labels.status[preview.status]}</Badge>}
              </CardContent>
            </Card>
          )}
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
            finalFocus={origin}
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
                  <Button variant="ghost" size="icon" className="absolute end-3 top-3" aria-label={labels.close} />
                }
              >
                <XIcon aria-hidden />
              </SheetClose>
            </SheetHeader>
            <div className="space-y-6 px-6 py-5">
              {(details.node.href || (details.node.enter && onDrillDown)) && (
                <div className="flex flex-wrap gap-2">
                  {details.node.href && (
                    <a href={details.node.href} className={buttonVariants()}>
                      {labels.openChapter}
                      <ArrowUpRightIcon data-icon="inline-end" aria-hidden />
                    </a>
                  )}
                  {details.node.enter && onDrillDown && (
                    <Button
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
                  <ul className="divide-y rounded-lg border">
                    {details.choices.map((choice) => {
                      const target = choice.target ? model.byId.get(choice.target) : undefined;
                      return (
                        <li key={choice.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                          <span className="min-w-0 [overflow-wrap:anywhere]">{choice.label}</span>
                          {choice.status && (
                            <Badge variant={choice.status === 'taken' ? 'default' : 'secondary'}>
                              {labels.choiceStatus[choice.status]}
                            </Badge>
                          )}
                          {target && target.id !== details.node.id && (
                            <Button
                              variant="link"
                              className="h-auto max-w-full px-0 text-start whitespace-normal [overflow-wrap:anywhere]"
                              onClick={() => showAdjacent(target.id)}
                            >
                              {target.title}
                            </Button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
              {details.adjacent.length > 0 && (
                <div className="space-y-2">
                  <h3 className="font-heading font-medium">{labels.related}</h3>
                  <ul className="divide-y rounded-lg border">
                    {details.adjacent.map((node) => (
                      <li key={node.id}>
                        <Button
                          variant="ghost"
                          className="h-auto w-full justify-start rounded-none px-3 py-2.5 text-start whitespace-normal [overflow-wrap:anywhere]"
                          onClick={() => showAdjacent(node.id)}
                        >
                          {node.title}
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
