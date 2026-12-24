import { v4 as uuid } from 'uuid';
import logger from '/imports/startup/client/logger';
import apolloContextHolder from '/imports/ui/core/graphql/apolloContextHolder/apolloContextHolder';
import Auth from '/imports/ui/services/auth';
import { getMediaFileUploadToken } from './queries';
import { requestMediaFileUploadTokenMutation, removeMediaFileMutation } from './mutation';
import {
  requestUploadToken,
  UploadTokenError,
  UploadTokenRow,
  UploadTokenTarget,
} from './upload-token';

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

// The server creates the mediaFile row when it issues the upload token. When a token
// arrives after this client already rejected the upload, that row can never be
// completed, so remove it instead of accepting the token. This is the mediaFile sibling
// of the presentation uploader's removeFailedUpload.
export const removeFailedUpload = (mediaFileId: string): void => {
  if (!mediaFileId) return;
  apolloContextHolder.getClient().mutate({
    mutation: removeMediaFileMutation,
    variables: { mediaFileId },
  }).catch((error) => {
    logger.warn({
      logCode: 'media_file_uploader_remove_failed_upload_error',
      extraInfo: { mediaFileId, errorMessage: error?.message },
    }, 'Could not remove the audio file of a failed upload');
  });
};

// Asks akka-apps for a single use upload token and waits for the row to show up in
// v_mediaFile_uploadToken, the same two step flow the presentation uploader uses.
// upload-token.ts owns the timeout, late-response and abort states: a token that
// arrives after TOKEN_TIMEOUT is rejected and only its orphan row is removed.
export const requestMediaFileUploadToken = (
  uploadTemporaryId: string,
  filename: string,
  signal?: AbortSignal,
): Promise<MediaFileUploadTarget> => {
  const client = apolloContextHolder.getClient();
  return requestUploadToken({
    signal,
    requestToken: () => client.mutate({
      mutation: requestMediaFileUploadTokenMutation,
      variables: { filename, uploadTemporaryId },
    }).then(() => undefined),
    pollToken: () => client.query({
      query: getMediaFileUploadToken,
      variables: { uploadTemporaryId },
      fetchPolicy: 'network-only',
    }).then((result) => (result.data?.mediaFile_uploadToken ?? []) as UploadTokenRow[]),
    removeOrphan: removeFailedUpload,
  }).then(
    ({ mediaFileId, uploadToken }: UploadTokenTarget): MediaFileUploadTarget => ({
      mediaFileId,
      uploadToken,
    }),
    (error: unknown): never => {
      if (error instanceof UploadTokenError) {
        throw new MediaFileUploadError(error.tag, error.message);
      }
      throw new MediaFileUploadError('network', 'Upload token request failed');
    },
  );
};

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

export default {
  uploadMediaFile,
  requestMediaFileUploadToken,
  removeFailedUpload,
  MediaFileUploadError,
};
