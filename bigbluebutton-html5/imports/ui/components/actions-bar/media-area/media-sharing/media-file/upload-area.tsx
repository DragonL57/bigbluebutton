import React, { useEffect, useRef } from 'react';
import { IntlShape, defineMessages } from 'react-intl';
import Dropzone from 'react-dropzone';
import Styled from './styles';
import Icon from '/imports/ui/components/common/icon/component';

const intlMessages = defineMessages({
  chooseFile: {
    id: 'app.mediaFile.upload.chooseFile',
    description: 'Picker prompt that opens the audio file picker',
  },
  dropHint: {
    id: 'app.mediaFile.upload.dropHint',
    description: 'Hint that the audio file can be dropped on the picker',
  },
  uploading: {
    id: 'app.mediaFile.upload.uploading',
    description: 'Upload progress label shown beside the percentage',
  },
});

interface UploadAreaProps {
  intl: IntlShape;
  accept: string;
  limitsText: string;
  selectedFile: File | null;
  selectedSize: string | null;
  dropHintVisible: boolean;
  progress: number | null;
  uploading: boolean;
  errorMessage: string | null;
  onFileChosen: (file: File) => void;
}

const UploadArea: React.FC<UploadAreaProps> = ({
  intl,
  accept,
  limitsText,
  selectedFile,
  selectedSize,
  dropHintVisible,
  progress,
  uploading,
  errorMessage,
  onFileChosen,
}) => {
  const dropzoneRef = useRef<Dropzone>(null);

  // react-dropzone v7's typings omit the root node its ref exposes, so the focus-in reads
  // that node directly instead of querying the document.
  const getDropzoneRoot = (): HTMLDivElement | null => {
    const dropzone = dropzoneRef.current as (Dropzone & { node?: HTMLDivElement }) | null;
    return dropzone?.node ?? null;
  };

  // Focus enters the picker when the audio sub-view opens; the parent modal owns restoring
  // focus to the opener when it closes.
  useEffect(() => {
    getDropzoneRoot()?.focus();
  }, []);

  const handleDrop = (acceptedFiles: File[], rejectedFiles: File[]) => {
    if (uploading) return;
    const file = acceptedFiles[0] ?? rejectedFiles[0];
    if (file) onFileChosen(file);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (uploading) return;
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    dropzoneRef.current?.open();
  };

  return (
    <>
      <Styled.DropzoneRoot
        ref={dropzoneRef}
        data-test="mediaFileDropArea"
        role="button"
        tabIndex={0}
        aria-label={intl.formatMessage(intlMessages.chooseFile)}
        aria-disabled={uploading}
        multiple={false}
        accept={accept}
        disabled={uploading}
        activeClassName="isDragActive"
        onDrop={handleDrop}
        onKeyDown={handleKeyDown}
        inputProps={{
          tabIndex: -1,
        }}
        $hasError={Boolean(errorMessage)}
      >
        <Styled.UploadGlyph aria-hidden="true">
          <Icon iconName="listen-filled" />
        </Styled.UploadGlyph>
        {selectedFile ? (
          <>
            <Styled.SelectedFile>
              <Styled.SelectedFileName title={selectedFile.name}>
                {selectedFile.name}
              </Styled.SelectedFileName>
              {selectedSize && (
                <Styled.SelectedFileSize>{selectedSize}</Styled.SelectedFileSize>
              )}
            </Styled.SelectedFile>
            <Styled.SelectedHint>
              {intl.formatMessage(intlMessages.chooseFile)}
            </Styled.SelectedHint>
          </>
        ) : (
          <Styled.DropPrompt>
            <Styled.ChooseFile>{intl.formatMessage(intlMessages.chooseFile)}</Styled.ChooseFile>
            {dropHintVisible && (
              <Styled.DropHint>{intl.formatMessage(intlMessages.dropHint)}</Styled.DropHint>
            )}
          </Styled.DropPrompt>
        )}
        <Styled.LimitsText>{limitsText}</Styled.LimitsText>
      </Styled.DropzoneRoot>

      {progress !== null && (
        <Styled.ProgressCard role="status" aria-live="polite">
          <Styled.ProgressHeader>
            <Styled.ProgressLabel>
              {intl.formatMessage(intlMessages.uploading)}
            </Styled.ProgressLabel>
            <Styled.ProgressPercent>{`${progress}%`}</Styled.ProgressPercent>
          </Styled.ProgressHeader>
          <Styled.ProgressTrack
            role="progressbar"
            aria-label={`${intl.formatMessage(intlMessages.uploading)} ${progress}%`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
          >
            <Styled.ProgressFill $percent={progress} />
          </Styled.ProgressTrack>
        </Styled.ProgressCard>
      )}

      {errorMessage && (
        <Styled.ErrorText role="alert">{errorMessage}</Styled.ErrorText>
      )}
    </>
  );
};

export default UploadArea;
