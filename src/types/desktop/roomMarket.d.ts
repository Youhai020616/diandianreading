export type RoomLight = "day" | "sunset" | "nightOn" | "nightOff";
export type RoomSpot = "window" | "lamp" | "mug" | "laptop" | "notebook" | "bookcase";
export type RoomPoint = [number, number];
export type RoomRect = [number, number, number, number];

export interface RoomManifest {
  format: "diandian-room/1";
  id: string;
  version: string;
  name: string;
  author: string;
  description: string;
  source: string;
  license: string;
  renderer: "illustrated-v1";
  stage: { width: number; height: number; scaling: "pixelated" | "smooth"; essentialX: RoomPoint };
  layers: Record<RoomLight, string>;
  sky: { preset: "pixel-v1" | "weather-v1"; rect: RoomRect };
  hotspots: Record<RoomSpot, RoomRect>;
  anchors: { steam: RoomPoint; bulb: RoomPoint; screen: RoomRect; ceilingLamp: RoomPoint };
  pet: { floor: RoomRect; start: RoomPoint; desk: RoomPoint };
}

export interface RoomListing {
  id: string;
  version: string;
  name: string;
  author: string;
  description: string;
  license: string;
  requires: string[];
  bytes: number;
  sha256: string;
  file: string;
  previews: Record<RoomLight, string>;
}
export type DisabledRoom = Pick<RoomListing, "id" | "version" | "sha256">;
export interface RoomCatalog {
  disabled?: DisabledRoom[];
  revision: number;
  rooms: RoomListing[];
  stale?: boolean;
}
export type RoomImages = Record<RoomLight, Uint8Array>;
export interface RoomData {
  manifest: RoomManifest;
  layers: RoomImages;
  sha256?: string;
  notice?: string;
}
export interface RoomInstallation {
  id: string;
  name: string;
  author: string;
  version: string;
  disabled?: boolean;
  previousVersion?: string;
}
export interface RoomSubmission {
  isCurrent?: boolean;
  id: string;
  roomId: string;
  name: string;
  version: string;
  status: string;
  revision: number;
  feedback: string | null;
  createdAt: string;
}
export interface RoomUpload extends RoomData {
  accountId: string;
  previousSubmissionId?: string;
  requestId: string;
  confirmed: boolean;
}
export interface RoomMarketBridge {
  catalog(): Promise<RoomCatalog>;
  onDisabled(listener: (disabled: DisabledRoom[]) => void): () => void;
  preview(id: string, light: RoomLight): Promise<Uint8Array>;
  downloads(): Promise<RoomInstallation[]>;
  install(id: string, version: string): Promise<RoomInstallation[]>;
  cancel(id: string): Promise<void>;
  load(id: string): Promise<RoomData>;
  rollback(id: string): Promise<RoomInstallation[]>;
  remove(id: string): Promise<RoomInstallation[]>;
  submit(input: RoomUpload): Promise<RoomSubmission[]>;
  submissions(): Promise<RoomSubmission[]>;
  withdraw(accountId: string, submissionId: string): Promise<RoomSubmission[]>;
  unlist(accountId: string, roomId: string): Promise<RoomSubmission[]>;
}
