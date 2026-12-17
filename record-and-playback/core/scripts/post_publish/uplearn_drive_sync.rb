#!/usr/bin/ruby
# encoding: UTF-8
# frozen_string_literal: true

#
# BigBlueButton open source conferencing system - http://www.bigbluebutton.org/
#
# Copyright (c) 2012 BigBlueButton Inc. and by respective authors (see below).
#
# This program is free software; you can redistribute it and/or modify it under
# the terms of the GNU Lesser General Public License as published by the Free
# Software Foundation; either version 3.0 of the License, or (at your option)
# any later version.
#
# BigBlueButton is distributed in the hope that it will be useful, but WITHOUT
# ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS
# FOR A PARTICULAR PURPOSE. See the GNU Lesser General Public License for more
# details.
#
# You should have received a copy of the GNU Lesser General Public License along
# with BigBlueButton; if not, see <http://www.gnu.org/licenses/>.
#

require 'digest'
require 'json'
require 'logger'
require 'nokogiri'
require 'open3'
require 'optimist'
require 'time'

module UpLearn
  module DriveSync
    ID_PATTERN = /\A[A-Za-z0-9_-]+\z/
    DEFAULT_GRACE_SECONDS = 86_400

    module_function

    def bbb_root
      ENV.fetch('UPLEARN_BBB_ROOT', '/var/bigbluebutton')
    end

    def remote_base
      ENV.fetch('UPLEARN_DRIVE_REMOTE', 'gdrive:uplearn-recordings')
    end

    def rclone_bin
      ENV.fetch('UPLEARN_RCLONE', '/usr/bin/rclone')
    end

    def rclone_config
      ENV.fetch('UPLEARN_RCLONE_CONFIG', '/usr/local/bigbluebutton/core/secrets/rclone.conf')
    end

    def lock_path
      ENV.fetch('UPLEARN_DRIVE_LOCK', File.join(bbb_root, 'drive-sync.lock'))
    end

    def log_path
      ENV.fetch('UPLEARN_DRIVE_LOG', '/var/log/bigbluebutton/drive-recordings.log')
    end

    def grace_seconds
      Integer(ENV.fetch('UPLEARN_DRIVE_LOCAL_GRACE_SECONDS', DEFAULT_GRACE_SECONDS.to_s))
    end

    def logger
      Logger.new(log_path, 'daily')
    end

    def valid_id?(meeting_id)
      !meeting_id.nil? && ID_PATTERN.match?(meeting_id.to_s)
    end

    def video_dir(id, state = 'published')
      File.join(bbb_root, state, 'video', id)
    end

    def marker_path(dir)
      File.join(dir, '.drive-sync.json')
    end

    def remote_object(id)
      "#{remote_base}/#{id}.mp4"
    end

    def read_marker(dir)
      path = marker_path(dir)
      return nil unless File.file?(path)

      JSON.parse(File.read(path))
    rescue JSON::ParserError => e
      logger.warn("ignoring unreadable marker #{path}: #{e.message}")
      nil
    end

    def write_json(path, value)
      tmp = "#{path}.tmp.#{Process.pid}"
      File.write(tmp, JSON.pretty_generate(value))
      File.rename(tmp, path)
    end

    def run_rclone(*args)
      Open3.capture3(rclone_bin, *args, '--config', rclone_config)
    end

    def rclone_error(out, err, status)
      detail = [err.to_s.strip, out.to_s.strip].reject(&:empty?).join(' ')
      "rclone #{status}: #{detail[0, 500]}"
    end

    def remote_info(remote)
      out, err, status = run_rclone('lsjson', remote, '--hash', '--files-only')
      return nil if status.exitstatus == 3
      raise rclone_error(out, err, status.exitstatus) unless status.success?

      parsed = JSON.parse(out)
      item = parsed.is_a?(Array) ? parsed.first : parsed
      item
    rescue JSON::ParserError => e
      raise "lsjson returned no JSON for #{remote}: #{e.message}"
    end

    def remote_exists?(remote)
      !remote_info(remote).nil?
    end

    def remote_matches_marker?(remote, marker)
      info = remote_info(remote)
      return false if info.nil?
      return false unless info['Size'].to_i == marker['size'].to_i

      actual = extract_md5(info)
      actual.nil? || actual.casecmp(marker['md5'].to_s).zero?
    end

    def extract_md5(info)
      info.dig('Hashes', 'md5')
    end

    def remote_md5_ok?(remote, local)
      info = remote_info(remote)
      raise "Drive object missing: #{remote}" if info.nil?

      local_size = File.size(local)
      remote_size = info['Size'].to_i
      raise "size mismatch: local #{local_size}, Drive #{remote_size}" unless remote_size == local_size

      expected = Digest::MD5.file(local).hexdigest
      actual = extract_md5(info)
      if actual
        raise "MD5 mismatch: local #{expected}, Drive #{actual}" unless actual.casecmp(expected).zero?
      else
        out, err, status = run_rclone('check', '--download', remote, local)
        raise rclone_error(out, err, status.exitstatus) unless status.success?
      end

      info
    end

    def drive_link(remote)
      out, err, status = run_rclone('link', remote)
      raise rclone_error(out, err, status.exitstatus) unless status.success?

      url = out.lines.map(&:strip).reject(&:empty?).last
      raise "rclone link returned no URL for #{remote}" if url.nil? || url.empty?

      url
    end

    def metadata_link(metadata)
      doc = Nokogiri::XML(File.read(metadata)) { |config| config.strict.nonet }
      node = doc.at_xpath('/recording/playback/link')
      raise "metadata has no playback link: #{metadata}" if node.nil?

      node.text.strip
    end

    def rewrite_metadata_link(metadata, url)
      doc = Nokogiri::XML(File.read(metadata)) { |config| config.strict.nonet }
      node = doc.at_xpath('/recording/playback/link')
      raise "metadata has no playback link: #{metadata}" if node.nil?

      node.content = url
      tmp = "#{metadata}.tmp.#{Process.pid}"
      File.open(tmp, 'w') { |file| file.write(doc.to_xml(indent: 2)) }
      File.chmod(File.stat(metadata).mode & 0o777, tmp)
      File.rename(tmp, metadata)
      url
    end

    def upload(id, format, state = 'published')
      return true unless format == 'video'
      raise ArgumentError, "invalid meeting id: #{id.inspect}" unless valid_id?(id)

      dir = video_dir(id, state)
      local = File.join(dir, 'video-0.m4v')
      metadata = File.join(dir, 'metadata.xml')
      log = logger
      raise "missing local video: #{local}" unless File.file?(local)
      raise "missing metadata: #{metadata}" unless File.file?(metadata)

      remote = remote_object(id)
      log.info("uploading #{id} to #{remote}")
      out, err, status = run_rclone('copyto', local, remote)
      raise rclone_error(out, err, status.exitstatus) unless status.success?

      info = remote_md5_ok?(remote, local)
      link = drive_link(remote)
      rewrite_metadata_link(metadata, link)

      marker = {
        'remote' => remote,
        'drive_id' => info['ID'],
        'link' => link,
        'size' => File.size(local),
        'md5' => Digest::MD5.file(local).hexdigest,
        'uploaded_at' => Time.now.utc.iso8601
      }
      write_json(marker_path(dir), marker)
      log.info("uploaded #{id} remote=#{remote} size=#{marker['size']} md5=#{marker['md5']}")
      true
    rescue StandardError => e
      logger.error("upload failed for #{id.inspect} (#{format.inspect}): #{e.class}: #{e.message}")
      false
    end

    def restore_link(metadata, marker)
      current_link = metadata_link(metadata)
      return false if current_link == marker['link']

      rewrite_metadata_link(metadata, marker['link'])
      true
    end

    def cleanup_verified(id, state, marker)
      dir = video_dir(id, state)
      local = File.join(dir, 'video-0.m4v')
      metadata = File.join(dir, 'metadata.xml')
      log = logger

      uploaded_at = Time.iso8601(marker['uploaded_at'].to_s)
      return true if Time.now.utc - uploaded_at < grace_seconds

      if restore_link(metadata, marker)
        log.info("restored metadata link for #{id} from the marker")
        return true
      end

      return true unless File.file?(local)
      unless remote_matches_marker?(marker['remote'], marker)
        log.warn("Drive object for #{id} no longer matches the marker; keeping #{local}")
        return false
      end

      File.delete(local)
      log.info("removed local video #{local} after the #{grace_seconds}s grace")
      true
    rescue StandardError => e
      logger.error("cleanup failed for #{id.inspect}: #{e.class}: #{e.message}")
      false
    end

    def delete_removed(id)
      remote = remote_object(id)
      log = logger
      dir = video_dir(id, 'deleted')
      marker = read_marker(dir)
      return true if marker && marker['drive_deleted_at']

      removed = false
      if remote_exists?(remote)
        out, err, status = run_rclone('deletefile', remote)
        raise rclone_error(out, err, status.exitstatus) unless status.success?

        removed = true
      end

      marker ||= {}
      marker['drive_deleted_at'] = Time.now.utc.iso8601
      write_json(marker_path(dir), marker)
      log.info("deleted Drive object for #{id}") if removed
      true
    rescue StandardError => e
      logger.error("Drive delete failed for #{id.inspect}: #{e.class}: #{e.message}")
      false
    end

    def scan_state(state)
      root = File.join(bbb_root, state, 'video')
      return true unless Dir.exist?(root)

      log = logger
      failed = false
      Dir.children(root).sort.each do |id|
        dir = File.join(root, id)
        next unless File.directory?(dir)

        unless valid_id?(id)
          log.warn("skipping invalid recording id #{id.inspect} under #{root}")
          next
        end

        local = File.join(dir, 'video-0.m4v')
        metadata = File.join(dir, 'metadata.xml')
        marker = read_marker(dir)
        begin
          if marker && !File.file?(local) && File.file?(metadata) && restore_link(metadata, marker)
            log.info("restored metadata link for #{id} from the marker")
          end
        rescue StandardError => e
          log.error("link restore failed for #{id.inspect}: #{e.class}: #{e.message}")
          failed = true
          next
        end
        next unless File.file?(local)

        if marker.nil? || !remote_exists?(marker['remote'].to_s)
          unless upload(id, 'video', state)
            failed = true
            next
          end
          marker = read_marker(dir)
        end
        next unless marker

        failed = true unless cleanup_verified(id, state, marker)
      end

      !failed
    end

    def scan_deleted
      root = File.join(bbb_root, 'deleted', 'video')
      return true unless Dir.exist?(root)

      log = logger
      failed = false
      Dir.children(root).sort.each do |id|
        dir = File.join(root, id)
        next unless File.directory?(dir)

        unless valid_id?(id)
          log.warn("skipping invalid recording id #{id.inspect} under #{root}")
          next
        end

        failed = true unless delete_removed(id)
      end

      !failed
    end

    def scan_inner
      failed = false
      %w[published unpublished].each do |state|
        failed = true unless scan_state(state)
      end
      failed = true unless scan_deleted

      logger.info("scan finished, failed=#{failed}")
      !failed
    end

    def with_lock
      File.open(lock_path, File::RDWR | File::CREAT, 0o664) do |file|
        file.flock(File::LOCK_EX)
        yield
      end
    end

    def run_scan
      with_lock { scan_inner }
    end

    def main(argv = ARGV)
      opts = Optimist.options(argv) do
        opt :meeting_id, 'Meeting id to upload', type: String
        opt :format, 'Playback format name', type: String
        opt :scan, 'Retry pending uploads and clean verified local videos'
      end

      if opts[:scan]
        exit(run_scan ? 0 : 1)
      end

      missing = []
      missing << '--meeting-id' if opts[:meeting_id].to_s.empty?
      missing << '--format' if opts[:format].to_s.empty?
      Optimist.die("missing required options: #{missing.join(', ')}") unless missing.empty?

      exit(with_lock { upload(opts[:meeting_id], opts[:format]) } ? 0 : 1)
    rescue StandardError => e
      logger.error("fatal: #{e.class}: #{e.message}")
      exit(1)
    end
  end
end

if $PROGRAM_NAME == __FILE__
  UpLearn::DriveSync.main(ARGV)
end
