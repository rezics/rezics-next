import { MediaButton } from '@rezics/ui/media-viewer';
import { Scaling } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import type { DocumentImageInspectionMode } from './document-image-inspection';

export function DocumentImageInspectionControls({
  mode,
  locale,
  onModeChange,
}: {
  mode: DocumentImageInspectionMode;
  locale: string;
  onModeChange: (mode: 'fit' | 'actual') => void;
}) {
  const options = { locale: locale as never };
  return (
    <div
      role="group"
      aria-label={m.document_image_inspection_title({}, options)}
      className="flex text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]"
    >
      <MediaButton
        aria-label={m.document_image_inspection_fit({}, options)}
        aria-pressed={mode === 'fit'}
        aria-disabled={mode === 'fit'}
        className="aria-disabled:cursor-default"
        onClick={() => {
          if (mode !== 'fit') onModeChange('fit');
        }}
      >
        <Scaling aria-hidden />
      </MediaButton>
      <MediaButton
        aria-label={`1:1 ${m.document_image_inspection_actual({}, options)}`}
        aria-pressed={mode === 'actual'}
        className="font-medium tabular-nums aria-pressed:opacity-100"
        onClick={() => onModeChange('actual')}
      >
        <span aria-hidden dir="ltr">
          1:1
        </span>
      </MediaButton>
    </div>
  );
}
