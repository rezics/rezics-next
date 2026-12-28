import type { OverlayPanel } from '@rezics/launcher-contract';
import { createHash } from 'node:crypto';
import { overlayPanelDigest } from '../../src/artifact.ts';

export function installedPanel(panel: OverlayPanel) {
  const { id, ...content } = panel;
  const bytes = Buffer.from(JSON.stringify({ schemaVersion: 1, ...content }));
  return {
    id,
    panel,
    panelDigest: overlayPanelDigest(panel),
    integrity: {
      algorithm: 'sha256' as const,
      size: bytes.length,
      digest: createHash('sha256').update(bytes).digest('hex'),
    },
  };
}
