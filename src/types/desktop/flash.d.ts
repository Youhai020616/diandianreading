/** Study Room Win10 Ruffle Flash Player (.swf) game library & player types. */

export type FlashGameSource = "builtin" | "local" | "remote";

export interface FlashGameRecord {
  id: string;
  source: FlashGameSource;
  title: string;
  fileName: string;
  sourceUrl?: string;
  pinned?: boolean;
  swfVersion?: number;
  stageWidth?: number;
  stageHeight?: number;
  frameRate?: number;
  fileSizeBytes: number;
  addedAt: string;
  lastPlayedAt?: string;
}

export type FlashRenderQuality = "low" | "medium" | "high";
export type FlashScaleMode = "showAll" | "exactFit";

export interface FlashCuratedCatalogItem {
  id: string;
  title: string;
  subtitle: string;
  category: string;
  sizeLabel: string;
  kind: "direct" | "archive";
  archiveId?: string;
  swfUrl: string;
}

export interface FlashArchiveSearchItem {
  identifier: string;
  title: string;
  creator?: string;
  downloads?: number;
  sizeBytes?: number;
}

export interface FlashDownloadProgressEvent {
  active: boolean;
  key: string;
  title: string;
  phase: "resolving" | "downloading" | "validating";
  loadedBytes: number;
  totalBytes: number;
  percent: number | null;
}
