import { dependencyUnavailable, notFound, problem, problemResponse } from '../../media/kernel.ts';
import { resourceTypes, revision, videoApi } from './kernel.ts';
import { playVideo, type VideoCache } from './playback.ts';
import { videoStore, type VideoEnv } from './storage.ts';
import { uploadVideo } from './upload.ts';

export type { VideoEnv } from './storage.ts';

function methods(allow: string) {
  return problemResponse(problem(405, 'invalid_request', 'Invalid Request'), { allow });
}

/** The server prepares the normal media session and checks browser CSRF before dispatch. */
export async function videoRequest(request: Request, env: VideoEnv, cache?: VideoCache): Promise<Response> {
  try {
    const url = new URL(request.url);
    const origin = request.headers.get('origin');
    if (url.search || (origin !== null && origin !== url.origin)) throw notFound();
    if (!env.KERNEL_ORIGIN) throw dependencyUnavailable(503);
    const api = /^\/media\/video\/api\/([a-z-]+)$/.exec(url.pathname);
    if (api) {
      if (request.method !== 'POST') return methods('POST');
      return await videoApi(request, env.KERNEL_ORIGIN, api[1]!);
    }
    const path = /^\/media\/video\/(upload|play)\/([A-Za-z0-9_.-]{1,4096})\/([A-Za-z0-9.-]{1,64})$/.exec(url.pathname);
    if (!path) throw notFound();
    const id = path[2]!;
    const name = path[3]!;
    resourceTypes(name);
    if (path[1] === 'upload') {
      if (!revision.test(id) || name.endsWith('.m3u8')) throw notFound();
      if (request.method !== 'PUT') return methods('PUT');
      return await uploadVideo(request, env.KERNEL_ORIGIN, videoStore(env), id, name);
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return methods('GET, HEAD');
    return await playVideo(request, env.KERNEL_ORIGIN, videoStore(env), id, name, cache);
  } catch (error) {
    const response = problemResponse(error);
    return request.method === 'HEAD' ? new Response(null, response) : response;
  }
}
