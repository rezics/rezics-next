export class InvalidMediaClaimError extends Error {
  constructor() {
    super('The media reference list is invalid');
    this.name = 'InvalidMediaClaimError';
  }
}
export class MediaUnavailableError extends Error {
  constructor() {
    super('The media references cannot be claimed');
    this.name = 'MediaUnavailableError';
  }
}
