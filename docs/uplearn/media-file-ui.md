# Audio player UI and layout

Complete UI specification for phase 2: the presenter uploads an audio file in the room, the
room plays it in sync, and the presentation stays visible while it plays. The room plays audio
only; the wire and schema names stay `mediaFile` and `mediaPlayer`, while every user-facing
surface is named Audio player. TASK-24 adds the recording audio mix outside this screen.

## Design system

The in-room client uses BigBlueButton's own system, not UpLearn's Material 3 tokens:

| Element | Source |
|---|---|
| Colour roles | `bigbluebutton-html5/imports/ui/stylesheets/styled-components/palette.js` (`colorPrimary`, `colorWhite`, `btnDefaultColor`, `colorDanger`, `colorGrayUserListToolbar`) |
| Buttons | `@bigbluebutton/bbb-ui-components-react` (`BBButton`, variants `primary`, sizes `sm`, `md`) |
| Icon font | `bigbluebutton-html5/public/stylesheets/bbb-icons.css`, rendered through `imports/ui/components/common/icon/component.jsx` as `icon-bbb-<name>` |
| Material icons | `@mui/icons-material`, already used in `actions-bar/media-area/media-sharing/component.tsx` and the player transport |
| Shared helpers | `imports/utils/getSizeWithUnit`, pinned `react-dropzone` v7, `ModalStyled.FooterContainer`, sibling media-sharing tokens |

There is no `play` glyph in the icon font, so player transport icons come from
`@mui/icons-material` (`PlayArrow`, `Pause`, `VolumeUp`, `VolumeOff`, `OpenInFull`,
`CloseFullscreen`, `MoreVert`, `Delete`). The entry and sub-view header use the `listen-filled`
headphones mask added in `public/stylesheets/bbb-icons.css`.

## Entry point

The media area button opens a modal whose main view is a grid of `MediaButton` items
(`actions-bar/media-area/media-sharing/component.tsx`, `Styled.MediaGrid`). The grid holds
screen share, manage presentations, video link, Audio player, camera as content, then plugin
items.

The Audio player item:

| Property | Value |
|---|---|
| `dataTest` | `uploadMediaFile` |
| `text` | `app.mediaFile.modal.uploadFile` (`Audio player`) |
| `icon` | `<Icon iconName="listen-filled" />` |
| `color` | `default` |
| `tooltip` | `app.mediaFile.modal.uploadFileTooltip` (`Share an audio file with the room`) |
| visibility | presenter only, and only when `public.mediaFile.enabled` is true |
| click | sets the modal sub-view to `mediaFile` (internal state value kept) |

Participants see no entry, matching how the presentation and video link items are gated on
`amIPresenter`. A participant who is not the presenter sees the existing take-presenter panel
with no change.

The sub-view reuses `Styled.SubViewWrapper` with the back button, title and icon in
`Styled.SubHeader`, content in `Styled.SubViewContent`, and actions in
`ModalStyled.FooterContainer`. The title is `app.mediaFile.modal.uploadFile` with the
`listen-filled` icon. The modal keeps the upstream 4.0.8 dialog contract: `role="dialog"`,
`aria-labelledby`/`aria-label`, the `bbb-media-sharing`/`__header`/`__content`/`__subview*`
classes, and the open-guarded Escape listener; the Audio player item and sub-view are the only
fork additions. Focus has one owner per close path: the media area `handleCloseMenu` owns modal,
menu, Escape and overlay close and restores `mediaAreaButtonRef`, while the modal's
`handleBackClick` owns Audio player sub-view Back and restores the `uploadMediaFile` grid button.
The modal traps Tab and Shift+Tab inside the open dialog among sequentially focusable elements (the hidden dropzone file input with `tabIndex={-1}` is excluded), and the upload view focuses its
dropzone/picker on entry.

## Upload sub-view

Layout, top to bottom:

```
+----------------------------------------------------------+
| <  Audio player                              [ headphones ] |
+----------------------------------------------------------+
|  (o)  Choose an audio file                                |
|       or drop an audio file here                          |
|  Supported: mp3, m4a, aac, ogg, wav. Up to 50.00 MB.      |
|  ------------------------------------------------------   |
|  Uploading                                          42%   |
|  [##########---------------------------------------]      |
|  [ error banner when a file or request fails ]            |
+----------------------------------------------------------+
|  Audio files in this meeting                        (1)   |
|  (loading audio files...)                                 |
|  (o) lesson-02.mp3        4.20 MB   [ Play ] [ Remove ]   |
+----------------------------------------------------------+
|                    [ Upload and play ] / [ Cancel upload ] |
+----------------------------------------------------------+
```

`upload-area.tsx` renders the picker using pinned `react-dropzone` v7. Its root is the
focusable dropzone: `role="button"`, `tabIndex={0}`, an `aria-label` from
`app.mediaFile.upload.chooseFile`, `multiple={false}`, `accept` from the whitelist, and
`onKeyDown` handling Enter and Space by calling the Dropzone instance's `open()` method. The
native input has `tabIndex={-1}`; there are no hand-rolled drag handlers and no hidden-input
fallback. Focus-in on mount moves focus to the dropzone root; Back restores the
`uploadMediaFile` grid trigger through the modal `handleBackClick`, and the media area restores
`mediaAreaButtonRef` on close. The dropzone shows a `focus-visible` and `focus-within` ring and a
solid border while dragging.

With no file chosen, the dropzone shows the choose prompt, the drop hint on fine
pointers, and one `app.mediaFile.upload.limits` line built from the accepted extensions and the
shared `getSizeWithUnit(uploadSizeMax)` formatter. With a chosen file, the selected filename and
size replace the prompt and drop hint while the limits line stays. A dropped or rejected file
takes the same path as a picked file: the extension and size validation runs on the file itself,
the filename stays visible, `role="alert"` shows the reason, and Upload stays disabled. The
upload starts only from the button, never from a drop.

The file list (`file-list.tsx`) is the presenter's view of `v_mediaFile` for the meeting: a live
subscription on the view that exposes a file only after `uploadCompleted` flips true. The list is
scoped to the meeting, so every presenter sees every file shared in the room. Each row shows the
`listen-filled` icon, a filename clipped at two lines with ellipsis and `min-width: 0`, the size
from `getSizeWithUnit`, a `BBButton` Play (`size="sm"`, `min-height: 44px`) and an MUI
`IconButton` Remove (`size="small"`, 44px square, `Delete` icon). Both buttons carry `aria-label` values that include the
filename (`Play <filename>`, `Remove <filename>`). Removing deletes the row and stored file; a
file that was playing stops for the room. Playing starts a session that reaches the room.

Loading, empty, list-read error and retry are explicit in the list: the subscription `loading`
flag shows a named `role="status"` loading line, zero files shows the empty message telling the
presenter to choose a file, and a subscription error shows `role="alert"` with a Try again
button wired to `restart`. Play and Remove mutation failures show an alert for the list action
without disabling the upload form.

The modal width is `min(26.25rem, 92%)`: 420px at 1440px and 358.8px at 390px, the value the
4.0.8 media-sharing modal uses on `isMobile`, with 26.25rem on desktop. Desktop keeps each row on
one line: file info takes the free width and actions stay at the end. The media-file view receives
the `isMobile` flag from `media-sharing/component.tsx` and stacks row actions on their own line
below the file info, so 390px screens and 200% zoom do not overflow or clip. Row controls meet the
44px tap-target floor: Play is at least 44px high and Remove is 44px by 44px with 10px padding,
8px apart.

The upload view is a flex column (`UploadModal`: `flex: 1 1 auto; min-height: 0`) holding a flex
scroll region (`UploadScrollArea`: `flex: 1 1 auto; min-height: 0; overflow-y: auto`) and
`ModalStyled.FooterContainer` outside the scroll, the same structure as the 4.0.8 presentation
`UploadModal`/`UploadScrollArea`. `SubViewContent` keeps `flex: 1 1 auto; min-height: 0`, so a
long file list or a short viewport scrolls above the footer and leaves the Upload/Cancel button
visible.

### States

| State | Visible | Action |
|---|---|---|
| No file chosen | choose prompt, optional drop hint, limits, list | Upload disabled |
| File chosen, valid | filename, size, limits, list | Upload and play enabled |
| File chosen, invalid | filename, size, limits, `role="alert"` reason | Upload disabled |
| Uploading | progress bar and percentage, one persistent footer button labelled Cancel upload | Row Play/Remove disabled; the footer button stays mounted and keeps focus when its label flips; Cancel, back, close and unmount abort every live upload, including the token late watch |
| Uploaded | selected file clears, session starts, list updates, sub-view closes | |
| Upload failed | upload-failed or connection-lost alert, chosen file kept | Upload and play enabled for retry |
| Token timeout | connection-lost alert at 5 seconds, chosen file kept | Upload and play enabled for retry; a late token removes its orphan mediaFile row and never starts an upload; the late watch stays abortable on back, close and unmount even after a retry |
| List loading | named loading line | |
| List empty | empty message naming the next action | Upload form stays usable |
| List read failed | list alert and Try again | Retry reloads the subscription |
| Play/Remove failed | list action alert | Chosen file and Upload form stay usable |

Cancel is deliberate: it aborts the request and returns to the form with no alert and no error
log. Wrong type, too large (including an HTTP 413 on upload), token refusal, upload failure and
connection loss map to distinct locale keys. The upload service rejects typed
`MediaFileUploadError` cause tags (`abort`, `token-timeout`, `token-refused`, `http-status`,
`network`) so the view never guesses from message text; an `http-status` 413 maps to the
too-large copy, `token-timeout` maps to connection-lost, and other non-200 statuses map to
upload-failed.

Upload mechanics follow the 4.0.8 presentation uploader: request the token with the
`mediaRequestUploadToken` mutation, poll `v_mediaFile_uploadToken` with
`fetchPolicy: 'network-only'`, then POST the file with `XMLHttpRequest` because `fetch` cannot
report progress. `upload-token.ts` owns the timeout, late-response and abort states and
`upload-token.test.mjs` drives them with fake timers (17 cases, including synchronous throw/abort and deferred in-flight responses): at `TOKEN_TIMEOUT` (5 seconds) the request
rejects with the typed `token-timeout` error and stops accepting tokens. A late token response
never resolves the upload or starts the POST; it only removes the orphan mediaFile row/token
through the `removeFailedUpload`-equivalent `mediaFileRemove` mutation, polling every 5 seconds
for up to 120 seconds, with transient query errors during that watch keeping it alive. A row
with no upload token rejects as `token-refused`, a mutation refusal rejects as `token-refused`,
and a pre-timeout poll error rejects as `network`. The upload service accepts an
`AbortSignal`: cancel calls `xhr.abort()`, clears the token timeout, poll and late-cleanup timers,
settles once with the abort tag, and never runs late cleanup after an abort; unmount does the
same. A token mutation that throws or aborts synchronously clears both timers before it can
poll. An aborted upload can leave one server-created `mediaFile` row (`uploadCompleted=false`,
hidden from `v_mediaFile`, deleted at meeting end) and a `mediaUploadAuthzTokens` map entry that
stays until a POST consumes it or bbb-web restarts (no expiry path exists today); that residual row
and entry are the accepted cost of stopping all network work on Cancel. `service.ts` is the one place for
transport and error tagging; `component.tsx` orchestrates state and passes props to
`upload-area.tsx` and `file-list.tsx`.

## Playback surface

The presenter's own element follows the room's play and pause state like every other client, so
starting a file from the sharing list plays it in the presenter's browser too. Only the position
stays presenter-led: the sync to the stored position runs once per file, and a switch to the next
file syncs again.

The player renders one audio band out of the media area. It has a hidden `HTMLAudioElement`
(`display: none`) and one visual band; there is no video element, no content frame, no
`MEDIA_FILE_GENERIC_CONTENT_ID`, and no pile claim. `AppContainer` mounts the player only
outside media-only and cameras-only layouts, and the presentation is never suppressed by the
player. The layout engine reserves the band so slides, the camera dock and everything else
relayout around it.

### Densities: bar and pill

`bar` is the default. It is a 56px row across the media area holding play/pause,
elapsed and total time, the seek slider, volume, the collapse control and the overflow menu. The
filename is not drawn in the band; it stays the audio element's accessible label.

`pill` is the compact form: the same row shrinks into one corner of the media area, takes the
width of its controls (320px cap, 160px floor) and keeps play/pause, elapsed time,
mute toggle, expand control and menu. The seek slider and inline volume slider stay in the bar.

Both densities are available to every uploaded file because every file is audio. Density is room
state: the presenter picks bar or pill, writes it with a playback report, and every client
renders that choice. The anchor corner stays with each viewer, as does volume. The overflow
menu's Move player section belongs to the viewer: a bar offers Top and Bottom, and a pill offers
all four corners. The corner also decides the left or right end of the band.

On a phone held in landscape (`isPhoneLandscape`), the compact pill is the only density drawn,
whatever density the room carries: the expand/collapse control is omitted there, while every
play, pause and seek report still sends the room's own density so the phone never rewrites the
setting for other clients. The pill's height is 44px, and content fullscreen reserves only that
44px with no camera gap; in normal phone landscape the reserved band is 44px plus the 10px gap.
The 44px row keeps play/pause, elapsed time, mute and the overflow menu, which fits the learner's
screen without a full-width strip or a 56px band.

### Controls

Only the presenter writes playback state, and it travels to everyone through the `mediaPlayer`
row: play, pause and seek. Stop sharing sits in the overflow menu. Participants get the same
progress bar as a read-only display and a play button that is disabled, with one exception: when
the browser refused to start audio without a gesture, that button becomes the gesture the
browser is waiting for, and pressing it starts local playback without touching room state. In
the compact form a participant's volume button mutes locally because a slider does not fit.

Volume and mute belong to each client and never travel. The volume button opens a slider inline
in the same row, so no panel floats over slides. Raising the slider off zero unmutes and pulling
it to zero mutes, so the icon never contradicts the slider. An untouched client starts at full
volume and unmuted; only a persisted level or mute keeps it lower.

### Measured geometry

Material 3 supplies the numbers it publishes, and this player decides the rest.

**From M3:** the icon button is a 40dp container at full corner with a 24dp icon
(`references/component-tokens.md`, SmallIconButton), and the slider is a 16dp track at full
corner with a 4dp by 44dp handle (same file, Slider).

**Decided here:** M3 publishes no strip geometry, so the 56px band, the 44px compact band, the
320px cap on the compact width, the 22px icons, and inside a band the 6px slider track with a
16px handle rather than the 16dp track of a full-size slider.

**Borrowed from the rest of the room:** the corner is the client's `lgBorderRadius` (1rem, 16px),
which the presentation, the screenshare and the shared notes already use, and the band keeps the
10px gap the media area already leaves between its other pieces (`DEFAULT_VALUES.camerasMargin`).
Both densities use that corner; the compact form is a smaller rectangle, not a different shape.

### Rectangle rules

```
media area
+------------------------------------------+
| content rectangle                        |  media area height - gap - band height
| slides, camera dock, or other content    |
+------------------------------------------+
|                                          |  gap: 10 px
+------------------------------------------+
| control band                             |  band height: 56, or 44 when compact
+------------------------------------------+
```

`bar`: the band spans the rectangle the player was given at the chosen edge, top or bottom.
`pill`: the band takes the width of its controls, up to 320px of that row, aligned to the chosen
corner. The content row keeps the slides and camera dock; the engine shortens or shifts it by
the band plus the gap. Both surfaces carry the same corner and the same gap, so the band reads as
one more card in the room rather than an edge glued to the slide.

## Layout engine contract

The player uses one mechanism in `unifiedLayout.jsx`:

| Piece | What it does |
|---|---|
| `ACTIONS.SET_MEDIA_PLAYER_INPUT` (input) | reports `{ hasMediaPlayer, height, position }`: whether the player is active, the row height for the size in use, and the edge the viewer picked |
| `ACTIONS.SET_MEDIA_PLAYER_OUTPUT` (output) | publishes the band, `{ display, width, height, top, left, right, zIndex }`, the rectangle the audio row fills |
| `MediaPlayer` in `layoutTypes.ts` | the shape of both, beside `ExternalVideo` |

`calculatesMediaPlayerBand` takes the band out of the media area before the camera dock and the
media content are measured. A bottom band shortens the media area, so the dock, the slides, a
screenshare, an external video and pinned notes all end above it; a top band moves the media area
down by the same amount, so they start below it. One `DEFAULT_VALUES.camerasMargin` is spent on
the gap between the band and what it shares the area with, the same gap the camera dock uses.
The dock and content are measured in the area that is left, so neither ends up under the player.

There is no generic-content pile claim for the player. The presentation stays on screen beside
the band, and the app container no longer removes it from the media area. The player yields to no
other content because its band is its own; shares and video links take the area above it.
`AppContainer` supports all layouts where the band exists; the alternative layouts where the
player is not mounted are out of scope.

In content fullscreen (`Presentation`, `Screenshare`, `ExternalVideo`, `GenericContent`), the
player band is measured against the full window and published above the fullscreen surface
(band zIndex 99, player 100), and the fullscreen content takes `windowHeight - bandHeight` with no
camera gap. Navbar, actions bar, sidebar navigation/content and camera dock are hidden while
content fullscreen is active, so the reserved band exposes only the player and no room chrome
shows through below the content. The controls stay reachable in fullscreen; on phone landscape
this is the 44px compact pill, so the slide keeps the height above it and the learner keeps a small
corner player. That change applies to every viewport; when no audio player is active the fullscreen
surface is the whole window as before.

Presentation fullscreen targets `document.documentElement`, not the presentation container, so the
player band stays inside the fullscreen viewport instead of being hidden behind a native top-layer
presentation element. Fullscreen of another element (screenshare, external video, a webcam tile)
still uses its own container and covers the page-level player; the presenter exits that fullscreen
to reach the controls.

Known gap: in a right-to-left locale the engine publishes the player rectangle with `right`
instead of `left`, and the player reads `left` only, so it would be drawn at the window's left
edge. No RTL locale is enabled on this instance; the fix is to derive `left` from `right` and the
window width when the engine leaves `left` unset.

Slide toolbar width is upstream and still unfixed here. The toolbar box is
`Math.min(svgWidth || presentationBounds.width, presentationBounds.width)`
(`presentation/component.jsx:737`), where `svgWidth` is the contain-fit slide width, and the
wrapper is a three equal column grid. A portrait slide is sized by the media area height, so a
394px wide slide gives each column 131px while the zoom cluster needs about 220px: the controls
overlap and the last ones sit past the slide edge. Left as upstream, with the numbers in
`upstream-patches.md`. The player touches that path only by shortening the media rectangle.

## Player states

| State | Surface | Notes |
|---|---|---|
| Playing | pause button, seek bar advancing | the state comes from the room row |
| Paused | play button, seek bar frozen | the presenter's pause reaches everyone |
| Blocked by the browser | play overlay across the player | the browser refused to start audio alone; a participant pressing it starts local playback only |
| Unavailable | `app.mediaFile.error.unavailable` replaces the controls | the element failed to load, which covers a deleted file, a refused token and an unsupported codec |
| Stopped | player unmounts and reports `hasMediaPlayer: false` | Stop sharing clears the room player |

A failed element shows the unavailable notice and no retry control; retry is deferred.

## Accessibility

- The player is a `region` with `aria-label` from `app.mediaFile.player.regionLabel`, and its
  buttons carry labels and matching titles. The audio element carries the filename as its label.
- Play/pause, collapse/expand, volume and menu buttons are native buttons; seek and volume use
  native range inputs. Every interactive element has a visible `:focus-visible` ring, including
  the sliders and the start overlay.
- The dropzone root is focusable with `role="button"`, `tabIndex={0}`, an accessible name and
  Enter/Space activation opening the native picker; it has `focus-within` and `focus-visible`
  rings. Focus enters the picker when the sub-view opens, modal `handleBackClick` restores the
  `uploadMediaFile` grid button on Back, and media-area `handleCloseMenu` restores
  `mediaAreaButtonRef` on modal, menu, Escape or overlay close.
- Tab and Shift+Tab cycle inside the open dialog through the modal focus trap; the open-guarded
  Escape listener closes the dialog only while it is open.
- Focus order runs through the upload view top to bottom, and the player controls left to right.
- State changes are announced through `role="status"` loading/progress and `role="alert"` errors,
  and the player's visually hidden `role="status"` live region updates with
  `app.mediaFile.announce.playing` (`Playing {filename}.`) whenever audio actually starts playing
  (including the learner's start overlay); pausing or failing clears it. Colour is never the only
  signal.
- Player controls use the 32px target sizes already in the client; upload row controls meet the
  44px floor (a 44px-high Play button, a 44px square Remove button, 8px apart), measured at 390px
  and 1440px.

## i18n keys

Both `bigbluebutton-html5/public/locales/en.json` and `vi_VN.json` carry the same 42
`app.mediaFile.*` keys. Internal ids keep `mediaFile`/`mediaPlayer`; copy says Audio player.

| Key | English |
|---|---|
| `app.mediaFile.modal.uploadFile` | Audio player |
| `app.mediaFile.modal.uploadFileTooltip` | Share an audio file with the room |
| `app.mediaFile.upload.chooseFile` | Choose an audio file |
| `app.mediaFile.upload.dropHint` | or drop an audio file here |
| `app.mediaFile.upload.limits` | Supported: {types}. Up to {size}. |
| `app.mediaFile.upload.button` | Upload and play |
| `app.mediaFile.upload.uploading` | Uploading (the view renders the percentage beside it, e.g. `Uploading 42%`) |
| `app.mediaFile.upload.cancel` | Cancel upload |
| `app.mediaFile.list.title` | Audio files in this meeting |
| `app.mediaFile.list.loading` | Loading audio files... |
| `app.mediaFile.list.empty` | No audio files shared yet. Choose an audio file above to share one. |
| `app.mediaFile.list.retry` | Try again |
| `app.mediaFile.list.play` | Play |
| `app.mediaFile.list.remove` | Remove |
| `app.mediaFile.player.regionLabel` | Audio player |
| `app.mediaFile.player.play` | Play |
| `app.mediaFile.player.pause` | Pause |
| `app.mediaFile.player.stop` | Stop sharing audio |
| `app.mediaFile.player.seek` | Seek |
| `app.mediaFile.player.volume` | Volume |
| `app.mediaFile.player.mute` | Mute |
| `app.mediaFile.player.unmute` | Unmute |
| `app.mediaFile.player.collapse` | Compact player |
| `app.mediaFile.player.expand` | Expand player |
| `app.mediaFile.player.move` | Move player |
| `app.mediaFile.player.moreOptions` | More options |
| `app.mediaFile.player.presenterOnly` | The presenter controls playback |
| `app.mediaFile.player.anchorTop` | Top |
| `app.mediaFile.player.anchorBottom` | Bottom |
| `app.mediaFile.player.anchorTopLeft` | Top left |
| `app.mediaFile.player.anchorTopRight` | Top right |
| `app.mediaFile.player.anchorBottomLeft` | Bottom left |
| `app.mediaFile.player.anchorBottomRight` | Bottom right |
| `app.mediaFile.error.unsupported` | This audio format cannot play in the browser |
| `app.mediaFile.error.unavailable` | This audio file is no longer available |
| `app.mediaFile.error.forbidden` | You no longer have access to this audio file |
| `app.mediaFile.error.tooLarge` | The file is larger than the {size} limit |
| `app.mediaFile.error.wrongType` | This file type is not supported |
| `app.mediaFile.error.uploadFailed` | Upload failed. Try again. |
| `app.mediaFile.error.listFailed` | Could not update the audio file list. Try again. |
| `app.mediaFile.error.connectionLost` | Connection lost. Check your network and try again. |
| `app.mediaFile.announce.playing` | Playing {filename}. (screen-reader live announcement when playback starts) |

`app.mediaFile.modal.title`, `app.mediaFile.player.audioLabel` and
`app.mediaFile.player.videoLabel` are deleted. `app.mediaFile.notRecorded` is deleted because no
component reads it and the recording audio mix lands with TASK-24; there is no recording-note
edge case in this surface.

## Edge cases

- A second presenter starts a session while one runs: the new session stops the old one, with a
  confirm prompt in the media area before it starts.
- A participant joins mid-playback: position comes from `playerCurrentTime` plus the time since
  `updatedAt`, so no extra state is transferred.
- The presenter uploads while a session is running: the upload finishes without interrupting
  playback, and the new file is offered in the list.
- Recording disabled or enabled: this screen plays audio without showing a recording note; the
  uploaded audio is mixed into the video recording by TASK-24 when that change lands.
- Density follows the presenter and the anchor follows the viewer: the room watches one
  arrangement, while each participant keeps their own corner and volume. Every uploaded file is
  audio, so the compact form applies to all files.
- Empty and error lists: zero files shows the empty message naming the next action; a failed
  list read shows `role="alert"` with Try again; a failed Play/Remove shows a scoped alert and
  leaves the upload form usable.
- Long list or short viewport: the file list scrolls inside `UploadScrollArea` and keeps the
  footer Upload/Cancel button visible; long filenames wrap to two lines in list rows while the
  player band keeps no visible filename.
- Narrow and desktop: at 390px the `isMobile` modal is `min(26.25rem, 92%)` = 358.8px and row
  actions stack below the file info; at 1440px it is 26.25rem = 420px and rows stay single line.
  Both widths hold at 200% zoom without horizontal scroll and keep 44px row controls in light and
  dark appearance.
- Cancel during upload aborts the request and token poll, clears the token timeout and late
  cleanup timers, keeps the chosen file, and clears the progress state without an error alert.
  Closing the modal or unmounting does the same silently.
- Token timeout: at 5 seconds the upload rejects as `token-timeout` and never accepts a late
  token; if that late token row arrives, it removes the orphan `mediaFile` row/token instead of
  starting an upload. Aborting during the late watch stops the cleanup poll.

## Acceptance checks

| Check | How |
|---|---|
| Presenter uploads mp3 and m4a, both play | two clients, second client hears the same position |
| Pause, seek and stop work for the presenter and follow on participants | seek checks the `Range` path, see the API document |
| Slides stay interactive during audio playback | compact mode, change slide and draw while audio plays |
| Participant has no upload entry | join as viewer and open the media area |
| Picker is keyboard reachable | Tab to the dropzone, press Enter and Space, choose an audio file; focus enters on sub-view open, Back restores the `uploadMediaFile` grid button, Escape/close restores `mediaAreaButton` |
| Dialog focus trap and Escape | Tab and Shift+Tab stay inside the open dialog; Escape closes only while open and restores the media area button |
| Wrong type and oversize are refused before the body is read | upload a `.txt` and a file over the cap; filename stays, alert names the cause, Upload disabled |
| Upload is cancellable | start a large upload, press Cancel, Back, close or unmount: XHR, token poll and late-cleanup timers stop, no further poll or POST occurs, no alert, chosen file stays, Upload is available again; row Play/Remove are disabled while uploading |
| Token timeout removes the orphan | hold the token past 5 seconds: upload alerts connection-lost; a late token row removes the orphan `mediaFile` row and no upload POST starts; closing or backing out, including after a retry, stops the late-cleanup poll |
| List states are explicit | observe loading line, empty message, a failed list with Try again, and a failed Play/Remove alert without disabling Upload |
| Pill survives a narrow media area | shrink the window until the rectangle is under 380px wide and confirm the pill stays inside it and takes the width of its controls instead of a fixed 320px |
| Pill has no empty tail | collapse to the pill and confirm the surface ends with the menu button, with no blank space at either end |
| Nothing blocks the presentation toolbar or action bar | visual check at 1024x768, 1440x900, 390x844, with slides shared and with none |
| 390px and 1440px modal geometry | at 390px the `isMobile` modal is `min(26.25rem, 92%)` = 358.8px and row actions stack below name and size; at 1440px it is 26.25rem = 420px and stays single line; row controls measure 44px and no horizontal scroll appears at 200% zoom |
| Long list keeps footer visible | fill the file list in a short viewport: list scrolls inside `UploadScrollArea`, footer Upload/Cancel stays pinned and reachable |
| Long filename wraps twice in list, hidden in band | upload a long name: row shows two lines and ellipsis with actions in place; the player band draws no filename; the audio element still labels it |
| Volume and mute are per person | set a different level in each client, reload, and confirm the level persists |
| Compact player and anchor work | collapse to the pill, move it to each corner, move a bar to the top edge, confirm no overlap |
| Room follows presenter size | collapse on presenter, every other client shows pill; expand shows bar; participant control inert |
| Bar has no visible filename or kind label | play an audio file: band hides the filename and shows no `Audio`/`Video` label; the audio element still carries the filename as its accessible label, and no `<video>`, `ContentFrame` or pile claim exists |
| Audio keeps its row beside another content | play audio, start screenshare, external video, pin notes: row stays and plays, each takes the area above it |
| A file can be removed | press Remove: row goes for everyone and a playing file stops |
| Plugin SDK parity and recording mix | deferred to TASK-24 and plugin follow-up; see Deferred |

## Deferred

Plugin SDK parity (`MediaPlayerVolumeUiDataNames` and ui-commands to mirror the external video
volume API), playback rate control, captions for uploaded audio, two simultaneous audio sessions,
free dragging of the pill (the edge and corner anchors are the shipped placement control), and
the player inside the alternative layouts.
