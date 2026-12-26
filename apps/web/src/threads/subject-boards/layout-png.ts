import type { SubjectBoard } from '@rezics/document';
import { m } from '../../paraglide/messages.js';
import { boardPages, imagePlacement } from './layout-export-geometry';
import { destinationName, label, labelStyle } from './layout-labels';
import { groupedItems, tierPalette } from './layout-model';

type Panel = { width: number; height: number; draw: (x: number, y: number) => void };
type Context = CanvasRenderingContext2D;
const edge = 20;
const inset = 10;
const ink = '#17191c';
const muted = '#f0f2f5';
const line = '#d7dce2';

function text(context: Context, input: string, width: number, size: number, color = ink, bold = false): Panel {
  const font = `${bold ? 700 : 400} ${size}px Manrope, sans-serif`;
  context.font = font;
  const lines: string[] = [];
  const step = Math.ceil(size * 1.4);
  for (const paragraph of input.split('\n')) {
    let current = '';
    for (const token of paragraph.split(/(\s+)/u)) {
      if (context.measureText(current + token).width <= width) {
        current += token;
        continue;
      }
      if (current) lines.push(current.trimEnd());
      current = '';
      // Unbroken titles, CJK and source credits can each be longer than their cell.
      for (const char of token.trimStart()) {
        if (current && context.measureText(current + char).width > width) {
          lines.push(current);
          current = '';
        }
        current += char;
      }
    }
    lines.push(current);
  }
  return {
    width,
    height: step * lines.length,
    draw(x, y) {
      context.textBaseline = 'middle';
      context.textAlign = 'center';
      context.font = font;
      context.fillStyle = color;
      lines.forEach((value, index) => context.fillText(value, x + width / 2, y + step * (index + 0.5), width));
    },
  };
}

function box(context: Context, x: number, y: number, width: number, height: number, color: string) {
  context.fillStyle = color;
  context.fillRect(x, y, width, height);
  context.strokeStyle = line;
  context.strokeRect(x, y, width, height);
}

function artwork(context: Context, preview: HTMLElement, width: number): Panel | null {
  const cover = preview.querySelector<HTMLElement>('[data-slot="cover"]');
  if (preview.getAttribute('aria-busy') === 'true' || cover?.dataset.state === 'loading') throw new LoadingPreview();
  if (cover?.dataset.state !== 'loaded') return null;
  const image = cover.querySelector('picture img');
  if (!(image instanceof HTMLImageElement) || !image.complete || !image.naturalWidth || !image.naturalHeight) {
    throw new LoadingPreview();
  }
  const [w, h] = (cover.dataset.ratio ?? '5:7').split(':').map(Number);
  const height = Math.round((width * h!) / w!);
  const ratio = Number(image.closest('picture')?.dataset.cropRatio);
  const frame = ratio
    ? { width: Math.min(width, height * ratio), height: Math.min(height, width / ratio) }
    : { width, height };
  const crop = imagePlacement(
    { width: image.naturalWidth, height: image.naturalHeight },
    frame,
    image.style.objectFit,
    image.style.objectPosition,
    image.style.transform,
  );
  return {
    width,
    height,
    draw(x, y) {
      context.save();
      context.beginPath();
      context.roundRect(x, y, width, height, 6);
      context.clip();
      context.fillStyle = muted;
      context.fillRect(x, y, width, height);
      const left = x + (width - frame.width) / 2;
      const top = y + (height - frame.height) / 2;
      context.beginPath();
      context.rect(left, top, frame.width, frame.height);
      context.clip();
      context.drawImage(image, left + crop.x, top + crop.y, crop.width, crop.height);
      context.restore();
    },
  };
}

function tile(context: Context, preview: HTMLElement, available: number, ranked: boolean): Panel {
  const mode = preview.dataset.mode;
  const source = preview.querySelector<HTMLElement>('[data-slot="cover"]');
  const configured = Number.parseFloat(source?.parentElement?.style.width ?? '') || 96;
  const picture = artwork(context, preview, Math.min(configured, available));
  const horizontal =
    picture !== null && ['row', 'inline', 'card'].includes(mode ?? '') && available - picture.width > 110;
  const details = preview.querySelector<HTMLElement>('[data-preview-details]');
  const blocks = Array.from(details?.children ?? []).map((element) => ({
    value: (element as HTMLElement).innerText.trim(),
    credit: element.tagName === 'SMALL',
  }));
  if (picture && preview.dataset.previewCredit) blocks.push({ value: preview.dataset.previewCredit, credit: true });
  if (!picture && !blocks.some((block) => !block.credit)) blocks.unshift({ value: preview.title, credit: false });
  const width = ranked
    ? available
    : Math.min(
        available,
        horizontal ? picture.width + 232 : picture ? Math.max(picture.width, blocks.length ? 112 : 0) : 150,
      );
  const captionWidth = horizontal ? width - picture.width - inset : width;
  const captions = blocks
    .filter((part) => part.value)
    .map(({ value, credit }, index) =>
      text(context, value, captionWidth, credit ? 12 : 14, credit ? '#475569' : ink, !credit && index === 0),
    );
  const captionHeight = captions.reduce((sum, caption) => sum + caption.height, 0);
  const height = horizontal
    ? Math.max(picture.height, captionHeight)
    : (picture?.height ?? 0) + (picture && captions.length ? 4 : 0) + captionHeight;
  return {
    width,
    height,
    draw(x, y) {
      if (picture)
        picture.draw(
          horizontal ? x : x + (width - picture.width) / 2,
          horizontal ? y + (height - picture.height) / 2 : y,
        );
      let top = horizontal ? y + (height - captionHeight) / 2 : y + height - captionHeight;
      for (const part of captions) {
        part.draw(x + width - captionWidth, top);
        top += part.height;
      }
    },
  };
}

function wrap(panels: Panel[], width: number, gap: number, center: boolean): Panel[] {
  const lines: Panel[][] = [[]];
  let used = 0;
  for (const panel of panels) {
    if (used && used + gap + panel.width > width) {
      lines.push([]);
      used = 0;
    }
    lines.at(-1)!.push(panel);
    used += (used ? gap : 0) + panel.width;
  }
  const rows: Panel[] = lines.map((row) => {
    const height = Math.max(36, ...row.map((panel) => panel.height));
    const occupied = row.reduce((total, panel) => total + panel.width + gap, -gap);
    return {
      width,
      height,
      draw(x, y) {
        let left = center ? x + (width - occupied) / 2 : x;
        for (const panel of row) {
          panel.draw(left, y + (height - panel.height) / 2);
          left += panel.width + gap;
        }
      },
    };
  });
  // Keep an ordinary tier or slot in one piece. Long stacks can cross pages at a complete line.
  return boardPages(rows, Math.max(2000, ...rows.map((part) => part.height + gap)), gap).map((parts) => ({
    width,
    height: parts.reduce((total, part) => total + part.height + gap, -gap),
    draw(x, y) {
      for (const part of parts) {
        part.draw(x, y);
        y += part.height + gap;
      }
    },
  }));
}

export class LoadingPreview extends Error {}

/** Wake only the reader's own lazy images. Cover retains URL, suitability and load/failure authority. */
export function readyToExport(root: HTMLElement, signal: AbortSignal) {
  return new Promise<boolean>((resolve) => {
    const observer = new MutationObserver(inspect);
    const abort = () => done(false);
    const timeout = setTimeout(abort, 12_000);
    function done(ready: boolean) {
      clearTimeout(timeout);
      observer.disconnect();
      signal.removeEventListener('abort', abort);
      resolve(ready);
    }
    function inspect() {
      if (!root.isConnected || signal.aborted) return done(false);
      const pending = root.querySelectorAll<HTMLImageElement>('[data-slot="cover"][data-state="loading"] picture img');
      for (const image of pending) {
        if (image.loading === 'lazy') image.loading = 'eager';
      }
      if (!pending.length && !root.querySelector('[data-slot="subject-preview"][aria-busy="true"]')) done(true);
    }
    signal.addEventListener('abort', abort, { once: true });
    observer.observe(root, { subtree: true, childList: true, attributeFilter: ['data-state', 'aria-busy'] });
    inspect();
  });
}

/** Measure a width independent of the device. Pixels and captions come only from the currently mounted reader. */
function plan(board: SubjectBoard, root: HTMLElement, ctx: Context) {
  const matrix = board.kind === 'matrix';
  const grid = board.kind === 'grid';
  const tracks = grid || matrix ? board.columns.length : 1;
  const rail = board.kind === 'ranking' ? 56 : grid ? 0 : 128;
  const width = Math.max(900, tracks * 184 + rail);
  const { cells, pool } = groupedItems(board);
  const bands: Panel[] = [];
  const heading = board.title.trim() ? text(ctx, board.title, width, 24, ink, true) : null;

  const mounted = new Map<number, HTMLElement[]>();
  for (const cell of root.querySelectorAll<HTMLElement>('[data-board-cell]')) {
    mounted.set(
      Number(cell.dataset.boardCell),
      Array.from(cell.querySelectorAll<HTMLElement>('[data-slot="subject-preview"]')),
    );
  }
  function readCell(cell: number) {
    const nodes = mounted.get(cell);
    if (!nodes || nodes.length !== (cell < 0 ? pool : cells[cell]!).length) throw new LoadingPreview();
    return nodes;
  }
  function band(side: string, color: string, columns: Panel[][], captions: string[] = [], margin = rail) {
    const slot = (width - margin) / columns.length;
    const railStyle = labelStyle(color);
    const sideText = side ? text(ctx, side, margin - 2 * inset, 16, railStyle.color, true) : null;
    const labels = captions.map((name) => text(ctx, name, slot - 2 * inset, 15, ink, true));
    const labelHeight = labels.length ? Math.max(...labels.map((part) => part.height)) + 2 * inset : 0;
    const count = Math.max(1, ...columns.map((column) => column.length));
    for (let index = 0; index < count; index++) {
      const row = columns.map((column) => column[index]);
      const innerHeight = Math.max(...row.map((entry) => (entry ? entry.height + 2 * inset : 0)));
      const height = Math.max(innerHeight + labelHeight, sideText ? sideText.height + 2 * inset : 0);
      bands.push({
        height,
        width,
        draw(x, y) {
          if (margin) box(ctx, x, y, margin, height, color);
          sideText?.draw(x + inset, y + (height - sideText.height) / 2);
          row.forEach((entry, col) => {
            const left = x + margin + col * slot;
            const header = labels[col];
            if (header) {
              box(ctx, left, y, slot, labelHeight, muted);
              header.draw(left + inset, y + (labelHeight - header.height) / 2);
            }
            if (height > labelHeight) {
              box(ctx, left, y + labelHeight, slot, height - labelHeight, '#fff');
              entry?.draw(left + inset, y + labelHeight + (height - labelHeight - entry.height) / 2);
            }
          });
        },
      });
    }
  }
  function contents(cell: number, columnWidth: number) {
    const available = columnWidth - 2 * inset;
    return wrap(
      readCell(cell).map((entry) => tile(ctx, entry, available, false)),
      available,
      board.gap,
      matrix || grid,
    );
  }

  let header: Panel | undefined;
  if (matrix || grid) {
    const column = (width - rail) / tracks;
    if (matrix) {
      band(
        '',
        muted,
        board.columns.map(() => []),
        board.columns.map((_, col) => label(board, 'columns', col)),
      );
      header = bands.pop();
    }
    for (let row = 0; row < board.rows.length; row++) {
      const columns = board.columns.map((_, col) => contents(row * tracks + col, column));
      const headers = grid ? board.columns.map((_, col) => label(board, 'slots', row * tracks + col)) : [];
      band(matrix ? label(board, 'rows', row) : '', muted, columns, headers);
    }
  } else if (board.kind === 'ranking') {
    const available = width - rail - 2 * inset;
    readCell(0).forEach((element, index) => band(String(index + 1), muted, [[tile(ctx, element, available, true)]]));
  } else {
    board.rows.forEach((_, row) =>
      band(destinationName(board, row), board.colors[row] ?? tierPalette[row % tierPalette.length]!, [
        contents(row, width - rail),
      ]),
    );
  }
  if (pool.length) band(m.board_layout_pool(), muted, [contents(-1, width - 128)], [], 128);
  if (!bands.length) band(m.board_layout_ranked(), muted, [wrap([], width - 148, 0, false)], [], 128);
  return { width, heading, header, bands };
}

export async function exportBoardPng(board: SubjectBoard, root: HTMLElement, index: number) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas unavailable');
  try {
    const { width, heading, header, bands } = plan(board, root, context);
    const titleBottom = edge + (heading ? heading.height + edge : 0);
    const top = titleBottom + (header?.height ?? 0);
    const pages = boardPages(bands, 3900 - top - edge);
    const page = pages[index];
    if (!page) throw new RangeError('Page no longer available');
    const height = top + page.reduce((total, panel) => total + panel.height, 0) + edge;
    const outer = width + 2 * edge;
    // Stay below 4096 on both axes and 12 MP, including on high-DPI phones.
    const scale = Math.min(2, 4096 / Math.max(outer, height), Math.sqrt(12_000_000 / (outer * height)));
    canvas.width = Math.floor(outer * scale);
    canvas.height = Math.floor(height * scale);
    context.scale(scale, scale);
    context.fillStyle = '#fff';
    context.fillRect(0, 0, outer, height);
    heading?.draw(edge, edge);
    header?.draw(edge, titleBottom);
    let y = top;
    for (const panel of page) {
      panel.draw(edge, y);
      y += panel.height;
    }
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('PNG unavailable');
    return { blob, count: pages.length };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}
