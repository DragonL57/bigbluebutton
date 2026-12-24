# Set encoding to utf-8
# encoding: UTF-8

#
# BigBlueButton open source conferencing system - http://www.bigbluebutton.org/
#
# Copyright (c) 2012 BigBlueButton Inc. and by respective authors (see below).
#
# This program is free software; you can redistribute it and/or modify it under the
# terms of the GNU Lesser General Public License as published by the Free Software
# Foundation; either version 3.0 of the License, or (at your option) any later
# version.
#
# BigBlueButton is distributed in the hope that it will be useful, but WITHOUT ANY
# WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A
# PARTICULAR PURPOSE. See the GNU Lesser General Public License for more details.
#
# You should have received a copy of the GNU Lesser General Public License along
# with BigBlueButton; if not, see <http://www.gnu.org/licenses/>.
#


require 'fileutils'
require 'rubygems'
require 'nokogiri'
require 'builder'

module BigBlueButton
  class AudioEvents

    def self.create_audio_edl(events, archive_dir)
      audio_edl = []
      audio_dir = "#{archive_dir}/audio"
      audios = {}
      active_audios = []

      initial_timestamp = BigBlueButton::Events.first_event_timestamp(events)
      final_timestamp = BigBlueButton::Events.last_event_timestamp(events)

      # Initially start with silence
      audio_edl << {
        :timestamp => 0,
        :audios => []
      }

      start_times = {}
      original_durations = {}
      last_voice_file = nil

      # Add events for recording start/stop
      events.xpath('/recording/event[@module="VOICE" or @module="bbb-webrtc-sfu"]').each do |event|
        timestamp = event['timestamp'].to_i - initial_timestamp
        case event['eventname']
        when 'StartRecordingEvent'
          filename = event.at_xpath('filename').text
          filename = "#{audio_dir}/#{File.basename(filename)}"
          audio_edl << {
            :timestamp => timestamp,
            :audios => [{ :filename => filename, :timestamp => 0 }]
          }
          start_times[filename] = timestamp
          last_voice_file = filename
        when 'StopRecordingEvent'
          filename = event.at_xpath('filename').text
          filename = "#{audio_dir}/#{File.basename(filename)}"
          if audio_edl.last.dig(:audios, 0, :filename) == filename
            audio_edl << {
              :timestamp => timestamp,
              :audios => []
            }
          end
          original_durations[filename] = timestamp - start_times[filename] if start_times.include?(filename)
        when 'AudioTrackPublishedEvent'
          filename = event.at_xpath('filename').text
          filename = "#{audio_dir}/#{File.basename(filename)}"
          audios[filename] = { :timestamp => timestamp }
          active_audios << filename
          edl_entry = {
            :timestamp => timestamp,
            :audios => []
          }
          active_audios.each do |filename|
            edl_entry[:audios] << {
              :filename => filename,
              :timestamp => timestamp - audios[filename][:timestamp]
            }
          end
          audio_edl << edl_entry
          start_times[filename] = timestamp
        when 'AudioTrackUnpublishedEvent'
          filename = event.at_xpath('filename').text
          filename = "#{audio_dir}/#{File.basename(filename)}"
          active_audios.delete(filename)
          edl_entry = {
            :timestamp => timestamp,
            :audios => []
          }
          active_audios.each do |filename|
            edl_entry[:audios] << {
              :filename => filename,
              :timestamp => timestamp - audios[filename][:timestamp]
            }
          end
          audio_edl << edl_entry
          original_durations[filename] = timestamp - start_times[filename] if start_times.include?(filename)
        end
      end

      # The last voice file kept recording until the meeting ended if it was never stopped
      if last_voice_file && !original_durations.include?(last_voice_file)
        original_durations[last_voice_file] = final_timestamp - initial_timestamp - start_times[last_voice_file]
      end

      audio_edl.each do |edl_entry|
        edl_entry[:audios].each do |audio|
          audio[:original_duration] = original_durations[audio[:filename]] if original_durations.include?(audio[:filename])
        end
      end

      audio_edl << {
        :timestamp => final_timestamp - initial_timestamp,
        :audios => []
      }

      return audio_edl
    end

    def self.create_deskshare_audio_edl(events, deskshare_dir)
      audio_edl = []

      initial_timestamp = BigBlueButton::Events.first_event_timestamp(events)
      final_timestamp = BigBlueButton::Events.last_event_timestamp(events)
      filename = ""

      # Initially start with silence
      audio_edl << {
        :timestamp => 0,
        :audios => []
      }

      start_times = {}
      original_durations = {}

      events.xpath('/recording/event[@module="bbb-webrtc-sfu" and (@eventname="StartWebRTCDesktopShareEvent" or @eventname="StopWebRTCDesktopShareEvent")]').each do |event|
        filename = event.at_xpath('filename').text
        # Determine the audio filename
        case event['eventname']
        when 'StartWebRTCDesktopShareEvent', 'StopWebRTCDesktopShareEvent'
          uri = event.at_xpath('filename').text
          filename = "#{deskshare_dir}/#{File.basename(uri)}"
        end
        raise "Couldn't determine audio filename" if filename.nil?
        # check if deskshare has audio
        fileHasAudio = !BigBlueButton::EDL::Audio.audio_info(filename)[:audio].nil?
        if (fileHasAudio)
          timestamp = event['timestamp'].to_i - initial_timestamp
          # Add the audio to the EDL
          case event['eventname']
          when 'StartWebRTCDesktopShareEvent'
            audio_edl << {
              :timestamp => timestamp,
              :audios => [{ :filename => filename, :timestamp => 0 }]
            }
            start_times[filename] = timestamp
          when 'StopWebRTCDesktopShareEvent'
            if audio_edl.last.dig(:audios, 0, :filename) == filename
              audio_edl << {
                :timestamp => timestamp,
                :audios => []
              }
            end
            original_durations[filename] = timestamp - start_times[filename] if start_times.include?(filename)
          end
        else
          BigBlueButton.logger.debug " Screenshare without audio, ignoring..."
        end
      end

      audio_edl.each do |edl_entry|
        edl_entry[:audios].each do |audio|
          audio[:original_duration] = original_durations[audio[:filename]] if original_durations.include?(audio[:filename])
        end
      end

      audio_edl << {
        :timestamp => final_timestamp - initial_timestamp,
        :audios => []
      }

      return audio_edl
    end

    # Merge the voice recording, optional deskshare audio and uploaded media-file
    # playback into the audio track that process:video encodes, then trim it to the
    # recording marks.
    def self.create_video_audio_edl(events, archive_dir)
      initial_timestamp = BigBlueButton::Events.first_event_timestamp(events)
      final_timestamp = BigBlueButton::Events.last_event_timestamp(events)

      BigBlueButton.logger.info 'Generating audio events list'
      audio_edl = create_audio_edl(events, archive_dir)
      BigBlueButton.logger.debug 'Audio EDL:'
      BigBlueButton::EDL::Audio.dump(audio_edl)

      deskshare_dir = "#{archive_dir}/deskshare"
      merged_audio = false
      if BigBlueButton::Events.screenshare_has_audio?(events, deskshare_dir)
        BigBlueButton.logger.info('Generating audio events list for deskshare')
        deskshare_audio_edl = create_deskshare_audio_edl(events, deskshare_dir)
        BigBlueButton.logger.debug('Deskshare audio EDL:')
        BigBlueButton::EDL::Audio.dump(deskshare_audio_edl)

        audio_edl = BigBlueButton::EDL::Audio.merge(audio_edl, deskshare_audio_edl)
        merged_audio = true
      end

      media_audio_edl = create_media_file_audio_edl(events, archive_dir)
      unless media_audio_edl.empty?
        audio_edl = BigBlueButton::EDL::Audio.merge(audio_edl, media_audio_edl)
        merged_audio = true
      end

      if merged_audio
        BigBlueButton.logger.debug 'Merged Audio EDL:'
        BigBlueButton::EDL::Audio.dump(audio_edl)
      end

      BigBlueButton.logger.info 'Applying recording start/stop events to audio'
      BigBlueButton::Events.edl_match_recording_marks_audio(audio_edl, events, initial_timestamp, final_timestamp)
    end

    # Build the audio EDL for uploaded media files played in the room. The EDL
    # timestamps are relative to the first event; source offsets come from the
    # player's reported position in seconds. Uploaded audio renders at 1x and keeps
    # its true length, so no original_duration is attached.
    def self.create_media_file_audio_edl(events, archive_dir)
      initial_timestamp = BigBlueButton::Events.first_event_timestamp(events)
      final_timestamp = BigBlueButton::Events.last_event_timestamp(events)
      meeting_duration_ms = final_timestamp - initial_timestamp

      windows = media_file_audio_windows(events, initial_timestamp)
      sources = {}
      playable_windows = []
      windows.each do |window|
        source = sources.fetch(window[:media_file_id]) do
          sources[window[:media_file_id]] = media_file_audio_source(archive_dir, window[:media_file_id])
        end
        next unless source

        offset_ms = window[:offset_ms]
        duration_ms = source[:duration_ms]
        next if offset_ms >= duration_ms

        end_ms = [window[:end_ms], window[:start_ms] + duration_ms - offset_ms].min
        next if end_ms <= window[:start_ms]

        playable_windows << window.merge(filename: source[:filename], end_ms: end_ms)
      end

      return [] if playable_windows.empty?

      audio_edl = []
      playable_windows.each do |window|
        start_ms = window[:start_ms]
        end_ms = window[:end_ms]

        audio_edl << { timestamp: 0, audios: [] } if audio_edl.empty? && start_ms > 0

        audio = { filename: window[:filename], timestamp: window[:offset_ms] }
        if audio_edl.last && audio_edl.last[:timestamp] == start_ms
          audio_edl.last[:audios] = [audio]
        else
          audio_edl << { timestamp: start_ms, audios: [audio] }
        end

        audio_edl << { timestamp: end_ms, audios: [] }
      end

      if audio_edl.last[:timestamp] < meeting_duration_ms
        audio_edl << { timestamp: meeting_duration_ms, audios: [] }
      end

      audio_edl
    end

    def self.media_file_audio_windows(events, initial_timestamp)
      windows = []
      BigBlueButton::Events.get_start_and_stop_media_file_events(events).each do |segment|
        windows.concat(media_file_segment_windows(segment, initial_timestamp))
      end
      windows
    end

    def self.media_file_segment_windows(segment, initial_timestamp)
      non_unity_rate = segment[:updates].map { |update| update[:rate] }.find { |rate| rate != 1.0 }
      if non_unity_rate
        BigBlueButton.logger.warn(
          "Media file #{segment[:media_file_id]} played at rate #{non_unity_rate}; the video recording renders its audio at 1x"
        )
      end

      windows = []
      current_start_ms = segment[:start_timestamp] - initial_timestamp
      current_offset_ms = 0
      running = true

      segment[:updates].sort_by { |update| update[:timestamp] }.each do |update|
        timestamp_ms = update[:timestamp] - initial_timestamp
        update_running = update[:state].nil? ? update[:status] != 'pause' : update[:state] == 1

        if update_running
          if !running
            current_start_ms = timestamp_ms
            current_offset_ms = (update[:time] * 1000).round
            running = true
          elsif update[:status] == 'seek'
            windows << {
              media_file_id: segment[:media_file_id],
              start_ms: current_start_ms,
              end_ms: timestamp_ms,
              offset_ms: current_offset_ms
            }
            current_start_ms = timestamp_ms
            current_offset_ms = (update[:time] * 1000).round
          end
        elsif running
          windows << {
            media_file_id: segment[:media_file_id],
            start_ms: current_start_ms,
            end_ms: timestamp_ms,
            offset_ms: current_offset_ms
          }
          running = false
        end
      end

      if running
        windows << {
          media_file_id: segment[:media_file_id],
          start_ms: current_start_ms,
          end_ms: segment[:stop_timestamp] - initial_timestamp,
          offset_ms: current_offset_ms
        }
      end

      windows
    end

    def self.media_file_audio_source(archive_dir, media_file_id)
      filename = Dir.glob("#{archive_dir}/media/#{media_file_id}/#{media_file_id}.*").first
      if filename.nil?
        BigBlueButton.logger.warn("Media file #{media_file_id} was played but is not in the archive")
        return nil
      end

      begin
        info = BigBlueButton::EDL::Audio.audio_info(filename)
      rescue StandardError => e
        BigBlueButton.logger.warn("Media file #{media_file_id} in the archive could not be read: #{e}")
        return nil
      end

      if info[:audio].nil? || info[:duration].to_i <= 0
        BigBlueButton.logger.warn("Media file #{media_file_id} in the archive has no playable audio")
        return nil
      end

      { filename: filename, duration_ms: info[:duration].to_i }
    end

    private_class_method :media_file_audio_windows, :media_file_segment_windows, :media_file_audio_source

  end
end
