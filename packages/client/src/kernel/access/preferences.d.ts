export type PreferencePage = { version: number; kinds: import('./index.ts').PreferencePageKind[]; actions: import('./index.ts').PreferencePageAction[]; };
export type PreferencePageAction = { name: PreferencePageActionName; expectedVersion: number; };
export type PreferencePageKind = { kind: import('./notification-kinds.ts').NotificationKind; optional: boolean; default: boolean; enabled: boolean; };
export type PreferencePageActionName = 'edit' | 'reset';
