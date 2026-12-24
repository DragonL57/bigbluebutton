package org.bigbluebutton.presentation

import org.bigbluebutton.api.util.UnitSpec

/**
 * The upload gate accepts audio containers only. A regression here re-opens video
 * uploads or refuses a valid phone recording before the browser ever sees the error.
 */
class MediaFileTypesTest extends UnitSpec {

  it should "accept the audio whitelist extensions regardless of case" in {
    List("mp3", "m4a", "aac", "ogg", "wav").foreach { extension =>
      assert(MediaFileTypes.isSupportedExtension(extension), extension)
      assert(MediaFileTypes.isSupportedExtension(extension.toUpperCase), extension.toUpperCase)
    }
  }

  it should "reject video and unknown extensions" in {
    List("mp4", "webm", "m4v", "mov", "mp3.exe", "").foreach { extension =>
      assert(!MediaFileTypes.isSupportedExtension(extension), extension)
    }
    assert(!MediaFileTypes.isSupportedExtension(null))
  }

  it should "match each accepted extension to every mime type the detector returns" in {
    val pairs = List(
      ("mp3", "audio/mpeg"),
      ("m4a", "audio/mp4"),
      ("m4a", "video/mp4"),
      ("m4a", "video/quicktime"),
      ("aac", "audio/aac"),
      ("aac", "audio/x-aac"),
      ("ogg", "audio/ogg"),
      ("ogg", "audio/vorbis"),
      ("ogg", "application/ogg"),
      ("wav", "audio/wav"),
      ("wav", "audio/vnd.wave"),
    )
    pairs.foreach { case (extension, mime) =>
      assert(MediaFileTypes.isMediaFileMimeTypeValid(mime, extension), s"$extension $mime")
      assert(MediaFileTypes.isMediaFileMimeTypeValid(mime.toUpperCase, extension.toUpperCase), s"$extension $mime")
    }
  }

  it should "reject a detected mime type that does not belong to the extension" in {
    assert(!MediaFileTypes.isMediaFileMimeTypeValid("video/webm", "m4a"))
    assert(!MediaFileTypes.isMediaFileMimeTypeValid("audio/mpeg", "m4a"))
    assert(!MediaFileTypes.isMediaFileMimeTypeValid("video/mp4", "mp3"))
    assert(!MediaFileTypes.isMediaFileMimeTypeValid("", "mp3"))
    assert(!MediaFileTypes.isMediaFileMimeTypeValid(null, "mp3"))
    assert(!MediaFileTypes.isMediaFileMimeTypeValid("audio/mpeg", null))
  }

  it should "advertise no video/webm mime type" in {
    assert(!MediaFileTypes.getValidMimeTypes.contains("video/webm"))
    assert(MediaFileTypes.getValidMimeTypes.contains("audio/mpeg"))
    assert(MediaFileTypes.getValidMimeTypes.contains("video/quicktime"))
  }
}
