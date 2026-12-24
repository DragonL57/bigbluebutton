# Class-aware BBB recording processing

Runbook for queueing the heavy `rap:process` recording step while any BigBlueButton
meeting is active. The contract is `doc-7` in the home repo. This is a queue and
scheduling change only; the 4.0.8 archive worker split, 720p encoder and the Drive
upload hook are unchanged.

## Queue split

The recording chain stays the same:

```
archive -> sanity -> captions -> process:video -> publish:video
```

The `process:video` worker assembles its audio track with `BigBlueButton::AudioEvents.create_video_audio_edl`, which merges the voice recording, the optional deskshare audio and the uploaded media-file audio before it applies the recording marks. The queue split and gate below are unchanged.

| Worker | Queues | Runs |
|---|---|---|
| `bbb-rap-archive-worker.service` | `rap:archive` | Always; `COUNT=1` |
| `bbb-rap-resque-worker.service` | `rap:publish`, `rap:sanity`, `rap:captions`, `rap:events` | Always |
| `uplearn-bbb-process-worker.service` | `rap:process` | Only while `getMeetings` returns no meeting |

BigBlueButton 4.0.8 (since 4.0.5) archives each meeting on
`bbb-rap-archive-worker.service`, so an archive starts when a meeting ends and does
not wait behind recordings still processing. The `bbb-record-core` postinst enables
the archive worker and starts it when `bbb-rap-resque-worker.service` is active;
`bbb-rap-resque-worker.service` also has `Wants=bbb-rap-archive-worker.service`.
Keep `COUNT=1` on the archive worker: each archive rewrites `events.xml` and trims
the recording's events in Redis, so two archives of the same meeting must not run at
the same time. `rap:events` stays on `bbb-rap-resque-worker.service`.

`rap:publish` stays on the always-on worker because the Drive upload is light
compared with ffmpeg. A finished `rap:process` job hands off to publish without
waiting for the gate.

`uplearn-bbb-process-worker.service` uses `rake resque:work`, not
`resque:workers`: the systemd main process is the Resque worker itself. It runs
with `GRACEFUL_TERM=1`, `KillMode=mixed`, `Nice=19` and `TimeoutStopSec=2h`.

## Class detection and gate

`uplearn-bbb-process-gate.timer` runs `uplearn-bbb-process-gate.service` every
minute. The service runs
`/usr/local/bigbluebutton/core/scripts/uplearn/recording_process_gate.py` as
root. It reads `securitySalt` and `bigbluebutton.web.serverURL` from:

1. `/etc/bigbluebutton/bbb-web.properties`
2. `/usr/share/bbb-web/WEB-INF/classes/bigbluebutton.properties`

The override wins; the packaged file fills missing or empty values. It then
calls the local `getMeetings` API. Any meeting counts, including breakouts and
unrecorded meetings.

| `getMeetings` result | Worker action |
|---|---|
| zero meetings | Start if the unit is `inactive` or `failed`; otherwise leave it |
| one or more meetings | Stop if the unit is `active` or `activating`; otherwise leave it |
| API error, invalid XML, missing salt or server URL, or missing/unreadable properties file | Stop the worker and exit non-zero (fail closed) |

There is no time window and no Moodle timetable integration. The queue runs at
any hour when no class is active. The gate logs the meeting count, unit state
and action; it never logs the salt, a meeting password or an access link.

## Supported stop behaviour

The gate asks systemd to stop the worker. The worker then finishes the
recording it is currently processing and exits; the remaining jobs stay in
Redis under `resque:queue:rap:process`. The next job starts only after the gate
sees an empty meeting list.

The gate stops only `uplearn-bbb-process-worker.service`.
`bbb-rap-resque-worker.service` and `bbb-rap-archive-worker.service` keep running
while classes are active.

Mid-render pause is not supported. `ProcessWorker` removes its process
directory and `video.rb` writes its done marker only at the end, so a killed
render starts again from zero. Do not send `SIGKILL`, `systemctl kill` or
`systemctl stop` with `KillMode=control-group` to a busy worker. If the two-hour
stop timeout expires, the job is lost and must be rebuilt.

## Commands

Check the timer and recent decisions:

```bash
systemctl status uplearn-bbb-process-gate.timer --no-pager
journalctl -u uplearn-bbb-process-gate.service -n 20 --no-pager
systemctl show uplearn-bbb-process-worker -p ActiveState -p SubState
```

Check the queue lengths and the worker environments:

```bash
redis-cli LLEN resque:queue:rap:process
redis-cli LLEN resque:queue:rap:archive
systemctl show bbb-rap-resque-worker -p Environment
systemctl show bbb-rap-archive-worker -p Environment
```

The base worker must not contain `rap:process` or `rap:archive` in `QUEUE`.
The archive worker must contain `rap:archive` and `COUNT=1`.

Check whether a render or an archive is still running:

```bash
pgrep -af 'process/video.rb'
pgrep -af 'archive/archive.rb'
```

Stop or start the process worker by hand:

```bash
systemctl stop uplearn-bbb-process-worker
systemctl start uplearn-bbb-process-worker
```

The hand stop is graceful because the unit has `KillMode=mixed`.

## Requeue after a lost job

If a job was killed before it finished (for example the two-hour timeout
expired, or the host rebooted), the job is gone from the queue. Rebuild it from
the raw archive:

```bash
bbb-record --rebuild <meeting-recording-id>
```

Use the full recording id, for example
`5b661f3e5b472688aa7622ec50ff683d031e21a5-1797424095403`. Confirm the raw
archive exists before running the command. The rebuild clears the recording's
derived state and re-enqueues the chain. The next class-free gate tick picks up
the process job.

## Rollout and drain check

Install the script and units with the `bbb-record-core` package or copy them to
the host. The package enables the timer inside `configure`/`upgrade` but does
not start it. Before replacing the package or restarting the recording workers:

1. Stop the gate timer so it does not start the process worker during the
   change: `systemctl stop uplearn-bbb-process-gate.timer`. On a first rollout
   the unit does not exist yet; skip this step.
2. Wait for `pgrep -af 'process/video.rb'` to be empty, or wait for the current
   render's done marker `/var/bigbluebutton/recording/status/processed/<id>-video.done`.
   Wait for `pgrep -af 'archive/archive.rb'` to be empty too, or for the current
   archive's done marker under `/var/bigbluebutton/recording/status/archived/`.
3. Install the new package. The 4.0.8 postinst sets `playback_host` in
   `/usr/local/bigbluebutton/core/scripts/bigbluebutton.yml` from the
   `bigbluebutton.web.serverURL` in `/etc/bigbluebutton/bbb-web.properties` when
   present, then from the packaged properties file. It starts
   `bbb-rap-resque-worker`, which starts `bbb-rap-archive-worker` through `Wants=`
   when the main worker was down; when the main worker was already active the
   postinst enables and starts the archive worker directly. It also starts
   `bbb-rap-starter` and `bbb-rap-caption-inbox` and enables
   `uplearn-bbb-process-gate.timer`. It starts rather than restarts, so a worker
   that was already running keeps the code it started with. Restart the recording
   workers after the drains:

   ```bash
   systemctl restart bbb-rap-starter
   systemctl restart bbb-rap-resque-worker bbb-rap-archive-worker
   ```

   On a 4.0.4 server the archive worker unit does not exist before this install;
   the postinst enables and starts it.
4. Confirm the base worker's environment has neither `rap:process` nor
   `rap:archive`, and the archive worker's environment has `rap:archive`.
5. Confirm the archive worker is active and `redis-cli LLEN resque:queue:rap:archive`
   returns 0. Jobs still queued for publish, sanity, captions or events stay in
   Redis across the restart.
6. Enable and start the timer:
   `systemctl enable --now uplearn-bbb-process-gate.timer`.
7. Run one gate tick with no active class and read the journal line:
   `systemctl start uplearn-bbb-process-gate.service`; expect `meetings=0` and
   `action=start` when the worker is down.

Do not run a package install or a `bbb-rap-resque-worker` or
`bbb-rap-archive-worker` restart while a recording is mid-render or mid-archive:
the stop sends TERM and loses the running job. The drain check above is required,
not optional.

## Rollback

Rolling back the class-aware process split:

1. `systemctl stop uplearn-bbb-process-gate.timer`.
2. Start the process worker manually if processing must run:
   `systemctl start uplearn-bbb-process-worker`.
3. Restore `rap:process` to `bbb-rap-resque-worker.service`'s `QUEUE` line:
   `rap:publish,rap:process,rap:sanity,rap:captions,rap:events`. The 4.0.8 archive
   worker keeps `rap:archive`; leave it off the base worker for this rollback.
4. Restart `bbb-rap-resque-worker` only after `pgrep -af 'process/video.rb'`
   is empty.
5. Stop the process worker so it does not compete with the base worker:
   `systemctl stop uplearn-bbb-process-worker`.
6. If the process split is abandoned, disable the timer and remove or mask the new
   units. A later `bbb-record-core` install copies the units back and enables
   the timer, so a permanent rollback also reverts the `after-install.sh` line.
   Jobs in `resque:queue:rap:process` are then picked up by the base worker.

Rolling back the 4.0.8 archive split to the 4.0.4 layout:

1. Wait for `pgrep -af 'archive/archive.rb'` to be empty and
   `redis-cli LLEN resque:queue:rap:archive` to return 0.
2. Mask and stop the archive worker:
   `systemctl mask --now bbb-rap-archive-worker.service`. Mask it instead of
   only disabling it because `bbb-rap-resque-worker.service` has
   `Wants=bbb-rap-archive-worker.service` and would start it again.
3. Add `rap:archive` to `bbb-rap-resque-worker.service`'s `QUEUE` line:
   `rap:publish,rap:archive,rap:sanity,rap:captions,rap:events`.
4. Restart `bbb-rap-resque-worker` after the drains above. Jobs already in
   `resque:queue:rap:archive` are then picked up by the base worker.
