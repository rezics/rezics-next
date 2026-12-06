import type { FollowControlProps } from '../follow-control';
import { FollowTargetControl } from '../follow-target-control';

/** Community follows the carrying Space through Library's existing current-reader command owner. */
export function CommunityFollow(props: Pick<FollowControlProps, 'targetId' | 'renderAction'>) {
  return <FollowTargetControl {...props} />;
}
