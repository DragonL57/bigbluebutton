# Upstream files this fork patches

Every path below is patched by this fork (or, for the one marked fork-added, added by it). This is
the conflict surface of a rebase or of an upstream upgrade, so read it before either. Fork-added
code is described in `media-file-api.md` and `media-file-ui.md`; the fork-added
`build/packages-template/bigbluebutton/LICENSE` is listed because it ships beside upstream files.

## Base

| Item | Value |
|---|---|
| Fork | `github.com/DragonL57/bigbluebutton` |
| Integration branch | `local-dev`, rebases from `upstream/v4.1.x-develop` and tracks `origin/local-dev` |
| 4.0 line | `local-dev-40`, rebases from `upstream/v4.0.x-release` and tracks `origin/local-dev-40`; rebased 2026-12-24 onto `90c39fdf3be` (tag `v4.0.8`, 2026-12-14) from `0680f1a4de2`, 887 upstream commits. Earlier base `bf6fc47b1f` (tag `v4.0.4`) at `2c3c57d138` |
| Local clone | `/home/thelong/coding/bigbluebutton` |
| Patch inventory | 51 rows after the 4.0.8 rebase, fullscreen band and audio work: 50 upstream-existing modified paths plus the fork-added `LICENSE` row. Verify with `/home/thelong/coding/bbb40/verify-patch-inventory.py` |

After a rebase, `git diff v4.0.8 --name-only` intersected with `git ls-tree -r --name-only v4.0.8`
must equal the 50 upstream-existing rows below. A path that disappears was dropped or made
unnecessary by upstream.

## Audio player

| Upstream file | Change |
|---|---|
| `akka-bbb-apps/src/main/scala/org/bigbluebutton/core/pubsub/senders/ReceivedJsonMsgHandlerActor.scala` | Six JSON routes for the media file messages |
| `akka-bbb-apps/src/main/scala/org/bigbluebutton/core/running/MeetingActor.scala` | Mounts `MediaFileApp2x`, six message cases |
| `akka-bbb-apps/src/main/scala/org/bigbluebutton/core/running/HandlerHelpers.scala` | `endMeeting` calls `MediaFileDAO.deleteByMeetingId`, so the media rows follow every end path (API, expiry, logout, breakout) |
| `akka-bbb-apps/src/main/scala/org/bigbluebutton/endpoint/redis/RedisRecorderActor.scala` | Media player start, update and stop record events |
| `bbb-common-web/src/main/java/org/bigbluebutton/api/MeetingService.java` | `mediaUploadAuthzTokens` map, get and consume, expiry, `processMediaUploadToken`, the `instanceof` dispatch branch, `mediaDir`, `setMediaDir`, `processMediaFileRemove`, and `processMediaFileCleanup`, which deletes the meeting's `mediaDir` directory when a meeting ends without recording; upstream 4.0.8 presentation upload-token timeout methods are kept |
| `bbb-common-web/src/main/java/org/bigbluebutton/api/Util.java` | `createMediaDir` and `getMediaFileDir` |
| `bbb-common-web/src/main/java/org/bigbluebutton/api2/IBbbWebApiGWApp.java` | `sendMediaFileUploaded` |
| `bbb-common-web/src/main/scala/org/bigbluebutton/api2/BbbWebApiGWApp.scala` | `sendMediaFileUploaded` |
| `bbb-common-web/src/main/scala/org/bigbluebutton/api2/MsgBuilder.scala` | `buildMediaFileUploadedSysMsg` |
| `bbb-common-web/src/main/scala/org/bigbluebutton/api2/bus/ReceivedJsonMsgHdlrActor.scala` | Routes `MediaFileUploadTokenSysPubMsg` |
| `bbb-common-web/src/main/scala/org/bigbluebutton/api2/meeting/OldMeetingMsgHdlrActor.scala` | Same route for an already running meeting |
| `bbb-graphql-server/bbb_schema.sql` | `mediaFile` and `mediaPlayer` tables with the `playerCompact` column, `mediaGroup` and `user_mediaGroup`, and the views `v_mediaFile`, `v_mediaFile_uploadToken`, `v_mediaPlayer`, `v_mediaGroup` |
| `bbb-graphql-server/metadata/actions.graphql` | Five media file actions, `mediaFileUpdate` also carrying the presenter's `compact`, plus `mediaGroupCreate`, `mediaGroupDestroy` and `mediaGroupSetUserState` |
| `bbb-graphql-server/metadata/actions.yaml` | The same eight actions |
| `bbb-graphql-server/metadata/databases/BigBlueButton/tables/tables.yaml` | Registers the five media view metadata files; 88 tracked rows on 4.0.8 |
| `bigbluebutton-html5/imports/ui/Types/meetingClientSettings.ts` | `MediaFile` and `MediaFileMirroredFromBbbcore` interfaces on `Public` |
| `bigbluebutton-html5/imports/ui/core/initial-values/meetingClientSettings.ts` | `mediaFile` client defaults with the audio-only upload whitelist |
| `bigbluebutton-html5/imports/ui/components/actions-bar/media-area/component.tsx` | Media area button behind the presenter and enabled checks |
| `bigbluebutton-html5/imports/ui/components/actions-bar/media-area/container.tsx` | Reads `isMediaFileEnabled` |
| `bigbluebutton-html5/imports/ui/components/actions-bar/media-area/media-sharing/component.tsx` | Audio player entry in the sharing modal with the `listen-filled` icon, audio upload view header, upstream 4.0.8 dialog ARIA/classes and Escape guard, Tab focus trap, and the `isMobile` flag passed to the file list |
| `bigbluebutton-html5/public/stylesheets/bbb-icons.css` | `.icon-bbb-listen-filled`: an SVG mask of the upstream bigbluebutton-font `icon-bbb-listen-filled.svg` (headphones), so the audio file button renders it without a font codepoint; carries `height: 1em` because the mask class has no `:before` line box |
| `bigbluebutton-html5/imports/ui/components/actions-bar/media-area/types.ts` | `MediaFileView` member for the audio player sub-view |
| `bigbluebutton-html5/imports/ui/components/app/component.tsx` | Mounts `MediaFilePlayerContainer` beside the external video player |
| `bigbluebutton-html5/imports/ui/components/layout/context.jsx` | Reducer cases for the media player band input and output |
| `bigbluebutton-html5/imports/ui/components/layout/enums.js` | `SET_MEDIA_PLAYER_INPUT`, `SET_MEDIA_PLAYER_OUTPUT` |
| `bigbluebutton-html5/imports/ui/components/layout/initState.ts` | Band input and output defaults |
| `bigbluebutton-html5/imports/ui/components/layout/layoutTypes.ts` | `MediaPlayer` band input and output types |
| `bigbluebutton-html5/imports/ui/components/layout/layout-manager/unifiedLayout.jsx` | `calculatesMediaPlayerBand`, and the area it hands the camera dock and the media content; audio-only band with no generic-content pile claim |
| `bigbluebutton-html5/imports/ui/components/presentation/component.jsx` | Content fullscreen targets `document.documentElement` and listens on `document`, so the audio player band stays inside the fullscreen viewport; no other presentation behaviour changes |
| `bigbluebutton-html5/jsconfig.json` | `baseUrl` dropped, `/*` made relative, bare `imports/*` and `client/*` entries added |
| `bigbluebutton-html5/tsconfig.json` | `baseUrl` dropped, `/*` made relative, and an entry per bare prefix (`imports/*`, `client/*`) so a specifier without a leading slash still resolves |
| `bigbluebutton-html5/private/config/settings.yml` | `public.mediaFile` block with the audio-only upload whitelist (mp3, m4a, aac, ogg, wav) |
| `bigbluebutton-html5/public/locales/en.json` | `app.mediaFile.*` keys with Audio player copy |
| `bigbluebutton-html5/public/locales/vi_VN.json` | Same keys, Vietnamese |
| `bigbluebutton-web/bbb-web.nginx` | Audio upload, playback and `auth_request` locations |
| `bigbluebutton-web/grails-app/conf/bigbluebutton.properties` | `mediaDir`, `maxMediaFileUpload`, `mediaBaseURL`; never reintroduce retired `pageTokenSecret` |
| `bigbluebutton-web/grails-app/controllers/org/bigbluebutton/web/UrlMappings.groovy` | Media upload and check routes |
| `bigbluebutton-web/grails-app/conf/spring/resources.xml` | `mediaDir` on the `meetingService` bean, so the shared meeting service can delete a removed file |

A meeting that ends takes its files and its rows with it. `processMediaFileCleanup` deletes the
directory under `mediaDir`, and `endMeeting` (`akka-bbb-apps/.../running/HandlerHelpers.scala`, the
function every end path calls: API, expiry, logout, breakout) calls
`MediaFileDAO.deleteByMeetingId`, so the `mediaPlayer` rows follow through the composite key's
`ON DELETE CASCADE`. Recorded meetings lose the rows too: record-and-playback builds its media data
from the redis record events, not from these rows.

The three video-only patches from the 4.0.4 fork (`app/container.tsx`,
`media-sharing/presentation/component.jsx`, `presentation/container.jsx`) are removed by TASK-25;
those three paths match upstream `v4.0.8` again, while `presentation/component.jsx` differs only for
the documentElement fullscreen band listed above. The old video suppression rows are gone from this list.

## Recording pipeline

Upstream files the fork edits for recording delivery, audio mix and processing.

| Upstream file | Change |
|---|---|
| `record-and-playback/core/lib/recordandplayback/generators/events.rb` | `get_start_and_stop_media_file_events`, which turns the three media player record events into one segment per play, each with its updates; overlapping Start-without-Stop segments close at the next start and an open segment runs to meeting end |
| `record-and-playback/core/lib/recordandplayback/generators/audio.rb` | `create_media_file_audio_edl` maps media player start/update/stop windows to audio EDL cuts with `time` source offsets, and `create_video_audio_edl` merges voice, optional deskshare and uploaded media-file audio before recording-mark trimming |
| `record-and-playback/video/scripts/process/video.rb` | Calls `AudioEvents.create_video_audio_edl` for the audio track; video EDL construction, rendering, `EDL.encode` and muxing are unchanged, so no visual overlay is drawn |
| `record-and-playback/core/scripts/bigbluebutton.yml` | `raw_media_src`, the directory archiving copies from |
| `record-and-playback/core/scripts/archive/archive.rb` | Archives the meeting's media files into the raw archive and deletes the originals once that succeeds |
| `record-and-playback/presentation/scripts/publish/presentation.rb` | `media_file_duration` and `process_media_file_events`: copies the files into the published package and writes `media_files.json` |
| `record-and-playback/core/test/recordandplayback/generators/test_events.rb` | Five cases over the segment parser (pause then resume, a seek carrying `state` over the label, a meeting that ended while the file played, two files in one meeting, an update before any start), an overlap-guard case, and upstream 4.0.8 `disabled_recording_formats` cases |
| `record-and-playback/core/systemd/bbb-rap-resque-worker.service` | Removes `rap:process` from `QUEUE`; upstream's split leaves `rap:archive` to `bbb-rap-archive-worker.service`, and the fork's class-aware process worker owns `rap:process` |
| `build/packages-template/bbb-record-core/after-install.sh` | Keeps upstream 4.0.8 archive/caption/starter start-and-enable block and enables/starts `uplearn-bbb-process-gate.timer` after the package installs |

## Build

| Upstream file | Change |
|---|---|
| `bbb-playback.placeholder.sh` | Clones the fork branch instead of the upstream tag, see below; branch rebased onto upstream `v5.5.0` (`1b62fdb068a7`) |
| `build/packages-template/bbb-playback/build.sh` | Sets the playback base path in `src/config.js` as well as `src/config.json`: v5.4.8 dropped the JSON config, so the jq call alone fails the build |
| `build/packages-template/bigbluebutton/LICENSE` | Fork-added (not upstream): added because the meta package's `control` names `Copyright: LICENSE` and `equivs-build` refuses to run without that file in the staging directory; absent from `v4.0.8` |

## Type check

| Upstream file | Change |
|---|---|
| `bigbluebutton-html5/imports/ui/components/user-list/user-search/service.ts` | `makeUserSearchWhere(searchQuery?: string)`: 4.0.8 still types the parameter as `string`; the fork's user-list render can call it before a search query is set, and `tsc --noEmit` (the pre-commit hook) refuses that call against the narrower signature, so no commit passes at the 4.0.8 base without this line |

## Second repository: bbb-playback

The playback app is not part of this repository. `bbb-playback.placeholder.sh` clones a fork instead
of the upstream tag, so a build of `bbb-playback` here carries the media file player.

| Item | Value |
|---|---|
| Fork | `github.com/DragonL57/bbb-playback` |
| Branch | `uplearn-media-file`, based on upstream tag `v5.5.0` (`1b62fdb068a7`, peeled commit `a55b2d2`), head `f3d7e725b62f` (three commits on top) |
| Local clone | `/home/thelong/coding/bbb-playback` |
| Tests | full Jest suite `CI=true npx react-scripts test --watchAll=false` in `node:24-bookworm` (10 suites, 52 tests) |

Upstream files the branch edits, all overlapping upstream v5.5.0 in the same hunks or auto-merged:
`src/config.js` (the `mediaFiles` file entry), `src/utils/constants.js` (`ID.MEDIA_FILES`),
`src/utils/builder.js` (`buildMediaFiles`), `src/utils/data/index.js` (re-export),
`src/utils/data/storage.js` (accessor and `built` flag), `src/utils/data/validators.js`
(`getMostRecentEvent` export), `src/components/utils/hooks/index.js` (`useCurrentMediaFile`),
`src/components/webcams/index.js` (a clock tick on play and pause), `src/components/player/index.js`
(the overlay mount), `src/components/player/index.scss` (a positioning context), and the `en` and
`vi_VN` locale files. Files it adds: `src/components/media-file/index.js`, `index.scss`,
`src/utils/data/mediaFiles.js` and `mediaFiles.test.js`.

A rebase onto a newer tag re-runs `git apply` of the branch patch and then the full Jest suite
(`CI=true npx react-scripts test --watchAll=false`), plus a build. The local build stages the local
clone at P's head (`f3d7e725b62f`); the branch is pushed to the fork remote `uplearn-media-file` (2026-12-24).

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
