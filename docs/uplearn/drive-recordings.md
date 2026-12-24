# UPL-137 Google Drive recording delivery

Runbook for serving new `bbb.uplearn.vn` recordings from Google Drive. The contract is
`doc-6` in the home repo; the accepted decision is `decision-1`. The accepted Drive limits,
failure handling and the Cloudflare R2 fallback live there and are not repeated here.

## Drive layout and permissions

- Shared Drive: `uplearn-media`, team drive `0AJryj37XMxtRUk9PVA`. The backup Shared
  Drive `0AFLm060raP7gUk9PVA` stays separate and holds only `uplearn-cicd-backup`.
- Hook remote: `gdrive` in `/usr/local/bigbluebutton/core/secrets/rclone.conf` points
  at `uplearn-media`; the backup config `/home/vmg_admin/.config/rclone/rclone.conf`
  stays on the backup drive.
- Folder: `uplearn-recordings` at the Shared Drive root. It holds one flat file per
  recording, `<meeting-id>.mp4`; meeting ids are unique and no course name reaches the
  drive.
- Service account: the existing backup service account. It needs Content Manager on the
  `uplearn-recordings` folder so it can create files and links there.
- Sharing: `rclone link` creates a Viewer link for anyone with the URL. Before rollout,
  verify one created file in a private window and on a phone without a Google login. If
  the Workspace policy blocks external sharing for the service account, stop; the route
  does not work without "Anyone with the link".

## Secrets

The hook runs as `bigbluebutton`, which cannot read `/home/vmg_admin`. It gets its own
copy of the rclone config and the service-account key:

```bash
install -d -o root -g bigbluebutton -m 0750 /usr/local/bigbluebutton/core/secrets
install -o bigbluebutton -g bigbluebutton -m 0600 \
  /home/vmg_admin/.config/rclone/rclone.conf \
  /usr/local/bigbluebutton/core/secrets/rclone.conf
install -o bigbluebutton -g bigbluebutton -m 0600 \
  /home/vmg_admin/.gdrive-sa-key.json \
  /usr/local/bigbluebutton/core/secrets/gdrive-sa.json
sed -i -e 's#/home/vmg_admin/.gdrive-sa-key.json#/usr/local/bigbluebutton/core/secrets/gdrive-sa.json#' \
  -e 's/team_drive = 0AFLm060raP7gUk9PVA/team_drive = 0AJryj37XMxtRUk9PVA/' \
  /usr/local/bigbluebutton/core/secrets/rclone.conf
```

The backup configuration under `/home/vmg_admin` keeps the backup drive and stays the
source of truth for backups. The hook config differs only in its key path and
`team_drive`; rotate both copies of the service-account key together. Check the hook
user can list the recordings drive:

```bash
sudo -u bigbluebutton rclone lsd gdrive: --config /usr/local/bigbluebutton/core/secrets/rclone.conf
```

Expected: `uplearn-recordings` only.

## BBB recording configuration

`/etc/bigbluebutton/recording/recording.yml` keeps the playback host and replaces the
steps so new recordings never publish the presentation player:

```yaml
playback_host: bbb.uplearn.vn
steps:
  archive: sanity
  sanity: captions
  captions: process:video
  process:video: publish:video
```

The uploaded media audio is mixed into the `process:video` audio track by
`BigBlueButton::AudioEvents.create_video_audio_edl`, so the `video-0.m4v` that the
Drive hook uploads already carries it. Publishing adds no extra step and draws no
visual overlay.

`/etc/bigbluebutton/recording/video.yml` pins the video preset:

```yaml
default_preset: "720p"
allow_meta_preset: false
```

The preset is 720p because the owner chose it for file size. `allow_meta_preset: false`
stops a recording's metadata from requesting full HD.

## Hook install

The hook is `record-and-playback/core/scripts/post_publish/uplearn_drive_sync.rb`. It
ships inside `bbb-record-core`; build and install the package before changing the
recording steps.

```bash
cd /home/thelong/coding/bigbluebutton
git rev-parse --short=10 HEAD
build/setup.sh bbb-record-core
ls -t artifacts/bbb-record-core_*.deb | head -1
```

Copy the deb to `uplearn-prod`, install it with
`dpkg -i --force-confdef --force-confold`, then restart:

```bash
systemctl restart bbb-rap-starter
systemctl restart bbb-rap-resque-worker bbb-rap-archive-worker
```

The hook runs synchronously after `publish:video` with `-m <meeting-id> -f video`:

- copy `video-0.m4v` to `gdrive:uplearn-recordings/<id>.mp4`;
- compare the Drive object's size and MD5 with the local file (fall back to
  `rclone check --download` when Drive returns no MD5);
- create the Viewer link with `rclone link`;
- rewrite `metadata.xml` `<playback><link>`;
- write `.drive-sync.json` last.

A failed upload leaves the BBB link and the local MP4 in place. The post-publish worker
runs under Bundler; check its environment with:

```bash
tr '\0' '\n' < /proc/$(pgrep -f 'resque:workers' | head -1)/environ | \
  grep -E 'RUBYOPT|BUNDLE_GEMFILE'
```

## Retry and cleanup units

Put both files in `/etc/systemd/system`:

```ini
# uplearn-bbb-drive-sync.service
[Unit]
Description=Retry pending Drive recording uploads and remove verified local videos
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
User=bigbluebutton
Group=bigbluebutton
WorkingDirectory=/usr/local/bigbluebutton/core/scripts
Environment=BUNDLE_GEMFILE=/usr/local/bigbluebutton/core/Gemfile
ExecStart=/usr/bin/bundle exec ruby /usr/local/bigbluebutton/core/scripts/post_publish/uplearn_drive_sync.rb --scan
```

```ini
# uplearn-bbb-drive-sync.timer
[Unit]
Description=Run uplearn-bbb-drive-sync every 15 minutes

[Timer]
OnCalendar=*:0/15
Persistent=true
AccuracySec=1min

[Install]
WantedBy=timers.target
```

```bash
systemctl daemon-reload
systemctl enable --now uplearn-bbb-drive-sync.timer
systemctl list-timers uplearn-bbb-drive-sync.timer
```

The scan uses `/var/bigbluebutton/drive-sync.lock`, shared with the post-publish hook. It
retries any `published/video` or `unpublished/video` directory with a local MP4 and no
marker, or a marker whose Drive object is gone; removes the local MP4 once `uploaded_at`
is 24 hours old, the metadata link matches the marker, and the Drive object's size and
MD5 still match; and deletes `gdrive:uplearn-recordings/<id>.mp4` once for each
`deleted/video/<id>`, recording `drive_deleted_at` so later scans skip it. BBB writes a
deleted recording under `deleted/<published-format>/<id>`, so existing presentation
deletions never enter this sweep. Failures exit 1 so the timer's failed state reaches the
operator.

The `/var/bigbluebutton/deleted/video` directory must be owned by `bigbluebutton` so
`bbb-web` can move a deleted video recording there. If it was created as root during
setup, `deleteRecordings` returns success while leaving the recording in
`published/video` and the Drive file stays; fix ownership with
`chown bigbluebutton:bigbluebutton /var/bigbluebutton/deleted/video`.

`bbb-record --delete <id>` is an admin path that bypasses `deleted/video` and removes
`published/video` directly, so the scan cannot see the marker and the Drive object
remains. Delete that Drive object by hand when that command is used; Moodle's Delete
button uses the `deleteRecordings` API and does enter this sweep.

## Raw-clean sentinel

`/usr/local/sbin/uplearn-bbb-raw-clean.sh` must treat both
`/var/bigbluebutton/published/presentation` and
`/var/bigbluebutton/published/video` metadata as a published sentinel. Replace the
presentation-only constant with `PUB_PRESENTATION` and `PUB_VIDEO`, change the
"no published presentation" message to "no published recording", and keep the
`published_days` check and `--dry-run`. Check with:

```bash
bash -n /usr/local/sbin/uplearn-bbb-raw-clean.sh
/usr/local/sbin/uplearn-bbb-raw-clean.sh --dry-run
```

## Moodle setting

`bigbluebuttonbn_recording_safe_formats` is a legacy core `config` row. Set it without
`--component` inside the Moodle container, then purge caches:

```bash
docker exec -u www-data uplearn-prod-app-1 \
  php /var/www/html/admin/cli/cfg.php \
  --name=bigbluebuttonbn_recording_safe_formats --set=presentation,video
docker exec -u www-data uplearn-prod-app-1 \
  php /var/www/html/admin/cli/purge_caches.php
```

The video format becomes visible in the recording list and the action button reads Play
in English or Xem in Vietnamese. The admin format list still names it Video. The 139
recordings published before the switch keep their BBB presentation link.

## Support reply for a blocked Drive file

The recording is a Google Drive file. If a student is asked to sign in or sees a
Drive access error, have them open the link in a private window or a browser where
`drive.google.com` is allowed. If the school network blocks Drive, they can open the
same link on a personal device and download the MP4. Keep the Drive link; do not
produce a new local copy unless the school requests it.

## Rollback

1. Restore `/etc/bigbluebutton/recording/recording.yml` from
   `/root/upl-137-backup-20261217/recording.yml` and remove
   `/etc/bigbluebutton/recording/video.yml`.
2. `systemctl disable --now uplearn-bbb-drive-sync.timer`.
3. Restore `/usr/local/sbin/uplearn-bbb-raw-clean.sh` from
   `/root/upl-137-backup-20261217/uplearn-bbb-raw-clean.sh`.
4. `systemctl restart bbb-rap-starter`,
   `systemctl restart bbb-rap-resque-worker bbb-rap-archive-worker`.
5. Set `bigbluebuttonbn_recording_safe_formats` back to `presentation` and purge caches.
6. Leave already-published Drive links in place. New recordings return to the
   presentation player.

Check: a new short recording publishes `published/presentation/<id>` and its metadata
link points at `bbb.uplearn.vn`.
