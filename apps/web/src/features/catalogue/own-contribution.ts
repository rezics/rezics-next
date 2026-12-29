import { csrfHeaders } from '../../session/browser-state';
import type { CandidateWork } from '../../subject/candidate-lifetime';
import type { ContributionAddress, ContributionCommand } from './contribution-lifecycle';
import { changeOwnContribution, rereadOwnContribution } from './contribution-lifecycle-actions';
import { editorRequest } from './editor-request';

/** Check the originating review or editor before reading the current session's CSRF token. */
export const ownContribution = {
  change: (command: ContributionCommand, work: CandidateWork) =>
    changeOwnContribution({ data: editorRequest(command, work), headers: csrfHeaders() }),
  read: (address: ContributionAddress, work: CandidateWork) =>
    rereadOwnContribution({ data: editorRequest(address, work), headers: csrfHeaders() }),
};
