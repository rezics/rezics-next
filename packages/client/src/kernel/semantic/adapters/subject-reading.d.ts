import { type SubjectReadingPorts } from '../subject-reading-application.ts';
import type { SubjectReadingApplication } from '../subject-reading-application.ts';
/** Native Content and Semantic producers used by the ordinary Subject reading composition. */
export declare function createNativeSubjectReadingPort(): SubjectReadingPorts;
export declare function isInstalledSubjectReadingApplication(application: SubjectReadingApplication): boolean;
/** Install the process's native reading application once for compatibility clients and composed hosts. */
export declare function installNativeSubjectReadingApplication(create: () => SubjectReadingApplication): SubjectReadingApplication;
/** Compatibility clients share the application installed by composition, creating it lazily for old hosts. */
export declare function nativeSubjectReadingApplication(): SubjectReadingApplication;
