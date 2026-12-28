import { workspaceId } from '@rezics/browser-contract/workspace';
import type { CompanionArea } from '@rezics/operations/account-sync';

// Public unpacked-install identity. Publishing an existing store item must use its store key.
export const connectManifestKey =
  'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA2gEA/jDOT4Yv5wBMNOgK2GVVRGBNHc9mrzS2qpd72buFt4UhJcOncEZAJvoXqdAJQj/SzeXIWWjFNmJr4S5CWYgtNOLOQslR8X/p3247PFB1sfUAeu9xKCHPoq3ZoWcGkS9hu/TSD8EYXocguFcM4hNnJPGGjcDHWkeG7FDaucorhGjMF7ojZURDf8fluhrPu3cOkD+goHI93m24NDpbgjjnvW8q388mfm3ndksKzE+UOze43MTMdvnzCGw9bzCb0xoOEDAsHscaqNCR5cmdD/ZyGdYGHCPutbVscyucfBuhPzBu2v25LdQWJW70WAEpPpopR/dQdfo3xv2ERWx+WwIDAQAB';
export const companionPath = '/api/account/companion';
export const companionOrigins: Record<CompanionArea, string> = {
  'workspace-library': 'chrome-extension://' + workspaceId,
  'connect-library': 'chrome-extension://oonecfalmfcmahlkafmpnaiipfgbdhpg',
};
