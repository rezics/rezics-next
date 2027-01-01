import { Type } from 'typebox';
import { PACKAGE_ID_PATTERN, RELEASE_ID_PATTERN } from './contract.ts';

export function launcherEvents() {
  const release = Type.Object(
    {
      packageId: Type.String({ pattern: PACKAGE_ID_PATTERN }),
      releaseId: Type.String({ pattern: RELEASE_ID_PATTERN }),
    },
    { additionalProperties: false },
  );

  const report = Type.Object({ reportId: Type.String() }, { additionalProperties: false });
  return {
    'com.rezics.launcher.studio.changed.v1': Type.Object(
      { decisionId: Type.String() },
      { additionalProperties: false },
    ),
    'com.rezics.launcher.release.submitted.v1': release,
    'com.rezics.launcher.release.revoked.v1': release,
    'com.rezics.launcher.report.created.v1': report,
    'com.rezics.launcher.report.resolved.v1': report,
    'com.rezics.launcher.release.published.v1': release,
    'com.rezics.launcher.release.withdrawn.v1': release,
  } as const;
}
