# frozen_string_literal: true

require 'digest'
require 'fileutils'
require 'json'
require 'minitest/autorun'
require 'nokogiri'
require 'tmpdir'
require 'time'

require_relative '../../scripts/post_publish/uplearn_drive_sync'

class TestDriveSync < Minitest::Test
  DRIVE_LINK = 'https://drive.google.com/open?id=drive-id-1'
  ENV_KEYS = %w[
    UPLEARN_BBB_ROOT UPLEARN_RCLONE UPLEARN_RCLONE_CONFIG UPLEARN_DRIVE_REMOTE
    UPLEARN_DRIVE_LOCK UPLEARN_DRIVE_LOG UPLEARN_DRIVE_LOCAL_GRACE_SECONDS
    RCLONE_STATE RCLONE_LOG RCLONE_FAIL RCLONE_NO_HASH
  ].freeze

  def setup
    @saved_env = ENV_KEYS.to_h { |key| [key, ENV[key]] }
    @tmp = Dir.mktmpdir('drive-sync-test')
    @state = File.join(@tmp, 'rclone-state')
    FileUtils.mkdir_p(@state)
    @rclone_log = File.join(@tmp, 'rclone.log')
    @fake_rclone = File.join(@tmp, 'rclone')
    File.write(@fake_rclone, <<~'SH')
      #!/bin/sh
      echo "$@" >> "$RCLONE_LOG"
      case "$1" in
        copyto)
          [ "$RCLONE_FAIL" = "copyto" ] && exit 1
          cp "$2" "$RCLONE_STATE/$(basename "$3")" || exit 1
          ;;
        lsjson)
          target="$RCLONE_STATE/$(basename "$2")"
          if [ -s "$target" ]; then
            size=$(stat -c%s "$target")
            if [ "$RCLONE_NO_HASH" = "1" ]; then
              printf '[{"ID":"drive-id-1","Size":%s}]\n' "$size"
            else
              if [ "$RCLONE_FAIL" = "md5" ]; then
                md5=00000000000000000000000000000000
              else
                md5=$(md5sum "$target" | cut -d' ' -f1)
              fi
              printf '[{"ID":"drive-id-1","Size":%s,"Hashes":{"md5":"%s"}}]\n' "$size" "$md5"
            fi
          else
            echo '[]'
          fi
          ;;
        link)
          [ "$RCLONE_FAIL" = "link" ] && exit 1
          echo 'https://drive.google.com/open?id=drive-id-1'
          ;;
        deletefile)
          rm -f "$RCLONE_STATE/$(basename "$2")"
          ;;
        check)
          exit 0
          ;;
        *)
          exit 2
          ;;
      esac
      exit 0
    SH
    File.chmod(0o755, @fake_rclone)

    ENV['UPLEARN_BBB_ROOT'] = @tmp
    ENV['UPLEARN_RCLONE'] = @fake_rclone
    ENV['UPLEARN_RCLONE_CONFIG'] = File.join(@tmp, 'rclone.conf')
    ENV['UPLEARN_DRIVE_REMOTE'] = 'gdrive:test-recordings'
    ENV['UPLEARN_DRIVE_LOCK'] = File.join(@tmp, 'drive-sync.lock')
    ENV['UPLEARN_DRIVE_LOG'] = File.join(@tmp, 'drive-recordings.log')
    ENV['UPLEARN_DRIVE_LOCAL_GRACE_SECONDS'] = '86400'
    ENV['RCLONE_STATE'] = @state
    ENV['RCLONE_LOG'] = @rclone_log
    ENV['RCLONE_FAIL'] = ''
    ENV['RCLONE_NO_HASH'] = ''
  end

  def teardown
    ENV_KEYS.each { |key| ENV.delete(key) }
    @saved_env.each { |key, value| ENV[key] = value unless value.nil? }
    FileUtils.remove_entry(@tmp) if @tmp && File.exist?(@tmp)
  end

  def metadata_xml(link)
    <<~XML
      <?xml version="1.0" encoding="UTF-8"?>
      <recording>
        <id>rec-1</id>
        <playback>
          <format>video</format>
          <link>#{link}</link>
          <duration>735945</duration>
          <size>30382479</size>
        </playback>
        <meta>
          <bbb-recording-name>Phong hoc</bbb-recording-name>
        </meta>
      </recording>
    XML
  end

  def make_recording(id, state: 'published', marker: nil, metadata_link: 'https://bbb.uplearn.vn/playback/video/old/')
    dir = File.join(@tmp, state, 'video', id)
    FileUtils.mkdir_p(dir)
    local = File.join(dir, 'video-0.m4v')
    File.binwrite(local, "video-data-#{id}")
    metadata = File.join(dir, 'metadata.xml')
    File.write(metadata, metadata_xml(metadata_link))
    unless marker.nil?
      marker = marker.merge(
        'size' => File.size(local),
        'md5' => Digest::MD5.file(local).hexdigest
      )
      File.write(File.join(dir, '.drive-sync.json'), JSON.pretty_generate(marker))
    end
    [dir, local, metadata]
  end

  def marker_for(id, uploaded_at:, link: DRIVE_LINK)
    {
      'remote' => "gdrive:test-recordings/#{id}.mp4",
      'drive_id' => 'drive-id-1',
      'link' => link,
      'size' => 100,
      'md5' => '0' * 32,
      'uploaded_at' => uploaded_at.utc.iso8601
    }
  end

  def copy_to_remote(local, id)
    FileUtils.cp(local, File.join(@state, "#{id}.mp4"))
  end

  def rclone_calls(command)
    return [] unless File.exist?(@rclone_log)

    File.readlines(@rclone_log, chomp: true).select { |line| line.start_with?("#{command} ") }
  end

  def assert_metadata_link_unchanged(metadata, before)
    assert_equal(before, File.read(metadata), 'a failed upload must leave metadata.xml unchanged')
  end

  def test_presentation_format_is_not_uploaded
    dir, = make_recording('rec-presentation')
    assert(UpLearn::DriveSync.upload('rec-presentation', 'presentation'))
    refute(File.exist?(File.join(dir, '.drive-sync.json')))
    refute(File.exist?(@rclone_log))
  end

  def test_rewrite_metadata_link_keeps_the_other_fields
    _dir, _local, metadata = make_recording('rec-meta')
    new_link = 'https://drive.google.com/file/d/new-id/view'
    assert_equal(new_link, UpLearn::DriveSync.rewrite_metadata_link(metadata, new_link))

    doc = Nokogiri::XML(File.read(metadata))
    assert_equal(new_link, doc.at_xpath('/recording/playback/link').text)
    assert_equal('video', doc.at_xpath('/recording/playback/format').text)
    assert_equal('735945', doc.at_xpath('/recording/playback/duration').text)
    assert_equal('30382479', doc.at_xpath('/recording/playback/size').text)
    assert_equal('Phong hoc', doc.at_xpath('/recording/meta/bbb-recording-name').text)
  end

  def test_scan_uses_the_marker_clock_for_the_grace_period
    old_dir, old_local, = make_recording('rec-old', marker: marker_for('rec-old', uploaded_at: Time.now - (2 * 86_400)), metadata_link: DRIVE_LINK)
    File.utime(Time.now, Time.now, old_local)
    copy_to_remote(old_local, 'rec-old')

    young_dir, young_local, = make_recording('rec-young', marker: marker_for('rec-young', uploaded_at: Time.now), metadata_link: DRIVE_LINK)
    File.utime(Time.now - (10 * 86_400), Time.now - (10 * 86_400), young_local)
    copy_to_remote(young_local, 'rec-young')

    assert(UpLearn::DriveSync.run_scan)
    refute(File.exist?(old_local), 'the old marker should remove the local MP4 even when its mtime is fresh')
    assert(File.exist?(young_local), 'the fresh marker should keep the local MP4 even when its mtime is old')
    assert(Dir.exist?(old_dir))
    assert(Dir.exist?(young_dir))
  end

  def test_scan_restores_a_changed_metadata_link_before_deleting
    _dir, local, metadata = make_recording(
      'rec-mismatch',
      marker: marker_for('rec-mismatch', uploaded_at: Time.now - (2 * 86_400)),
      metadata_link: 'https://evil.example/'
    )
    copy_to_remote(local, 'rec-mismatch')

    assert(UpLearn::DriveSync.run_scan)
    assert(File.exist?(local), 'the local file stays while the metadata link is repaired')
    doc = Nokogiri::XML(File.read(metadata))
    assert_equal(DRIVE_LINK, doc.at_xpath('/recording/playback/link').text)
  end

  def test_scan_restores_a_link_after_the_local_video_is_gone
    _dir, local, metadata = make_recording(
      'rec-link-only',
      marker: marker_for('rec-link-only', uploaded_at: Time.now - (2 * 86_400)),
      metadata_link: 'https://evil.example/'
    )
    copy_to_remote(local, 'rec-link-only')
    File.unlink(local)

    assert(UpLearn::DriveSync.run_scan)
    doc = Nokogiri::XML(File.read(metadata))
    assert_equal(DRIVE_LINK, doc.at_xpath('/recording/playback/link').text)
  end

  def test_cleanup_keeps_the_local_video_when_the_drive_size_differs
    _dir, local, _metadata = make_recording(
      'rec-bad-remote',
      marker: marker_for('rec-bad-remote', uploaded_at: Time.now - (2 * 86_400)),
      metadata_link: DRIVE_LINK
    )
    copy_to_remote(local, 'rec-bad-remote')
    File.write(File.join(@state, 'rec-bad-remote.mp4'), 'truncated')

    refute(UpLearn::DriveSync.run_scan, 'a changed Drive object leaves the local copy and fails the run')
    assert(File.exist?(local), 'a changed Drive object must not remove the only local copy')
  end

  def test_scan_deletes_removed_recordings_with_and_without_a_marker
    dir, = make_recording('rec-deleted', state: 'deleted', marker: marker_for('rec-deleted', uploaded_at: Time.now - 1000))
    copy_to_remote(File.join(dir, 'video-0.m4v'), 'rec-deleted')

    no_marker_dir, no_marker_local, = make_recording('rec-deleted-no-marker', state: 'deleted')
    copy_to_remote(no_marker_local, 'rec-deleted-no-marker')

    missing_dir, missing_local, = make_recording('rec-missing-remote', state: 'deleted', marker: marker_for('rec-missing-remote', uploaded_at: Time.now - 1000))
    copy_to_remote(missing_local, 'rec-missing-remote')
    File.unlink(File.join(@state, 'rec-missing-remote.mp4'))

    assert(UpLearn::DriveSync.run_scan)
    marker = JSON.parse(File.read(File.join(dir, '.drive-sync.json')))
    refute_nil(marker['drive_deleted_at'])
    refute(File.exist?(File.join(@state, 'rec-deleted.mp4')))
    refute(File.exist?(File.join(@state, 'rec-deleted-no-marker.mp4')))
    refute(File.exist?(File.join(@state, 'rec-missing-remote.mp4')))

    no_marker_marker = File.join(no_marker_dir, '.drive-sync.json')
    assert(File.exist?(no_marker_marker), 'the marker-less recording gets a deletion record')
    calls = rclone_calls('deletefile')
    assert_equal(2, calls.length, 'the marker-less recording must still delete its Drive file')
    assert(calls.any? { |line| line.include?('gdrive:test-recordings/rec-deleted.mp4') })
    assert(calls.any? { |line| line.include?('gdrive:test-recordings/rec-deleted-no-marker.mp4') })
    refute(calls.any? { |line| line.include?('rec-missing-remote') })
    assert(Dir.exist?(no_marker_dir))
    assert(Dir.exist?(missing_dir))

    before = rclone_calls('lsjson').length
    assert(UpLearn::DriveSync.run_scan)
    assert_equal(before, rclone_calls('lsjson').length, 'a completed deletion is not checked again')
  end

  def test_scan_retries_a_pending_upload_and_does_not_repeat_it
    _dir, _local, metadata = make_recording('rec-pending')

    assert(UpLearn::DriveSync.run_scan)
    marker = JSON.parse(File.read(File.join(@tmp, 'published', 'video', 'rec-pending', '.drive-sync.json')))
    assert_equal(DRIVE_LINK, marker['link'])
    assert_equal(DRIVE_LINK, UpLearn::DriveSync.metadata_link(metadata))
    refute_match(/drive\.google\.com/, File.read(File.join(@tmp, 'drive-recordings.log')),
                 'the access link stays out of the log')
    assert_equal(1, rclone_calls('copyto').length)

    assert(UpLearn::DriveSync.run_scan)
    assert_equal(1, rclone_calls('copyto').length, 'a verified recording is not uploaded again')
  end

  def test_scan_uploads_a_pending_unpublished_recording
    dir, _local, _metadata = make_recording('rec-unpublished', state: 'unpublished')

    assert(UpLearn::DriveSync.run_scan)
    assert(File.exist?(File.join(dir, '.drive-sync.json')))
    assert(File.exist?(File.join(@state, 'rec-unpublished.mp4')))
  end

  def test_scan_reuploads_when_the_marker_remote_is_missing
    _dir, _local, _metadata = make_recording('rec-remote-gone')
    assert(UpLearn::DriveSync.run_scan)
    assert_equal(1, rclone_calls('copyto').length)

    File.unlink(File.join(@state, 'rec-remote-gone.mp4'))
    assert(UpLearn::DriveSync.run_scan)
    assert_equal(2, rclone_calls('copyto').length, 'a marker without its Drive object is retried')
    assert(File.exist?(File.join(@state, 'rec-remote-gone.mp4')))
  end

  def test_upload_fails_when_copyto_fails
    _dir, _local, metadata = make_recording('rec-copy-fail')
    before = File.read(metadata)
    ENV['RCLONE_FAIL'] = 'copyto'

    refute(UpLearn::DriveSync.upload('rec-copy-fail', 'video'))
    refute(File.exist?(File.join(@tmp, 'published', 'video', 'rec-copy-fail', '.drive-sync.json')))
    assert_metadata_link_unchanged(metadata, before)
    assert_empty(rclone_calls('link'))
  end

  def test_upload_fails_when_the_drive_md5_does_not_match
    _dir, _local, metadata = make_recording('rec-md5-fail')
    before = File.read(metadata)
    ENV['RCLONE_FAIL'] = 'md5'

    refute(UpLearn::DriveSync.upload('rec-md5-fail', 'video'))
    refute(File.exist?(File.join(@tmp, 'published', 'video', 'rec-md5-fail', '.drive-sync.json')))
    assert_metadata_link_unchanged(metadata, before)
    assert_empty(rclone_calls('link'))
  end

  def test_upload_fails_when_link_creation_fails
    _dir, _local, metadata = make_recording('rec-link-fail')
    before = File.read(metadata)
    ENV['RCLONE_FAIL'] = 'link'

    refute(UpLearn::DriveSync.upload('rec-link-fail', 'video'))
    refute(File.exist?(File.join(@tmp, 'published', 'video', 'rec-link-fail', '.drive-sync.json')))
    assert_metadata_link_unchanged(metadata, before)
  end

  def test_upload_falls_back_to_rclone_check_when_lsjson_has_no_hash
    dir, _local, _metadata = make_recording('rec-no-hash')
    ENV['RCLONE_NO_HASH'] = '1'

    assert(UpLearn::DriveSync.upload('rec-no-hash', 'video'))
    assert(File.exist?(File.join(dir, '.drive-sync.json')))
    assert_equal(1, rclone_calls('check').length)
  end

  def test_invalid_id_is_rejected_before_rclone
    refute(UpLearn::DriveSync.upload('../outside', 'video'))
    refute(File.exist?(@rclone_log))
  end
end
