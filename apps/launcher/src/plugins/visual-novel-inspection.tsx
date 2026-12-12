import type { VisualNovelInspection } from '@rezics/launcher-contract';
import { MetaLine } from '@rezics/ui/meta-line';
import { Alert, AlertDescription, AlertTitle } from '@rezics/ui/shadcn/alert';

const engineLabels = {
  renpy: 'Ren’Py',
  kirikiri: 'KiriKiri',
  tyrano: 'TyranoScript',
  nscripter: 'NScripter / ONScripter',
  unknown: 'Unknown engine',
} satisfies Record<VisualNovelInspection['engine'], string>;

export function visualNovelEngineLabel(engine: VisualNovelInspection['engine']) {
  return engineLabels[engine];
}

function saveGuidance(report: VisualNovelInspection) {
  if (report.engine === 'tyrano') {
    if (report.saveHint === 'tyrano-browser')
      return 'This game uses browser storage. Leave the save folder empty unless the game can export saves to a separate folder.';
    if (report.saveHint === 'tyrano-file')
      return 'Look for .sav files beside the game after saving. Choose a folder for backups only if it contains saves alone.';
  }
  if (report.engine === 'nscripter' && report.saveHint === 'nscripter-local') {
    return report.detectedSaveDirectory
      ? 'Check this folder after saving in the game. Select it as your save folder to enable backups.'
      : 'Look for save*.dat beside the game data. Progress files may be mixed with game assets. Avoid selecting the entire game folder.';
  }
  if (report.engine === 'tyrano' || report.engine === 'nscripter')
    return 'Save location unconfirmed. Save in the game first, then choose a separate save folder for backups.';
}

export function InspectionSummary({
  report,
  saveFolderOverride,
}: {
  report: VisualNovelInspection | null;
  saveFolderOverride?: string | null | undefined;
}) {
  if (report && report.engine !== 'unknown') {
    const save =
      saveFolderOverride === undefined ? (report.detectedSaveDirectory ?? report.saveName) : saveFolderOverride;
    const game = typeof saveFolderOverride === 'string' ? undefined : report.gameSaveDirectory;
    const guidance = saveFolderOverride === undefined && saveGuidance(report);
    const details = [
      report.title,
      report.engine === 'tyrano' && 'NW.js',
      report.version && `Version ${report.version}`,
    ];
    const hasDetails = details.some(Boolean);
    return (
      <Alert role="status">
        <AlertTitle className="text-wrap">{visualNovelEngineLabel(report.engine)} detected</AlertTitle>
        {(hasDetails || game || save || guidance) && (
          <AlertDescription className="grid gap-1 text-wrap [overflow-wrap:anywhere]">
            {hasDetails && <MetaLine items={details} />}
            {game && (
              <div>
                <span className="font-medium text-foreground">Game save folder</span> {game}
              </div>
            )}
            {save && (
              <div>
                <span className="font-medium text-foreground">{guidance ? 'Suggested folder' : 'Save folder'}</span>{' '}
                {save}
              </div>
            )}
            {guidance && <div>{guidance}</div>}
          </AlertDescription>
        )}
      </Alert>
    );
  }
  return (
    <Alert role="status">
      <AlertDescription>
        {report
          ? 'No supported game metadata found. Enter the game details and select its save folder.'
          : 'Could not inspect this game. You can enter its details manually.'}
      </AlertDescription>
    </Alert>
  );
}
