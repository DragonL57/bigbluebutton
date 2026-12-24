import styled, { css } from 'styled-components';
import Dropzone from 'react-dropzone';
import { BBButton, spacingSmall, spacingSmallMedium } from '@bigbluebutton/bbb-ui-components-react';
import IconButton from '@mui/material/IconButton';
import Icon from '/imports/ui/components/common/icon/component';
import {
  borderSize,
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
  colorGrayUserListToolbar,
  colorLink,
  colorOffWhite,
  colorPrimary,
  colorText,
} from '/imports/ui/stylesheets/styled-components/palette';

const Container = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
  padding: 0.1rem 1.25rem 1rem;
  width: 100%;
  min-height: 0;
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
  gap: 0.65rem;
  width: 100%;
  box-sizing: border-box;
  padding: 1.25rem 1rem 1rem;
  border: ${borderSize} dashed ${({ $hasError }) => ($hasError ? colorDanger : colorPrimary)};
  border-radius: 0.875rem;
  background-color: ${colorOffWhite};
  box-shadow: inset 0 0 0 1px rgba(139, 154, 168, 0.12);
  transition: border-color 120ms ease, background-color 120ms ease, box-shadow 120ms ease;
  cursor: pointer;
  text-align: center;

  &:hover {
    border-style: solid;
    background-color: ${colorGrayUserListToolbar};
    box-shadow: inset 0 0 0 1px rgba(139, 154, 168, 0.24);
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
    box-shadow: 0 0 0 ${borderSize} ${colorPrimary};
  }

  &[aria-disabled="true"] {
    cursor: not-allowed;
    opacity: 0.55;
    pointer-events: none;
  }
`;

const UploadGlyph = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 2.75rem;
  height: 2.75rem;
  border-radius: 50%;
  background-color: rgba(15, 112, 215, 0.14);
  color: ${colorPrimary};

  i {
    font-size: 1.4rem;
  }
`;

const DropPrompt = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.35rem;
`;

const ChooseFile = styled.span`
  color: ${colorLink};
  font-size: ${fontSizeBase};
  font-weight: ${headingsFontWeight};
  line-height: 1.25;
`;

const DropHint = styled.span`
  color: ${appsPanelTextColor};
  font-size: ${fontSizeSmall};
  line-height: 1.35;
`;

const SelectedFile = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.15rem;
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
  font-size: ${fontSizeBase};
  font-weight: ${headingsFontWeight};
  line-height: 1.3;
`;

const SelectedFileSize = styled.span`
  flex: 0 0 auto;
  color: ${appsPanelTextColor};
  font-size: ${fontSizeSmaller};
  white-space: nowrap;
`;

const SelectedHint = styled.span`
  color: ${colorLink};
  font-size: ${fontSizeSmaller};
  font-weight: ${headingsFontWeight};
  line-height: 1.3;
`;

const LimitsText = styled.span`
  color: ${appsPanelTextColor};
  font-size: ${fontSizeSmaller};
  line-height: 1.4;
  max-width: 100%;
`;

const ProgressCard = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 0.7rem 0.8rem;
  border-radius: 0.75rem;
  background-color: ${colorOffWhite};
  box-shadow: inset 0 0 0 1px rgba(139, 154, 168, 0.18);
`;

const ProgressHeader = styled.div`
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: ${spacingSmall};
`;

const ProgressLabel = styled.span`
  color: ${appsPanelTextColor};
  font-size: ${fontSizeSmall};
  line-height: 1.3;
`;

const ProgressPercent = styled.span`
  color: ${colorPrimary};
  font-size: ${fontSizeBase};
  font-weight: ${headingsFontWeight};
  font-variant-numeric: tabular-nums;
  line-height: 1.3;
`;

const ProgressTrack = styled.div`
  height: 0.5rem;
  background-color: rgba(139, 154, 168, 0.28);
  border-radius: 999px;
  overflow: hidden;
`;

const ProgressFill = styled.div<{ $percent: number }>`
  height: 100%;
  width: ${({ $percent }) => `${$percent}%`};
  background-color: ${colorPrimary};
  border-radius: 999px;
  transition: width 160ms ease;
`;

const ErrorText = styled.p`
  margin: 0;
  padding: 0.65rem 0.75rem;
  color: ${colorDanger};
  font-size: ${fontSizeSmall};
  font-weight: ${textFontWeight};
  line-height: 1.35;
  background-color: rgba(218, 44, 44, 0.1);
  border-left: 3px solid ${colorDanger};
  border-radius: 0.5rem;
`;

const ListSection = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  min-width: 0;
`;

const ListHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${spacingSmall};
`;

const ListTitle = styled.h3`
  margin: 0;
  color: ${colorText};
  font-size: ${fontSizeBase};
  font-weight: ${headingsFontWeight};
`;

const ListCount = styled.span`
  min-width: 1.5rem;
  padding: 0.125rem 0.45rem;
  border-radius: 999px;
  background-color: rgba(15, 112, 215, 0.14);
  color: ${colorPrimary};
  font-size: ${fontSizeSmaller};
  font-weight: ${headingsFontWeight};
  line-height: 1.3;
  text-align: center;
`;

const ListMessage = styled.p`
  margin: 0;
  color: ${appsPanelTextColor};
  font-size: ${fontSizeSmall};
  line-height: 1.4;
`;

const EmptyState = styled.div`
  display: flex;
  align-items: center;
  gap: 0.65rem;
  padding: 0.8rem;
  border-radius: 0.75rem;
  background-color: ${colorOffWhite};
  box-shadow: inset 0 0 0 1px rgba(139, 154, 168, 0.12);
`;

const EmptyIcon = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 2.25rem;
  height: 2.25rem;
  border-radius: 50%;
  background-color: rgba(15, 112, 215, 0.12);
  color: ${colorPrimary};

  i {
    font-size: 1.1rem;
  }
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
  padding: 0.1rem;
  display: flex;
  flex-direction: column;
  gap: ${spacingSmall};
  min-width: 0;
  overflow-y: auto;
`;

const FileRow = styled.li<{ $stacked?: boolean }>`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${spacingSmallMedium};
  padding: 0.55rem 0.65rem;
  background-color: ${colorOffWhite};
  border-radius: 0.75rem;
  box-shadow: inset 0 0 0 1px rgba(139, 154, 168, 0.12);
  transition: box-shadow 120ms ease;
  min-width: 0;

  &:hover {
    box-shadow: inset 0 0 0 1px rgba(139, 154, 168, 0.28);
  }

  ${({ $stacked }) => $stacked && css`
    flex-wrap: wrap;
    align-items: flex-start;

    ${FileRowActions} {
      width: 100%;
      justify-content: flex-end;
    }
  `}
`;

const FileInfo = styled.div`
  display: flex;
  align-items: center;
  gap: 0.65rem;
  flex: 1 1 auto;
  min-width: 0;
`;

const FileIcon = styled(Icon)`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 2.25rem;
  height: 2.25rem;
  border-radius: 50%;
  background-color: rgba(15, 112, 215, 0.13);
  color: ${colorPrimary};
  font-size: 1.1rem;
`;

const FileText = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  flex: 1 1 auto;
  min-width: 0;
`;

const FileRowName = styled.span`
  min-width: 0;
  color: ${colorText};
  font-size: ${fontSizeSmall};
  font-weight: ${headingsFontWeight};
  line-height: 1.35;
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
  padding: 0 0.9rem;
  border-radius: 999px;
`;

const RemoveButton = styled(IconButton)`
  width: 44px;
  height: 44px;
  min-width: 44px;
  padding: 10px;
  box-sizing: border-box;
  border-radius: 50%;
  color: ${appsPanelTextColor};

  &:hover {
    color: ${colorDanger};
    background-color: rgba(218, 44, 44, 0.1);
  }

  &:focus-visible {
    outline: ${borderSize} solid ${colorPrimary};
    outline-offset: 2px;
  }
`;

// The row keeps the desktop single line: info takes the free width and the actions stay at
// the end. On the mobile modal the media-sharing modal narrows to min(26.25rem, 92%), so the actions move
// to their own row below the info. The 7px gap is spacingSmall (0.5rem) at the 14px root size.
export default {
  Container,
  UploadModal,
  UploadScrollArea,
  DropzoneRoot,
  UploadGlyph,
  DropPrompt,
  ChooseFile,
  DropHint,
  SelectedFile,
  SelectedFileName,
  SelectedFileSize,
  SelectedHint,
  LimitsText,
  ProgressCard,
  ProgressHeader,
  ProgressLabel,
  ProgressPercent,
  ProgressTrack,
  ProgressFill,
  ErrorText,
  ListSection,
  ListHeader,
  ListTitle,
  ListCount,
  ListMessage,
  EmptyState,
  EmptyIcon,
  ListErrorBlock,
  RetryButton,
  FileList,
  FileRow,
  FileInfo,
  FileIcon,
  FileText,
  FileRowName,
  FileRowMeta,
  FileRowActions,
  PlayButton,
  RemoveButton,
};
