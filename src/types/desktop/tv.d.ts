/** 3D Study Room Smart TV (WebContentsView + custom user channels). */

export interface StudyTvChannel {
  id: string;
  name: string;
  url: string;
  subtitle?: string;
  addedAt?: string;
}

export interface StudyTvBounds {
  x: number;
  y: number;
  width: number;
  height: number;
  visible: boolean;
}

export interface StudyTvStateSnapshot {
  active: boolean;
  visible: boolean;
  url: string;
  title: string;
  faviconUrl?: string;
  isLoading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  muted: boolean;
  keepPlayingInBackground: boolean;
  previewDataUrl: string | null;
  customChannels: StudyTvChannel[];
}
