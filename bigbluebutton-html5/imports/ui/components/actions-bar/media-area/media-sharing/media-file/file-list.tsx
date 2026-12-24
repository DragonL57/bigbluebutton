import React from 'react';
import { IntlShape, defineMessages } from 'react-intl';

import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import DeleteIcon from '@mui/icons-material/Delete';
import getSizeWithUnit from '/imports/utils/getSizeWithUnit';
import Styled from './styles';
import Icon from '/imports/ui/components/common/icon/component';

export interface MediaFileRow {
  mediaFileId: string;
  filename: string;
  contentType: string;
  fileSize: number;
  uploadedAt: string;
}

const intlMessages = defineMessages({
  listTitle: {
    id: 'app.mediaFile.list.title',
    description: 'Title of the list of audio files shared in this meeting',
  },
  listLoading: {
    id: 'app.mediaFile.list.loading',
    description: 'Named loading state for the audio file list',
  },
  listEmpty: {
    id: 'app.mediaFile.list.empty',
    description: 'Empty state of the audio file list',
  },
  listRetry: {
    id: 'app.mediaFile.list.retry',
    description: 'Retries reading the audio file list',
  },
  listPlay: {
    id: 'app.mediaFile.list.play',
    description: 'Plays an audio file that was uploaded before',
  },
  listRemove: {
    id: 'app.mediaFile.list.remove',
    description: 'Removes an uploaded audio file from the meeting',
  },
  listFailed: {
    id: 'app.mediaFile.error.listFailed',
    description: 'The audio file list could not be read or updated',
  },
});

interface FileListProps {
  intl: IntlShape;
  files: MediaFileRow[];
  loading: boolean;
  listError: boolean;
  actionError: string | null;
  isMobile: boolean;
  onRetry: () => void;
  onPlay: (mediaFileId: string) => void;
  onRemove: (mediaFileId: string) => void;
  disabled?: boolean;
}

const FileList: React.FC<FileListProps> = ({
  intl,
  files,
  loading,
  listError,
  actionError,
  isMobile,
  onRetry,
  onPlay,
  onRemove,
  disabled = false,
}) => (
  <Styled.ListSection>
    <Styled.ListHeader>
      <Styled.ListTitle>{intl.formatMessage(intlMessages.listTitle)}</Styled.ListTitle>
      {!loading && !listError && files.length > 0 && (
        <Styled.ListCount>{files.length}</Styled.ListCount>
      )}
    </Styled.ListHeader>

    {actionError && (
      <Styled.ErrorText role="alert">{actionError}</Styled.ErrorText>
    )}
    {loading && (
      <Styled.ListMessage role="status">
        {intl.formatMessage(intlMessages.listLoading)}
      </Styled.ListMessage>
    )}

    {!loading && listError && (
      <Styled.ListErrorBlock>
        <Styled.ErrorText role="alert">
          {intl.formatMessage(intlMessages.listFailed)}
        </Styled.ErrorText>
        <Styled.RetryButton
          dataTest="retryMediaFileList"
          label={intl.formatMessage(intlMessages.listRetry)}
          size="sm"
          onClick={onRetry}
        />
      </Styled.ListErrorBlock>
    )}

    {!loading && !listError && files.length === 0 && (
      <Styled.EmptyState>
        <Styled.EmptyIcon aria-hidden="true">
          <Icon iconName="listen-filled" />
        </Styled.EmptyIcon>
        <Styled.ListMessage>{intl.formatMessage(intlMessages.listEmpty)}</Styled.ListMessage>
      </Styled.EmptyState>
    )}

    {!loading && !listError && files.length > 0 && (
      <Styled.FileList>
        {files.map((file) => (
          <Styled.FileRow key={file.mediaFileId} $stacked={isMobile}>
            <Styled.FileInfo>
              <Styled.FileIcon iconName="listen-filled" />
              <Styled.FileText>
                <Styled.FileRowName title={file.filename}>{file.filename}</Styled.FileRowName>
                <Styled.FileRowMeta>{getSizeWithUnit(file.fileSize)}</Styled.FileRowMeta>
              </Styled.FileText>
            </Styled.FileInfo>
            <Styled.FileRowActions>
              <Styled.PlayButton
                dataTest={`playMediaFile-${file.mediaFileId}`}
                label={intl.formatMessage(intlMessages.listPlay)}
                ariaLabel={`${intl.formatMessage(intlMessages.listPlay)} ${file.filename}`}
                size="sm"
                disabled={disabled}
                iconStart={<PlayArrowIcon />}
                onClick={() => onPlay(file.mediaFileId)}
              />
              <Styled.RemoveButton
                size="small"
                disabled={disabled}
                aria-label={`${intl.formatMessage(intlMessages.listRemove)} ${file.filename}`}
                title={`${intl.formatMessage(intlMessages.listRemove)} ${file.filename}`}
                data-test={`removeMediaFile-${file.mediaFileId}`}
                onClick={() => onRemove(file.mediaFileId)}
              >
                <DeleteIcon fontSize="small" />
              </Styled.RemoveButton>
            </Styled.FileRowActions>
          </Styled.FileRow>
        ))}
      </Styled.FileList>
    )}
  </Styled.ListSection>
);

export default FileList;
