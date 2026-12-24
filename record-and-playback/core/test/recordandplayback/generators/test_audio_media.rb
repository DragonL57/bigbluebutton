# frozen_string_literal: true

require 'minitest/autorun'
require 'nokogiri'
require 'tmpdir'
require 'fileutils'
require 'digest'

require 'recordandplayback'

class CapturingLogger
  attr_reader :warnings, :infos, :debugs

  def initialize
    @warnings = []
    @infos = []
    @debugs = []
  end

  def warn(message)
    @warnings << message
  end

  def info(message)
    @infos << message
  end

  def debug(message)
    @debugs << message
  end

  def error(message)
    @warnings << message
  end
end

class TestAudioMediaEvents < Minitest::Test
  SAMPLE_RATE = 48_000
  PRESENT_AMPLITUDE = 0.05
  ABSENT_AMPLITUDE = 0.03
  ENCODE_FORMAT = {
    mimetype: 'video/mp4',
    extension: 'm4v',
    parameters: [
      ['-c:v', 'copy', '-c:a', 'aac', '-b:a', '128K', '-f', 'mp4', '-movflags', 'faststart']
    ],
    postprocess: []
  }.freeze

  def setup
    skip 'ffmpeg is not installed' unless system('ffmpeg', '-version', out: File::NULL, err: File::NULL)

    @archive = Dir.mktmpdir
    @logger = CapturingLogger.new
    BigBlueButton.logger = @logger
    FileUtils.mkdir_p("#{@archive}/media")
  end

  def teardown
    FileUtils.rm_rf(@archive) if @archive
  end

  def test_continuous_play
    write_wav('media-a', 10)
    edl = media_edl(
      events_xml(
        unrelated_event(1000),
        media_start(2000, 'media-a'),
        media_stop(8000),
        unrelated_event(10_000)
      )
    )

    assert_equal(
      [
        { timestamp: 0, audios: [] },
        { timestamp: 1000, audios: [{ filename: media_path('media-a'), timestamp: 0 }] },
        { timestamp: 7000, audios: [] },
        { timestamp: 9000, audios: [] }
      ],
      edl
    )
    assert_no_original_duration(edl)
    assert_strictly_increasing(edl)
  end

  def test_pause_then_resume_uses_reported_source_offset
    write_wav('media-a', 10)
    edl = media_edl(
      events_xml(
        unrelated_event(1000),
        media_start(2000, 'media-a'),
        media_update(5000, 3.0, 'pause', 0),
        media_update(7000, 3.0, 'play', 1),
        media_stop(10_000),
        unrelated_event(12_000)
      )
    )

    assert_equal(
      [
        { timestamp: 0, audios: [] },
        { timestamp: 1000, audios: [{ filename: media_path('media-a'), timestamp: 0 }] },
        { timestamp: 4000, audios: [] },
        { timestamp: 6000, audios: [{ filename: media_path('media-a'), timestamp: 3000 }] },
        { timestamp: 9000, audios: [] },
        { timestamp: 11_000, audios: [] }
      ],
      edl
    )
  end

  def test_seek_while_running_coalesces_the_boundary
    write_wav('media-a', 10)
    edl = media_edl(
      events_xml(
        unrelated_event(1000),
        media_start(2000, 'media-a'),
        media_update(5000, 5.0, 'seek', 1),
        media_stop(9000),
        unrelated_event(10_000)
      )
    )

    assert_equal(
      [
        { timestamp: 0, audios: [] },
        { timestamp: 1000, audios: [{ filename: media_path('media-a'), timestamp: 0 }] },
        { timestamp: 4000, audios: [{ filename: media_path('media-a'), timestamp: 5000 }] },
        { timestamp: 8000, audios: [] },
        { timestamp: 9000, audios: [] }
      ],
      edl
    )
    assert_strictly_increasing(edl)
    assert_no_original_duration(edl)
  end

  def test_stop_event_clips_window_and_silences_after
    write_wav('media-a', 10)
    edl = media_edl(
      events_xml(
        unrelated_event(1000),
        media_start(2000, 'media-a'),
        media_update(3000, 1.0, 'play', 1),
        media_stop(6000),
        unrelated_event(9000)
      )
    )

    assert_equal(
      [
        { timestamp: 0, audios: [] },
        { timestamp: 1000, audios: [{ filename: media_path('media-a'), timestamp: 0 }] },
        { timestamp: 5000, audios: [] },
        { timestamp: 8000, audios: [] }
      ],
      edl
    )
  end

  def test_meeting_end_without_stop_closes_the_last_window
    write_wav('media-a', 10)
    edl = media_edl(
      events_xml(
        unrelated_event(1000),
        media_start(2000, 'media-a'),
        media_update(4000, 1.0, 'play', 1),
        unrelated_event(8000)
      )
    )

    assert_equal(
      [
        { timestamp: 0, audios: [] },
        { timestamp: 1000, audios: [{ filename: media_path('media-a'), timestamp: 0 }] },
        { timestamp: 7000, audios: [] }
      ],
      edl
    )
    assert_strictly_increasing(edl)
  end

  def test_duration_clip_after_a_resume_offset
    write_wav('media-a', 5)
    edl = media_edl(
      events_xml(
        unrelated_event(1000),
        media_start(2000, 'media-a'),
        media_update(3000, 1.0, 'pause', 0),
        media_update(5000, 4.0, 'play', 1),
        media_stop(11_000),
        unrelated_event(12_000)
      )
    )

    assert_equal(
      [
        { timestamp: 0, audios: [] },
        { timestamp: 1000, audios: [{ filename: media_path('media-a'), timestamp: 0 }] },
        { timestamp: 2000, audios: [] },
        { timestamp: 4000, audios: [{ filename: media_path('media-a'), timestamp: 4000 }] },
        { timestamp: 5000, audios: [] },
        { timestamp: 11_000, audios: [] }
      ],
      edl
    )
  end

  def test_offset_past_file_end_is_dropped
    write_wav('media-a', 2)
    edl = media_edl(
      events_xml(
        unrelated_event(1000),
        media_start(2000, 'media-a'),
        media_update(4000, 1.0, 'pause', 0),
        media_update(5000, 10.0, 'play', 1),
        unrelated_event(8000)
      )
    )

    assert_equal(
      [
        { timestamp: 0, audios: [] },
        { timestamp: 1000, audios: [{ filename: media_path('media-a'), timestamp: 0 }] },
        { timestamp: 3000, audios: [] },
        { timestamp: 7000, audios: [] }
      ],
      edl
    )
  end

  def test_missing_archive_file_warns_and_skips
    edl = media_edl(
      events_xml(
        unrelated_event(1000),
        media_start(2000, 'missing'),
        media_stop(6000),
        unrelated_event(8000)
      )
    )

    assert_empty(edl)
    assert(@logger.warnings.any? { |warning| warning.include?('missing') },
           'expected a warning naming the missing media file')
  end

  def test_corrupt_archive_file_warns_and_skips
    FileUtils.mkdir_p("#{@archive}/media/corrupt")
    File.write("#{@archive}/media/corrupt/corrupt.wav", 'not audio')
    edl = media_edl(
      events_xml(
        unrelated_event(1000),
        media_start(2000, 'corrupt'),
        media_stop(6000),
        unrelated_event(8000)
      )
    )

    assert_empty(edl)
    assert(@logger.warnings.any? { |warning| warning.include?('corrupt') },
           'expected a warning naming the corrupt media file')
  end

  def test_all_unplayable_windows_return_empty
    write_wav('empty', 0)
    edl = media_edl(
      events_xml(
        unrelated_event(1000),
        media_start(2000, 'missing'),
        media_stop(4000),
        media_start(5000, 'empty'),
        media_stop(7000),
        unrelated_event(9000)
      )
    )

    assert_empty(edl)
    assert(@logger.warnings.any? { |warning| warning.include?('missing') })
    assert(@logger.warnings.any? { |warning| warning.include?('empty') })
  end

  def test_no_events_returns_empty
    edl = media_edl(
      events_xml(
        unrelated_event(1000),
        unrelated_event(5000)
      )
    )

    assert_empty(edl)
    assert_empty(@logger.warnings)
  end

  def test_rate_not_one_warns_once_per_segment_and_renders_at_one_x
    write_wav('media-a', 10)
    edl = media_edl(
      events_xml(
        unrelated_event(1000),
        media_start(2000, 'media-a'),
        media_update(4000, 1.0, 'play', 1, 1.5),
        media_update(5000, 2.0, 'seek', 1, 1.5),
        media_stop(8000),
        unrelated_event(9000)
      )
    )

    assert_equal(
      [
        { timestamp: 0, audios: [] },
        { timestamp: 1000, audios: [{ filename: media_path('media-a'), timestamp: 0 }] },
        { timestamp: 4000, audios: [{ filename: media_path('media-a'), timestamp: 2000 }] },
        { timestamp: 7000, audios: [] },
        { timestamp: 8000, audios: [] }
      ],
      edl
    )
    assert_equal(1, @logger.warnings.length)
    assert_includes(@logger.warnings.first, '1.5')
    assert_no_original_duration(edl)
  end

  def test_two_files_and_a_repeated_file
    write_wav('media-a', 10)
    write_wav('media-b', 10)
    edl = media_edl(
      events_xml(
        unrelated_event(1000),
        media_start(2000, 'media-a'),
        media_stop(5000),
        media_start(6000, 'media-b'),
        media_stop(9000),
        media_start(10_000, 'media-a'),
        media_stop(12_000),
        unrelated_event(13_000)
      )
    )

    assert_equal(
      [
        { timestamp: 0, audios: [] },
        { timestamp: 1000, audios: [{ filename: media_path('media-a'), timestamp: 0 }] },
        { timestamp: 4000, audios: [] },
        { timestamp: 5000, audios: [{ filename: media_path('media-b'), timestamp: 0 }] },
        { timestamp: 8000, audios: [] },
        { timestamp: 9000, audios: [{ filename: media_path('media-a'), timestamp: 0 }] },
        { timestamp: 11_000, audios: [] },
        { timestamp: 12_000, audios: [] }
      ],
      edl
    )
    assert_no_original_duration(edl)
  end

  def test_overlapping_start_without_stop_closes_previous_window_at_new_start
    write_wav('media-a', 10)
    write_wav('media-b', 10)
    edl = media_edl(
      events_xml(
        unrelated_event(1000),
        media_start(2000, 'media-a'),
        media_update(4000, 2.0, 'play', 1),
        media_start(5000, 'media-b'),
        media_stop(8000),
        unrelated_event(9000)
      )
    )

    assert_equal(
      [
        { timestamp: 0, audios: [] },
        { timestamp: 1000, audios: [{ filename: media_path('media-a'), timestamp: 0 }] },
        { timestamp: 4000, audios: [{ filename: media_path('media-b'), timestamp: 0 }] },
        { timestamp: 7000, audios: [] },
        { timestamp: 8000, audios: [] }
      ],
      edl
    )
    assert_strictly_increasing(edl)
    assert_no_original_duration(edl)
  end

  def test_missing_state_falls_back_to_status
    write_wav('media-a', 10)
    edl = media_edl(
      events_xml(
        unrelated_event(1000),
        media_start(2000, 'media-a'),
        media_update(4000, 2.0, 'pause', nil),
        media_update(6000, 2.0, 'play', nil),
        media_update(7000, 2.5, 'seek', nil),
        media_stop(9000),
        unrelated_event(10_000)
      )
    )

    assert_equal(
      [
        { timestamp: 0, audios: [] },
        { timestamp: 1000, audios: [{ filename: media_path('media-a'), timestamp: 0 }] },
        { timestamp: 3000, audios: [] },
        { timestamp: 5000, audios: [{ filename: media_path('media-a'), timestamp: 2000 }] },
        { timestamp: 6000, audios: [{ filename: media_path('media-a'), timestamp: 2500 }] },
        { timestamp: 8000, audios: [] },
        { timestamp: 9000, audios: [] }
      ],
      edl
    )
  end

  def test_state_zero_pauses_despite_play_status
    write_wav('media-a', 10)
    edl = media_edl(
      events_xml(
        unrelated_event(1000),
        media_start(2000, 'media-a'),
        media_update(4000, 2.0, 'play', 0),
        media_update(7000, 2.0, 'play', 1),
        media_stop(9000),
        unrelated_event(10_000)
      )
    )

    assert_equal(
      [
        { timestamp: 0, audios: [] },
        { timestamp: 1000, audios: [{ filename: media_path('media-a'), timestamp: 0 }] },
        { timestamp: 3000, audios: [] },
        { timestamp: 6000, audios: [{ filename: media_path('media-a'), timestamp: 2000 }] },
        { timestamp: 8000, audios: [] },
        { timestamp: 9000, audios: [] }
      ],
      edl
    )
  end

  def test_state_one_keeps_running_despite_pause_status
    write_wav('media-a', 10)
    edl = media_edl(
      events_xml(
        unrelated_event(1000),
        media_start(2000, 'media-a'),
        media_update(4000, 1.0, 'pause', 1),
        media_stop(7000),
        unrelated_event(9000)
      )
    )

    assert_equal(
      [
        { timestamp: 0, audios: [] },
        { timestamp: 1000, audios: [{ filename: media_path('media-a'), timestamp: 0 }] },
        { timestamp: 6000, audios: [] },
        { timestamp: 8000, audios: [] }
      ],
      edl
    )
  end

  def test_create_video_audio_edl_keeps_media_audio_after_recording_marks
    write_silent_wav("#{@archive}/audio/voice.wav", 12)
    write_wav('media-a', 10)
    edl = BigBlueButton::AudioEvents.create_video_audio_edl(
      events_xml(
        unrelated_event(1000),
        voice_start_event(2000, '/var/freeswitch/meetings/voice.wav'),
        record_status_event(3000),
        media_start(5000, 'media-a'),
        media_stop(9000),
        record_status_event(11_000),
        unrelated_event(12_000)
      ),
      @archive
    )

    assert_equal([0, 2000, 6000, 8000], edl.map { |entry| entry[:timestamp] })
    voice_entry = edl.find { |entry| entry[:audios].any? { |audio| audio[:filename].end_with?('voice.wav') } }
    media_entry = edl.find { |entry| entry[:audios].any? { |audio| audio[:filename].end_with?('media-a.wav') } }

    refute_nil(voice_entry)
    refute_nil(media_entry)
    assert_equal(0, voice_entry[:timestamp])
    assert_equal(1000, voice_entry[:audios].find { |audio| audio[:filename].end_with?('voice.wav') }[:timestamp])
    assert_equal(2000, media_entry[:timestamp])
    assert_equal(0, media_entry[:audios].find { |audio| audio[:filename].end_with?('media-a.wav') }[:timestamp])
    refute(media_entry[:audios].find { |audio| audio[:filename].end_with?('media-a.wav') }.key?(:original_duration))
    stop_entry = edl.find { |entry| entry[:timestamp] == 6000 }
    refute(stop_entry[:audios].any? { |audio| audio[:filename].end_with?('media-a.wav') })
    assert_equal(
      [{ filename: "#{@archive}/audio/voice.wav", timestamp: 7000, original_duration: 10_000 }],
      stop_entry[:audios]
    )
    assert_empty(Array(edl.last[:audios]))
  end

  def test_render_mixes_uploaded_audio_at_recorded_windows
    generate_synthetic_archive
    edl = BigBlueButton::AudioEvents.create_video_audio_edl(synthetic_events(include_media: true), @archive)
    output = render(edl, "#{@dir_output}/mixed")
    samples = decode_pcm(output)

    assert_tone_present(samples, 1700, 2300, 1000)
    assert_tone_present(samples, 5100, 5400, 1000)
    assert_tone_present(samples, 7600, 7900, 1000)

    [[300, 800], [1100, 1400], [2800, 3300], [3700, 4300], [4600, 4900],
     [5700, 6300], [7100, 7400], [8100, 8400], [8600, 8900]].each do |start_ms, end_ms|
      assert_tone_absent(samples, start_ms, end_ms, 1000)
    end

    [[300, 800], [1700, 2300], [3700, 4300], [5700, 6300], [8600, 8900]].each do |start_ms, end_ms|
      assert_tone_present(samples, start_ms, end_ms, 440)
    end
  end

  def test_encode_keeps_video_frames_and_adds_uploaded_audio_to_mp4
    generate_synthetic_archive
    @dir_output = @dir_output || "#{@archive}/encoded"
    FileUtils.mkdir_p(@dir_output)

    with_media_edl = BigBlueButton::AudioEvents.create_video_audio_edl(
      synthetic_events(include_media: true), @archive
    )
    without_media_edl = BigBlueButton::AudioEvents.create_video_audio_edl(
      synthetic_events(include_media: false), @archive
    )
    with_audio = render(with_media_edl, "#{@dir_output}/with_audio")
    without_audio = render(without_media_edl, "#{@dir_output}/without_audio")
    video = make_solid_video("#{@dir_output}/solid.mp4")

    with_mp4 = BigBlueButton::EDL.encode(with_audio, video, ENCODE_FORMAT, "#{@dir_output}/with_media")
    without_mp4 = BigBlueButton::EDL.encode(without_audio, video, ENCODE_FORMAT, "#{@dir_output}/without_media")

    assert_equal(video_frame_hash(with_mp4), video_frame_hash(without_mp4))

    with_samples = decode_pcm(with_mp4)
    without_samples = decode_pcm(without_mp4)
    [[1800, 2200], [5150, 5350], [7650, 7850]].each do |start_ms, end_ms|
      assert_tone_present(with_samples, start_ms, end_ms, 1000)
      assert_tone_absent(without_samples, start_ms, end_ms, 1000)
    end
    [[3700, 4300], [8600, 8900]].each do |start_ms, end_ms|
      assert_tone_absent(with_samples, start_ms, end_ms, 1000)
    end
    [[300, 800], [3700, 4300], [8600, 8900]].each do |start_ms, end_ms|
      assert_tone_present(with_samples, start_ms, end_ms, 440)
      assert_tone_present(without_samples, start_ms, end_ms, 440)
    end
  end

  private

  def media_edl(events_xml, archive = @archive)
    BigBlueButton::AudioEvents.create_media_file_audio_edl(events_xml, archive)
  end

  def events_xml(*events)
    Nokogiri::XML("<recording>#{events.join}</recording>")
  end

  def media_start(timestamp, media_file_id)
    <<~XML
      <event timestamp="#{timestamp}" module="MEDIA-FILE" eventname="StartMediaPlayerRecordEvent">
        <mediaFileId>#{media_file_id}</mediaFileId>
      </event>
    XML
  end

  def media_update(timestamp, time, status, state = 1, rate = 1.0)
    state_xml = state.nil? ? '' : "<state>#{state}</state>"
    <<~XML
      <event timestamp="#{timestamp}" module="MEDIA-FILE" eventname="UpdateMediaPlayerRecordEvent">
        <time>#{time}</time><status>#{status}</status><rate>#{rate}</rate>#{state_xml}
      </event>
    XML
  end

  def media_stop(timestamp)
    <<~XML
      <event timestamp="#{timestamp}" module="MEDIA-FILE" eventname="StopMediaPlayerRecordEvent"/>
    XML
  end

  def voice_start_event(timestamp, filename)
    <<~XML
      <event timestamp="#{timestamp}" module="VOICE" eventname="StartRecordingEvent">
        <filename>#{filename}</filename>
      </event>
    XML
  end

  def record_status_event(timestamp)
    <<~XML
      <event timestamp="#{timestamp}" module="PARTICIPANT" eventname="RecordStatusEvent"/>
    XML
  end

  def unrelated_event(timestamp)
    <<~XML
      <event timestamp="#{timestamp}" module="PARTICIPANT" eventname="EndAndKickAllEvent"/>
    XML
  end

  def media_path(media_file_id)
    "#{@archive}/media/#{media_file_id}/#{media_file_id}.wav"
  end

  def write_wav(media_file_id, seconds)
    file = media_path(media_file_id)
    write_silent_wav(file, seconds)
    file
  end

  def write_silent_wav(path, seconds)
    FileUtils.mkdir_p(File.dirname(path))
    samples = ("\x00\x00".b * (8000 * seconds))
    header = 'RIFF'.b
    header << [36 + samples.bytesize].pack('V')
    header << 'WAVEfmt '.b
    header << [16, 1, 1, 8000, 16_000, 2, 16].pack('VvvVVvv')
    header << 'data'.b
    header << [samples.bytesize].pack('V')
    File.binwrite(path, header + samples)
    path
  end

  def assert_no_original_duration(edl)
    audios = edl.flat_map { |entry| entry[:audios] }
    refute(audios.any? { |audio| audio.key?(:original_duration) })
  end

  def assert_strictly_increasing(edl)
    edl.each_cons(2) do |previous, entry|
      assert_operator(entry[:timestamp], :>, previous[:timestamp])
    end
  end

  def generate_synthetic_archive
    @dir_output = "#{@archive}/output"
    FileUtils.mkdir_p(@dir_output)
    FileUtils.mkdir_p("#{@archive}/audio")
    FileUtils.mkdir_p("#{@archive}/media/media-a")

    voice_file = "#{@archive}/audio/voice.wav"
    assert(system('ffmpeg', '-v', 'error', '-y', '-f', 'lavfi',
                  '-i', 'aevalsrc=0.2*sin(2*PI*440*t):s=48000:d=9',
                  '-c:a', 'pcm_s16le', voice_file))

    media_file = media_path('media-a')
    expression = '0.4*sin(2*PI*1000*t)*(gte(t\,0.5)*lt(t\,1.5)+gte(t\,2.5)*lt(t\,3.0)+gte(t\,4.5)*lt(t\,5.0))'
    assert(system('ffmpeg', '-v', 'error', '-y', '-f', 'lavfi',
                  '-i', "aevalsrc=#{expression}:s=48000:d=6.5",
                  '-c:a', 'pcm_s16le', media_file))
  end

  def synthetic_events(include_media:)
    events = [voice_start_event(1000, '/var/freeswitch/meetings/voice.wav')]
    if include_media
      events << media_start(2000, 'media-a')
      events << media_update(4500, 2.5, 'pause', 0)
      events << media_update(5500, 2.0, 'play', 1)
      events << media_update(7500, 3.5, 'seek', 1)
      events << media_stop(9500)
    end
    events << unrelated_event(10_000)
    events_xml(*events)
  end

  def render(edl, basename)
    BigBlueButton.stub(:read_props, {}) do
      BigBlueButton::EDL::Audio.render(edl, basename)
    end
  end

  def make_solid_video(path)
    assert(system('ffmpeg', '-v', 'error', '-y', '-f', 'lavfi',
                  '-i', 'color=c=blue:s=160x90:r=24:d=9',
                  '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'ultrafast', path))
    path
  end

  def video_frame_hash(path)
    output = IO.popen(
      ['ffmpeg', '-v', 'error', '-i', path, '-map', '0:v:0', '-f', 'framemd5', '-'],
      'rb', err: File::NULL, &:read
    )
    refute_empty(output.lines.grep(/\A\d/))
    Digest::SHA256.hexdigest(output)
  end

  def decode_pcm(path)
    output = IO.popen(
      ['ffmpeg', '-v', 'error', '-i', path, '-vn', '-f', 's16le',
       '-acodec', 'pcm_s16le', '-ac', '1', '-ar', SAMPLE_RATE.to_s, '-'],
      'rb', err: File::NULL, &:read
    )
    output.unpack('s<*')
  end

  def tone_amplitude(samples, start_ms, end_ms, frequency)
    first = start_ms * SAMPLE_RATE / 1000
    last = end_ms * SAMPLE_RATE / 1000
    slice = samples[first...last] || []
    return 0.0 if slice.empty?

    omega = 2.0 * Math::PI * frequency / SAMPLE_RATE
    sin_sum = 0.0
    cos_sum = 0.0
    slice.each_with_index do |sample, index|
      angle = omega * (first + index)
      sin_sum += sample * Math.sin(angle)
      cos_sum += sample * Math.cos(angle)
    end
    (2.0 * Math.sqrt(sin_sum * sin_sum + cos_sum * cos_sum) / slice.length) / 32_768.0
  end

  def assert_tone_present(samples, start_ms, end_ms, frequency)
    amplitude = tone_amplitude(samples, start_ms, end_ms, frequency)
    assert_operator(amplitude, :>, PRESENT_AMPLITUDE,
                    "expected #{frequency} Hz at #{start_ms}..#{end_ms} ms, got #{amplitude}")
  end

  def assert_tone_absent(samples, start_ms, end_ms, frequency)
    amplitude = tone_amplitude(samples, start_ms, end_ms, frequency)
    assert_operator(amplitude, :<, ABSENT_AMPLITUDE,
                    "expected no #{frequency} Hz at #{start_ms}..#{end_ms} ms, got #{amplitude}")
  end
end
