import test from 'node:test';
import assert from 'node:assert/strict';
import {
  requestUploadToken,
  TOKEN_TIMEOUT_MS,
  TOKEN_FIRST_POLL_DELAY_MS,
  TOKEN_POLL_INTERVAL_MS,
  LATE_TOKEN_POLL_INTERVAL_MS,
  LATE_TOKEN_WATCH_MS,
} from './upload-token.ts';

const flushMicrotasks = async () => {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
};

const createFakeTimers = () => {
  let now = 0;
  let nextId = 1;
  const tasks = new Map();

  const timers = {
    setTimer(callback, delayMs) {
      const id = nextId;
      nextId += 1;
      tasks.set(id, { id, at: now + delayMs, callback });
      return id;
    },
    clearTimer(handle) {
      tasks.delete(handle);
    },
    now: () => now,
  };

  const advanceBy = async (ms) => {
    const target = now + ms;
    for (;;) {
      let due = null;
      for (const task of tasks.values()) {
        if (task.at <= target && (!due || task.at < due.at || (task.at === due.at && task.id < due.id))) {
          due = task;
        }
      }
      if (!due) break;
      now = due.at;
      tasks.delete(due.id);
      due.callback();
      await flushMicrotasks();
    }
    now = target;
  };

  return { timers, advanceBy, pendingCount: () => tasks.size };
};

const track = (promise) => {
  const result = { status: 'pending', target: undefined, error: undefined };
  promise.then(
    (target) => {
      result.status = 'resolved';
      result.target = target;
    },
    (error) => {
      result.status = 'rejected';
      result.error = error;
    },
  );
  return result;
};

const setup = ({ rows = [], requestError = null } = {}) => {
  const scheduler = createFakeTimers();
  let currentRows = rows;
  let pollError = null;
  const calls = { requests: 0, polls: 0, orphans: [] };
  const deps = {
    timers: scheduler.timers,
    requestToken: () => {
      calls.requests += 1;
      if (requestError) return Promise.reject(requestError);
      return Promise.resolve();
    },
    pollToken: async () => {
      calls.polls += 1;
      if (pollError) throw pollError;
      return currentRows;
    },
    removeOrphan: (mediaFileId) => calls.orphans.push(mediaFileId),
  };
  return {
    scheduler,
    deps,
    calls,
    setRows: (value) => { currentRows = value; },
    setPollError: (value) => { pollError = value; },
  };
};

test('resolves a token that arrives before the timeout and stops polling', async () => {
  const {
    scheduler, deps, calls, setRows,
  } = setup();
  const result = track(requestUploadToken(deps));

  await scheduler.advanceBy(TOKEN_FIRST_POLL_DELAY_MS);
  assert.equal(calls.polls, 1);
  assert.equal(result.status, 'pending');

  setRows([{ mediaFileId: 'mf-1', uploadToken: 'tok-1' }]);
  await scheduler.advanceBy(TOKEN_POLL_INTERVAL_MS);
  await flushMicrotasks();

  assert.equal(result.status, 'resolved');
  assert.deepEqual(result.target, { mediaFileId: 'mf-1', uploadToken: 'tok-1' });
  assert.deepEqual(calls.orphans, []);
  assert.equal(scheduler.pendingCount(), 0);

  const pollsAtResolve = calls.polls;
  await scheduler.advanceBy(TOKEN_TIMEOUT_MS + LATE_TOKEN_WATCH_MS);
  assert.equal(calls.polls, pollsAtResolve);
});

test('rejects with token-timeout at the deadline and removes only the orphan of a late token', async () => {
  const {
    scheduler, deps, calls, setRows,
  } = setup();
  const result = track(requestUploadToken(deps));

  await scheduler.advanceBy(TOKEN_TIMEOUT_MS);
  await flushMicrotasks();

  assert.equal(result.status, 'rejected');
  assert.equal(result.error.tag, 'token-timeout');
  assert.equal(result.target, undefined);
  assert.ok(scheduler.pendingCount() > 0, 'the late watcher stays scheduled after the timeout');

  setRows([{ mediaFileId: 'mf-late', uploadToken: 'tok-late' }]);
  await scheduler.advanceBy(LATE_TOKEN_POLL_INTERVAL_MS);
  await flushMicrotasks();

  assert.equal(result.status, 'rejected');
  assert.equal(result.error.tag, 'token-timeout');
  assert.equal(result.target, undefined);
  assert.deepEqual(calls.orphans, ['mf-late']);
  assert.equal(scheduler.pendingCount(), 0);

  const pollsAfterCleanup = calls.polls;
  await scheduler.advanceBy(LATE_TOKEN_WATCH_MS);
  assert.equal(calls.polls, pollsAfterCleanup);
});

test('a late refused row stops the watch without cleanup', async () => {
  const {
    scheduler, deps, calls, setRows,
  } = setup();
  const result = track(requestUploadToken(deps));

  await scheduler.advanceBy(TOKEN_TIMEOUT_MS);
  setRows([{ mediaFileId: 'mf-late-refused', uploadToken: '' }]);
  await scheduler.advanceBy(LATE_TOKEN_POLL_INTERVAL_MS);
  await flushMicrotasks();

  assert.equal(result.status, 'rejected');
  assert.equal(result.error.tag, 'token-timeout');
  assert.deepEqual(calls.orphans, []);
  assert.equal(scheduler.pendingCount(), 0);

  const pollsAtStop = calls.polls;
  await scheduler.advanceBy(LATE_TOKEN_WATCH_MS);
  assert.equal(calls.polls, pollsAtStop);
});

test('the late watch ends after its window without cleanup', async () => {
  const {
    scheduler, deps, calls,
  } = setup();
  const result = track(requestUploadToken(deps));

  await scheduler.advanceBy(TOKEN_TIMEOUT_MS);
  assert.equal(result.error.tag, 'token-timeout');
  const pollsAtTimeout = calls.polls;

  await scheduler.advanceBy(LATE_TOKEN_WATCH_MS + (2 * LATE_TOKEN_POLL_INTERVAL_MS));
  await flushMicrotasks();

  assert.deepEqual(calls.orphans, []);
  assert.equal(scheduler.pendingCount(), 0);
  assert.ok(calls.polls > pollsAtTimeout);
  assert.ok(calls.polls - pollsAtTimeout <= 25);

  const pollsAtEnd = calls.polls;
  await scheduler.advanceBy(LATE_TOKEN_WATCH_MS);
  assert.equal(calls.polls, pollsAtEnd);
});

test('abort before the timeout rejects as abort and clears every timer', async () => {
  const {
    scheduler, deps, calls, setRows,
  } = setup();
  const controller = new AbortController();
  const result = track(requestUploadToken({ ...deps, signal: controller.signal }));

  await scheduler.advanceBy(TOKEN_FIRST_POLL_DELAY_MS);
  controller.abort();
  await flushMicrotasks();

  assert.equal(result.status, 'rejected');
  assert.equal(result.error.tag, 'abort');
  assert.equal(scheduler.pendingCount(), 0);

  const pollsAtAbort = calls.polls;
  setRows([{ mediaFileId: 'mf-after-abort', uploadToken: 'tok-after-abort' }]);
  await scheduler.advanceBy(TOKEN_TIMEOUT_MS + LATE_TOKEN_WATCH_MS);
  assert.equal(calls.polls, pollsAtAbort);
  assert.deepEqual(calls.orphans, []);
});

test('an already aborted signal rejects without requesting or polling', async () => {
  const {
    scheduler, deps, calls,
  } = setup();
  const controller = new AbortController();
  controller.abort();
  const result = track(requestUploadToken({ ...deps, signal: controller.signal }));
  await flushMicrotasks();

  assert.equal(result.status, 'rejected');
  assert.equal(result.error.tag, 'abort');
  assert.equal(calls.requests, 0);
  assert.equal(calls.polls, 0);
  assert.equal(scheduler.pendingCount(), 0);
});

test('abort during the late watch clears the cleanup poll', async () => {
  const {
    scheduler, deps, calls, setRows,
  } = setup();
  const controller = new AbortController();
  const result = track(requestUploadToken({ ...deps, signal: controller.signal }));

  await scheduler.advanceBy(TOKEN_TIMEOUT_MS);
  assert.equal(result.error.tag, 'token-timeout');
  assert.ok(scheduler.pendingCount() > 0);

  controller.abort();
  await flushMicrotasks();
  assert.equal(scheduler.pendingCount(), 0);

  const pollsAtAbort = calls.polls;
  setRows([{ mediaFileId: 'mf-after-abort', uploadToken: 'tok-after-abort' }]);
  await scheduler.advanceBy(LATE_TOKEN_WATCH_MS);
  assert.equal(calls.polls, pollsAtAbort);
  assert.deepEqual(calls.orphans, []);
  assert.equal(result.error.tag, 'token-timeout');
});

test('a row without a token rejects as token-refused', async () => {
  const {
    scheduler, deps, calls, setRows,
  } = setup();
  setRows([{ mediaFileId: 'mf-refused', uploadToken: null }]);
  const result = track(requestUploadToken(deps));

  await scheduler.advanceBy(TOKEN_FIRST_POLL_DELAY_MS);
  await flushMicrotasks();

  assert.equal(result.status, 'rejected');
  assert.equal(result.error.tag, 'token-refused');
  assert.equal(scheduler.pendingCount(), 0);
  assert.deepEqual(calls.orphans, []);

  const pollsAtStop = calls.polls;
  await scheduler.advanceBy(TOKEN_TIMEOUT_MS);
  assert.equal(calls.polls, pollsAtStop);
});

test('a failed token request rejects as token-refused and clears timers', async () => {
  const {
    scheduler, deps, calls,
  } = setup({ requestError: new Error('refused') });
  const result = track(requestUploadToken(deps));
  await flushMicrotasks();

  assert.equal(result.status, 'rejected');
  assert.equal(result.error.tag, 'token-refused');
  assert.equal(scheduler.pendingCount(), 0);
  assert.equal(calls.polls, 0);
});

test('a poll failure before the timeout rejects as network and clears timers', async () => {
  const {
    scheduler, deps,
  } = setup();
  const result = track(requestUploadToken({
    ...deps,
    pollToken: async () => { throw new Error('offline'); },
  }));

  await scheduler.advanceBy(TOKEN_FIRST_POLL_DELAY_MS);
  await flushMicrotasks();

  assert.equal(result.status, 'rejected');
  assert.equal(result.error.tag, 'network');
  assert.equal(scheduler.pendingCount(), 0);
});

test('a transient poll failure during the late watch keeps the cleanup watch alive', async () => {
  const {
    scheduler, deps, calls, setRows, setPollError,
  } = setup();
  const result = track(requestUploadToken(deps));

  await scheduler.advanceBy(TOKEN_TIMEOUT_MS);
  assert.equal(result.error.tag, 'token-timeout');

  setPollError(new Error('temporary'));
  await scheduler.advanceBy(LATE_TOKEN_POLL_INTERVAL_MS);
  await flushMicrotasks();
  assert.deepEqual(calls.orphans, []);
  assert.ok(scheduler.pendingCount() > 0);

  setPollError(null);
  setRows([{ mediaFileId: 'mf-late', uploadToken: 'tok-late' }]);
  await scheduler.advanceBy(LATE_TOKEN_POLL_INTERVAL_MS);
  await flushMicrotasks();

  assert.deepEqual(calls.orphans, ['mf-late']);
  assert.equal(scheduler.pendingCount(), 0);
  assert.equal(result.error.tag, 'token-timeout');
});
