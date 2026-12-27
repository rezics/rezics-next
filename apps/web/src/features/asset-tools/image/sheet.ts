export type Size = { width: number; height: number };
export type Grid = { columns: number; rows: number };
export type Pixel = { x: number; y: number };
export type ImageSettings = { spriteColumns?: number; spriteRows?: number; frameRate?: number };

export type SpriteReference = {
  tool: 'image';
  title: { text: string; lang?: string | undefined };
  version: string | undefined;
  width: number | undefined;
  height: number | undefined;
  columns: number | undefined;
  rows: number | undefined;
  frameCount: number | undefined;
  fps: string | undefined;
};

export function isUsableImage({ width, height }: Size) {
  return width > 0 && height > 0 && width <= 8192 && height <= 8192 && width * height <= 16_777_216;
}

function integer(value: number | undefined, max: number, fallback: number) {
  return value !== undefined && Number.isFinite(value) && value >= 1 ? Math.min(max, Math.round(value)) : fallback;
}

export function previewSettings(size: Size, settings?: ImageSettings, record?: SpriteReference) {
  return {
    columns: integer(record ? record.columns : settings?.spriteColumns, Math.min(size.width, 128), 1),
    rows: integer(record ? record.rows : settings?.spriteRows, Math.min(size.height, 128), 1),
    fps: integer(record ? Number(record.fps) : settings?.frameRate, 60, 12),
  };
}

/** Shared boundaries assign every pixel to one frame, even if a grid doesn't divide evenly. */
export function cellRect(size: Size, grid: Grid, frame: number) {
  const column = frame % grid.columns;
  const row = Math.floor(frame / grid.columns);
  const x = Math.floor((column * size.width) / grid.columns);
  const y = Math.floor((row * size.height) / grid.rows);
  return {
    x,
    y,
    width: Math.floor(((column + 1) * size.width) / grid.columns) - x,
    height: Math.floor(((row + 1) * size.height) / grid.rows) - y,
  };
}

export function pixelFrame(size: Size, grid: Grid, pixel: Pixel) {
  const column = Math.ceil(((pixel.x + 1) * grid.columns) / size.width) - 1;
  const row = Math.ceil(((pixel.y + 1) * grid.rows) / size.height) - 1;
  return row * grid.columns + column;
}

/** A grid describes cells. Only the user can decide whether to loop them in reading order. */
export function sheetComparison(size: Size, grid: Grid, record?: SpriteReference) {
  const uneven = size.width % grid.columns !== 0 || size.height % grid.rows !== 0;
  const sizeChanged =
    (record?.width !== undefined && record.width !== size.width) ||
    (record?.height !== undefined && record.height !== size.height);
  const gridChanged =
    (record?.columns !== undefined && record.columns !== grid.columns) ||
    (record?.rows !== undefined && record.rows !== grid.rows);
  const count = record?.frameCount;
  const suggestion =
    !sizeChanged &&
    !uneven &&
    record?.columns === grid.columns &&
    record.rows === grid.rows &&
    count !== undefined &&
    count > 0 &&
    count < grid.columns * grid.rows
      ? count
      : undefined;
  return { uneven, sizeChanged, gridChanged, suggestion };
}
