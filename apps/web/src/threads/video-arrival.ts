import { videoPostIntent } from './thread-href';

/** Only a mounted, disclosed citation in this revision can answer a link. Keep concealed and translated text intact. */
export function videoArrivalTarget(
  container: HTMLElement,
  post: { id: string; revisionId?: string | null | undefined },
  video: string | undefined,
) {
  const pin = videoPostIntent(post.id, video);
  if (!pin || post.revisionId !== pin.revisionId) return;
  let target: HTMLElement | undefined;
  for (const button of container.querySelectorAll<HTMLElement>('button[data-video-node-id]')) {
    if (
      button.dataset.videoPostId !== post.id ||
      button.dataset.videoRevision !== pin.revisionId ||
      button.dataset.videoNodeId !== pin.nodeId ||
      button.closest('[hidden],[inert],[aria-hidden="true"]')
    )
      continue;
    if (target) return;
    target = button;
  }
  return target;
}
