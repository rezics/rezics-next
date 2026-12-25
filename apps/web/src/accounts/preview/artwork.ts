import { useQuery } from '@tanstack/react-query';
import { useSession } from '../../session/query';
import { lookupSubjectPreviews } from '../../subject/preview-lookup';
import { getLocale } from '../../paraglide/runtime.js';

/** Only a current, exact Subject can supply its own published profile artwork. */
export function useProfileArtwork(id: string | undefined) {
  const session = useSession();
  const viewer = session.state === 'signed-in' ? session.subject : null;
  const record = useQuery({
    queryKey: ['profile-artwork', id, viewer, getLocale()],
    enabled: !!id,
    retry: false,
    gcTime: 0,
    queryFn: async ({ signal }) => {
      if (!id) return null;
      const result = (await lookupSubjectPreviews([id], signal)).get(id);
      return result?.id === id ? result : null;
    },
  }).data;
  return {
    banner: record?.artwork.find((item) => item.role === 'banner')?.cover,
    avatar: record?.artwork.find((item) => item.role === 'avatar')?.cover,
    cover: record?.cover,
  };
}
