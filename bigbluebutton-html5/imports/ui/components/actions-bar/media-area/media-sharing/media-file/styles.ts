import styled, { css } from 'styled-components';
import Dropzone from 'react-dropzone';
import { BBButton, spacingSmall, spacingSmallMedium } from '@bigbluebutton/bbb-ui-components-react';
import IconButton from '@mui/material/IconButton';
import Icon from '/imports/ui/components/common/icon/component';
import {
  borderSize,
  borderRadiusRounded,
} from '/imports/ui/stylesheets/styled-components/general';
import {
  fontSizeBase,
  fontSizeSmall,
  fontSizeSmaller,
  headingsFontWeight,
  textFontWeight,
} from '/imports/ui/stylesheets/styled-components/typography';
import {
  appsPanelTextColor,
  colorDanger,
  colorGrayLight,
  colorGrayUserListToolbar,
  colorLink,
  colorOffWhite,
  colorPrimary,
  colorText,
} from '/imports/ui/stylesheets/styled-components/palette';

const Container = styled.div`
  display: flex;
  flex-direction: column;
  gap: 1rem;
  padding: 0 1.5rem 1rem;
  width: 100%;
  box-sizing: border-box;
  text-align: left;
`;

// The upload view is a column that fits the media sharing modal: the footer button keeps its
// height and everything above it scrolls. Mirrors the 4.0.8 presentation UploadModal.
const UploadModal = styled.div`
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
`;

// Everything between the sub-header and the footer scrolls as one area, so a long list keeps
// the footer button in view on a short viewport.
const UploadScrollArea = styled.div`
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
`;

// The picker is react-dropzone's own root, so drag and drop stay the library's gesture and
// the same root takes focus, Enter and Space before opening the native picker.
const DropzoneRoot = styled(Dropzone)<{ $hasError?: boolean }>`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: ${spacingSmall};
  width: 100%;
  box-sizing: border-box;
  padding: 1.25rem 1rem;
  border: 1px dashed ${({ $hasError }) => ($hasError ? colorDanger : colorPrimary)};
  border-radius: ${borderRadiusRounded};
  background-color: transparent;
  cursor: pointer;
  text-align: center;

  &:hover {
    border-style: solid;
    background-color: ${colorGrayUserListToolbar};
  }

  &:focus-within {
    border-style: solid;
    background-color: ${colorGrayUserListToolbar};
    box-shadow: 0 0 0 ${borderSize} ${colorPrimary};
  }

  &:focus-visible {
    outline: ${borderSize} solid ${colorPrimary};
    outline-offset: 2px;
  }

  &.isDragActive {
    border-style: solid;
    background-color: ${colorGrayUserListToolbar};
  }

  &[aria-disabled="true"] {
    cursor: not-allowed;
    opacity: 0.5;
    pointer-events: none;
  }
`;

const DropPrompt = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.25rem;
`;

const ChooseFile = styled.span`
  color: ${colorLink};
  font-size: ${fontSizeSmall};
  font-weight: ${headingsFontWeight};
  text-decoration: underline;
`;

const DropHint = styled.span`
  color: ${appsPanelTextColor};
  font-size: ${fontSizeSmaller};
`;

const SelectedFile = styled.div`
  display: flex;
  align-items: baseline;
  justify-content: center;
  flex-wrap: wrap;
  gap: ${spacingSmall};
  max-width: 100%;
  min-width: 0;
`;

const SelectedFileName = styled.span`
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: ${colorText};
  font-size: ${fontSizeSmall};
  font-weight: ${headingsFontWeight};
`;

const SelectedFileSize = styled.span`
  flex: 0 0 auto;
  color: ${appsPanelTextColor};
  font-size: ${fontSizeSmaller};
  white-space: nowrap;
`;

const LimitsText = styled.span`
  color: ${appsPanelTextColor};
  font-size: ${fontSizeSmaller};
  line-height: 1.35;
`;

const ProgressWrapper = styled.div`
  display: flex;
  align-items: center;
  gap: ${spacingSmall};
`;

const ProgressTrack = styled.div`
  flex: 1 1 auto;
  height: 0.5rem;
  background-color: ${colorGrayLight};
  border-radius: ${borderRadiusRounded};
  overflow: hidden;
`;

const ProgressFill = styled.div<{ $percent: number }>`
  height: 100%;
  width: ${({ $percent }) => `${$percent}%`};
  background-color: ${colorPrimary};
`;

const ErrorText = styled.p`
  margin: 0;
  color: ${colorDanger};
  font-size: ${fontSizeSmall};
  font-weight: ${headingsFontWeight};
  line-height: 1.35;
`;

const ListSection = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${spacingSmall};
  min-width: 0;
`;

const ListTitle = styled.h3`
  margin: 0;
  color: ${colorText};
  font-size: ${fontSizeBase};
  font-weight: ${headingsFontWeight};
`;

const ListMessage = styled.p`
  margin: 0;
  color: ${appsPanelTextColor};
  font-size: ${fontSizeSmaller};
  line-height: 1.35;
`;

const ListErrorBlock = styled.div`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: ${spacingSmall};
`;

const RetryButton = styled(BBButton)`
  align-self: flex-start;
`;

const FileList = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: ${spacingSmall};
  min-width: 0;
  overflow-y: auto;
`;

const FileInfo = styled.div`
  display: flex;
  align-items: center;
  gap: ${spacingSmall};
  flex: 1 1 auto;
  min-width: 0;
`;

const FileIcon = styled(Icon)`
  display: inline-block;
  flex: 0 0 auto;
  width: 1.25em;
  height: 1em;
  font-size: 1.125rem;
  color: ${colorPrimary};
`;

const FileText = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  flex: 1 1 auto;
  min-width: 0;
`;

const FileRowName = styled.span`
  min-width: 0;
  color: ${colorText};
  font-size: ${fontSizeSmall};
  font-weight: ${textFontWeight};
  line-height: 1.3;
  overflow: hidden;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow-wrap: anywhere;
`;

const FileRowMeta = styled.span`
  color: ${appsPanelTextColor};
  font-size: ${fontSizeSmaller};
  white-space: nowrap;
`;

const FileRowActions = styled.div`
  display: flex;
  align-items: center;
  gap: ${spacingSmall};
  flex: 0 0 auto;
`;

const PlayButton = styled(BBButton)`
  min-height: 44px;
`;

const RemoveButton = styled(IconButton)`
  width: 44px;
  height: 44px;
  min-width: 44px;
  padding: 10px;
  box-sizing: border-box;
  color: ${appsPanelTextColor};

  &:hover {
    color: ${colorDanger};
    background-color: transparent;
  }

  &:focus-visible {
    outline: ${borderSize} solid ${colorPrimary};
    outline-offset: 2px;
  }
`;

// The row keeps the desktop single line: info takes the free width and the actions stay at
// the end. On the mobile modal the media-sharing modal narrows to min(26.25rem, 92%), so the actions move
// to their own row below the info.
const FileRow = styled.li<{ $stacked?: boolean }>`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${spacingSmallMedium};
  padding: ${spacingSmall} ${spacingSmallMedium};
  background-color: ${colorOffWhite};
  border-radius: ${borderRadiusRounded};
  min-width: 0;

  ${({ $stacked }) => $stacked && css`
    flex-wrap: wrap;
    align-items: flex-start;

    ${FileRowActions} {
      width: 100%;
      justify-content: flex-end;
    }
  `}
`;

export default {
  Container,
  UploadModal,
  UploadScrollArea,
  DropzoneRoot,
  DropPrompt,
  ChooseFile,
  DropHint,
  SelectedFile,
  SelectedFileName,
  SelectedFileSize,
  LimitsText,
  ProgressWrapper,
  ProgressTrack,
  ProgressFill,
  ErrorText,
  ListSection,
  ListTitle,
  ListMessage,
  ListErrorBlock,
  RetryButton,
  FileList,
  FileInfo,
  FileIcon,
  FileText,
  FileRowName,
  FileRowMeta,
  PlayButton,
  FileRowActions,
  RemoveButton,
  FileRow,
};
