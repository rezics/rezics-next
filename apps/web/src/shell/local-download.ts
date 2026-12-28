/** Request delivery of an object URL. Retained previews and retryable transfers own their URL lifetime. */
export function clickDownloadLink(url: string, filename: string): void {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.hidden = true;
  try {
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
  }
}

/** Give the browser time to consume a single download, even when the requesting view goes away. */
export function downloadLocalBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  try {
    clickDownloadLink(url, filename);
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

/** Turn a locally held SVG into one bounded PNG for both preview and download. */
export async function rasterizePoster(
  svg: Blob,
  signal: AbortSignal,
  { width, height }: { width: number; height: number },
  byteLimit: number,
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  const image = new Image();
  const source = URL.createObjectURL(svg);
  try {
    image.src = source;
    await image.decode();
    signal.throwIfAborted();
    if (image.naturalWidth !== width || image.naturalHeight !== height) throw new Error('Invalid poster size');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas unavailable');
    context.drawImage(image, 0, 0);
    const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!png?.size || png.type !== 'image/png' || png.size > byteLimit) throw new Error('PNG unavailable');
    signal.throwIfAborted();
    return png;
  } finally {
    URL.revokeObjectURL(source);
    canvas.width = 0;
    canvas.height = 0;
  }
}
