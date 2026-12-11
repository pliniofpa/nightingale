import { useQuery } from '@tanstack/react-query';

import {
  initialPlaybackCapabilities,
  loadPlaybackCapabilities,
} from '@/bridge/playback-capabilities';

export function usePlaybackCapabilities() {
  const { data } = useQuery({
    queryKey: ['playback-capabilities'],
    queryFn: loadPlaybackCapabilities,
    staleTime: Infinity,
  });
  return data ?? initialPlaybackCapabilities;
}
