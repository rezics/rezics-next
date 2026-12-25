import { useImperativeHandle, useLayoutEffect, useMemo, useRef, type Ref } from 'react';
import { mapNodeSize as card } from './map-layout';
import type { NarrataMapEdge, NarrataMapNode } from './map-model';

type Point = { x: number; y: number };

export interface DenseMapGroup extends Point {
  readonly id: string;
  readonly title: string;
  readonly width: number;
  readonly height: number;
}

export interface DenseMapControls {
  zoomIn(): void;
  zoomOut(): void;
  fitView(): void;
  center(id: string): void;
}

interface DenseMapCanvasProps {
  readonly nodes: readonly NarrataMapNode[];
  readonly connections: readonly NarrataMapEdge[];
  readonly positions: ReadonlyMap<string, Point>;
  readonly groups?: readonly DenseMapGroup[] | undefined;
  readonly active?: string | null | undefined;
  readonly currentNode?: string | undefined;
  readonly label?: string | undefined;
  readonly onHover: (id: string | null) => void;
  readonly onActivate: (id: string, origin: HTMLElement) => void;
  readonly controllerRef?: Ref<DenseMapControls> | undefined;
}

const cellSize = 256;
const cardThreshold = 0.48;
// At this scale a card still has a 46px touch target and room for three lines.
const readingScale = 0.68;
const maxZoom = 2;
const noGroups: readonly DenseMapGroup[] = [];

type PlottedNode = Point & { node: NarrataMapNode; color: 'visited' | 'ending' | 'plain' };
type PlottedEdge = { from: PlottedNode; to: PlottedNode; kind: 'ordinary' | 'choice' | 'return' | 'taken' };
type Camera = Point & { scale: number; width: number; height: number; ratio: number };
type Pointer = { start: Point; last: Point; moved: boolean };

function sceneFor(
  nodes: DenseMapCanvasProps['nodes'],
  connections: DenseMapCanvasProps['connections'],
  positions: DenseMapCanvasProps['positions'],
  groups: readonly DenseMapGroup[],
) {
  const byId = new Map<string, PlottedNode>();
  const grid = new Map<string, PlottedNode[]>();
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const node of nodes) {
    const position = positions.get(node.id);
    if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.y)) continue;
    const point: PlottedNode = {
      x: position.x + card.width / 2,
      y: position.y + card.height / 2,
      node,
      color: node.status === 'ending' ? 'ending' : node.status === 'visited' ? 'visited' : 'plain',
    };
    byId.set(node.id, point);
    const cell = `${Math.floor(point.x / cellSize)}:${Math.floor(point.y / cellSize)}`;
    const bucket = grid.get(cell);
    if (bucket) bucket.push(point);
    else grid.set(cell, [point]);
    left = Math.min(left, position.x);
    top = Math.min(top, position.y);
    right = Math.max(right, position.x + card.width);
    bottom = Math.max(bottom, position.y + card.height);
  }
  for (const group of groups) {
    left = Math.min(left, group.x);
    top = Math.min(top, group.y);
    right = Math.max(right, group.x + group.width);
    bottom = Math.max(bottom, group.y + group.height);
  }
  const incident = new Map<string, PlottedEdge[]>();
  const edges: PlottedEdge[] = [];
  for (const edge of connections) {
    const from = byId.get(edge.source);
    const to = byId.get(edge.target);
    if (!from || !to) continue;
    const plotted: PlottedEdge = {
      from,
      to,
      kind: edge.taken ? 'taken' : to.x < from.x || from === to ? 'return' : edge.label ? 'choice' : 'ordinary',
    };
    edges.push(plotted);
    for (const id of from === to ? [edge.source] : [edge.source, edge.target]) {
      const bucket = incident.get(id);
      if (bucket) bucket.push(plotted);
      else incident.set(id, [plotted]);
    }
  }
  return {
    byId,
    grid,
    edges,
    incident,
    groups,
    bounds: Number.isFinite(left) ? { left, top, right, bottom } : null,
  };
}

type Scene = ReturnType<typeof sceneFor>;

function paletteFor(canvas: HTMLCanvasElement) {
  const styles = getComputedStyle(canvas);
  const color = (property: string, fallback: string) => styles.getPropertyValue(property).trim() || fallback;
  const dark = styles.colorScheme === 'dark' || Boolean(canvas.closest('.dark'));
  return {
    ink: color('--card-foreground', '#19202a'),
    card: color('--card', '#fff'),
    border: color('--muted-foreground', '#5d6875'),
    frame: color('--muted', '#e9eef2'),
    accent: color('--primary', '#24586d'),
    choice: color('--narrata-choice', dark ? '#82b7f6' : '#2563a8'),
    return: color('--narrata-return', dark ? '#e6a572' : '#9d561f'),
    ending: color('--narrata-ending', dark ? '#6ac7a3' : '#187555'),
    font: styles.fontFamily || 'sans-serif',
  };
}

function pointRadius(scale: number) {
  return Math.min(5, 2 + scale * 7);
}

function nodeAt(x: number, y: number, camera: Camera, scene: Scene) {
  const worldX = (x - camera.x) / camera.scale;
  const worldY = (y - camera.y) / camera.scale;
  const pointRange = Math.max(6, pointRadius(camera.scale) + 2) / camera.scale;
  const cards = camera.scale >= cardThreshold;
  const halfWidth = cards ? card.width / 2 : pointRange;
  const halfHeight = cards ? card.height / 2 : pointRange;
  const firstX = Math.floor((worldX - halfWidth) / cellSize);
  const firstY = Math.floor((worldY - halfHeight) / cellSize);
  const lastX = Math.floor((worldX + halfWidth) / cellSize);
  const lastY = Math.floor((worldY + halfHeight) / cellSize);
  let winner: PlottedNode | undefined;
  let distance = Infinity;
  function check(point: PlottedNode) {
    const dx = point.x - worldX;
    const dy = point.y - worldY;
    const squared = dx ** 2 + dy ** 2;
    if (squared >= distance) return;
    if (cards ? Math.abs(dx) > halfWidth || Math.abs(dy) > halfHeight : squared > pointRange ** 2) return;
    winner = point;
    distance = squared;
  }
  if ((lastX - firstX + 1) * (lastY - firstY + 1) > scene.byId.size) {
    for (const node of scene.byId.values()) check(node);
  } else {
    for (let column = firstX; column <= lastX; column++) {
      for (let row = firstY; row <= lastY; row++) scene.grid.get(`${column}:${row}`)?.forEach(check);
    }
  }
  return winner?.node.id ?? null;
}

function arrow(path: Path2D, x: number, y: number, dx: number, dy: number, size: number) {
  const length = Math.hypot(dx, dy) || 1;
  const ux = dx / length;
  const uy = dy / length;
  path.moveTo(x, y);
  path.lineTo(x - size * ux + size * 0.55 * uy, y - size * uy - size * 0.55 * ux);
  path.lineTo(x - size * ux - size * 0.55 * uy, y - size * uy + size * 0.55 * ux);
  path.closePath();
}

function traceEdge(edge: PlottedEdge, camera: Camera, path: Path2D, heads: Path2D, highlighted: boolean) {
  const { scale, x, y, width, height } = camera;
  const fromX = edge.from.x * scale + x;
  const fromY = edge.from.y * scale + y;
  const toX = edge.to.x * scale + x;
  const toY = edge.to.y * scale + y;
  if (
    Math.max(fromX, toX) < -160 ||
    Math.min(fromX, toX) > width + 160 ||
    Math.max(fromY, toY) < -160 ||
    Math.min(fromY, toY) > height + 160
  )
    return;
  const cards = scale >= cardThreshold;
  const halfWidth = cards ? (card.width * scale) / 2 : pointRadius(scale);
  const halfHeight = cards ? (card.height * scale) / 2 : halfWidth;
  const deltaX = toX - fromX;
  const deltaY = toY - fromY;
  const head = highlighted ? 7 : scale > 0.33 ? 5 : 0;
  if (edge.from === edge.to) {
    const reach = Math.max(11, 29 * scale);
    const begin = fromX + halfWidth;
    const end = fromY - halfHeight;
    const out = begin + reach;
    const high = end - reach;
    path.moveTo(begin, fromY);
    path.bezierCurveTo(out, fromY, out, high, fromX, high);
    path.quadraticCurveTo(fromX - reach, high, fromX, end);
    if (head) arrow(heads, fromX, end, reach, reach, head);
    return;
  }
  const forward = deltaX >= 0;
  if (Math.abs(deltaX) <= 2 * halfWidth) {
    const direction = deltaY >= 0 ? 1 : -1;
    const start = fromY + direction * halfHeight;
    const end = toY - direction * halfHeight;
    const bend = Math.max(8, Math.abs(end - start) * 0.38);
    path.moveTo(fromX, start);
    path.bezierCurveTo(fromX, start + direction * bend, toX, end - direction * bend, toX, end);
    if (head) arrow(heads, toX, end, 0, direction, head);
    return;
  }
  const start = fromX + (forward ? halfWidth : -halfWidth);
  const end = toX + (forward ? -halfWidth : halfWidth);
  if (forward) {
    const bend = (end - start) * 0.42;
    path.moveTo(start, fromY);
    path.bezierCurveTo(start + bend, fromY, end - bend, toY, end, toY);
    if (head) arrow(heads, end, toY, 1, 0, head);
  } else {
    const rise = Math.min(100, Math.max(11, (start - end) * 0.14));
    const bend = (start - end) * 0.25;
    path.moveTo(start, fromY);
    path.bezierCurveTo(start - bend, fromY - rise, end + bend, toY - rise, end, toY);
    if (head) arrow(heads, end, toY, -bend, rise, head);
  }
}

function drawEdges(
  context: CanvasRenderingContext2D,
  scene: Scene,
  camera: Camera,
  colors: ReturnType<typeof paletteFor>,
  active: string | null | undefined,
) {
  const paths = {
    ordinary: { lines: new Path2D(), heads: new Path2D(), color: colors.border, alpha: 0.29, weight: 0.8, dash: [] },
    return: { lines: new Path2D(), heads: new Path2D(), color: colors.return, alpha: 0.48, weight: 0.95, dash: [4, 3] },
    choice: { lines: new Path2D(), heads: new Path2D(), color: colors.choice, alpha: 0.6, weight: 1.1, dash: [] },
    taken: { lines: new Path2D(), heads: new Path2D(), color: colors.accent, alpha: 0.86, weight: 1.65, dash: [] },
  };
  for (const edge of scene.edges) {
    const { lines, heads } = paths[edge.kind];
    traceEdge(edge, camera, lines, heads, false);
  }
  for (const style of Object.values(paths)) {
    context.globalAlpha = style.alpha * (active ? 0.7 : 1);
    context.strokeStyle = style.color;
    context.fillStyle = style.color;
    context.lineWidth = style.weight;
    context.setLineDash(style.dash);
    context.stroke(style.lines);
    context.fill(style.heads);
  }
  if (active) {
    const lines = new Path2D();
    const heads = new Path2D();
    for (const edge of scene.incident.get(active) ?? []) traceEdge(edge, camera, lines, heads, true);
    context.globalAlpha = 1;
    context.lineWidth = 2.1;
    context.setLineDash([]);
    context.strokeStyle = colors.choice;
    context.fillStyle = colors.choice;
    context.stroke(lines);
    context.fill(heads);
  }
  context.globalAlpha = 1;
  context.setLineDash([]);
}

function shortened(context: CanvasRenderingContext2D, text: string, maxWidth: number) {
  if (context.measureText(text).width <= maxWidth) return text;
  const letters = Array.from(text);
  let low = 0;
  let high = letters.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (context.measureText(letters.slice(0, middle).join('') + '…').width <= maxWidth) low = middle;
    else high = middle - 1;
  }
  return letters.slice(0, low).join('') + '…';
}

function drawGroups(
  context: CanvasRenderingContext2D,
  scene: Scene,
  camera: Camera,
  colors: ReturnType<typeof paletteFor>,
) {
  const { width, height, scale } = camera;
  context.font = `600 12px ${colors.font}`;
  for (const group of scene.groups) {
    const x = group.x * scale + camera.x;
    const y = group.y * scale + camera.y;
    const w = group.width * scale;
    const h = group.height * scale;
    if (x + w < 0 || y + h < 0 || x > width || y > height || w <= 0 || h <= 0) continue;
    context.beginPath();
    context.roundRect(x, y, w, h, Math.min(8, w / 4, h / 4));
    context.globalAlpha = 0.48;
    context.fillStyle = colors.frame;
    context.fill();
    context.globalAlpha = 0.28;
    context.lineWidth = 0.8;
    context.strokeStyle = colors.border;
    context.stroke();
    if (w > 80 && h > 38) {
      context.globalAlpha = 0.95;
      context.fillStyle = colors.ink;
      context.fillText(shortened(context, group.title, w - 16), x + 8, y + 16);
    }
  }
  context.globalAlpha = 1;
}

// Repeated section prefixes often fill a whole line. Keep room for the passage name.
function cardLines(context: CanvasRenderingContext2D, title: string, width: number, rows: number) {
  const lines: string[] = [];
  let rest = title;
  while (lines.length < rows - 1 && context.measureText(rest).width > width) {
    const prefix = shortened(context, rest, width).slice(0, -1);
    if (!prefix) break;
    const space = prefix.lastIndexOf(' ');
    const cut = space > prefix.length / 2 ? space : prefix.length;
    lines.push(rest.slice(0, cut));
    rest = rest.slice(cut).trimStart();
  }
  lines.push(shortened(context, rest, width));
  return lines;
}

function drawNodes(
  context: CanvasRenderingContext2D,
  scene: Scene,
  camera: Camera,
  colors: ReturnType<typeof paletteFor>,
  active: string | null | undefined,
) {
  const { scale, width, height } = camera;
  const showCards = scale >= cardThreshold;
  const radius = pointRadius(scale);
  const halfWidth = showCards ? (card.width * scale) / 2 : radius;
  const halfHeight = showCards ? (card.height * scale) / 2 : radius;
  const fontSize = Math.max(13, Math.min(17, 14 * scale));
  const dots = { plain: new Path2D(), visited: new Path2D(), ending: new Path2D() };
  const ink = { plain: colors.border, visited: colors.choice, ending: colors.ending };
  let selected: Point | null = null;
  if (showCards) context.font = `500 ${fontSize}px ${colors.font}`;
  for (const { node, x, y, color } of scene.byId.values()) {
    const sx = x * scale + camera.x;
    const sy = y * scale + camera.y;
    if (sx < -halfWidth || sy < -halfHeight || sx > width + halfWidth || sy > height + halfHeight) continue;
    if (node.id === active) selected = { x: sx, y: sy };
    if (!showCards) {
      if (color === 'ending') {
        dots.ending.moveTo(sx, sy - radius);
        dots.ending.lineTo(sx + radius, sy);
        dots.ending.lineTo(sx, sy + radius);
        dots.ending.lineTo(sx - radius, sy);
        dots.ending.closePath();
      } else {
        dots[color].moveTo(sx + radius, sy);
        dots[color].arc(sx, sy, radius, 0, 2 * Math.PI);
      }
      continue;
    }
    context.beginPath();
    context.roundRect(sx - halfWidth, sy - halfHeight, halfWidth * 2, halfHeight * 2, 9);
    context.fillStyle = colors.card;
    context.fill();
    context.globalAlpha = 0.42;
    context.lineWidth = 1;
    context.strokeStyle = ink[color];
    context.stroke();
    context.globalAlpha = 1;
    context.fillStyle = ink[color];
    context.beginPath();
    context.arc(sx - halfWidth + 11, sy, 2.8, 0, 2 * Math.PI);
    context.fill();
    context.fillStyle = colors.ink;
    const rows = Math.min(3, Math.floor((halfHeight * 2 - 6) / fontSize));
    const lineHeight = Math.min(fontSize * 1.25, (halfHeight * 2 - 6) / rows);
    const lines = cardLines(context, node.title, halfWidth * 2 - 25, rows);
    const first = sy + fontSize * 0.35 - ((lines.length - 1) * lineHeight) / 2;
    lines.forEach((line, i) => context.fillText(line, sx - halfWidth + 18, first + i * lineHeight));
  }
  if (!showCards) {
    for (const key of ['plain', 'visited', 'ending'] as const) {
      context.globalAlpha = key === 'plain' ? 0.84 : 1;
      context.fillStyle = ink[key];
      context.fill(dots[key]);
    }
  }
  context.globalAlpha = 1;
  if (!selected) return;
  context.lineWidth = 2;
  context.strokeStyle = colors.choice;
  context.beginPath();
  if (showCards)
    context.roundRect(
      selected.x - halfWidth - 2,
      selected.y - halfHeight - 2,
      2 * halfWidth + 4,
      2 * halfHeight + 4,
      11,
    );
  else context.arc(selected.x, selected.y, radius + 3, 0, 2 * Math.PI);
  context.stroke();
}

function startCanvas(
  canvas: HTMLCanvasElement,
  scene: Scene,
  callbacks: () => Pick<DenseMapCanvasProps, 'active' | 'currentNode' | 'onHover' | 'onActivate'>,
) {
  const context = canvas.getContext('2d');
  if (!context) return null;
  let colors = paletteFor(canvas);
  const camera: Camera = { x: 0, y: 0, scale: 1, width: 0, height: 0, ratio: 1 };
  const pointers = new Map<number, Pointer>();
  let hovered: string | null = null;
  let frame = 0;
  let minZoom = 0.02;
  let framing: 'entry' | 'fit' | null = 'entry';

  function paint() {
    frame = 0;
    if (!context || !camera.width || !camera.height) return;
    context.setTransform(camera.ratio, 0, 0, camera.ratio, 0, 0);
    context.clearRect(0, 0, camera.width, camera.height);
    context.lineCap = 'round';
    context.lineJoin = 'round';
    const { active } = callbacks();
    drawGroups(context, scene, camera, colors);
    drawEdges(context, scene, camera, colors, active);
    drawNodes(context, scene, camera, colors, active);
    canvas.dataset.zoom = String(camera.scale);
  }

  function invalidate() {
    if (!frame) frame = requestAnimationFrame(paint);
  }

  function fitView() {
    framing = 'fit';
    const bounds = scene.bounds;
    if (bounds && camera.width && camera.height) {
      const roomX = Math.max(camera.width - 52, camera.width * 0.6);
      const roomY = Math.max(camera.height - 52, camera.height * 0.6);
      const scale = Math.min(1, roomX / (bounds.right - bounds.left || 1), roomY / (bounds.bottom - bounds.top || 1));
      minZoom = Math.min(0.05, scale * 0.65);
      camera.scale = scale;
      camera.x = (camera.width - (bounds.left + bounds.right) * scale) / 2;
      camera.y = (camera.height - (bounds.top + bounds.bottom) * scale) / 2;
    }
    invalidate();
  }

  function initialView() {
    // Keep the whole graph accessible via Fit, but start with readable chapter names.
    fitView();
    const start = scene.byId.values().next().value;
    if (!start) return;
    const current = callbacks().currentNode;
    if (current && current !== start.node.id && scene.byId.has(current)) {
      center(current);
      return;
    }
    // Frame the first fork, leaving the rest of the graph available to pan into.
    let next: PlottedNode | undefined;
    for (const { from, to } of scene.incident.get(start.node.id) ?? []) {
      if (from === start && to.x > start.x && (!next || to.x < next.x)) next = to;
    }
    if (!next) {
      center(start.node.id);
      return;
    }
    const span = next.x - start.x + card.width;
    camera.scale = Math.max(readingScale, Math.min(1, (camera.width - 24) / span));
    camera.x = 12 - (start.x - card.width / 2) * camera.scale;
    camera.y = camera.height / 2 - start.y * camera.scale;
    framing = 'entry';
  }

  function resize() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    const { width: beforeWidth, height: beforeHeight } = camera;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    const pixelWidth = Math.round(width * ratio);
    const pixelHeight = Math.round(height * ratio);
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    Object.assign(camera, { width, height, ratio });
    if (framing === 'entry') initialView();
    else if (framing === 'fit') fitView();
    else {
      camera.x += (width - beforeWidth) / 2;
      camera.y += (height - beforeHeight) / 2;
      invalidate();
    }
  }

  function zoom(from: Point, to: Point, factor: number) {
    framing = null;
    const next = Math.max(minZoom, Math.min(maxZoom, camera.scale * factor));
    const stretch = next / camera.scale;
    camera.x = to.x - (from.x - camera.x) * stretch;
    camera.y = to.y - (from.y - camera.y) * stretch;
    camera.scale = next;
    invalidate();
  }

  function zoomCentered(factor: number) {
    const center = { x: camera.width / 2, y: camera.height / 2 };
    zoom(center, center, factor);
  }

  function center(id: string) {
    const node = scene.byId.get(id);
    if (!node) return;
    framing = null;
    camera.scale = Math.max(camera.scale, 1);
    camera.x = camera.width / 2 - node.x * camera.scale;
    camera.y = camera.height / 2 - node.y * camera.scale;
    invalidate();
  }

  function local(event: PointerEvent | WheelEvent) {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function hover(id: string | null) {
    if (hovered !== id) callbacks().onHover(id);
    hovered = id;
    const cursor = pointers.size ? 'grabbing' : id ? 'pointer' : 'grab';
    if (canvas.style.cursor !== cursor) canvas.style.cursor = cursor;
  }

  function wheel(event: WheelEvent) {
    event.preventDefault();
    const position = local(event);
    const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? camera.height : 1;
    zoom(position, position, Math.exp(Math.max(-1, Math.min(1, -event.deltaY * units * 0.002))));
    hover(nodeAt(position.x, position.y, camera, scene));
  }

  function start(event: PointerEvent) {
    if ((event.button !== 0 && event.button !== 1) || pointers.size >= 2) return;
    if (event.button === 1) event.preventDefault();
    const position = local(event);
    pointers.set(event.pointerId, { start: position, last: position, moved: false });
    if (pointers.size === 2) for (const pointer of pointers.values()) pointer.moved = true;
    canvas.setPointerCapture(event.pointerId);
    hover(null);
  }

  function move(event: PointerEvent) {
    const position = local(event);
    const pointer = pointers.get(event.pointerId);
    if (!pointer) {
      if (!pointers.size && event.pointerType !== 'touch') hover(nodeAt(position.x, position.y, camera, scene));
      return;
    }
    const previous = pointer.last;
    if (pointers.size === 2) {
      const other = [...pointers.values()].find((candidate) => candidate !== pointer)!;
      const anchor = other.last;
      const midpoint = (point: Point) => ({ x: (point.x + anchor.x) / 2, y: (point.y + anchor.y) / 2 });
      const distance = (point: Point) => Math.max(1, Math.hypot(point.x - anchor.x, point.y - anchor.y));
      zoom(midpoint(previous), midpoint(position), distance(position) / distance(previous));
    } else {
      if (!pointer.moved && Math.hypot(position.x - pointer.start.x, position.y - pointer.start.y) < 4) return;
      pointer.moved = true;
      framing = null;
      camera.x += position.x - previous.x;
      camera.y += position.y - previous.y;
      invalidate();
    }
    pointer.last = position;
  }

  function end(event: PointerEvent) {
    const pointer = pointers.get(event.pointerId);
    if (!pointer) return;
    pointers.delete(event.pointerId);
    const position = local(event);
    const found = nodeAt(position.x, position.y, camera, scene);
    if (event.type === 'pointerup' && event.button === 0 && !pointer.moved && !pointers.size && found) {
      if (camera.scale < readingScale) center(found);
      callbacks().onActivate(found, canvas);
    }
    hover(event.type === 'pointerup' && event.pointerType !== 'touch' && !pointers.size ? found : null);
  }

  function leave() {
    if (!pointers.size) hover(null);
  }

  function recolor() {
    colors = paletteFor(canvas);
    invalidate();
  }

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);
  window.addEventListener('resize', resize);
  const theme = new MutationObserver(recolor);
  for (let element = canvas.parentElement; element; element = element.parentElement)
    theme.observe(element, { attributes: true, attributeFilter: ['class', 'data-theme', 'style'] });
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  media.addEventListener('change', recolor);

  canvas.addEventListener('wheel', wheel, { passive: false });
  canvas.addEventListener('pointerdown', start);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('lostpointercapture', end);
  canvas.addEventListener('pointerleave', leave);
  resize();
  return {
    update(next: Scene) {
      if (scene === next) return;
      const sameLayout =
        scene.byId.size === next.byId.size &&
        Array.from(next.byId).every(([id, point]) => {
          const previous = scene.byId.get(id);
          return previous?.x === point.x && previous.y === point.y;
        });
      scene = next;
      if (sameLayout) invalidate();
      else initialView();
    },
    fitView,
    center,
    zoomIn: () => zoomCentered(1.25),
    zoomOut: () => zoomCentered(0.8),
    invalidate,
    close() {
      if (frame) cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      theme.disconnect();
      media.removeEventListener('change', recolor);
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('wheel', wheel);
      canvas.removeEventListener('pointerdown', start);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', end);
      canvas.removeEventListener('pointercancel', end);
      canvas.removeEventListener('lostpointercapture', end);
      canvas.removeEventListener('pointerleave', leave);
    },
  };
}

/** Dense views keep graph geometry off the DOM. The host provides the keyboard node navigator. */
export function DenseMapCanvas(props: DenseMapCanvasProps) {
  const { nodes, connections, positions, groups = noGroups, active, label, controllerRef } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const runtime = useRef<ReturnType<typeof startCanvas>>(null);

  const scene = useMemo(() => sceneFor(nodes, connections, positions, groups), [nodes, connections, positions, groups]);
  const latest = useRef({ props, scene });
  useLayoutEffect(() => {
    latest.current = { props, scene };
    runtime.current?.update(scene);
  }, [props, scene]);
  useLayoutEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const running = startCanvas(element, latest.current.scene, () => latest.current.props);
    runtime.current = running;
    return () => {
      running?.close();
      runtime.current = null;
    };
  }, []);
  useLayoutEffect(() => runtime.current?.invalidate(), [active]);
  useImperativeHandle(
    controllerRef,
    () => ({
      zoomIn: () => runtime.current?.zoomIn(),
      zoomOut: () => runtime.current?.zoomOut(),
      fitView: () => runtime.current?.fitView(),
      center: (id) => runtime.current?.center(id),
    }),
    [],
  );
  return (
    <canvas
      ref={canvas}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      tabIndex={-1}
      className="absolute inset-0 block size-full touch-none cursor-grab select-none outline-none"
      data-slot="narrata-dense-map"
      data-node-count={scene.byId.size}
      data-edge-count={scene.edges.length}
    />
  );
}
