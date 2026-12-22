# UpLearn media file upload

Fork-local design notes for in-room media file playback in BigBlueButton. Nothing in this directory
comes from upstream; keep it here so `git merge upstream/v4.1.x-develop` stays a one-command
operation. `upstream-patches.md` lists the upstream files the fork edits.

## Base

| Item | Value |
|---|---|
| Fork | `github.com/DragonL57/bigbluebutton` |
| Upstream | `github.com/bigbluebutton/bigbluebutton` |
| Integration branch | `local-dev`, tracks `upstream/v4.1.x-develop` |
| Base commit | `a1991b9c01` (2026-10-30, `4.1.0-alpha.1`); rebased 2026-10-31, was `9fffe59753`, before that `1f354dacfd` (2026-10-06) |
| Tickets | `UPL-126` for the media feature, `UPL-127` for packaging and the production rollout, `UPL-137` for Google Drive recording delivery; every commit carries one of them |
| 4.0 line | `local-dev-40`, tracks `upstream/v4.0.x-release`; rebased 2026-11-25 onto `bf6fc47b1f` (tag `v4.0.4`) at `2c3c57d138`, 38 commits |
| Local clone | `<root>/bigbluebutton` (the checkout root holds this clone beside `uplearn-home`) |

Development moved to the 4.1 line, so `local-dev` tracks `upstream/v4.1.x-develop` and takes upstream
work with `git rebase upstream/v4.1.x-develop`, then a `--force-with-lease` push pinned to the commit
the remote held. The 4.0 work is preserved on `local-dev-40`, which tracks `upstream/v4.0.x-release`.
Before each rebase, tag and branch the verified commit and push both, so the old history survives on
the remote: `backup-verified-2026-10-31` and `backup-verified-media-file` still carry the build that
was verified on 2026-10-31.

Reasons: upstream has published no 4.1 release tag, but the 4.1 delta inside this feature's target
areas is small (the media area, media sharing and app components, the layout engine and the external
video player differ in thirteen files), and 4.1 builds on the same Ubuntu base as 4.0, so a later move
to the 4.1 release tag is a merge rather than a port.

The 4.1 build ran on `bbb.uplearn.vn` from 2026-10-31 to 2026-11-07: 4.1.0-alpha.1 built from
`cb38d7e30e`, installed in place over the 4.0.0-rc.3 that was there before. `in-place-upgrade.md`
records that operation, and on 2026-11-07 also the move back to the 4.0 line at build `72d686d384`;
`deployment.md` records how a bundle is built and shipped. The Moodle `mod_bigbluebuttonbn` plugin
needed no change for either move, because the shared secret in `bbb-web.properties` survived both.

Two follow-ups after that install: `bbb-html5` was rebuilt and replaced on 2026-11-05 as build
`2b023e3aea` (dark theme forced off, `Cache-Control` on the client entry document), and every `bbb-*`
package is now held, not eight of them. `operations.md` records what forced that rebuild.

## Documents

| File | Content |
|---|---|
| `media-file-api.md` | Data model, GraphQL actions, Redis messages, HTTP endpoints, nginx rules, config keys, recording data contract |
| `media-file-ui.md` | Media area entry point, upload sub-view, compact player layout, states, accessibility, i18n keys |
| `upstream-patches.md` | Every upstream file this fork edits, with the change and the reason, for rebase review |
| `deployment.md` | How the fork reaches a server: built here, shipped as debs, installed and held, verified, rolled back |
| `in-place-upgrade.md` | Replacing a running 4.0 install with the 4.1 bundle, and the move back on 2026-11-07: what a revert kit holds, the four failures met on the way, and the checks after |
| `operations.md` | Problems met while running the 4.1 build: the playback host that reverts on upgrade, the whiteboard ink report, and the dark theme that reached single members through a join parameter until the client clamp shipped |
| `upgrade-4.0.4.md` | Procedure for moving production from the fork's 4.0.2 to 4.0.4: the measured state, the changes 4.0.3 makes, the middleware hardening 4.0.4 adds, the conffiles the debs skip, the media behaviour and open defect, the PDF-and-image upload restriction, and the check that ends the work. The contract is the home repo's `backlog/docs/specs/doc-2` |
| `drive-recordings.md` | Google Drive delivery for new recordings: the video workflow, the upload hook, the retry and cleanup timer, rollout and rollback |
| `recording-processing.md` | Class-aware queue for `rap:process`: the queue split, `getMeetings` gate, supported graceful stop, commands, requeue and rollback |

## Phases

| Phase | Delivers | Touches |
|---|---|---|
| 1 | Playback only, by URL, no code | none |
| 2 | Upload from the room plus synchronized playback, not recorded | client, `bbb-graphql-actions`, `akka-bbb-apps`, `bbb-common-message`, `bbb-common-web`, `bigbluebutton-web`, nginx |
| 3 | Media appears in the recording | `akka-bbb-apps` record events, `record-and-playback`, `bbb-playback`, `build/packages-template` |

Phase 1 already works today: a presenter pastes a direct media URL into the external video dialog
and the room plays it in sync. It is not recorded, because record-and-playback writes only the URL
(`record-and-playback/presentation/scripts/publish/presentation.rb:1274` produces
`external_videos.json`, and the playback app turns those entries into chat system messages).

## Reuse survey

| Source | What transfers | What does not |
|---|---|---|
| Upstream PR #8753 "Generic upload manager" (closed 2021-08-03, unmerged, 63 files) | The akka server shape, file for file: `core/apps/upload/UploadApp2x.scala`, `UploadRequestReqMsgHdlr.scala`, `common2/msgs/UploadMsgs.scala`, the `RedisRecorderActor` and `AnalyticsActor` hooks, and `Meeting.java` plus `ParamsProcessorUtil.java` on the web side | Its client half, `bigbluebutton-html5/imports/api/upload/...`, is Meteor code from the 2.x client. The 4.0 client has no `imports/api` layer, so the GraphQL client side is new work |
| `hiroshisuga/bigbluebutton` genupload branches | Nothing directly: the newest is `dev2.6.9_genupload_qpoll_qlink` and every branch predates the 4.0 rewrite | Its UI choices are worth reading for the presenter flow, but no file is portable |
| `bigbluebutton/bigbluebutton-html-plugin-sdk` v1.0.0-beta.3 | `MediaAreaOption` lets a plugin add an item to the media area modal, and `GenericContentType.MAIN_AREA` lets a plugin render in the presentation area without a core patch | It cannot carry the upload itself. The upload endpoint, token and playback state must exist server side first |
| Upstream `v4.0.x-release` presentation upload | The whole token flow: single-use token, `auth_request` sub-request before the body is read, per-meeting upload directory, mime whitelist | Presentation files go through LibreOffice conversion. Media files play as uploaded, so the conversion pipeline and the uploader toast are not reused |

The reuse conclusion: the server-side shape comes from PR #8753, the token and serving mechanics
come from the presentation upload path, the player comes from the external video path, and the UI
placement comes from the plugin SDK extension points. No new subsystem is introduced.

## Design boundaries

The in-room client follows BigBlueButton's own design system (`@bigbluebutton/bbb-ui-components-react`,
MUI, and the styled-components palette under
`bigbluebutton-html5/imports/ui/stylesheets/styled-components/palette.js`). Do not apply the UpLearn
M3 tokens inside the meeting client. The M3 rules apply to the Moodle side: the join page, the
recording page, and any UpLearn surface that links into a room.

## Sources checked

Upstream trees for `v4.0.0-rc.5`, `v4.0.x-release`, `v4.1.x-develop` and `v3.0.x-develop`; the
`bbb-playback` fork branch `uplearn-media-file` on tag `v5.4.8` (`bbb-playback.placeholder.sh`,
see `upstream-patches.md`); the
`bigbluebutton-html-plugin-sdk` tag `v1.0.0-beta.3`; issues #8276 and #25223; PR #8753.
