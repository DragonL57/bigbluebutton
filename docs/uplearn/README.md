# UpLearn media file upload

Fork-local design notes for the in-room audio player (internal ids stay `mediaFile` and
`mediaPlayer`). Nothing in this directory comes from upstream; keep it here so
`git merge upstream/v4.1.x-develop` stays a one-command operation. `upstream-patches.md` lists the
upstream files the fork edits.

## Base

| Item | Value |
|---|---|
| Fork | `github.com/DragonL57/bigbluebutton` |
| Upstream | `github.com/bigbluebutton/bigbluebutton` |
| Integration branch | `local-dev`, rebases from `upstream/v4.1.x-develop` and tracks `origin/local-dev` |
| 4.0 line | `local-dev-40`, rebases from `upstream/v4.0.x-release` and tracks `origin/local-dev-40`; rebased 2026-12-24 onto `90c39fdf3be` (tag `v4.0.8`, 2026-12-14) from `0680f1a4de2`, 887 commits. Earlier base `bf6fc47b1f` (tag `v4.0.4`) at `2c3c57d138` (2026-11-25). Patch inventory: 51 rows = 50 upstream-existing modified paths + the fork-added `LICENSE` row |
| Tickets | `UPL-126` for the media feature, `UPL-127` for packaging and the production rollout, `UPL-137` for Google Drive recording delivery, `UPL-24` for the recording audio mix (TASK-24), `UPL-25` for the audio-only player and uploader (TASK-25), home `TASK-23` for the 4.0.8 rebase; every commit carries one |
| Local clone | `/home/thelong/coding/bigbluebutton` |
| Production | `bbb.uplearn.vn` runs the 4.0.8 bundle at `2ccade2e19e` (stamp `2:4.0.8+20261224T154759-git.local-build-upl2524-408`; 32 debs installed 2026-12-24, 31 `bbb-*` held, revert kit `/root/bbb-revert-4.0.4-upgrade-20261224-154907`); local 4.0.8 verification runs in the `bbb40` container (`upgrade-4.0.8.md`) |

Development moved to the 4.1 line earlier, so `local-dev` keeps the 4.1 line, rebases from
`upstream/v4.1.x-develop`, and tracks `origin/local-dev`. The 4.0 work is preserved on `local-dev-40`,
which rebases from `upstream/v4.0.x-release` and tracks `origin/local-dev-40`. Before each rebase, tag
and branch the verified commit, and tag the current fork remote tip locally as
`backup-<branch>-remote-<YYYYMMDD>` so `--force-with-lease` never discards remote-only history.
TASK-23 created the 4.0.4/audio backup tags locally (`backup-bbb-4.0.4-20261224`,
`backup-upl-25-work-20261224`, `backup-upl-24-work-20261224`, `pre-5.5.0-20261224` in `bbb-playback`,
and the remote-tip tags `backup-local-dev-40-remote-20261224` and
`backup-uplearn-media-file-remote-20261224`), kept them local, and force-pushed the verified
`local-dev-40` and `uplearn-media-file` branches with `--force-with-lease` pinned to the replaced
remote tips. Tags stay local; pushing tags or any `--force-with-lease` needs explicit owner go-ahead
in the turn (home decisions D20 and `decision-8`).

The 4.1 build ran on `bbb.uplearn.vn` from 2026-10-31 to 2026-11-07: 4.1.0-alpha.1 built from
`cb38d7e30e`, installed in place over the 4.0.0-rc.3 that was there before. `in-place-upgrade.md`
records that operation, and on 2026-11-07 also the move back to the 4.0 line at build `72d686d384`;
`deployment.md` records how a bundle is built and shipped. The Moodle `mod_bigbluebuttonbn` plugin
needed no change for either move, because the shared secret in `bbb-web.properties` survived both.

Production then moved from 4.0.2 to 4.0.4 on 2026-11-25 (`upgrade-4.0.4.md`, kept historical). The
4.0.8 work rebases `local-dev-40` onto `v4.0.8`, rebases `bbb-playback uplearn-media-file` onto
`v5.5.0` (`1b62fdb068a7`, head `f3d7e725b62f`), and carries the audio-only player plus the recording
audio mix. Production moved from 4.0.4 to 4.0.8 on 2026-12-24 (`upgrade-4.0.8.md`); TASK-23 notes hold
the evidence and the contract is `backlog/docs/specs/doc-10 - BBB-4.0.8-delivery.md` in the home repo.

Two follow-ups after the 2026-11-07 install: `bbb-html5` was rebuilt and replaced on 2026-11-05 as
build `2b023e3aea` (dark theme forced off, `Cache-Control` on the client entry document), and every
`bbb-*` package is held, not eight of them. `operations.md` records what forced that rebuild and the
4.0.8 playback-host change.

## Documents

| File | Content |
|---|---|
| `media-file-api.md` | Data model, GraphQL actions, Redis messages, HTTP endpoints, nginx rules, config keys, audio-only whitelist, token timeout cleanup contract, recording data contract |
| `media-file-ui.md` | Media area entry point, audio upload sub-view, compact audio player layout, states, focus and accessibility, i18n keys |
| `upstream-patches.md` | Every upstream file this fork edits, with the change and the reason, for rebase review; 50 upstream rows plus the fork-added LICENSE row |
| `deployment.md` | How the fork reaches a server: built here, shipped as debs, installed and held, verified, rolled back; 4.0.8 line and Hasura counts |
| `in-place-upgrade.md` | Replacing a running 4.0 install with the 4.1 bundle, and the move back on 2026-11-07: what a revert kit holds, the four failures met on the way, and the checks after |
| `operations.md` | Problems met while running the fork: the playback host that reverted on upgrade (4.0.8 fixes it in the postinst), the whiteboard ink report, and the dark theme clamp history |
| `upgrade-4.0.4.md` | Historical procedure for the 4.0.2-to-4.0.4 move (2026-11-25): measured state, changes 4.0.3/4.0.4 made, conffile notes, media behaviour, PDF-and-image upload restriction, and the check that ended it. Superseded for current work by `upgrade-4.0.8.md` |
| `upgrade-4.0.8.md` | Applied procedure for moving from 4.0.4 to 4.0.8 and the audio work on 2026-12-24: package/service changes, secret lifecycle, Hasura/GraphQL counts, dependency/security bumps, local-test evidence scope, production rollout record and checklist. The contract is the home repo's `backlog/docs/specs/doc-10` |
| `drive-recordings.md` | Google Drive delivery for new recordings: the video workflow, the upload hook, the retry and cleanup timer, timeline and 4.0.8 restart lines, rollout and rollback |
| `recording-processing.md` | Class-aware queue for `rap:process`: the queue split (`bbb-rap-archive-worker` owns `rap:archive`), `getMeetings` gate, supported graceful stop, commands, requeue and rollback |

## Phases

| Phase | Delivers | Touches |
|---|---|---|
| 1 | Playback only, by URL, no code | none |
| 2 | Audio upload from the room plus synchronized playback, audio-only (TASK-25) | client, `bbb-graphql-actions`, `akka-bbb-apps`, `bbb-common-message`, `bbb-common-web`, `bigbluebutton-web`, nginx |
| 3 | Uploaded audio mixed into the video recording, sound only, no visual indicator (TASK-24) | `akka-bbb-apps` record events, `record-and-playback`, `bbb-playback`, `build/packages-template` |

Uploaded audio is mixed into the video MP4 audio track by `create_video_audio_edl`. It is sound only:
no visual player band, icon, indicator or overlay is drawn into the recording frames.

Phase 1 already works today: a presenter pastes a direct media URL into the external video dialog
and the room plays it in sync. It is not recorded, because record-and-playback writes only the URL
(`record-and-playback/presentation/scripts/publish/presentation.rb` produces
`external_videos.json`, and the playback app turns those entries into chat system messages).

## Reuse survey

| Source | What transfers | What does not |
|---|---|---|
| Upstream PR #8753 "Generic upload manager" (closed 2021-08-03, unmerged, 63 files) | The akka server shape, file for file: `core/apps/upload/UploadApp2x.scala`, `UploadRequestReqMsgHdlr.scala`, `common2/msgs/UploadMsgs.scala`, the `RedisRecorderActor` and `AnalyticsActor` hooks, and `Meeting.java` plus `ParamsProcessorUtil.java` on the web side | Its client half, `bigbluebutton-html5/imports/api/upload/...`, is Meteor code from the 2.x client. The 4.0 client has no `imports/api` layer, so the GraphQL client side is new work |
| `hiroshisuga/bigbluebutton` genupload branches | Nothing directly: the newest is `dev2.6.9_genupload_qpoll_qlink` and every branch predates the 4.0 rewrite | Its UI choices are worth reading for the presenter flow, but no file is portable |
| `bigbluebutton/bigbluebutton-html-plugin-sdk` | `MediaAreaOption` lets a plugin add an item to the media area modal, and `GenericContentType.MAIN_AREA` lets a plugin render in the presentation area without a core patch | It cannot carry the upload itself. The upload endpoint, token and playback state must exist server side first |
| Upstream `v4.0.8` presentation upload | The whole token flow: single-use token, `auth_request` sub-request before the body is read, per-meeting upload directory, mime whitelist, timeout and late-token orphan cleanup | Presentation files go through LibreOffice conversion. Uploaded audio plays as uploaded, so the conversion pipeline and the uploader toast are not reused |

The reuse conclusion: the server-side shape comes from PR #8753, the token and serving mechanics
come from the presentation upload path, the audio player comes from the external video path, and the
UI placement comes from the plugin SDK extension points. No new subsystem is introduced.

## Design boundaries

The in-room client follows BigBlueButton's own design system (`@bigbluebutton/bbb-ui-components-react`,
MUI, and the styled-components palette under
`bigbluebutton-html5/imports/ui/stylesheets/styled-components/palette.js`). Do not apply the UpLearn
M3 tokens inside the meeting client. The M3 rules apply to the Moodle side: the join page, the
recording page, and any UpLearn surface that links into a room.

## Sources checked

Upstream trees for `v4.0.4`, `v4.0.5`, `v4.0.6`, `v4.0.7`, `v4.0.8` and `v4.1.x-develop`; the
`bbb-playback` fork branch `uplearn-media-file` on tag `v5.5.0` (head `f3d7e725b62f`, see
`upstream-patches.md`); `bigbluebutton-html-plugin-sdk`; issues #8276 and #25223; PR #8753.
