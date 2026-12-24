import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { IntlShape, defineMessages } from 'react-intl';
import { useMutation, useSubscription } from '@apollo/client';
import { BBButton } from '@bigbluebutton/bbb-ui-components-react';
import logger from '/imports/startup/client/logger';
import getSizeWithUnit from '/imports/utils/getSizeWithUnit';
import ModalStyled from '../styles';
import Styled from './styles';
import UploadArea from './upload-area';
import FileList, { MediaFileRow } from './file-list';
import { MediaFileUploadError, uploadMediaFile } from './service';
import { removeMediaFileMutation, startMediaFileMutation } from './mutation';
import { getMediaFiles } from './queries';

// A coarse pointer is a touch-first device, which has no drag and drop: offering it there is a
// hint for a gesture the user cannot make.
const CAN_DROP_FILES = !window.matchMedia('(pointer: coarse)').matches;

interface MediaFileViewProps {
  intl: IntlShape;
  isMobile: boolean;
  onActionCompleted: () => void;
}

const mediaFileSettings = () => window.meetingClientSettings.public.mediaFile;

const intlMessages = defineMessages({
  limits: {
    id: 'app.mediaFile.upload.limits',
    description: 'Accepted audio file types and size limit',
  },
  uploadButton: {
    id: 'app.mediaFile.upload.button',
    description: 'Starts the upload and the playback',
  },
  cancel: {
    id: 'app.mediaFile.upload.cancel',
    description: 'Aborts the upload in flight and returns to the form',
  },
  errorWrongType: {
    id: 'app.mediaFile.error.wrongType',
    description: 'The chosen file type is not accepted',
  },
  errorTooLarge: {
    id: 'app.mediaFile.error.tooLarge',
    description: 'The chosen file is over the size limit',
  },
  errorUploadFailed: {
    id: 'app.mediaFile.error.uploadFailed',
    description: 'The upload failed and can be retried',
  },
  errorConnectionLost: {
    id: 'app.mediaFile.error.connectionLost',
    description: 'The upload could not reach the server',
  },
  errorListFailed: {
    id: 'app.mediaFile.error.listFailed',
    description: 'An action on the audio file list failed',
  },
});

const extensionOf = (filename: string): string => {
  const dot = filename.lastIndexOf('.');
  return dot >= 0 ? filename.slice(dot).toLowerCase() : '';
};

const MediaFileView: React.FC<MediaFileViewProps> = ({
  intl,
  isMobile,
  onActionCompleted,
}) => {
  const {
    uploadEndpoint,
    mirroredFromBBBCore: { uploadSizeMax },
    uploadValidMimeTypes,
  } = mediaFileSettings();

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [uploadErrorMessage, setUploadErrorMessage] = useState<string | null>(null);
  const [listActionError, setListActionError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  const controllersRef = useRef<Set<AbortController>>(new Set());

  const abortUploads = useCallback(() => {
    controllersRef.current.forEach((controller) => controller.abort());
    controllersRef.current.clear();
    abortRef.current = null;
  }, []);
  const [startMediaFile] = useMutation(startMediaFileMutation);
  const [removeMediaFile] = useMutation(removeMediaFileMutation);
  const {
    data,
    loading,
    error: listError,
    restart: restartList,
  } = useSubscription(getMediaFiles);

  // The list is live: a subscription keeps it in step with uploads and removals in the meeting.
  useEffect(() => {
    if (!listError) return;
    logger.error({
      logCode: 'media_file_list',
      extraInfo: { error: listError },
    }, 'Could not read the list of audio files');
  }, [listError]);

  // Cancel, back, close and unmount all stop the request in flight, including the token poll.
  useEffect(() => () => {
    mountedRef.current = false;
    abortUploads();
  }, [abortUploads]);

  const files: MediaFileRow[] = data?.mediaFile ?? [];

  const acceptedExtensions = useMemo(
    () => uploadValidMimeTypes.map((entry: { extension: string }) => entry.extension),
    [uploadValidMimeTypes],
  );
  const accept = useMemo(
    () => uploadValidMimeTypes
      .map((entry: { extension: string, mime: string }) => `${entry.extension},${entry.mime}`)
      .join(','),
    [uploadValidMimeTypes],
  );
  const limitsText = intl.formatMessage(intlMessages.limits, {
    types: acceptedExtensions.join(', '),
    size: getSizeWithUnit(uploadSizeMax),
  });

  const validateFile = useCallback((file: File): string | null => {
    if (!acceptedExtensions.includes(extensionOf(file.name))) {
      return intl.formatMessage(intlMessages.errorWrongType);
    }
    if (file.size > uploadSizeMax) {
      return intl.formatMessage(intlMessages.errorTooLarge, { size: getSizeWithUnit(uploadSizeMax) });
    }
    return null;
  }, [acceptedExtensions, uploadSizeMax, intl]);

  const chooseFile = useCallback((file: File) => {
    setSelectedFile(file);
    setUploadErrorMessage(null);
  }, []);
  const fileError = selectedFile ? validateFile(selectedFile) : null;

  // Removal deletes the row and the stored file, so the row goes from the list and a player
  // showing that file stops for everyone.
  const removeFile = useCallback((mediaFileId: string) => {
    removeMediaFile({ variables: { mediaFileId } }).then(() => {
      if (mountedRef.current) setListActionError(null);
    }).catch((error) => {
      if (!mountedRef.current) return;
      logger.error({
        logCode: 'media_file_service',
        extraInfo: { error },
      }, 'Could not remove the audio file');
      setListActionError(intl.formatMessage(intlMessages.errorListFailed));
    });
  }, [removeMediaFile, intl]);

  const playFile = useCallback((mediaFileId: string) => {
    startMediaFile({ variables: { mediaFileId } }).then(() => {
      if (!mountedRef.current) return;
      setListActionError(null);
      onActionCompleted();
    }).catch((error) => {
      if (!mountedRef.current) return;
      logger.error({
        logCode: 'media_file_service',
        extraInfo: { error },
      }, 'Could not start the audio player');
      setListActionError(intl.formatMessage(intlMessages.errorListFailed));
    });
  }, [startMediaFile, onActionCompleted, intl]);

  const uploadFailureMessage = useCallback((error: unknown): string | null => {
    if (!(error instanceof MediaFileUploadError)) {
      return intl.formatMessage(intlMessages.errorUploadFailed);
    }
    switch (error.tag) {
      case 'http-status':
        return error.status === 413
          ? intl.formatMessage(intlMessages.errorTooLarge, { size: getSizeWithUnit(uploadSizeMax) })
          : intl.formatMessage(intlMessages.errorUploadFailed);
      case 'token-timeout':
      case 'network':
        return intl.formatMessage(intlMessages.errorConnectionLost);
      case 'token-refused':
        return intl.formatMessage(intlMessages.errorUploadFailed);
      default:
        return intl.formatMessage(intlMessages.errorUploadFailed);
    }
  }, [intl, uploadSizeMax]);

  const handleUploadAndPlay = () => {
    if (!selectedFile || fileError) return;

    setUploadErrorMessage(null);
    setProgress(0);
    const controller = new AbortController();
    abortRef.current = controller;
    controllersRef.current.add(controller);
    let keepController = false;

    uploadMediaFile(
      selectedFile,
      uploadEndpoint,
      (percent) => {
        if (mountedRef.current) setProgress(percent);
      },
      controller.signal,
    )
      .then(({ mediaFileId }) => {
        if (!mountedRef.current) return;
        setSelectedFile(null);
        playFile(mediaFileId);
      })
      .catch((error: unknown) => {
        if (!mountedRef.current) return;
        // A deliberate cancel restores the form without logging or an alert.
        if (error instanceof MediaFileUploadError && error.tag === 'abort') return;
        keepController = error instanceof MediaFileUploadError && error.tag === 'token-timeout';
        logger.error({
          logCode: 'media_file_service',
          extraInfo: { error },
        }, 'Audio file upload failed');
        const message = uploadFailureMessage(error);
        if (message) setUploadErrorMessage(message);
      })
      .finally(() => {
        if (!keepController) controllersRef.current.delete(controller);
        if (abortRef.current === controller) abortRef.current = null;
        if (mountedRef.current) setProgress(null);
      });
  };

  const uploading = progress !== null;

  return (
    <>
      <Styled.UploadModal>
        <Styled.UploadScrollArea>
          <Styled.Container>
            <UploadArea
              intl={intl}
              accept={accept}
              limitsText={limitsText}
              selectedFile={selectedFile}
              selectedSize={selectedFile ? getSizeWithUnit(selectedFile.size) : null}
              dropHintVisible={CAN_DROP_FILES}
              progress={progress}
              uploading={uploading}
              errorMessage={fileError ?? uploadErrorMessage}
              onFileChosen={chooseFile}
            />
            <FileList
              intl={intl}
              files={files}
              loading={loading}
              listError={Boolean(listError)}
              isMobile={isMobile}
              disabled={uploading}
              actionError={listActionError}
              onRetry={() => {
                setListActionError(null);
                restartList();
              }}
              onPlay={playFile}
              onRemove={removeFile}
            />
          </Styled.Container>
        </Styled.UploadScrollArea>
        <ModalStyled.FooterContainer>
          <BBButton
            dataTest={uploading ? 'cancelMediaFileUpload' : 'uploadMediaFile'}
            label={intl.formatMessage(uploading ? intlMessages.cancel : intlMessages.uploadButton)}
            variant="primary"
            color={uploading ? 'danger' : undefined}
            disabled={!uploading && (!selectedFile || fileError !== null)}
            onClick={uploading ? abortUploads : handleUploadAndPlay}
            fullWidth
          />
        </ModalStyled.FooterContainer>
      </Styled.UploadModal>
    </>
  );
};

export default MediaFileView;
