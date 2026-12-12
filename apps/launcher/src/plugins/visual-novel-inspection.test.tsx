import type { VisualNovelInspection } from '@rezics/launcher-contract';
import { expect, test } from 'bun:test';
import { act } from 'react';
import { withDesktop } from '../renderer/desktop-test';

test('inspection distinguishes Tyrano storage modes without selecting any save folder', () =>
  withDesktop(async ({ root, text, network }) => {
    await network(false);
    const { InspectionSummary } = await import('./visual-novel-inspection');
    const game = { engine: 'tyrano', version: '2.5', title: '灯火' } as const;
    await act(async () => root.render(<InspectionSummary report={{ ...game, saveHint: 'tyrano-browser' }} />));
    expect(text()).toContain('TyranoScript detected');
    expect(text()).toContain('NW.js');
    expect(text()).toContain('灯火');
    expect(text()).toContain('Version 2.5');
    expect(text()).toContain('browser storage');
    expect(text()).not.toContain('KiriKiri');
    await act(async () => root.render(<InspectionSummary report={{ ...game, saveHint: 'tyrano-file' }} />));
    expect(text()).toContain('.sav files');
    expect(text()).not.toContain('browser storage');
    await act(async () => root.render(<InspectionSummary report={game} />));
    expect(text()).toContain('Save location unconfirmed');
  }));

test('NScripter guidance separates a possible location from the player’s selected save folder', () =>
  withDesktop(async ({ root, text }) => {
    const { InspectionSummary } = await import('./visual-novel-inspection');
    const game: VisualNovelInspection = { engine: 'nscripter', saveHint: 'nscripter-local' };
    await act(async () => root.render(<InspectionSummary report={game} />));
    expect(text()).toContain('NScripter / ONScripter detected');
    expect(text()).toContain('save*.dat');
    const suggested = { ...game, detectedSaveDirectory: '/games/possible' };
    await act(async () => root.render(<InspectionSummary report={suggested} />));
    expect(text()).toContain('Suggested folder');
    expect(text()).toContain('/games/possible');
    expect(text()).toContain('Select it');
    await act(async () => root.render(<InspectionSummary report={suggested} saveFolderOverride="/chosen" />));
    expect(text()).toContain('Save folder');
    expect(text()).toContain('/chosen');
    expect(text()).not.toContain('/games/possible');
    expect(text()).not.toContain('Suggested folder');
  }));

test('existing engines, unidentified packages and inspection failures retain distinct statuses', () =>
  withDesktop(async ({ root, text }) => {
    const { InspectionSummary, visualNovelEngineLabel } = await import('./visual-novel-inspection');
    expect(visualNovelEngineLabel('tyrano')).toBe('TyranoScript');
    await act(async () =>
      root.render(<InspectionSummary report={{ engine: 'renpy', gameSaveDirectory: '/game/saves' }} />),
    );
    expect(text()).toContain('Ren’Py detected');
    expect(text()).toContain('/game/saves');
    await act(async () =>
      root.render(<InspectionSummary report={{ engine: 'kirikiri', detectedSaveDirectory: '/savedata' }} />),
    );
    expect(text()).toContain('KiriKiri detected');
    expect(text()).toContain('/savedata');
    await act(async () => root.render(<InspectionSummary report={{ engine: 'unknown' }} />));
    expect(text()).toContain('No supported game metadata');
    await act(async () => root.render(<InspectionSummary report={null} />));
    expect(text()).toContain('Could not inspect');
  }));
