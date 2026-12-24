package org.bigbluebutton.web.controllers

import grails.testing.web.controllers.ControllerUnitTest
import org.bigbluebutton.api.MeetingService
import org.bigbluebutton.api.domain.Meeting
import org.bigbluebutton.api.messaging.messages.MediaUploadToken
import org.bigbluebutton.presentation.messages.MediaFileUploadedMessage
import org.bigbluebutton.web.services.MediaService
import org.grails.plugins.testing.GrailsMockMultipartFile
import spock.lang.Specification

/**
 * A refused upload must report the failure with the token's mediaFileId rather
 * than throwing a MissingPropertyException before the id is read from the token.
 */
class MediaControllerUploadFailureSpec extends Specification implements ControllerUnitTest<MediaController> {

  static final String AUTHZ_TOKEN = "media-upload-authz-token"
  static final String MEETING_ID = "183f0bf3a0982a127bdb8161e0c44eb696b3e75c-1531155809613"
  static final String MEDIA_FILE_ID = "1798116795742-g6jjj5vd810h"

  MeetingService meetingService
  MediaService mediaService

  def setup() {
    meetingService = Mock(MeetingService)
    mediaService = Mock(MediaService)
    controller.meetingService = meetingService
    controller.mediaService = mediaService
    meetingService.consumeMediaUploadToken(AUTHZ_TOKEN) >>
      new MediaUploadToken(MEDIA_FILE_ID, AUTHZ_TOKEN, "clip.mp4", MEETING_ID)
    meetingService.getNotEndedMeetingWithId(MEETING_ID) >>
      new Meeting.Builder("ext-id", MEETING_ID, System.currentTimeMillis()).build()
    params.authzToken = AUTHZ_TOKEN
    params.conference = MEETING_ID
    request.requestURI = "/bigbluebutton/media/${AUTHZ_TOKEN}/upload"
  }

  def "an unsupported extension reports a failed upload with the token's mediaFileId"() {
    given:
    request.addFile(new GrailsMockMultipartFile("fileUpload", "clip.mp4", "video/mp4", new byte[16]))

    when:
    controller.upload()

    then:
    response.status == 415
    response.contentAsString == "unsupported-extension"
    1 * meetingService.sendMediaFileUploaded({ MediaFileUploadedMessage m ->
      m.mediaFileId == MEDIA_FILE_ID
        && m.filename == "clip.mp4"
        && m.meetingId == MEETING_ID
        && m.errorMsgKey == "media.upload.unsupportedFormat"
    })
  }
}
