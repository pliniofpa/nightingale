import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import {
  importPreparedFiles,
  importPreparedFolder,
  listPreparedSongs,
  queryPreparedSongs,
  removePreparedSong,
  type PreparedLibraryQuery,
} from '@/bridge/prepared';

const libraryKey = ['prepared-library'];

export function usePreparedLibrary() {
  const client = useQueryClient();
  const [progress, setProgress] = useState(0);
  const library = useQuery({ queryKey: libraryKey, queryFn: listPreparedSongs, retry: false });
  const refresh = () => client.invalidateQueries({ queryKey: libraryKey });
  const importing = useMutation({
    mutationFn: (files: File[]) => {
      setProgress(0);
      return importPreparedFiles(files, setProgress);
    },
    onSettled: refresh,
  });
  const folderImporting = useMutation({
    mutationFn: () => {
      setProgress(0);
      return importPreparedFolder(setProgress);
    },
    onSettled: refresh,
  });
  const removing = useMutation({ mutationFn: removePreparedSong, onSuccess: refresh });
  return { library, importing, folderImporting, removing, progress };
}

export function usePreparedSongs(query: PreparedLibraryQuery) {
  return useQuery({
    queryKey: [...libraryKey, query],
    queryFn: () => queryPreparedSongs(query),
    retry: false,
  });
}
