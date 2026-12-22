# Upstream files this fork patches

Every file below exists upstream and is edited by this fork. This is the conflict surface of a
rebase or of an upstream upgrade, so read it before either. Files the fork adds are not listed here
because they cannot conflict; the added media file code is described in `media-file-api.md` and
`media-file-ui.md`.

## Base

| Item | Value |
|---|---|
| Fork | `github.com/DragonL57/bigbluebutton` |
| Integration branch | `local-dev`, tracks `upstream/v4.1.x-develop` |
| Base commit | `a1991b9c01` (2026-10-30); rebased 2026-10-31, was `9fffe59753` (2026-10-26), before that `1f354dacfd` (2026-10-06) |
| Last rebase | 18 upstream commits, all in `docker/`, `.github/workflows/`, the Dockerfiles and the graphql middleware nginx template; none of them touch a path below, so the rebase applied without a conflict |
| 4.0 line | `local-dev-40`, tracks `upstream/v4.0.x-release`; rebased 2026-11-25 onto `bf6fc47b1f` (tag `v4.0.4`) at `2c3c57d138` (38 commits), was based on `f31e684f6e` (tag `v4.0.2`). The contract is `backlog/docs/specs/doc-2` in the home repo; the procedure is `upgrade-4.0.4.md` |
| Local clone | `<root>/bigbluebutton` (the checkout root holds this clone beside `uplearn-home`) |

After a rebase, `git diff upstream/v4.1.x-develop --stat` must still list these paths. A path that
disappears was dropped by a conflict resolution.

## Agent instructions

| Upstream file | Change |
|---|---|
| `CLAUDE.md` | Added the "Home repo" section with the link to `DragonL57/uplearn-home`, the checkout-root wording and the nine-file doc-sync rule so a session in this clone finds the management repo |

## Media file upload

| Upstream file | Change |
|---|---|
| `akka-bbb-apps/src/main/scala/org/bigbluebutton/core/pubsub/senders/ReceivedJsonMsgHandlerActor.scala` | Six JSON routes for the media file messages |
| `akka-bbb-apps/src/main/scala/org/bigbluebutton/core/running/MeetingActor.scala` | Mounts `MediaFileApp2x`, six message cases |
| `akka-bbb-apps/src/main/scala/org/bigbluebutton/core/running/HandlerHelpers.scala` | `endMeeting` calls `MediaFileDAO.deleteByMeetingId`, so the media rows follow every end path (API, expiry, logout, breakout) |
| `akka-bbb-apps/src/main/scala/org/bigbluebutton/endpoint/redis/RedisRecorderActor.scala` | Media player start, update and stop record events |
| `bbb-common-web/src/main/java/org/bigbluebutton/api/MeetingService.java` | `mediaUploadAuthzTokens` map, get and consume, expiry, `processMediaUploadToken`, the `instanceof` dispatch branch, `mediaDir`, `setMediaDir`, `processMediaFileRemove`, and `processMediaFileCleanup`, which deletes the meeting's `mediaDir` directory when a meeting ends without recording |
| `bbb-common-web/src/main/java/org/bigbluebutton/api/Util.java` | `createMediaDir` and `getMediaFileDir` |
| `bbb-common-web/src/main/java/org/bigbluebutton/api2/IBbbWebApiGWApp.java` | `sendMediaFileUploaded` |
| `bbb-common-web/src/main/scala/org/bigbluebutton/api2/BbbWebApiGWApp.scala` | `sendMediaFileUploaded` |
| `bbb-common-web/src/main/scala/org/bigbluebutton/api2/MsgBuilder.scala` | `buildMediaFileUploadedSysMsg` |
| `bbb-common-web/src/main/scala/org/bigbluebutton/api2/bus/ReceivedJsonMsgHdlrActor.scala` | Routes `MediaFileUploadTokenSysPubMsg` |
| `bbb-common-web/src/main/scala/org/bigbluebutton/api2/meeting/OldMeetingMsgHdlrActor.scala` | Same route for an already running meeting |
| `bbb-graphql-server/bbb_schema.sql` | `mediaFile` and `mediaPlayer` tables with the `playerCompact` column, `mediaGroup` and `user_mediaGroup`, and the views `v_mediaFile`, `v_mediaFile_uploadToken`, `v_mediaPlayer`, `v_mediaGroup` |
| `bbb-graphql-server/metadata/actions.graphql` | Five media file actions, `mediaFileUpdate` also carrying the presenter's `compact`, plus `mediaGroupCreate`, `mediaGroupDestroy` and `mediaGroupSetUserState` |
| `bbb-graphql-server/metadata/actions.yaml` | The same eight actions |
| `bbb-graphql-server/metadata/databases/BigBlueButton/tables/tables.yaml` | Registers the five media view metadata files |
| `bigbluebutton-html5/imports/ui/Types/meetingClientSettings.ts` | `MediaFile` and `MediaFileMirroredFromBbbcore` interfaces on `Public` |
| `bigbluebutton-html5/imports/ui/core/initial-values/meetingClientSettings.ts` | `mediaFile` client defaults |
| `bigbluebutton-html5/imports/ui/components/actions-bar/media-area/component.tsx` | Media area button behind the presenter and enabled checks |
| `bigbluebutton-html5/imports/ui/components/actions-bar/media-area/container.tsx` | Reads `isMediaFileEnabled` |
| `bigbluebutton-html5/imports/ui/components/actions-bar/media-area/media-sharing/component.tsx` | Media file entry in the sharing modal; the button icon is `listen-filled` |
| `bigbluebutton-html5/public/stylesheets/bbb-icons.css` | `.icon-bbb-listen-filled`: an SVG mask of the upstream bigbluebutton-font `icon-bbb-listen-filled.svg` (headphones), so the media-file button renders it without a font codepoint; carries `height: 1em` because the mask class has no `:before` line box |
| `bigbluebutton-html5/imports/ui/components/actions-bar/media-area/media-sharing/presentation/component.jsx` | Share button stays enabled for the presented file while a video plays, and pressing it stops that video first |
| `bigbluebutton-html5/imports/ui/components/actions-bar/media-area/media-sharing/presentation/container.jsx` | Reads the generic content id and passes the stop callback |
| `bigbluebutton-html5/imports/ui/components/actions-bar/media-area/types.ts` | `MediaFileView` |
| `bigbluebutton-html5/imports/ui/components/app/component.tsx` | Mounts `MediaFilePlayerContainer` beside the external video player |
| `bigbluebutton-html5/imports/ui/components/app/container.tsx` | Reads the generic content id and takes the presentation out of the media area while a video plays |
| `bigbluebutton-html5/imports/ui/components/layout/context.jsx` | Reducer cases for the media player band input and output |
| `bigbluebutton-html5/imports/ui/components/layout/enums.js` | `SET_MEDIA_PLAYER_INPUT`, `SET_MEDIA_PLAYER_OUTPUT` |
| `bigbluebutton-html5/imports/ui/components/layout/initState.ts` | Band input and output defaults |
| `bigbluebutton-html5/imports/ui/components/layout/layoutTypes.ts` | `MediaPlayer` band input and output types |
| `bigbluebutton-html5/imports/ui/components/layout/layout-manager/unifiedLayout.jsx` | `calculatesMediaPlayerBand`, and the area it hands the camera dock and the media content |
| `bigbluebutton-html5/jsconfig.json` | `baseUrl` dropped, `/*` made relative, bare `imports/*` and `client/*` entries added |
| `bigbluebutton-html5/tsconfig.json` | `baseUrl` dropped, `/*` made relative, and an entry per bare prefix (`imports/*`, `client/*`) so a specifier without a leading slash still resolves |
| `bigbluebutton-html5/private/config/settings.yml` | `public.mediaFile` block |
| `bigbluebutton-html5/public/locales/en.json` | `app.mediaFile.*` keys |
| `bigbluebutton-html5/public/locales/vi_VN.json` | Same keys, Vietnamese |
| `bigbluebutton-web/bbb-web.nginx` | Media upload, playback and `auth_request` locations |
| `bigbluebutton-web/grails-app/conf/bigbluebutton.properties` | `mediaDir`, `maxMediaFileUpload`, `mediaBaseURL` |
| `bigbluebutton-web/grails-app/controllers/org/bigbluebutton/web/UrlMappings.groovy` | Media upload and check routes |
| `bigbluebutton-web/grails-app/conf/spring/resources.xml` | `mediaDir` on the `meetingService` bean, so the shared meeting service can delete a removed file |

A meeting that ends takes its files and its rows with it. `processMediaFileCleanup` deletes the
directory under `mediaDir`, and `endMeeting` (`akka-bbb-apps/.../running/HandlerHelpers.scala`, the
function every end path calls: API, expiry, logout, breakout) calls
`MediaFileDAO.deleteByMeetingId`, so the `mediaPlayer` rows follow through the composite key's
`ON DELETE CASCADE`. Recorded meetings lose the rows too: record-and-playback builds its media data
from the redis record events, not from these rows.

## Recording pipeline

Upstream files the fork edits for recording delivery and processing.

| Upstream file | Change |
|---|---|
| `record-and-playback/core/lib/recordandplayback/generators/events.rb` | `get_start_and_stop_media_file_events`, which turns the three media player record events into one segment per play, each with its updates |
| `record-and-playback/core/scripts/bigbluebutton.yml` | `raw_media_src`, the directory archiving copies from |
| `record-and-playback/core/scripts/archive/archive.rb` | Archives the meeting's media files into the raw archive and deletes the originals once that succeeds |
| `record-and-playback/presentation/scripts/publish/presentation.rb` | `media_file_duration` and `process_media_file_events`: copies the files into the published package and writes `media_files.json` |
| `record-and-playback/core/test/recordandplayback/generators/test_events.rb` | Five cases over the segment parser: pause then resume, a seek carrying `state` over the label, a meeting that ended while the file played, two files in one meeting, an update before any start |
| `record-and-playback/core/systemd/bbb-rap-resque-worker.service` | Removes `rap:process` from `QUEUE`; the new class-aware process worker owns it |
| `build/packages-template/bbb-record-core/after-install.sh` | Enables and starts `uplearn-bbb-process-gate.timer` after the package installs |

## Build

| Upstream file | Change |
|---|---|
| `bbb-playback.placeholder.sh` | Clones the fork branch instead of the upstream tag, see below |
| `build/packages-template/bbb-playback/build.sh` | Sets the playback base path in `src/config.js` as well as `src/config.json`: v5.4.8 dropped the JSON config, so the jq call alone fails the build |
| `build/packages-template/bigbluebutton/LICENSE` | Added, because the meta package's `control` names `Copyright: LICENSE` and `equivs-build` refuses to run without that file in the staging directory |

## Type check

| Upstream file | Change |
|---|---|
| `bigbluebutton-html5/imports/ui/components/user-list/user-search/service.ts` | `makeUserSearchWhere(searchQuery?: string)`: 4.0.4 added the caller in `useLoadedUserList` and passes an optional value, and `tsc --noEmit` (the pre-commit hook) refuses the narrower parameter, so no commit passes at the 4.0.4 base without this line |

## Second repository: bbb-playback

The playback app is not part of this repository. `bbb-playback.placeholder.sh` clones a fork instead of
the upstream tag, so a build of `bbb-playback` here carries the media file player.

| Item | Value |
|---|---|
| Fork | `github.com/DragonL57/bbb-playback` |
| Branch | `uplearn-media-file`, based on upstream tag `v5.4.8` |
| Local clone | `<root>/bbb-playback` (the checkout root holds this clone beside `uplearn-home`) |

Upstream files the branch edits: `src/config.js` (the `mediaFiles` file entry), `src/utils/constants.js`
(`ID.MEDIA_FILES`), `src/utils/builder.js` (`buildMediaFiles`), `src/utils/data/index.js` (re-export),
`src/utils/data/storage.js` (accessor and `built` flag), `src/utils/data/validators.js`
(`getMostRecentEvent` export), `src/components/utils/hooks/index.js` (`useCurrentMediaFile`),
`src/components/webcams/index.js` (a clock tick on play and pause), `src/components/player/index.js`
(the overlay mount), `src/components/player/index.scss` (a positioning context), and the `en` and
`vi_VN` locale files. Files it adds: `src/components/media-file/index.js`, `index.scss`,
`src/utils/data/mediaFiles.js` and `mediaFiles.test.js`.

A rebase onto a newer tag re-runs `git apply` of the branch patch and then
`CI=true npx react-scripts test --watchAll=false src/utils/data/mediaFiles.test.js`, plus a build.

## Dark theme

Applied 2026-11-05, `UPL-127`, reverted 2026-11-07. The clamp forced `darkTheme` off when the
feature was disabled, and the nginx header put `Cache-Control: no-cache` on the client entry
document. The media feature needs neither, and the 4.0 build keeps everything outside it upstream,
so `bigbluebutton-html5/imports/ui/services/settings/index.js` and
`build/packages-template/bbb-html5/bbb-html5.nginx.static` match the base commit again. What the
clamp fixed, and what comes back without it, is in `operations.md`.

## Deliberately left as upstream

No file under `components/presentation` is edited by this fork. A toolbar width fix was measured,
shipped to the local container and reverted the same day.

The overlap on a portrait slide is upstream behaviour. The box is
`Math.min(svgWidth || presentationBounds.width, presentationBounds.width)`
(`presentation/component.jsx:737`), where `svgWidth` is the contain-fit slide width, and the wrapper is
a three equal column grid (`presentation-toolbar/styles.js`), so a 394 px wide slide gives each column
131 px while the zoom cluster needs about 220 px. Sizing the box by its content instead renders at the
width of the whole media area (about 788 px on the default controls), which is worse. Upstream rescues
this on phones only (`@media ${smallOnly}, ${hasPhoneDimentions}` scrolls the box). Recorded as a known
gap in `media-file-ui.md`.
