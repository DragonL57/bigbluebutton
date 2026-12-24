// Token polling contract for the audio uploader, mirroring the 4.0.8 presentation
// uploader: a token that misses TOKEN_TIMEOUT_MS is a timeout, and a row that shows
// up after that is only an orphan to remove, never a token to accept.
//
// The timers and network calls are injected so the timeout, late-response and abort
// states are plain logic a Node test can drive with a fake scheduler.

export const TOKEN_TIMEOUT_MS = 5000;
export const TOKEN_FIRST_POLL_DELAY_MS = 100;
export const TOKEN_POLL_INTERVAL_MS = 1000;
export const TOKEN_POLL_ATTEMPTS = 10;
export const LATE_TOKEN_POLL_INTERVAL_MS = 5000;
export const LATE_TOKEN_WATCH_MS = 120000;

export type UploadTokenErrorTag = 'abort' | 'token-timeout' | 'token-refused' | 'network';

export class UploadTokenError extends Error {
  readonly tag: UploadTokenErrorTag;

  constructor(tag: UploadTokenErrorTag, message: string) {
    super(message);
    this.name = 'UploadTokenError';
    this.tag = tag;
  }
}

export interface UploadTokenRow {
  mediaFileId: string;
  uploadToken?: string | null;
}

export interface UploadTokenTarget {
  mediaFileId: string;
  uploadToken: string;
}

export interface UploadTokenTimers {
  setTimer(callback: () => void, delayMs: number): unknown;
  clearTimer(handle: unknown): void;
  now(): number;
}

export interface UploadTokenDeps {
  requestToken: () => Promise<void> | void;
  pollToken: () => Promise<UploadTokenRow[]>;
  removeOrphan: (mediaFileId: string) => void;
  signal?: AbortSignal;
  timers?: UploadTokenTimers;
}

const defaultTimers: UploadTokenTimers = {
  setTimer: (callback, delayMs) => setTimeout(callback, delayMs),
  clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
  now: () => Date.now(),
};

export const requestUploadToken = (
  deps: UploadTokenDeps,
): Promise<UploadTokenTarget> => new Promise((resolve, reject) => {
  const timers = deps.timers ?? defaultTimers;
  const { signal } = deps;

  if (signal?.aborted) {
    reject(new UploadTokenError('abort', 'Media file upload aborted'));
    return;
  }

  let settled = false;
  let answered = false;
  let gaveUpAt: number | null = null;
  let timeoutHandle: unknown = null;
  let pollHandle: unknown = null;
  let abortListener: (() => void) | null = null;

  const clearPollTimer = () => {
    if (pollHandle !== null) {
      timers.clearTimer(pollHandle);
      pollHandle = null;
    }
  };

  const clearTimeoutTimer = () => {
    if (timeoutHandle !== null) {
      timers.clearTimer(timeoutHandle);
      timeoutHandle = null;
    }
  };

  const detachAbort = () => {
    if (signal && abortListener) {
      signal.removeEventListener('abort', abortListener);
      abortListener = null;
    }
  };

  const stopTimers = () => {
    clearPollTimer();
    clearTimeoutTimer();
    detachAbort();
  };

  const rejectOnce = (error: UploadTokenError) => {
    if (settled) return;
    settled = true;
    reject(error);
  };

  const resolveOnce = (target: UploadTokenTarget) => {
    if (settled) return;
    settled = true;
    clearTimeoutTimer();
    resolve(target);
  };

  const scheduleNextPoll = (attempt: number) => {
    if (answered) return;
    if (gaveUpAt !== null) {
      if (timers.now() - gaveUpAt > LATE_TOKEN_WATCH_MS) {
        stopTimers();
        return;
      }
    } else if (attempt >= TOKEN_POLL_ATTEMPTS) {
      stopTimers();
      rejectOnce(new UploadTokenError('token-timeout', 'Media file upload token request gave up'));
      return;
    }
    const delay = gaveUpAt !== null ? LATE_TOKEN_POLL_INTERVAL_MS : TOKEN_POLL_INTERVAL_MS;
    pollHandle = timers.setTimer(() => poll(attempt + 1), delay);
  };

  const poll = (attempt: number) => {
    if (answered) return;
    if (gaveUpAt !== null && timers.now() - gaveUpAt > LATE_TOKEN_WATCH_MS) {
      stopTimers();
      return;
    }
    if (gaveUpAt === null && attempt > TOKEN_POLL_ATTEMPTS) {
      stopTimers();
      rejectOnce(new UploadTokenError('token-timeout', 'Media file upload token request gave up'));
      return;
    }

    pollHandle = null;
    deps.pollToken()
      .then((rows) => {
        if (answered) return;
        const row = rows[0];
        if (!row) {
          scheduleNextPoll(attempt);
          return;
        }
        answered = true;
        if (gaveUpAt !== null) {
          // The upload was already rejected. A token that arrives now can only orphan the
          // row the server created, so remove it and never start the upload.
          stopTimers();
          if (row.uploadToken) deps.removeOrphan(row.mediaFileId);
          return;
        }
        if (!row.uploadToken) {
          stopTimers();
          rejectOnce(new UploadTokenError('token-refused', 'Media file upload token was not issued'));
          return;
        }
        stopTimers();
        resolveOnce({ mediaFileId: row.mediaFileId, uploadToken: row.uploadToken });
      })
      .catch(() => {
        if (answered) return;
        if (gaveUpAt !== null) {
          // During the late watch a transient query error must not end the search for
          // an orphan the delayed request may still create.
          scheduleNextPoll(attempt);
          return;
        }
        stopTimers();
        rejectOnce(new UploadTokenError('network', 'Could not read the media file upload token'));
      });
  };

  const onAbort = () => {
    answered = true;
    stopTimers();
    rejectOnce(new UploadTokenError('abort', 'Media file upload aborted'));
  };
  abortListener = onAbort;
  signal?.addEventListener('abort', onAbort, { once: true });

  const requestFailure = () => {
    if (settled || answered || signal?.aborted) return;
    stopTimers();
    rejectOnce(new UploadTokenError('token-refused', 'Media file upload token request was refused'));
  };

  try {
    const request = deps.requestToken();
    if (request && typeof request.then === 'function') {
      request.then(undefined, requestFailure);
    }
  } catch (error) {
    requestFailure();
  }

  timeoutHandle = timers.setTimer(() => {
    timeoutHandle = null;
    gaveUpAt = timers.now();
    rejectOnce(new UploadTokenError('token-timeout', 'Media file upload token request timed out'));
  }, TOKEN_TIMEOUT_MS);

  pollHandle = timers.setTimer(() => poll(0), TOKEN_FIRST_POLL_DELAY_MS);
});
