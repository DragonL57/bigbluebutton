import { v4 as uuid } from 'uuid';
import apolloContextHolder from '/imports/ui/core/graphql/apolloContextHolder/apolloContextHolder';
import Auth from '/imports/ui/services/auth';
import { getMediaFileUploadToken } from './queries';
import { requestMediaFileUploadTokenMutation } from './mutation';

const TOKEN_TIMEOUT = 5000;
const TOKEN_POLL_INTERVAL = 1000;
const TOKEN_POLL_ATTEMPTS = 10;

export interface MediaFileUploadTarget {
  mediaFileId: string;
  uploadToken: string;
}

export type MediaFileUploadErrorTag =
  | 'abort'
  | 'token-timeout'
  | 'token-refused'
  | 'http-status'
  | 'network';

export class MediaFileUploadError extends Error {
  readonly tag: MediaFileUploadErrorTag;

  readonly status?: number;

  constructor(tag: MediaFileUploadErrorTag, message: string, status?: number) {
    super(message);
    this.name = 'MediaFileUploadError';
    this.tag = tag;
    this.status = status;
  }
}

export const isMediaFileUploadError = (error: unknown): error is MediaFileUploadError => (
  error instanceof MediaFileUploadError
);

const abortError = () => new MediaFileUploadError('abort', 'Media file upload aborted');

// fetch doesn't report upload progress, so the file body goes through XHR. The abort
// listener closes the request and rejects with the abort tag; every other ending settles
// once with a typed cause so the view can map it to its own locale key.
const futch = (
  url: string,
  opts: { method?: string, headers?: Record<string, string>, body?: FormData } = {},
  onProgress?: (event: ProgressEvent) => void,
  signal?: AbortSignal,
): Promise<string> => new Promise((resolve, reject) => {
  const xhr = new XMLHttpRequest();
  let settled = false;
  let onAbort: (() => void) | null = null;
  const cleanup = () => {
    if (signal && onAbort) signal.removeEventListener('abort', onAbort);
  };
  const finish = (error: MediaFileUploadError | null, response = '') => {
    if (settled) return;
    settled = true;
    cleanup();
    if (error) reject(error);
    else resolve(response);
  };

  if (signal?.aborted) {
    finish(abortError());
    return;
  }

  xhr.open(opts.method || 'get', url);

  Object.keys(opts.headers || {}).forEach((k) => xhr.setRequestHeader(k, opts.headers![k]));

  xhr.onload = (e) => {
    const target = e.target as XMLHttpRequest;
    if (target.status !== 200) {
      finish(new MediaFileUploadError(
        'http-status',
        `Upload failed with status ${target.status}`,
        target.status,
      ));
      return;
    }
    finish(null, target.responseText);
  };
  xhr.onerror = () => finish(new MediaFileUploadError('network', 'Upload failed: network error'));
  xhr.onabort = () => finish(abortError());
  if (xhr.upload && onProgress) {
    xhr.upload.addEventListener('progress', onProgress, false);
  }

  onAbort = () => {
    xhr.abort();
    finish(abortError());
  };
  signal?.addEventListener('abort', onAbort, { once: true });
  xhr.send(opts.body);
});

// Asks akka-apps for a single use upload token and waits for the row to show up in
// v_mediaFile_uploadToken, the same two step flow the presentation uploader uses. The
// timeout, the poll and the abort signal settle it once and stop each other, so no timer
// outlives it and a deliberate cancel rejects with the abort tag.
export const requestMediaFileUploadToken = (
  uploadTemporaryId: string,
  filename: string,
  signal?: AbortSignal,
): Promise<MediaFileUploadTarget> => new Promise((resolve, reject) => {
  const client = apolloContextHolder.getClient();
  let settled = false;
  let timeout: ReturnType<typeof setTimeout> | null = null;
  let pollTimeout: ReturnType<typeof setTimeout> | null = null;
  let onAbort: (() => void) | null = null;
  const cleanup = () => {
    if (timeout) clearTimeout(timeout);
    if (pollTimeout) clearTimeout(pollTimeout);
    if (signal && onAbort) signal.removeEventListener('abort', onAbort);
  };
  const finish = (error?: MediaFileUploadError, target?: MediaFileUploadTarget) => {
    if (settled) return;
    settled = true;
    cleanup();
    if (target) resolve(target);
    else reject(error ?? new MediaFileUploadError('network', 'Upload token request failed'));
  };

  onAbort = () => finish(abortError());
  if (signal?.aborted) {
    finish(abortError());
    return;
  }
  signal?.addEventListener('abort', onAbort, { once: true });

  client.mutate({
    mutation: requestMediaFileUploadTokenMutation,
    variables: { filename, uploadTemporaryId },
  }).catch(() => {
    if (signal?.aborted) return;
    finish(new MediaFileUploadError('token-refused', 'Media file upload token request was refused'));
  });

  timeout = setTimeout(() => {
    finish(new MediaFileUploadError('token-timeout', 'Media file upload token request timed out'));
  }, TOKEN_TIMEOUT);

  const poll = (attempt = 0) => {
    if (settled) return;
    if (attempt > TOKEN_POLL_ATTEMPTS) {
      finish(new MediaFileUploadError('token-timeout', 'Media file upload token request gave up'));
      return;
    }

    client.query({
      query: getMediaFileUploadToken,
      variables: { uploadTemporaryId },
      fetchPolicy: 'network-only',
    }).then((result) => {
      if (settled) return;
      const rows = result.data?.mediaFile_uploadToken ?? [];
      if (rows.length > 0) {
        const row = rows[0];
        if (!row.uploadToken) {
          finish(new MediaFileUploadError('token-refused', 'Media file upload token was not issued'));
          return;
        }
        finish(undefined, { mediaFileId: row.mediaFileId, uploadToken: row.uploadToken });
        return;
      }
      pollTimeout = setTimeout(() => poll(attempt + 1), TOKEN_POLL_INTERVAL);
    }).catch(() => {
      if (signal?.aborted) return;
      finish(new MediaFileUploadError('network', 'Could not read the media file upload token'));
    });
  };

  pollTimeout = setTimeout(poll, 100);
});

export const uploadMediaFile = (
  file: File,
  uploadEndpoint: string,
  onProgress: (percent: number) => void,
  signal?: AbortSignal,
): Promise<MediaFileUploadTarget> => {
  const uploadTemporaryId = uuid();
  const data = new FormData();
  data.append('fileUpload', file);
  // bbb-web checks the token scope against this value, the way the presentation
  // uploader sends it.
  data.append('conference', String(Auth.meetingID ?? ''));

  return requestMediaFileUploadToken(uploadTemporaryId, file.name, signal)
    .then(({ mediaFileId, uploadToken }) => futch(
      // uploadEndpoint is /bigbluebutton/media/upload; the token replaces the last
      // segment, the same substitution the presentation uploader makes. The pattern is
      // anchored so a host that contains the word is left alone.
      `${uploadEndpoint.replace(/upload$/, `${uploadToken}/upload`)}`,
      { method: 'POST', body: data },
      (event: ProgressEvent) => {
        if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
      },
      signal,
    ).then(() => ({ mediaFileId, uploadToken })));
};

export default { uploadMediaFile, requestMediaFileUploadToken, MediaFileUploadError };
