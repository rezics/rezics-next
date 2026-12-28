import {
  subjectExtension,
  mapDefinition,
  type SubjectMap,
  subjectDefinition,
  type BoardLayoutKind,
  type SubjectBoard,
  type SubjectPreview,
} from '@rezics/document';
import { atlasDefinition, type AtlasReference } from '@rezics/document/atlas';
import type { DocumentExtensionInput } from '@rezics/editor';
import { atlasBlock } from '../../atlas/atlas-block';
import { m } from '../../paraglide/messages.js';
import { emptyBoard, tierPalette } from './layout-model';
import { boardEnvelope } from './rank-file';

export function boardNames(): Record<BoardLayoutKind, string> {
  return {
    tier: m.board_layout_tiers(),
    ranking: m.board_layout_ranked(),
    matrix: m.board_layout_matrix(),
    grid: m.board_layout_grid(),
  };
}

export function createBoard(kind: BoardLayoutKind): SubjectBoard {
  const blank = emptyBoard(kind);
  switch (kind) {
    case 'tier':
      return { ...blank, rows: ['SS', 'S', 'A', 'B', 'C'], colors: tierPalette.slice(0, 5) };
    case 'matrix':
      return {
        ...blank,
        rows: [m.board_layout_good(), m.board_layout_neutral(), m.board_layout_evil()],
        columns: [m.board_layout_lawful(), m.board_layout_neutral(), m.board_layout_chaotic()],
      };
    case 'grid':
      return {
        ...blank,
        rows: ['', '', ''],
        columns: ['', '', ''],
        slots: [
          m.board_layout_first(),
          m.board_layout_favorite(),
          m.board_layout_moving(),
          m.board_layout_again(),
          m.board_layout_gem(),
          m.board_layout_overrated(),
          m.board_layout_childhood(),
          m.board_layout_year(),
          m.board_layout_recommend(),
        ],
      };
    case 'ranking':
      return blank;
  }
}

export function subjectInput(payload: SubjectPreview): DocumentExtensionInput {
  return {
    inline: true,
    definition: subjectDefinition,
    version: '1',
    payload,
    fallback: payload.label?.trim() || m.home_card_kind_subject(),
  };
}

export function boardInput(payload: SubjectBoard): DocumentExtensionInput {
  return boardEnvelope(payload, boardNames()[payload.kind]);
}

export function mapInput(payload: SubjectMap): DocumentExtensionInput {
  return { inline: false, definition: mapDefinition, version: '1', payload, fallback: payload.title };
}

export function atlasInput(payload: AtlasReference): DocumentExtensionInput {
  return { inline: false, definition: atlasDefinition, version: '1', payload, fallback: m.atlas_embed_title() };
}

export function readAtlasInput(input: DocumentExtensionInput) {
  return atlasBlock({ type: input.inline ? 'extensionInline' : 'extensionBlock', attrs: input });
}

export function readInput(input: DocumentExtensionInput) {
  return subjectExtension({ type: input.inline ? 'extensionInline' : 'extensionBlock', attrs: input });
}
