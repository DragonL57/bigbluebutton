# Moving to 4.0.8, with the audio player and recording mix

Production moved from the fork's 4.0.4 bundle to 4.0.8 on 2026-12-24. This page records the applied
procedure for moving from `v4.0.4` to `v4.0.8` and for carrying TASK-25 (audio-only player) and
TASK-24 (uploaded audio in the video recording) on that base. Local verification runs in the `bbb40`
container and the production rollout record is section (4). The contract is the home repo's
`backlog/docs/specs/doc-10 - BBB-4.0.8-delivery.md`; where this page disagrees, the contract wins.
## (1) Base facts

| Item | Value |
|---|---|
| Fork base before | `bf6fc47b1f` (tag `v4.0.4`, 2026-11-24), rebased fork `2c3c57d138` |
| New upstream base | `90c39fdf3be` (tag `v4.0.8`, 2026-12-14), equal to `upstream/v4.0.x-release` |
| Upstream commits | 887 from `v4.0.4` to `v4.0.8`; releases `v4.0.5` (`8db93df9771`, 2026-11-30), `v4.0.6` (`14e70f215a6`, 2026-12-07), `v4.0.7` (`02b49c74c00`, 2026-12-10), `v4.0.8` (`90c39fdf3be`, 2026-12-14) |
| Fork integration branch | `local-dev-40`, rebases from `upstream/v4.0.x-release` and tracks `origin/local-dev-40`; rebased 2026-12-24 from `0680f1a4de2` onto `90c39fdf3be`; TASK-10 gate commit kept, audio commits replayed linearly on top |
| Recording mix | `bbb-playback` `uplearn-media-file` rebased onto upstream `v5.5.0` (`1b62fdb068a7`, peeled `a55b2d2`), head `f3d7e725b62f`; full Jest suite 10 suites / 52 tests passing |
| Patch inventory | 51 rows = 50 upstream-existing modified paths + the fork-added `build/packages-template/bigbluebutton/LICENSE`; asserted by `/home/thelong/coding/bbb40/verify-patch-inventory.py` |
| Local test host | `bbb40` systemd container (`bbb40.test`, image `bbb40-systemd:24.04`, network `uplearn-local_default`), 4.0.8 apt packages plus `bbb-presentation-video 5.1.0~rc5`; local Moodle stack `uplearn-local-app-1` |
| Production | moved to 4.0.8 on 2026-12-24 at `2ccade2e19e` with stamp `2:4.0.8+20261224T154759-git.local-build-upl2524-408`; 32 debs installed, 31 `bbb-*` held; see section (4) |

The old fork video-only patches (`app/container.tsx`, `presentation/component.jsx`,
`presentation/container.jsx`) are removed by TASK-25 and match `v4.0.8`. TASK-24 adds `audio.rb` and
`process/video.rb` to the patch inventory.

## (2) What 4.0.5 through 4.0.8 change

### Packaging, workers and services

- **`bbb-record-core` postinst** derives `playback_host` from `bigbluebutton.web.serverURL` in
  `/etc/bigbluebutton/bbb-web.properties` (first) or the packaged properties, stripping quotes, a
  trailing slash and a CR, falling back to `$IP`; it no longer reads only the packaged file that each
  upgrade replaces. It starts the recording units with `startService` rather than restarting a
  running worker: main `bbb-rap-resque-worker`, `bbb-rap-starter`, `bbb-rap-caption-inbox`, and
  separately enables and (when the main worker is active) starts `bbb-rap-archive-worker`.
- **Archive worker split**: `bbb-rap-archive-worker.service` owns `rap:archive` and `Wants=` is
  declared from `bbb-rap-resque-worker`. The main worker queue is
  `rap:publish,rap:sanity,rap:captions,rap:events` upstream; this fork removes `rap:process` from it
  because `uplearn-bbb-process-worker.service` owns `rap:process` and the gate timer can pause it.
  The fork postinst keeps the upstream archive/caption/starter block and enables
  `uplearn-bbb-process-gate.timer`.
- **`bbb-rap-caption-inbox`** is started and enabled by the postinst; uploaded caption-track fixes
  in 4.0.6 and 4.0.8 keep caption tracks available when a recording is rebuilt.
- **`bbb-webrtc-recorder`**: postinst ensures `/etc/default/bbb-webrtc-recorder` ends with a newline
  and keeps LiveKit key/secret copies in sync; sets `BBBRECORDER_LIVEKIT_AUDIOCLOCKSYNC=true` when
  the key is not already set, and sets `BBBRECORDER_LIVEKIT_HEALTHCHECK_ENABLE=true` and
  `BBBRECORDER_LIVEKIT_HEALTHCHECK_INTERVAL=5m`. The prerm stops and disables the unit on upgrade,
  so the postinst starts it again with `startService`; the unit orders after
  `livekit-server.service`.
- **Shared notes PDF conversion**: the old per-user `systemd-run --user` drop-in
  (`10-user-session.conf`) is removed. `bbb-shared-notes-conversion.socket` listens on
  `/run/bbb-shared-notes-conversion.sock` (`Accept=yes`, `MaxConnections=8`, root:bigbluebutton,
  0660, `RemoveOnStop=yes`, no trigger rate limit); `bbb-shared-notes-conversion@.service` runs
  `wkhtmltopdf` per connection with a 30 s timeout, `DynamicUser=yes`, `PrivateNetwork=yes`,
  `RestrictAddressFamilies=none` and a read-only filesystem allowlist. Postinst starts the socket
  before the server.
- **`bbb-record` `--format`** rebuilds a single playback format for a meeting through
  `rap-enqueue`; `rap-enqueue` now respects `meta_bbb-disable-recording-formats` and exits non-zero
  for an invalid meeting id, unreadable `events.xml` or a disabled format. `rap-starter` uses
  `BigBlueButton::Resque.enqueue`. Recording runbook restart line is
  `systemctl restart bbb-rap-starter` and
  `systemctl restart bbb-rap-resque-worker bbb-rap-archive-worker` (stop both workers when stopping
  processing). `bbb-rap-starter` and the workers remain separate units.

### Secrets

- 4.0.5 moved the API secret lifecycle to `/etc/bigbluebutton/bbb-web.properties`. `bbb-web`
  preinst copies a usable packaged `securitySalt` into `/etc` on upgrade when `/etc` has no usable
  value; postinst generates `securitySalt` only when `/etc` lacks a usable one, keeping a hand-set
  value or a `${ENV}` reference and dropping duplicate lines. The packaged `bigbluebutton.properties`
  ships `securitySalt=CHANGE_ME_API_SECRET`; the retired default secret (SHA-256
  `f85c8c2934b5a89cea99f26c887ecef1216d900e8652bba4ac9a7982d68ec96a`) is refused at startup.
  The `/etc` file is root-owned 0644, symlink-aware, and a dangling/non-regular target warns or
  aborts instead of losing the secret. `bbb-config` no longer copies the secret into the packaged
  akka config; `bbb-conf --setip` generates a missing `securitySalt`; `bbb-conf --check` warns on a
  `CHANGE_ME_*` placeholder and names the `/etc` file.
- **`pageTokenSecret` was retired in 4.0.6** and absent in 4.0.8: `bbb-web` creates a new
  per-start presentation page-token key (`PageTokenKey`). `BootStrap.groovy` reads the old
  `pageTokenSecret` / `beans.presentationService.pageTokenSecret` keys only to log a warning; it
  refuses to start only when `securitySalt` is unusable. The 4.0.8 postinst removes both legacy
  keys from `/etc/bigbluebutton/bbb-web.properties`; `bbb-conf --check` lists them as removed.
  Effective secrets on 4.0.8 are `securitySalt` (bbb-web API/webhooks), Hasura admin secret and the
  Hasura metrics secret. This supersedes the 4.0.4 check that required a non-empty independent
  `pageTokenSecret`.

### Hasura and GraphQL

- `bbb-graphql-server` ships Hasura `v2.50.7-bbb.6` from the BigBlueButton fork, downloaded by
  `hasura-graphql-engine.placeholder.sh` with `SHA256SUMS` verification (upstream changed from the
  older embedded build in 4.0.8).
- `bbb-graphql-server@.service` sets `HASURA_GRAPHQL_SERVER_HOST=127.0.0.1`; nginx and the GraphQL
  middleware both talk to loopback. Override in `/etc/bigbluebutton/bbb-graphql-server.env` only if
  the bind changes (the nginx upstream and Hasura CLI endpoint must change with it).
- Postinst generates `/etc/default/bbb-graphql-server-metrics-secret` (root:root 0600,
  `HASURA_GRAPHQL_METRICS_SECRET=...`) and enforces 0600 on
  `/etc/default/bbb-graphql-server-admin-pass`. The metrics endpoint is enabled in
  `hasura-config.env` (`HASURA_GRAPHQL_ENABLED_APIS=metadata,graphql,pgdump,config,metrics`,
  `HASURA_GRAPHQL_METRICS_OPERATION_NAMES_FILE=/usr/share/bbb-graphql-middleware/client-operation-names.txt`,
  `HASURA_GRAPHQL_WEBSOCKET_QUEUE_SIZE=10000`) and fails closed with 401 without
  `Authorization: Bearer <secret>`. Report secrets masked; never print them.
- Schema/metadata: upstream 4.0.8 has 53 tables, 87 views (v4.0.4: 53/84) and 85 tracked metadata
  rows (v4.0.4: 82); new upstream views are `v_pres_page_speakerNotes`, `v_user_list_camera` and
  `v_user_list_voice`, with metadata fixes for `v_user` and `v_meeting_usersPolicies`. This fork
  adds the media tables/views (`mediaFile`, `mediaPlayer`; `v_mediaFile`, `v_mediaFile_uploadToken`,
  `v_mediaPlayer`): 55 tables, 90 views, 88 tracked rows. In `bbb_graphql`, verify the public
  relation count (140 upstream / 145 fork), the tracked count (88) and
  `select count(*) from "v_mediaFile"`. The 4.0.4 checklist's 142/85 numbers are superseded.
- 4.0.8 includes the GraphQL user-list cohort fixes (`GHSA-52cv-pvw8-89c6` hide-user-list
  enforcement; `check-userlist-cohort-safety.py` fail-closed on a reachable table without metadata).
  The breakout join regression coverage for `GHSA-5p2g-ff34-ghm3` remains in the API-conformance
  suite.

### Dependencies, platform and security bumps (4.0.4 to 4.0.8)

| Component | 4.0.4 | 4.0.8 |
|---|---|---|
| FreeSWITCH / sofia-sip | v1.11.4 / v1.13.19 | v1.11.5 / v1.13.20 (`libsrtp2-1` added); upstream security fixes in both releases |
| LiveKit server / CLI / SIP | v1.13.7 / 2.18.8 / v1.17.0 | v1.13.10 / 2.19.0 / v1.19.0 (psrpc v0.8.2 patch) |
| `bbb-webrtc-sfu` | v2.25.0-beta.3 | v2.26.0 |
| `bbb-webrtc-recorder` | v0.18.1 | v0.19.1 |
| LibreOffice image | 25.8.4.2-20260129-151200 | 26.8.3.1-20261120-120000 (speaker-notes extraction) |
| Embedded Tomcat / web deps | 11.0.27; org.json 20241224 | 11.0.29; commons-codec 1.23.0, Spring 7.0.11, ASM 9.11.1, Netty 4.2.19.Final, org.json 20260814 |
| Hasura | earlier embedded build | fork release v2.50.7-bbb.6 |
| `bbb-playback` base | v5.4.8 | v5.5.0 (fork `uplearn-media-file` head `f3d7e725b62f`) |

The 4.0.8 client settings remove `public.app.defaultSettings.layout` (`selectedLayout`,
`pushLayout`), the per-shortcut `descId` keys under `public.app.shortcuts`, and
`public.presentation.panZoomThrottle`; new keys include `selfViewDisable`,
`showShortcutsInTooltips`, `userProfileEagerCameraPrompt`, `captions.maxTextLength`,
`screenshare.enableOnMobile` and `stats.lastEntriesCap`. Production's
`/etc/bigbluebutton/bbb-html5.yml` must not override the four removed keys; unknown keys are
ignored by the client, but the override should be cleaned when it is next touched.

## (3) Local test path (bbb40) and what it proves

The local path builds the fork's 10-package set from the clean integrated `local-dev-40` commit with
stamp `local-build-upl2524-408`: `bbb-apps-akka`, `bbb-web`, `bbb-html5`, `bbb-graphql-server`,
`bbb-graphql-actions`, `bbb-graphql-middleware`, `bbb-record-core`, `bbb-playback-presentation`,
`bbb-playback` and `bbb-playback-video`. The `bbb-playback` build stages the local fork clone at
`f3d7e725b62f` (the placeholder clones the unpushed remote branch, so it must not be relied on).
Artifacts go to `/home/thelong/coding/bbb40/artifacts-408/`; run records, installed package list,
`/etc/bigbluebutton` tar, logs, screenshots and recording metadata go to
`/home/thelong/coding/bbb40/runs/20261224-408/`.

The local procedure:

1. Snapshot the pre-install `dpkg -l 'bbb-*'`, `/etc/bigbluebutton`, and the restore command before
   any install; ensure `/tmp` is exec-mounted in `bbb40` (tmpfs reset on restart).
2. Build the package set from the clean integrated commit with a staged local playback checkout;
   assert the built `bbb-playback` deb carries the v5.5.0-based branch.
3. Install with a colon-free temp filename (debs carry `2:4.0.8...`; `docker cp` cannot target the
   epoch colon), then `apt-mark hold` every `bbb-*`. Do not configure rclone or Drive. Write
   `/etc/bigbluebutton/recording/recording.yml` with `playback_host: bbb40.test` and steps
   `archive -> sanity -> captions -> process:video -> publish:video`; leave packaged `video.yml`
   at its 720p default (no override). `bbb-conf --restart`, enable/start the gate timer, check its
   log for `meetings=0 action=start`, and run `bbb-conf --check`, the API smoke, media DB/remove
   checks and GraphQL `/api/rest/meetingStaticData`.
4. Browser and recording proof: Playwright in `mcr.microsoft.com/playwright:v1.56.0-noble` runs the
   presenter/participant/keyboard/viewport audio-player checks, wrong-type/oversize/cancel/timeout
   checks, focus restore and trap, then records a room with the uploaded tone (`recording.js`),
   handles the process gate, and `verify_recording.py` asserts the published MP4 has the tone in the
   play window, silence outside, and unchanged visual frames at named timestamps. Network negative
   checks cover 401/403, participant authz denied, malformed/path-traversal names and no orphan row.
5. Record the exact passing commands, package versions, artifact manifest, logs and screenshots in
   TASK-23 notes. At the time this page is written the local run is still the verification gate;
   do not claim a pass until R1/R2 evidence is recorded there.

Local test scope is deliberately a 10-package subset that carries the fork changes; production
rollout uses the full release bundle once the owner approves it.

## (4) Production rollout (applied 2026-12-24)

Production (`uplearn-prod`, `bbb.uplearn.vn`) moved from 4.0.4 to 4.0.8 on 2026-12-24 after the owner's
explicit go-ahead. The complete bundle `/root/bbb-uplearn-20261224T154759` (from
`bbb-uplearn-20261224T154759.tgz`, SHA-256
`7ad466383cc5f2abf3228573d03ee2fe684207cf21514f4ae4c017098ddc6b2f`) installed 32 debs: 10 fork packages at
stamp `2:4.0.8+20261224T154759-git.local-build-upl2524-408`, 21 official upstream 4.0.8 packages and the
`bigbluebutton` meta package. `libsrtp2-1 2.5.0-3build1` was installed from Ubuntu noble/universe before
`bbb-freeswitch-core` configured. `dpkg --force-confold` preserved `/etc`, all 31 installed `bbb-*` were
held, branding was restored and `bbb-transcription-controller` stayed disabled.

The revert kit `/root/bbb-revert-4.0.4-upgrade-20261224-154907` holds config tarballs,
package/dpkg/hold/unit state, PostgreSQL dumps with SHA-256 and `RESTORE.md`; previous 4.0.4 artifacts
remain at `/root/bbb-uplearn-2c3c57d138/artifacts`.

Checks run (`<root>/bbb40/runs/20261224T154759-install/`, `prod-verify-408.log`: `fail=0`): 31 `bbb-*` plus
the meta package at 4.0.8, 31 held, no failed units, API create/get/end SUCCESS, production Moodle
`mod_bigbluebuttonbn` create/get/end SUCCESS, branding hashes match `/root/prod-rebrand`, static endpoints
200 with build stamp `20261224T154759`, playback host `bbb.uplearn.vn`, Hasura/metrics on loopback with
401/200 and mode 0600 secret, schema 55 tables / 90 views / 145 relations / 88 tracked rows, `v_mediaFile`
present, process gate starts the worker when idle, and recorder config carries `AUDIOCLOCKSYNC=true` and
healthcheck 5m. `bbb-conf --check` exits 0 with the expected transcription-inactive and STUN-probe
warnings.

Real production browser and recording smoke: room `upl408-media-1798129733` (internal
`4f10d66b3dfdc40d72c97a121fd352eba63e371c-1798129733272`), moderator joined with UpLearn branding, started
recording, uploaded and played `lesson-tone.wav`, then ended the meeting; archive -> sanity -> captions ->
process:video -> publish:video completed. Published `video-0.m4v` is 893,190 B H.264 + AAC stereo 48 kHz,
138.676 s; the play window 50-60 s measured mean -21.0 dB / max -9.0 dB against -91 dB silent outside, with
no visual overlay. The Drive hook uploaded
`gdrive:uplearn-recordings/4f10d66b3dfdc40d72c97a121fd352eba63e371c-1798129733272.mp4` and rewrote
`metadata.xml`. The smoke recording copies were test artifacts removed during the 2026-12-24 cleanup.

Keep the local backup-tag and remote-push rule from home D20: local tags stay local unless separately
approved, and production writes require explicit owner go-ahead in the turn.

## (5) The check

After the install, each line must print the value in the right column. Local runs use
`--cacert /home/thelong/coding/bbb40/certs/ca.crt --resolve bbb40.test:443:127.0.0.1`; production
substitutes its host and certificate. Keep secrets masked.

| Check | Command | Expected |
|---|---|---|
| Version | `dpkg-query -W -f='${Package} ${Version}\n' bbb-web bbb-apps-akka bbb-html5 bbb-record-core bbb-graphql-server bbb-graphql-actions bbb-graphql-middleware bbb-playback bbb-playback-presentation bbb-playback-video` | changed packages `2:4.0.8+<stamp>-git.local-build-upl2524-408`; release file `BIGBLUEBUTTON_RELEASE=4.0.8` |
| bbb-web | `systemctl is-active bbb-web`; `curl -s ...://<host>/bigbluebutton/api` | `active`; `SUCCESS` |
| API secret | read masked values from `/etc/bigbluebutton/bbb-web.properties`; `journalctl -u bbb-web -b \| grep -E 'IllegalStateException\|pageTokenSecret'` | `securitySalt` non-empty, not `CHANGE_ME_API_SECRET`, not the retired hash; no output |
| Removed page-token keys | `grep -nE '^[[:space:]]*(pageTokenSecret\|beans\.presentationService\.pageTokenSecret)' /etc/bigbluebutton/bbb-web.properties` | empty |
| bbb-conf | `bbb-conf --check` | no `# Error`; warnings checked and explained |
| Playback host | `grep ^playback_host /usr/local/bigbluebutton/core/scripts/bigbluebutton.yml` | `<host>` (postinst derived it from `/etc/bigbluebutton/bbb-web.properties`; manual `sed` obsolete) |
| Recording units | `systemctl is-active bbb-rap-starter bbb-rap-resque-worker bbb-rap-archive-worker bbb-rap-caption-inbox uplearn-bbb-process-worker`; `systemctl show bbb-rap-resque-worker -p Environment`; `systemctl show bbb-rap-archive-worker -p Environment` | all `active`; main worker queue has no `rap:process`/`rap:archive`; archive worker `QUEUE=rap:archive` |
| Process gate | `systemctl is-enabled uplearn-bbb-process-gate.timer`; `systemctl start uplearn-bbb-process-gate.service`; `journalctl -u uplearn-bbb-process-gate.service -n 5` | `enabled`; log line `meetings=0 action=start`; restore timer after |
| Recorder | `grep -E 'BBBRECORDER_LIVEKIT_AUDIOCLOCKSYNC\|BBBRECORDER_LIVEKIT_HEALTHCHECK' /etc/default/bbb-webrtc-recorder`; `systemctl is-active bbb-webrtc-recorder bbb-livekit` | `AUDIOCLOCKSYNC=true`, `HEALTHCHECK_ENABLE=true`, `HEALTHCHECK_INTERVAL=5m`; both `active` |
| Hasura bind/metrics | `ss -lntp \| grep hasura`; `stat -c '%a %U:%G' /etc/default/bbb-graphql-server-metrics-secret`; `curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8085/v1/metrics` | `127.0.0.1:8085` only, not `0.0.0.0`; `600 root:root`; `401` without bearer; with bearer returns Prometheus text |
| Hasura schema | `sudo -u postgres psql -d bbb_graphql -tAc "select count(*) from information_schema.tables where table_schema='public'"`; metadata count from `hasura_app`; `select count(*) from "v_mediaFile"` | `145` public relations (55 tables + 90 views; upstream 4.0.8 140 = 53+87); `88` tracked relations; a row count, not an error |
| GraphQL route | `curl -s -o /dev/null -w '%{http_code}' ...://<host>/api/rest/meetingStaticData` with session token | not `404`/`500` after nginx upstream check |
| Client override | `grep -nE 'selectedLayout\|pushLayout\|descId\|panZoomThrottle' /etc/bigbluebutton/bbb-html5.yml` | empty unless the override was deliberately updated (the four 4.0.8-removed keys are not used) |
| Shared notes conversion | `systemctl is-active bbb-shared-notes-conversion.socket bbb-shared-notes-server`; `ls -l /etc/systemd/system/bbb-shared-notes-server.service.d/10-user-session.conf` | socket and server `active`; old drop-in absent |
| Holds | `apt-mark showhold \| grep '^bbb-'` | every `bbb-*` held |
| Media | upload an mp3/m4a as presenter, play, pause, seek, stop; remove a file | audio plays and seeks; no video element; participant read-only; `/var/bigbluebutton/media/<id>` exists only while recorded |
| Recording mix | record a room with the tone, end, wait archive/process/publish, run `verify_recording.py` and `recording-meta.json` checks | `video-0.m4v`/Drive MP4 has tone in the play window, silence outside; `framemd5`/SSIM frames unchanged (no band/icon/indicator); `media_files.json` present; no visual overlay |
| Playback page | open a published recording in `bbb-playback` | audio-only overlay/progress, no video frame; installed `bbb-playback` contains `f3d7e725b62f` |
| Rollback | restore `/etc/bigbluebutton`, nginx/systemd state and database dumps from `/root/bbb-revert-4.0.4-upgrade-20261224-154907`, reinstall `/root/bbb-uplearn-2c3c57d138/artifacts` (or recreate `bbb40`), restore branding and holds, and re-run the 4.0.4 checks | 4.0.4 bundle restored, API and media play pass |

The 4.0.4 checklist rows for pageTokenSecret, "4.0.4 packages", Hasura 142/85, playback app
`4fce271` and "audio and video still offered" are superseded by the rows above.
