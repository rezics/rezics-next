import type { LibraryImportResult, SteamCoverPreview } from '@rezics/launcher-contract';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { FieldLabel } from '@rezics/ui/shadcn/field';
import { useEffect, useId, useRef } from 'react';
import { saveImportedCover } from '../shelf/library-covers';

type Portrait = { image: Blob; preview: ImageData; included: boolean };
export type Portraits = Map<number, Portrait>;

async function prepare({ mime, base64 }: SteamCoverPreview['covers'][number]): Promise<Portrait | null> {
  const bytes = Uint8Array.fromBase64(base64);
  const bitmap = await createImageBitmap(new Blob([bytes], { type: mime }));
  try {
    if (bitmap.height <= bitmap.width || bitmap.height > 2048 || bitmap.width * 2 < bitmap.height) return null;
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 900 / bitmap.height);
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const image = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.9));
    if (!image || image.type !== 'image/webp') return null;
    canvas.width = 80;
    canvas.height = 120;
    context.drawImage(bitmap, 0, 0, 80, 120);
    return { image, preview: context.getImageData(0, 0, 80, 120), included: true };
  } finally {
    bitmap.close();
  }
}

export async function preparePortraits(input: SteamCoverPreview) {
  const portraits: Portraits = new Map();
  let bytes = 0;
  // Decode sequentially and retain only small thumbnails and re-encoded portraits.
  for (const item of input.covers) {
    const portrait = await prepare(item).catch(() => null);
    if (!portrait) continue;
    bytes += portrait.image.size;
    if (bytes > 16 * 1024 ** 2) return { portraits, limited: true };
    portraits.set(item.id, portrait);
  }
  return { portraits, limited: input.limited };
}

export async function storePortraits(
  results: LibraryImportResult[],
  portraits: ReadonlyMap<number, Pick<Portrait, 'image' | 'included'>>,
  save = saveImportedCover,
) {
  let saved = 0;
  let failed = 0;
  for (const result of results) {
    const portrait = portraits.get(result.id);
    if (result.status !== 'imported' || !portrait?.included) continue;
    try {
      if (await save(result.instanceId, portrait.image)) saved++;
    } catch {
      failed++;
    }
  }
  return { saved, failed };
}

export function PortraitChoice({
  portrait,
  name,
  disabled,
  toggle,
}: {
  portrait: Portrait;
  name: string;
  disabled: boolean;
  toggle: (included: boolean) => void;
}) {
  const id = useId();
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    ref.current?.getContext('2d')?.putImageData(portrait.preview, 0, 0);
  }, [portrait.preview]);
  return (
    <div className="mt-2 flex items-center gap-3">
      <canvas
        ref={ref}
        aria-label={'Cover for ' + name}
        role="img"
        width={80}
        height={120}
        className="h-18 w-12 rounded-sm"
      />
      <Checkbox id={id} disabled={disabled} checked={portrait.included} onCheckedChange={toggle} />
      <FieldLabel htmlFor={id}>Use this cover</FieldLabel>
    </div>
  );
}
