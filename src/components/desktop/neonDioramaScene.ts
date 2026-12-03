import * as THREE from "three";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  createDynamicBackdropTexture,
  createMonitorScreenTexture,
  createOrbGlowSpriteTexture,
  createPhotoFrameTextures,
  createSmartTvScreenCanvas,
  createVinylLaptopScreenCanvas,
  type DioramaPhotoFramesConfig,
  type SmartTvScreenState,
  type VinylLaptopScreenState,
} from "./neonDioramaTextures";
import { renderPinboardToCanvas, type PinboardItem } from "./pinboardModel";
import {
  clampTargetToRoomBounds,
  clampZoomScale,
  computeFocusZoomStep,
  computeNextOverviewTarget,
  computeWheelZoomFactor,
  DIORAMA_DEFAULT_ZOOM_SCALE,
  zoomScaleToPercent,
  type RoomPanBounds,
} from "./dioramaZoomMath";
import { DioramaDogController, type DogScreenAnchor } from "./dioramaDogController";
import {
  DioramaAvatarController,
  type AvatarLoadStatus,
  type AvatarRuntimeState,
  type AvatarScreenAnchor,
} from "./dioramaAvatarController";
import {
  DEFAULT_STUDY_AVATAR_CONFIG,
  type StudyAvatarConfig,
  type StudyAvatarExpressionMood,
} from "./studyAvatarModel";
import {
  resolveNearbyInteractHint,
  type NearbyInteractHint,
  type StudyRoomSpotId,
} from "./studyRoomSpots";
import {
  buildStudyLibraryDoorwayBay,
  STUDY_LIBRARY_DOOR_SPEC,
  type StudyLibraryDoorController,
} from "./studyLibraryDoor";
import {
  DIORAMA_MUSIC_TRACKS,
  type DioramaMusicTrackId,
  type DioramaMusicTrackInfo,
} from "./dioramaMusicTracks";

export { DIORAMA_MUSIC_TRACKS };
export type {
  AvatarLoadStatus,
  AvatarRuntimeState,
  AvatarScreenAnchor,
  DioramaMusicTrackId,
  DioramaMusicTrackInfo,
  DioramaPhotoFramesConfig,
  DogScreenAnchor,
  NearbyInteractHint,
  StudyAvatarExpressionMood,
  StudyRoomSpotId,
};

export type DioramaHotspotId =
  | "bookshelf"
  | "libraryDoor"
  | "monitor"
  | "laptop"
  | "pinboard"
  | "window"
  | "themeSwitch"
  | "ai"
  | "tv"
  | "dog"
  | "avatar"
  | "chessTable"
  | "beanbag"
  | "bed"
  | "deskChair"
  | DioramaMusicTrackId;

export type LibraryPortalPhase = "idle" | "walking" | "opening" | "entering";

export type DioramaCameraView =
  | "overview"
  | "monitor"
  | "laptop"
  | "pinboard"
  | "ai"
  | "tv"
  | "avatar";

export interface DioramaNeonConfig {
  boardColor: string;
  boardStrength: number;
  pcColor: string;
  pcStrength: number;
  deskColor: string;
  deskStrength: number;
}

export const DEFAULT_DIORAMA_NEON_CONFIG: DioramaNeonConfig = {
  boardColor: "#ff2d88",
  boardStrength: 1.35,
  pcColor: "#4b7eff",
  pcStrength: 1.2,
  deskColor: "#ff7236",
  deskStrength: 1.55,
};

export interface DioramaHoverInfo {
  id: DioramaHotspotId;
  label: string;
  sub: string;
  x: number;
  y: number;
}

export type DioramaLoadState = "loading" | "ready" | "error";

export interface MonitorScreenRect {
  left: number;
  top: number;
  width: number;
  height: number;
  visible: boolean;
}

export interface NeonDioramaCallbacks {
  onHoverChange?: (hover: DioramaHoverInfo | null) => void;
  onHotspotClick?: (id: DioramaHotspotId) => void;
  onCameraViewChange?: (view: DioramaCameraView) => void;
  onZoomChange?: (zoomPercent: number) => void;
  onMusicTrackChange?: (track: DioramaMusicTrackInfo | null) => void;
  onMonitorScreenRect?: (rect: MonitorScreenRect | null) => void;
  onLaptopScreenRect?: (rect: MonitorScreenRect | null) => void;
  onTvScreenRect?: (rect: MonitorScreenRect | null) => void;
  onPinboardScreenRect?: (rect: MonitorScreenRect | null) => void;
  onDogScreenAnchor?: (anchor: DogScreenAnchor | null) => void;
  onDogPetted?: () => void;
  onDogSummoned?: () => void;
  onAvatarScreenAnchor?: (anchor: AvatarScreenAnchor | null) => void;
  onAvatarClicked?: () => void;
  onAvatarLoadStatus?: (status: AvatarLoadStatus) => void;
  onAvatarStateChange?: (state: AvatarRuntimeState) => void;
  onAvatarSpotArrived?: (spotId: StudyRoomSpotId) => void;
  onNearbyInteractChange?: (hint: NearbyInteractHint | null) => void;
  onLibraryPortalPhase?: (phase: LibraryPortalPhase) => void;
  onLoadStateChange?: (state: DioramaLoadState, errorMessage?: string) => void;
  onLoadProgress?: (progress: number, stageText: string) => void;
}

export interface NeonDioramaContentSnapshot {
  recentBookTitle?: string;
  bookCount: number;
  draftTitles: string[];
  soundLabel: string;
  soundPlaying: boolean;
}

const HOTSPOT_META: Record<
  DioramaHotspotId,
  { label: string; sub: string; focusedSub?: string }
> = {
  bookshelf: { label: "书桌书架", sub: "本地书柜与主题书单" },
  libraryDoor: { label: "图书馆大门", sub: "点击推门进入 3D 图书馆" },
  monitor: { label: "书房电脑", sub: "", focusedSub: "Esc 返回" },
  laptop: { label: "黑胶唱机", sub: "", focusedSub: "Esc 返回" },
  music1: { label: "Autumn Leaves", sub: "点击播放/暂停" },
  music2: { label: "Christmas Lights", sub: "点击播放/暂停" },
  music3: { label: "Clarity - Remix", sub: "点击播放/暂停" },
  music4: { label: "Come and Get Your Love", sub: "点击播放/暂停" },
  music5: { label: "Sunflower", sub: "点击播放/暂停" },
  pinboard: { label: "灵感板", sub: "", focusedSub: "Esc 返回" },
  window: { label: "切换昼夜", sub: "" },
  themeSwitch: { label: "昼夜开关", sub: "" },
  ai: { label: "问点点", sub: "", focusedSub: "再点打开" },
  tv: { label: "客厅电视", sub: "", focusedSub: "Esc 返回" },
  dog: { label: "小金毛可乐", sub: "" },
  avatar: { label: "书房伙伴", sub: "" },
  chessTable: { label: "茶几棋盘", sub: "" },
  beanbag: { label: "蓝色豆袋", sub: "" },
  bed: { label: "书房大床", sub: "" },
  deskChair: { label: "书桌座椅", sub: "" },
};

const ASSET_BASE = "./themes/neon-diorama/";
const DRACO_BASE = "./draco/";

/**
 * Exact GLSL lightmap shader ported from AT010303/Room_Portfolio:
 * smoothly mixes Cycles-baked Day (`dbakedm`) and Night (`nbakedm`) maps via `NightMix`,
 * then applies `blendLighten` per RGB channel of `lightMapm` (R=Pinboard, G=Desk, B=PC).
 */
const ROOM_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;

void main() {
  vec4 modelPosition = modelMatrix * vec4(position, 1.0);
  vec4 viewPosition = viewMatrix * modelPosition;
  vec4 projectionPosition = projectionMatrix * viewPosition;
  gl_Position = projectionPosition;
  vUv = uv;
}
`;

const ROOM_FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D nbakedm;
uniform sampler2D dbakedm;
uniform sampler2D lightMapm;

uniform float NightMix;

uniform vec3 lightBoardColor;
uniform float lightBoardStrength;

uniform vec3 lightPcColor;
uniform float lightPcStrength;

uniform vec3 lightDeskColor;
uniform float lightDeskStrength;

varying vec2 vUv;

float blendLighten(float base, float blend) {
  return max(blend, base);
}

vec3 blendLighten(vec3 base, vec3 blend) {
  return vec3(
    blendLighten(base.r, blend.r),
    blendLighten(base.g, blend.g),
    blendLighten(base.b, blend.b)
  );
}

vec3 blendLighten(vec3 base, vec3 blend, float opacity) {
  return (blendLighten(base, blend) * opacity + base * (1.0 - opacity));
}

void main() {
  vec3 bakedNightColor = texture2D(nbakedm, vUv).rgb;
  vec3 bakedDayColor = texture2D(dbakedm, vUv).rgb;
  vec3 bakedColor = mix(bakedDayColor, bakedNightColor, NightMix);
  vec3 lightMapColor = texture2D(lightMapm, vUv).rgb;

  float boardLightS = lightMapColor.r * lightBoardStrength;
  bakedColor = blendLighten(bakedColor, lightBoardColor, boardLightS);

  float deskLightS = lightMapColor.g * lightDeskStrength;
  bakedColor = blendLighten(bakedColor, lightDeskColor, deskLightS);

  float pcLightS = lightMapColor.b * lightPcStrength;
  bakedColor = blendLighten(bakedColor, lightPcColor, pcLightS);

  gl_FragColor = vec4(bakedColor, 1.0);

  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

function resolvePublicAsset(relPath: string): string {
  return new URL(relPath, window.location.href).href;
}

/**
 * Loads binary or text local resources safely on both Vite HTTP dev server
 * and Electron packaged `file://` builds (where `fetch('file://...')` can reject).
 */
async function loadLocalResource(
  url: string,
  responseType: "arraybuffer",
): Promise<ArrayBuffer>;
async function loadLocalResource(url: string, responseType: "text"): Promise<string>;
async function loadLocalResource(
  url: string,
  responseType: "arraybuffer" | "text",
): Promise<ArrayBuffer | string> {
  if (url.startsWith("file:")) {
    return new Promise<ArrayBuffer | string>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("GET", url, true);
      xhr.responseType = responseType;
      xhr.onload = () => {
        if (xhr.status === 0 || (xhr.status >= 200 && xhr.status < 300)) {
          resolve(xhr.response as ArrayBuffer | string);
        } else {
          reject(new Error(`Failed to load ${url} (${xhr.status})`));
        }
      };
      xhr.onerror = () => reject(new Error(`Failed to load local asset ${url}`));
      xhr.send();
    });
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} loading ${url}`);
  return responseType === "arraybuffer" ? res.arrayBuffer() : res.text();
}

function createOfflineDracoLoader(): DRACOLoader {
  const draco = new DRACOLoader();
  draco.setDecoderPath(resolvePublicAsset(DRACO_BASE));
  draco.setWorkerLimit(2);

  if (typeof window !== "undefined" && window.location.protocol === "file:") {
    const internal = draco as unknown as {
      _loadLibrary: (url: string, responseType: "arraybuffer" | "text") => Promise<ArrayBuffer | string>;
    };
    internal._loadLibrary = (url, responseType) =>
      responseType === "arraybuffer"
        ? loadLocalResource(url, "arraybuffer")
        : loadLocalResource(url, "text");
  }
  return draco;
}

// Session-persistent decoded asset cache so returning to the 3D Study Room skips Draco WASM & WebP re-decoding (<80ms!)
const cachedGlbPromises = new Map<string, Promise<GLTF>>();
const cachedWebpImages = new Map<string, Promise<HTMLImageElement>>();
const cachedRoomPosterByTheme: { day?: string; night?: string } = {};
let neonAssetCacheWarm = false;

export function isNeonDioramaAssetCacheWarm(): boolean {
  return neonAssetCacheWarm;
}

export function getCachedNeonDioramaPoster(isNight: boolean): string | null {
  return (isNight ? cachedRoomPosterByTheme.night : cachedRoomPosterByTheme.day)
    ?? cachedRoomPosterByTheme.day
    ?? cachedRoomPosterByTheme.night
    ?? null;
}

async function loadGlbAsset(loader: GLTFLoader, fileName: string): Promise<GLTF> {
  const existing = cachedGlbPromises.get(fileName);
  if (existing) return existing;
  const promise = (async () => {
    const url = resolvePublicAsset(`${ASSET_BASE}${fileName}`);
    const buffer = await loadLocalResource(url, "arraybuffer");
    return new Promise<GLTF>((resolve, reject) => {
      loader.parse(buffer, "", resolve, reject);
    });
  })();
  cachedGlbPromises.set(fileName, promise);
  promise.catch(() => {
    if (cachedGlbPromises.get(fileName) === promise) {
      cachedGlbPromises.delete(fileName);
    }
  });
  return promise;
}

function loadCachedWebpImage(fileName: string): Promise<HTMLImageElement> {
  const existing = cachedWebpImages.get(fileName);
  if (existing) return existing;
  const url = resolvePublicAsset(`${ASSET_BASE}${fileName}`);
  const promise = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load texture ${fileName}`));
    img.src = url;
  });
  cachedWebpImages.set(fileName, promise);
  promise.catch(() => {
    if (cachedWebpImages.get(fileName) === promise) {
      cachedWebpImages.delete(fileName);
    }
  });
  return promise;
}

async function loadWebpTexture(
  _loader: THREE.TextureLoader,
  fileName: string,
  options: { flipY: boolean; colorSpace: THREE.ColorSpace; maxAnisotropy: number },
): Promise<THREE.Texture> {
  const img = await loadCachedWebpImage(fileName);
  const tex = new THREE.Texture(img);
  tex.flipY = options.flipY;
  tex.colorSpace = options.colorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = Math.min(4, options.maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

interface BakedShaderUniforms {
  nbakedm: { value: THREE.Texture };
  dbakedm: { value: THREE.Texture };
  lightMapm: { value: THREE.Texture };
  NightMix: { value: number };
  lightBoardColor: { value: THREE.Color };
  lightBoardStrength: { value: number };
  lightPcColor: { value: THREE.Color };
  lightPcStrength: { value: number };
  lightDeskColor: { value: THREE.Color };
  lightDeskStrength: { value: number };
}

function createBakedRoomMaterial(
  dayTex: THREE.Texture,
  nightTex: THREE.Texture,
  lightMapTex: THREE.Texture,
  initialNightMix: number,
  neon: DioramaNeonConfig,
  enableNeonLights: boolean,
): THREE.ShaderMaterial {
  const uniforms: BakedShaderUniforms = {
    nbakedm: { value: nightTex },
    dbakedm: { value: dayTex },
    lightMapm: { value: lightMapTex },
    NightMix: { value: initialNightMix },
    lightBoardColor: { value: new THREE.Color(enableNeonLights ? neon.boardColor : "#ffffff") },
    lightBoardStrength: { value: enableNeonLights ? neon.boardStrength : 0 },
    lightPcColor: { value: new THREE.Color(enableNeonLights ? neon.pcColor : "#ffffff") },
    lightPcStrength: { value: enableNeonLights ? neon.pcStrength : 0 },
    lightDeskColor: { value: new THREE.Color(enableNeonLights ? neon.deskColor : "#ffffff") },
    lightDeskStrength: { value: enableNeonLights ? neon.deskStrength : 0 },
  };
  return new THREE.ShaderMaterial({
    uniforms: uniforms as unknown as Record<string, THREE.IUniform>,
    vertexShader: ROOM_VERTEX_SHADER,
    fragmentShader: ROOM_FRAGMENT_SHADER,
    toneMapped: true,
  });
}

function findNamedMesh(gltf: GLTF, name: string): THREE.Mesh | null {
  const obj = gltf.scene.getObjectByName(name);
  if (obj && (obj as THREE.Mesh).isMesh) {
    return obj as THREE.Mesh;
  }
  return null;
}

function tagHotspot(obj: THREE.Object3D, id: DioramaHotspotId): void {
  obj.userData.hotspotId = id;
  obj.traverse((child) => {
    child.userData.hotspotId = id;
  });
}

interface FocusPose {
  position: THREE.Vector3;
  target: THREE.Vector3;
}

const FOCUSABLE_HOTSPOTS = new Set<DioramaHotspotId>([
  "monitor",
  "laptop",
  "pinboard",
  "ai",
  "tv",
]);

const MUSIC_TRACK_BY_ID = new Map<DioramaMusicTrackId, DioramaMusicTrackInfo>(
  DIORAMA_MUSIC_TRACKS.map((t) => [t.id, t]),
);

function isMusicTrackId(id: DioramaHotspotId): id is DioramaMusicTrackId {
  return MUSIC_TRACK_BY_ID.has(id as DioramaMusicTrackId);
}

interface MusicRowRuntime {
  info: DioramaMusicTrackInfo;
  material: THREE.MeshBasicMaterial;
  pauseTex: THREE.Texture;
  playTex: THREE.Texture;
}

/**
 * Pure Three.js real-time isometric 3D diorama powered by Blender Cycles baked
 * meshes/textures & GLSL RGB lightmap blending from AT010303/Room_Portfolio
 * (local non-commercial preview), featuring smooth station focus camera flights,
 * crisp hover outlines, tightly bounded upper-wall bookshelf picking, and live screens.
 */
export class NeonDioramaEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: NeonDioramaCallbacks;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2(-9, -9);

  private readonly disposables: Array<{ dispose(): void }> = [];
  private readonly interactiveRoots: THREE.Object3D[] = [];
  private readonly hoverOutlines = new Map<DioramaHotspotId, THREE.Object3D[]>();
  private readonly nightMixMaterials: THREE.ShaderMaterial[] = [];
  private readonly neonShaderMaterials: THREE.ShaderMaterial[] = [];

  // Tight world-space bounding box strictly covering ONLY the upper back-wall floating bookshelves
  // above the desk & monitor — intentionally excludes the big TV, TV cabinet, coffee table & chess set.
  private wallBookshelfBounds: THREE.Box3 | null = null;
  private roomFurnitureMesh: THREE.Mesh | null = null;
  private deskShelfMesh: THREE.Mesh | null = null;
  private dogController: DioramaDogController | null = null;
  private lastEmittedDogAnchor: DogScreenAnchor | null = null;
  private avatarController: DioramaAvatarController | null = null;
  private avatarConfig: StudyAvatarConfig;
  private lastEmittedAvatarAnchor: AvatarScreenAnchor | null = null;
  private libraryDoorController: StudyLibraryDoorController | null = null;
  private libraryPortalPhase: LibraryPortalPhase = "idle";
  private libraryDoorOpenTimer = 0;
  private libraryPortalEntered = false;
  private libraryPortalWalkTimeout: number | null = null;
  private pendingLibrarySwitch: (() => void) | null = null;
  private readonly tmpPortalWorld = new THREE.Vector3();

  // Smooth camera state: supports both bounded spherical Overview orbit and smooth Close-Up station flights
  private cameraView: DioramaCameraView = "overview";
  private readonly defaultOverviewTarget = new THREE.Vector3(0.62, -1, 0);
  private readonly overviewTarget = new THREE.Vector3(0.62, -1, 0);
  private roomRoot: THREE.Group | null = null;
  private roomPanBounds: RoomPanBounds = {
    minX: -3.2,
    maxX: 5.0,
    minY: -2.1,
    maxY: 1.5,
    minZ: -3.2,
    maxZ: 3.2,
  };
  private readonly baseRadius = 23.8;
  private readonly defaultSpherical = {
    azimuth: Math.PI * 0.75,
    polar: 1.064,
    radius: 23.8,
  };
  private desiredSpherical = { ...this.defaultSpherical };
  private zoomScale = DIORAMA_DEFAULT_ZOOM_SCALE;
  private lastEmittedZoomPercent = 100;

  private readonly currentCamPos = new THREE.Vector3();
  private readonly desiredCamPos = new THREE.Vector3();
  private readonly currentLookAt = new THREE.Vector3(0, -1, 0);
  private readonly desiredLookAt = new THREE.Vector3(0, -1, 0);

  private readonly stationMeshes = new Map<Exclude<DioramaCameraView, "overview">, THREE.Object3D>();
  private monitorWorldBox: THREE.Box3 | null = null;
  private laptopWorldVertices: THREE.Vector3[] = [];
  private tvWorldBox: THREE.Box3 | null = null;
  private pinboardWorldBox: THREE.Box3 | null = null;
  private lastEmittedMonitorRect: MonitorScreenRect | null = null;
  private lastEmittedLaptopRect: MonitorScreenRect | null = null;
  private lastEmittedTvRect: MonitorScreenRect | null = null;
  private lastEmittedPinboardRect: MonitorScreenRect | null = null;
  private updateVinylScreenTex: ((state: VinylLaptopScreenState) => void) | null = null;
  private updateTvScreenTex: ((state: SmartTvScreenState) => void) | null = null;
  private pendingTvScreenState: SmartTvScreenState | null = null;
  private focusZoomDelta = 0;

  private isDragging = false;
  private dragMode: "orbit" | "pan" = "orbit";
  private dragMoved = 0;
  private lastPointer = { x: 0, y: 0 };
  private hoveredId: DioramaHotspotId | null = null;
  private lastScreenPointer = { x: 0, y: 0 };

  // Phase 1 Game-like Room Locomotion & Proximity Interaction state
  private readonly pressedMoveKeys = new Set<string>();
  private wasKeyboardMoving = false;
  private keyboardRoamEnabled = true;
  private cameraFollowAvatar = false;
  private lastEmittedNearbyKey: string | null = null;
  private lastEmittedAvatarStateKey = "";
  private readonly lastDogWorldPos = new THREE.Vector3();
  private readonly tmpCamForward = new THREE.Vector3();
  private readonly tmpCamRight = new THREE.Vector3();
  private readonly tmpWorldUp = new THREE.Vector3(0, 1, 0);
  private readonly tmpAvatarWorld = new THREE.Vector3();

  // Dynamic Day <-> Night & RGB Neon lighting state
  private targetNightMix = 0;
  private currentNightMix = 0;
  private updateBackdropMix: ((mix: number) => void) | null = null;
  private switchSpringPos = 0;
  private switchSpringVel = 0;
  private neonConfig: DioramaNeonConfig;
  private photoFramesConfig: DioramaPhotoFramesConfig;
  private pinboardItems: PinboardItem[];
  private latestContent: NeonDioramaContentSnapshot;

  // Dynamic scene parts updated after async GLB load
  private frameShaderMat: THREE.ShaderMaterial | null = null;
  private windowMat: THREE.MeshBasicMaterial | null = null;
  private monitorScreenMat: THREE.MeshBasicMaterial | null = null;
  private pinboardCanvas: HTMLCanvasElement | null = null;
  private pinboardTex: THREE.CanvasTexture | null = null;
  private pinboardMat: THREE.MeshBasicMaterial | null = null;
  private pinboardRenderToken = 0;
  private chairTopMesh: THREE.Mesh | null = null;
  private switchOrbGroup: THREE.Group | null = null;
  private switchOrbMesh: THREE.Mesh | null = null;
  private switchGlowSprite: THREE.Sprite | null = null;
  private clockHourMesh: THREE.Mesh | null = null;
  private clockMinuteMesh: THREE.Mesh | null = null;
  private clockSecondMesh: THREE.Mesh | null = null;

  // Interactive 3D Spotify track cards (`music1`..`music5`) on the laptop screen + HTML5 Audio player
  private readonly musicRows = new Map<DioramaMusicTrackId, MusicRowRuntime>();
  private playingTrackId: DioramaMusicTrackId | null = null;
  private audioEl: HTMLAudioElement | null = null;
  private musicVolume = 0.65;

  private readonly dayWindowColor = new THREE.Color("#ffdca0");
  private readonly nightWindowColor = new THREE.Color("#8cc4ff");
  private readonly dayOrbGlowColor = new THREE.Color("#fff0c4");
  private readonly nightOrbGlowColor = new THREE.Color("#a8d4ff");
  private readonly dayPinboardColor = new THREE.Color("#f6f0ea");
  private readonly nightPinboardColor = new THREE.Color("#9ea4be");

  private rafId = 0;
  private disposed = false;
  private lastWidth = 0;
  private lastHeight = 0;
  private lastDpr = 1;
  private needsResize = false;
  private ro: ResizeObserver;
  private lastFrameTime = performance.now();

  constructor(
    container: HTMLElement,
    initialNight: boolean,
    initialNeon: DioramaNeonConfig,
    initialContent: NeonDioramaContentSnapshot,
    callbacks: NeonDioramaCallbacks = {},
    initialPhotoFrames: DioramaPhotoFramesConfig = {},
    initialPinboardItems: PinboardItem[] = [],
    initialAvatarConfig: StudyAvatarConfig = DEFAULT_STUDY_AVATAR_CONFIG,
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.targetNightMix = initialNight ? 1 : 0;
    this.currentNightMix = this.targetNightMix;
    this.switchSpringPos = this.targetNightMix;
    this.neonConfig = { ...initialNeon };
    this.photoFramesConfig = { ...initialPhotoFrames };
    this.pinboardItems = [...initialPinboardItems];
    this.latestContent = { ...initialContent };
    this.avatarConfig = {
      ...initialAvatarConfig,
      accessories: { ...initialAvatarConfig.accessories },
    };

    this.scene = new THREE.Scene();
    const dynamicBackdrop = createDynamicBackdropTexture(this.currentNightMix);
    this.updateBackdropMix = dynamicBackdrop.update;
    this.scene.background = this.track(dynamicBackdrop.texture);

    this.camera = new THREE.PerspectiveCamera(35, 16 / 9, 0.1, 200);

    // Start slightly pulled back for smooth intro glide (Experience.jsx [24, 15, -24] -> [14, 10, -14])
    this.computeSphericalPosition(
      this.defaultSpherical.azimuth,
      1.09,
      31.5,
      this.overviewTarget,
      this.currentCamPos,
    );
    this.computeSphericalPosition(
      this.desiredSpherical.azimuth,
      this.desiredSpherical.polar,
      this.desiredSpherical.radius,
      this.overviewTarget,
      this.desiredCamPos,
    );
    this.camera.position.copy(this.currentCamPos);
    this.camera.lookAt(this.currentLookAt);

    // Opaque WebGL canvas + capped 1.5x DPR avoids Chromium macOS Viz alpha-blending & tile memory exhaustion.
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.className = "neon-diorama-canvas";
    this.container.appendChild(this.renderer.domElement);

    this.bindEvents();
    this.syncSize(true);
    // On warm return (after Genie minimize over cached room poster), start right at settled overview pose
    // so the handoff from poster snapshot to live WebGL canvas is 100% seamless with zero jump!
    if (neonAssetCacheWarm) {
      this.currentCamPos.copy(this.desiredCamPos);
      this.currentLookAt.copy(this.desiredLookAt);
      this.camera.position.copy(this.currentCamPos);
      this.camera.lookAt(this.currentLookAt);
    }
    this.renderer.render(this.scene, this.camera);

    // Never call renderer.setSize inside ResizeObserver: mutating canvas.width/height after rAF and
    // before Chromium's paint wipes the WebGL backbuffer to black and causes live-resize strobing!
    this.ro = new ResizeObserver(() => {
      this.needsResize = true;
    });
    this.ro.observe(this.container);

    this.callbacks.onLoadStateChange?.("loading");
    this.callbacks.onLoadProgress?.(14, "正在推开书房木门…");
    void this.loadRoomAssets();

    this.rafId = window.requestAnimationFrame(this.tick);
  }

  private track<T extends { dispose(): void }>(item: T): T {
    this.disposables.push(item);
    return item;
  }

  private addHoverOutline(mesh: THREE.Mesh, hotspotId: DioramaHotspotId, thresholdAngle = 22): void {
    const edgesGeo = this.track(new THREE.EdgesGeometry(mesh.geometry, thresholdAngle));
    const lineMat = this.track(
      new THREE.LineBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.96,
        toneMapped: false,
      }),
    );
    const lines = new THREE.LineSegments(edgesGeo, lineMat);
    lines.visible = false;
    lines.renderOrder = 10;
    // Tiny outward scale nudge prevents z-fighting with screen bezels
    lines.scale.setScalar(1.003);
    mesh.add(lines);

    const list = this.hoverOutlines.get(hotspotId) ?? [];
    list.push(lines);
    this.hoverOutlines.set(hotspotId, list);
  }

  private async loadRoomAssets(): Promise<void> {
    const dracoLoader = createOfflineDracoLoader();
    const gltfLoader = new GLTFLoader();
    gltfLoader.setDRACOLoader(dracoLoader);
    const texLoader = new THREE.TextureLoader();
    const maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();

    try {
      const skipProgressSpams = neonAssetCacheWarm;
      const totalAssets = 9;
      let loadedAssets = 0;
      const trackAsset = <T,>(promise: Promise<T>, label: string): Promise<T> =>
        promise.then((result) => {
          loadedAssets += 1;
          if (!this.disposed && !skipProgressSpams) {
            const pct = Math.min(88, Math.round(16 + (loadedAssets / totalAssets) * 72));
            this.callbacks.onLoadProgress?.(pct, label);
          }
          return result;
        });

      const [
        roomGltf,
        chairGltf,
        clockGltf,
        roomDayTex,
        roomNightTex,
        roomLightMapTex,
        customFrameTextures,
        frameLightMapTex,
        smartphoneTex,
      ] = await Promise.all([
        trackAsset(loadGlbAsset(gltfLoader, "RoomModel.glb"), "正在布置书桌与书架…"),
        trackAsset(loadGlbAsset(gltfLoader, "chairtopDraco.glb"), "正在摆正书房座椅…"),
        trackAsset(loadGlbAsset(gltfLoader, "clock.glb"), "正在校准墙上时钟…"),
        trackAsset(
          loadWebpTexture(texLoader, "bakedTextureDaycmp.webp", {
            flipY: false,
            colorSpace: THREE.SRGBColorSpace,
            maxAnisotropy,
          }),
          "正在引入窗外日照光影…",
        ),
        trackAsset(
          loadWebpTexture(texLoader, "roomTextureNightcmp.webp", {
            flipY: false,
            colorSpace: THREE.SRGBColorSpace,
            maxAnisotropy,
          }),
          "正在点亮深夜台灯与暖光…",
        ),
        trackAsset(
          loadWebpTexture(texLoader, "roomTextureLightMapcmp.webp", {
            flipY: false,
            colorSpace: THREE.NoColorSpace,
            maxAnisotropy,
          }),
          "正在调试书房氛围灯带…",
        ),
        trackAsset(createPhotoFrameTextures(this.photoFramesConfig), "正在擦拭书架相框…"),
        trackAsset(
          loadWebpTexture(texLoader, "bakeFrameLightMapcmp.webp", {
            flipY: false,
            colorSpace: THREE.NoColorSpace,
            maxAnisotropy,
          }),
          "正在整理灵感照片墙…",
        ),
        trackAsset(
          loadWebpTexture(texLoader, "smartphoneWallpaper.webp", {
            flipY: true,
            colorSpace: THREE.SRGBColorSpace,
            maxAnisotropy,
          }),
          "正在唤醒桌面伴读终端…",
        ),
      ]);

      if (!this.disposed) {
        this.callbacks.onLoadProgress?.(95, "正在点亮黑胶唱机与阅读光影…");
      }

      dracoLoader.dispose();
      const frameDayTex = customFrameTextures.dayTex;
      const frameNightTex = customFrameTextures.nightTex;

      const loadedTextures = [
        roomDayTex,
        roomNightTex,
        roomLightMapTex,
        frameDayTex,
        frameNightTex,
        frameLightMapTex,
        smartphoneTex,
      ];

      if (this.disposed) {
        loadedTextures.forEach((t) => t.dispose());
        return;
      }

      neonAssetCacheWarm = true;
      loadedTextures.forEach((t) => this.track(t));

      const roomShaderMat = this.track(
        createBakedRoomMaterial(
          roomDayTex,
          roomNightTex,
          roomLightMapTex,
          this.currentNightMix,
          this.neonConfig,
          true,
        ),
      );
      const frameShaderMat = this.track(
        createBakedRoomMaterial(
          frameDayTex,
          frameNightTex,
          frameLightMapTex,
          this.currentNightMix,
          this.neonConfig,
          true,
        ),
      );
      this.frameShaderMat = frameShaderMat;

      this.nightMixMaterials.push(roomShaderMat, frameShaderMat);
      this.neonShaderMaterials.push(roomShaderMat, frameShaderMat);

      const roomRoot = new THREE.Group();
      const usedGeometries = new Set<THREE.BufferGeometry>();

      const mountNode = (
        gltf: GLTF,
        nodeName: string,
        material: THREE.Material,
        hotspot?: DioramaHotspotId,
      ): THREE.Mesh | null => {
        const src = findNamedMesh(gltf, nodeName);
        if (!src) return null;
        // Clone geometry so cached GLTF stays intact across room returns while this WebGL context owns & disposes cleanly
        const geo = this.track(src.geometry.clone());
        usedGeometries.add(geo);
        const mesh = new THREE.Mesh(geo, material);
        mesh.position.copy(src.position);
        mesh.quaternion.copy(src.quaternion);
        mesh.scale.copy(src.scale);
        if (hotspot) {
          tagHotspot(mesh, hotspot);
          this.interactiveRoots.push(mesh);
        }
        roomRoot.add(mesh);
        return mesh;
      };

      // 1. Core Room Shell, Furniture, Props & Stationary Study Chair
      // NOTE: `deskShelfStuf` contains props across the whole room (wall shelves, desk items, chess set, TV console).
      // We do NOT tag the whole mesh as `"bookshelf"`; instead we only recognize hits inside `wallBookshelfBounds`!
      this.roomFurnitureMesh = mountNode(roomGltf, "roomFurniture", roomShaderMat);
      this.deskShelfMesh = mountNode(roomGltf, "deskShelfStuf", roomShaderMat);
      if (this.deskShelfMesh) {
        this.interactiveRoots.push(this.deskShelfMesh);
      }
      this.chairTopMesh = mountNode(chairGltf, "chairTop", roomShaderMat);
      if (this.chairTopMesh) {
        // Keep the chair neatly facing the desk instead of inheriting the GLB's angled export pose or auto-spinning.
        this.chairTopMesh.rotation.set(0, 0, 0);
      }

      // 2. Photo frames sitting right on the upper floating wall shelf -> part of wall bookshelf region
      const frameMesh = mountNode(roomGltf, "frame", frameShaderMat, "bookshelf");

      // 3. Custom Live Pinboard inside the real 3D Wooden Frame on Crimson Wall
      // Replaces the original author's hardcoded college photos & English sticky notes with a live
      // high-res CanvasTexture recessed inside the exact inner corkboard opening of `roomFurniture`:
      // X = -5.272 (4mm in front of backing, 52mm recessed inside frame lip), Y = [2.099, 3.729], Z = [-3.357, -0.526]
      const pinboardCanvas = document.createElement("canvas");
      pinboardCanvas.width = 1600;
      pinboardCanvas.height = 920;
      const pinboardTex = this.track(new THREE.CanvasTexture(pinboardCanvas));
      pinboardTex.colorSpace = THREE.SRGBColorSpace;
      pinboardTex.anisotropy = Math.min(4, maxAnisotropy);
      const pinboardGeo = this.track(new THREE.PlaneGeometry(2.831, 1.63));
      const pinboardMat = this.track(
        new THREE.MeshBasicMaterial({
          map: pinboardTex,
          color: this.dayPinboardColor.clone().lerp(this.nightPinboardColor, this.currentNightMix),
        }),
      );
      const pinboardMesh = new THREE.Mesh(pinboardGeo, pinboardMat);
      pinboardMesh.position.set(-5.272, 2.914, -1.9415);
      pinboardMesh.rotation.y = Math.PI / 2;
      tagHotspot(pinboardMesh, "pinboard");
      this.interactiveRoots.push(pinboardMesh);
      roomRoot.add(pinboardMesh);
      this.stationMeshes.set("pinboard", pinboardMesh);
      this.addHoverOutline(pinboardMesh, "pinboard", 38);
      this.pinboardCanvas = pinboardCanvas;
      this.pinboardTex = pinboardTex;
      this.pinboardMat = pinboardMat;
      void this.redrawPinboardTexture();

      // 4. Tall Window Panes -> Day / Night Sunset vs Moonlight Toggle
      this.windowMat = this.track(
        new THREE.MeshBasicMaterial({
          color: this.dayWindowColor.clone().lerp(this.nightWindowColor, this.currentNightMix),
          toneMapped: false,
        }),
      );
      mountNode(roomGltf, "window", this.windowMat, "window");

      // 5. Real 3D Floating Day / Night Toggle Pill (`switchBound` + spring-animated `Sphere`)
      const switchBoundMat = this.track(new THREE.MeshBasicMaterial({ color: "#131313" }));
      mountNode(roomGltf, "switchBound", switchBoundMat, "themeSwitch");

      const sphereSrc = findNamedMesh(roomGltf, "Sphere");
      if (sphereSrc) {
        const sphereGeo = this.track(sphereSrc.geometry.clone());
        usedGeometries.add(sphereGeo);
        const sphereMat = this.track(
          new THREE.MeshBasicMaterial({ color: "#e8f8ff", toneMapped: false }),
        );
        const orbGroup = new THREE.Group();
        orbGroup.position.z = THREE.MathUtils.lerp(0.1, 0.6, this.switchSpringPos);

        const orbMesh = new THREE.Mesh(sphereGeo, sphereMat);
        orbMesh.position.copy(sphereSrc.position);
        orbMesh.quaternion.copy(sphereSrc.quaternion);
        orbMesh.scale.copy(sphereSrc.scale);
        tagHotspot(orbMesh, "themeSwitch");
        this.interactiveRoots.push(orbMesh);
        orbGroup.add(orbMesh);

        const glowTex = this.track(createOrbGlowSpriteTexture());
        const glowMat = this.track(
          new THREE.SpriteMaterial({
            map: glowTex,
            color: this.dayOrbGlowColor.clone().lerp(this.nightOrbGlowColor, this.currentNightMix),
            transparent: true,
            opacity: 0.55,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            toneMapped: false,
          }),
        );
        const glowSprite = new THREE.Sprite(glowMat);
        glowSprite.position.copy(sphereSrc.position);
        glowSprite.scale.set(0.92, 0.92, 1);
        orbGroup.add(glowSprite);

        roomRoot.add(orbGroup);
        this.switchOrbGroup = orbGroup;
        this.switchOrbMesh = orbMesh;
        this.switchGlowSprite = glowSprite;
      }

      // 6. Live Interactive Screens with crisp white hover outline & smooth camera focus targets
      const monTex = this.track(
        createMonitorScreenTexture(this.latestContent.recentBookTitle, this.latestContent.bookCount),
      );
      this.monitorScreenMat = this.track(
        new THREE.MeshBasicMaterial({ map: monTex, toneMapped: false }),
      );
      const monitorMesh = mountNode(roomGltf, "monitor", this.monitorScreenMat, "monitor");
      if (monitorMesh) {
        this.stationMeshes.set("monitor", monitorMesh);
        this.addHoverOutline(monitorMesh, "monitor");
      }

      // Laptop display uses our live-painted 点点书房 Vinyl Turntable CanvasTexture (no fake Spotify clone)
      const vinylScreen = createVinylLaptopScreenCanvas();
      this.track(vinylScreen.texture);
      this.updateVinylScreenTex = vinylScreen.update;
      const laptopBgMat = this.track(
        new THREE.MeshBasicMaterial({ map: vinylScreen.texture, toneMapped: false }),
      );
      const laptopMesh = mountNode(roomGltf, "laptop", laptopBgMat, "laptop");
      if (laptopMesh) {
        this.stationMeshes.set("laptop", laptopMesh);
        this.addHoverOutline(laptopMesh, "laptop");
      }

      const tvScreen = createSmartTvScreenCanvas();
      this.track(tvScreen.texture);
      this.updateTvScreenTex = tvScreen.update;
      if (this.pendingTvScreenState) {
        tvScreen.update(this.pendingTvScreenState);
      }
      const tvMat = this.track(new THREE.MeshBasicMaterial({ map: tvScreen.texture, toneMapped: false }));
      const tvMesh = mountNode(roomGltf, "tvdisplay", tvMat, "tv");
      if (tvMesh) {
        this.stationMeshes.set("tv", tvMesh);
        this.addHoverOutline(tvMesh, "tv");
      }

      const phoneMat = this.track(
        new THREE.MeshBasicMaterial({ map: smartphoneTex, toneMapped: false }),
      );
      const phoneMesh = mountNode(roomGltf, "smartphoneDisp", phoneMat, "ai");
      if (phoneMesh) {
        this.stationMeshes.set("ai", phoneMesh);
        this.addHoverOutline(phoneMesh, "ai");
      }

      // 7. Live Analog Wall Clock Hands (`clock.glb`)
      const clockHandMat = this.track(new THREE.MeshBasicMaterial({ color: "#000000" }));
      const mountClockHand = (name: string): THREE.Mesh | null => {
        const src = findNamedMesh(clockGltf, name);
        if (!src) return null;
        const geo = this.track(src.geometry.clone());
        usedGeometries.add(geo);
        const mesh = new THREE.Mesh(geo, clockHandMat);
        mesh.position.copy(src.position);
        mesh.rotation.set(0, 0, 0);
        roomRoot.add(mesh);
        return mesh;
      };
      this.clockHourMesh = mountClockHand("clockHour");
      this.clockMinuteMesh = mountClockHand("clockMinute");
      this.clockSecondMesh = mountClockHand("clockSecond");

      // Center the entire room assembly identically to `@react-three/drei`'s `<Center>`
      roomRoot.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(roomRoot);
      const center = box.getCenter(new THREE.Vector3());
      roomRoot.position.sub(center);

      // 7b. Physical Architectural Library Entrance Bay (+Z cream wall continuation & dark walnut door)
      // Mounted onto `roomRoot` after base centering so all existing furniture/station coordinates stay exact!
      const libraryDoorCtrl = buildStudyLibraryDoorwayBay(
        (res) => this.track(res),
        this.currentNightMix,
      );
      tagHotspot(libraryDoorCtrl.hitMesh, "libraryDoor");
      this.interactiveRoots.unshift(libraryDoorCtrl.hitMesh);
      roomRoot.add(libraryDoorCtrl.root);
      this.libraryDoorController = libraryDoorCtrl;
      roomRoot.updateMatrixWorld(true);

      if (monitorMesh) {
        this.monitorWorldBox = new THREE.Box3().setFromObject(monitorMesh);
      }
      if (laptopMesh) {
        laptopMesh.updateWorldMatrix(true, false);
        const posAttr = laptopMesh.geometry.attributes.position;
        if (posAttr) {
          const verts: THREE.Vector3[] = [];
          for (let i = 0; i < posAttr.count; i++) {
            verts.push(
              new THREE.Vector3(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i)).applyMatrix4(
                laptopMesh.matrixWorld,
              ),
            );
          }
          this.laptopWorldVertices = verts;
        }
      }
      if (tvMesh) {
        this.tvWorldBox = new THREE.Box3().setFromObject(tvMesh);
      }
      this.pinboardWorldBox = new THREE.Box3().setFromObject(pinboardMesh);

      // Compute exact tight world bounds for the upper back-wall floating bookshelves using
      // `frame` (standing on those shelves) + `monitor` top edge so chess table & big TV NEVER match.
      if (frameMesh && monitorMesh) {
        const frameBox = new THREE.Box3().setFromObject(frameMesh);
        const monBox = new THREE.Box3().setFromObject(monitorMesh);
        this.wallBookshelfBounds = new THREE.Box3(
          new THREE.Vector3(
            Math.min(frameBox.min.x - 1.5, monBox.min.x - 1.9),
            monBox.max.y + 0.08, // strictly above the ultrawide monitor
            monBox.min.z - 0.15, // strictly along the back cream wall (far from chess table & TV)
          ),
          new THREE.Vector3(
            Math.max(frameBox.max.x + 1.0, monBox.max.x + 1.4),
            frameBox.max.y + 0.65,
            Math.max(frameBox.max.z, monBox.max.z) + 0.8,
          ),
        );
      }

      this.roomRoot = roomRoot;
      const centeredBox = new THREE.Box3().setFromObject(roomRoot);
      const shrinkX = (centeredBox.max.x - centeredBox.min.x) * 0.2;
      const shrinkY = (centeredBox.max.y - centeredBox.min.y) * 0.16;
      const shrinkZ = (centeredBox.max.z - centeredBox.min.z) * 0.2;
      this.roomPanBounds = {
        minX: centeredBox.min.x + shrinkX,
        maxX: centeredBox.max.x - shrinkX,
        minY: Math.min(this.defaultOverviewTarget.y - 0.6, centeredBox.min.y + shrinkY),
        maxY: Math.max(this.defaultOverviewTarget.y + 1.8, centeredBox.max.y - shrinkY),
        minZ: centeredBox.min.z + shrinkZ,
        maxZ: centeredBox.max.z - shrinkZ,
      };
      this.scene.add(roomRoot);

      // 8. Companion Golden Retriever living directly on the 3D wooden oak floor
      const floorCollisionMeshes = [
        this.roomFurnitureMesh,
        this.deskShelfMesh,
        this.chairTopMesh,
        this.libraryDoorController?.walkableFloorMesh ?? null,
      ].filter((m): m is THREE.Mesh => m !== null);
      this.dogController = new DioramaDogController(this.scene, floorCollisionMeshes, centeredBox);
      this.interactiveRoots.unshift(this.dogController.getHitTarget());

      // 9. Seated 3D VRM Study Companion mounted directly onto the desk chair
      const chairPos = this.chairTopMesh
        ? this.chairTopMesh.position.clone()
        : new THREE.Vector3(2.321, 0.776, 1.492);
      this.avatarController = new DioramaAvatarController(
        roomRoot,
        chairPos,
        this.avatarConfig,
        {
          musicPlaying: this.latestContent.soundPlaying,
          cameraView: this.cameraView,
          recentBookTitle: this.latestContent.recentBookTitle,
        },
        this.currentNightMix,
        this.neonConfig,
        (status) => this.callbacks.onAvatarLoadStatus?.(status),
      );
      this.avatarController.setHiddenForStationFocus(this.cameraView === "monitor");
      if (this.dogController) {
        this.avatarController.setNavigationContext(this.dogController.getNavGrid(), (spotId) => {
          if (spotId === "dog") {
            const avWorld = this.avatarController?.getWorldPosition(this.tmpAvatarWorld);
            this.dogController?.pet(avWorld);
            this.callbacks.onDogPetted?.();
          }
          if (spotId === "chair" && this.hoveredId === "deskChair") {
            this.emitHover(null);
          }
          if (spotId === "library_door" && this.libraryPortalPhase === "walking") {
            this.beginLibraryDoorOpenSequence();
            return;
          }
          this.callbacks.onAvatarSpotArrived?.(spotId);
        });
      }
      this.interactiveRoots.unshift(this.avatarController.getHitTarget());

      // 10. Lightweight invisible interactive hit-volumes for direct 3D clicking on coffee-table chess, beanbag, bed & desk chair
      const spotHitMat = this.track(
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
      );
      const addFurnitureHotspot = (
        id: "chessTable" | "beanbag" | "bed" | "deskChair",
        size: readonly [number, number, number],
        pos: readonly [number, number, number],
      ) => {
        const mesh = new THREE.Mesh(
          this.track(new THREE.BoxGeometry(size[0], size[1], size[2])),
          spotHitMat,
        );
        mesh.position.set(pos[0], pos[1], pos[2]);
        mesh.userData.hotspotId = id;
        roomRoot.add(mesh);
        this.interactiveRoots.push(mesh);
      };
      addFurnitureHotspot("chessTable", [2.55, 1.05, 1.45], [2.28, 0.66, -1.3]);
      addFurnitureHotspot("beanbag", [1.65, 1.05, 1.55], [4.1, 0.68, 0.52]);
      addFurnitureHotspot("bed", [2.4, 1.2, 4.4], [-2.85, 0.85, 1.35]);
      // Direct click on either the gaming chair or wooden desk surface walks the avatar smoothly back to sit at the desk
      // (strictly lower priority than monitor, laptop, bookshelf & avatar in `pickHotspot()`!)
      addFurnitureHotspot("deskChair", [1.55, 2.35, 1.5], [chairPos.x, 1.32, chairPos.z]);
      addFurnitureHotspot("deskChair", [4.05, 1.78, 1.28], [2.3, 1.08, 2.86]);

      this.applyNightMix(this.currentNightMix);
      this.applyNeonConfig();
      this.updateAnalogClock();
      // Render the completed room synchronously BEFORE signalling "ready" so the warm poster fades onto a live frame!
      this.renderer.render(this.scene, this.camera);
      this.callbacks.onLoadProgress?.(100, "书房已就绪");
      this.callbacks.onLoadStateChange?.("ready");
    } catch (err) {
      dracoLoader.dispose();
      if (!this.disposed) {
        const message = err instanceof Error ? err.message : "3D 书房资源加载失败";
        this.callbacks.onLoadStateChange?.("error", message);
      }
    }
  }

  private disposeGltfScene(gltf: GLTF): void {
    gltf.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else {
          mesh.material?.dispose();
        }
      }
    });
  }

  private disposeUnusedGltfGeometries(gltf: GLTF, used: Set<THREE.BufferGeometry>): void {
    gltf.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry && !used.has(mesh.geometry)) {
          mesh.geometry.dispose();
        }
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else {
          mesh.material?.dispose();
        }
      }
    });
  }

  private applyNightMix(mix: number): void {
    this.updateBackdropMix?.(mix);
    for (const mat of this.nightMixMaterials) {
      const u = mat.uniforms.NightMix;
      if (u) u.value = mix;
    }
    if (this.windowMat) {
      this.windowMat.color.copy(this.dayWindowColor).lerp(this.nightWindowColor, mix);
    }
    if (this.switchGlowSprite) {
      this.switchGlowSprite.material.color
        .copy(this.dayOrbGlowColor)
        .lerp(this.nightOrbGlowColor, mix);
    }
    if (this.pinboardMat) {
      this.pinboardMat.color.copy(this.dayPinboardColor).lerp(this.nightPinboardColor, mix);
    }
    this.libraryDoorController?.setNightMix(mix);
    this.dogController?.setNightMix(mix);
    this.avatarController?.setNightMix(mix);
  }

  private applyNeonConfig(): void {
    for (const mat of this.neonShaderMaterials) {
      const uniforms = mat.uniforms;
      (uniforms.lightBoardColor?.value as THREE.Color | undefined)?.set(this.neonConfig.boardColor);
      if (uniforms.lightBoardStrength) uniforms.lightBoardStrength.value = this.neonConfig.boardStrength;

      (uniforms.lightPcColor?.value as THREE.Color | undefined)?.set(this.neonConfig.pcColor);
      if (uniforms.lightPcStrength) uniforms.lightPcStrength.value = this.neonConfig.pcStrength;

      (uniforms.lightDeskColor?.value as THREE.Color | undefined)?.set(this.neonConfig.deskColor);
      if (uniforms.lightDeskStrength) uniforms.lightDeskStrength.value = this.neonConfig.deskStrength;
    }
    this.avatarController?.setNeonConfig(this.neonConfig);
  }

  public setNightMode(isNight: boolean): void {
    this.targetNightMix = isNight ? 1 : 0;
  }

  public setNeonConfig(next: DioramaNeonConfig): void {
    this.neonConfig = { ...next };
    this.applyNeonConfig();
  }

  public setAvatarConfig(next: StudyAvatarConfig, forceReloadCustom = false): void {
    this.avatarConfig = {
      ...next,
      accessories: { ...next.accessories },
    };
    void this.avatarController?.setConfig(this.avatarConfig, forceReloadCustom);
  }

  public greetAvatar(): void {
    this.avatarController?.greet();
  }

  public setKeyboardRoamEnabled(enabled: boolean): void {
    this.keyboardRoamEnabled = enabled;
    if (!enabled) {
      this.pressedMoveKeys.clear();
      if (this.wasKeyboardMoving) {
        this.wasKeyboardMoving = false;
        this.avatarController?.applyKeyboardMove(0, 0, false, 0.016);
      }
    }
  }

  public setCameraFollowAvatar(follow: boolean): void {
    this.cameraFollowAvatar = follow;
  }

  public setAvatarExpression(mood: StudyAvatarExpressionMood, durationSec = 4.2): void {
    this.avatarController?.setExpressionMood(mood, durationSec);
  }

  public getAvatarState(): AvatarRuntimeState | null {
    return this.avatarController ? this.avatarController.getRuntimeState() : null;
  }

  public walkAvatarToSpot(spotId: StudyRoomSpotId): boolean {
    if (!this.avatarController || !this.avatarController.isVisible()) {
      if (spotId === "dog" && this.dogController) {
        this.dogController.pet();
        this.callbacks.onDogPetted?.();
        return true;
      }
      return false;
    }
    const dogPos = this.dogController
      ? this.dogController.getWorldPosition(this.lastDogWorldPos)
      : undefined;
    return this.avatarController.walkToSpot(spotId, dogPos);
  }

  public summonDogToAvatar(): boolean {
    if (!this.dogController) return false;
    let targetWorld: THREE.Vector3;
    if (this.avatarController && this.avatarController.isVisible()) {
      const avWorld = this.avatarController.getWorldPosition(this.tmpAvatarWorld);
      const st = this.avatarController.getRuntimeState();
      targetWorld = new THREE.Vector3(
        avWorld.x + Math.sin(st.yaw) * 1.15,
        this.dogController.getFloorY(),
        avWorld.z + Math.cos(st.yaw) * 1.15,
      );
    } else {
      targetWorld = new THREE.Vector3(0.4, this.dogController.getFloorY(), -0.5);
    }
    const ok = this.dogController.summonToWorldPoint(targetWorld);
    if (ok) {
      this.callbacks.onDogSummoned?.();
    }
    return ok;
  }

  public triggerNearbyInteract(): StudyRoomSpotId | null {
    const hint = this.computeNearbyInteractHint();
    if (!hint) return null;
    const state = this.avatarController?.getRuntimeState();
    if (state && !state.isWalking && state.activeSpot === hint.spotId) {
      if (hint.spotId === "pinboard") {
        this.focusView("pinboard");
      } else if (hint.spotId === "tv_spot") {
        this.focusView("tv");
      } else if (hint.spotId === "chess_table") {
        this.callbacks.onAvatarSpotArrived?.("chess_table");
      } else if (hint.spotId === "dog") {
        this.walkAvatarToSpot("dog");
      } else if (hint.spotId === "library_door") {
        this.callbacks.onHotspotClick?.("libraryDoor");
      }
      return hint.spotId;
    }
    if (hint.spotId === "library_door") {
      this.callbacks.onHotspotClick?.("libraryDoor");
      return hint.spotId;
    }
    this.walkAvatarToSpot(hint.spotId);
    return hint.spotId;
  }

  /**
   * Plays the natural Study Room -> 3D Library doorway sequence:
   * 1) Companion walks briskly to the dark-walnut Library Door (unless already there or hidden)
   * 2) Walnut door swings smoothly outward revealing warm sunlit bookstore glow
   * 3) Camera glides smoothly toward the open doorway while triggering the warm crossfade switch
   */
  public enterLibraryThroughDoor(onReadyToSwitch: () => void): void {
    if (this.disposed) return;
    if (this.libraryPortalPhase === "opening" || this.libraryPortalPhase === "entering") {
      return;
    }
    if (this.libraryPortalPhase === "walking") {
      // Second click while walking skips remaining footsteps and swings the door open right away
      this.pendingLibrarySwitch = onReadyToSwitch;
      this.beginLibraryDoorOpenSequence();
      return;
    }

    this.pendingLibrarySwitch = onReadyToSwitch;
    this.pressedMoveKeys.clear();
    if (this.cameraView !== "overview") {
      this.returnToOverview();
    }
    this.emitHover(null);

    if (this.avatarController && this.avatarController.isVisible()) {
      const st = this.avatarController.getRuntimeState();
      const [doorX, , doorZ] = STUDY_LIBRARY_DOOR_SPEC.avatarStandLocal;
      const dist = Math.hypot(st.localX - doorX, st.localZ - doorZ);
      this.avatarController.setExpressionMood("happy", 3.6);

      if (dist <= 0.95) {
        this.beginLibraryDoorOpenSequence();
        return;
      }

      this.libraryPortalPhase = "walking";
      this.callbacks.onLibraryPortalPhase?.("walking");
      const started = this.walkAvatarToSpot("library_door");
      if (!started) {
        this.beginLibraryDoorOpenSequence();
        return;
      }
      if (this.libraryPortalWalkTimeout !== null) {
        window.clearTimeout(this.libraryPortalWalkTimeout);
      }
      this.libraryPortalWalkTimeout = window.setTimeout(() => {
        this.libraryPortalWalkTimeout = null;
        if (!this.disposed && this.libraryPortalPhase === "walking") {
          this.beginLibraryDoorOpenSequence();
        }
      }, 2100);
      return;
    }

    this.beginLibraryDoorOpenSequence();
  }

  private beginLibraryDoorOpenSequence(): void {
    if (this.disposed) return;
    if (this.libraryPortalWalkTimeout !== null) {
      window.clearTimeout(this.libraryPortalWalkTimeout);
      this.libraryPortalWalkTimeout = null;
    }
    this.libraryPortalPhase = "opening";
    this.libraryDoorOpenTimer = 0;
    this.libraryPortalEntered = false;
    this.callbacks.onLibraryPortalPhase?.("opening");

    if (this.libraryDoorController) {
      const portalCenter = this.libraryDoorController.getPortalWorldCenter(this.tmpPortalWorld);
      this.desiredLookAt.set(portalCenter.x, portalCenter.y + 0.08, portalCenter.z + 0.45);
      this.desiredCamPos.set(portalCenter.x + 0.55, portalCenter.y + 0.34, portalCenter.z - 3.35);
    }
  }

  private computeNearbyInteractHint(): NearbyInteractHint | null {
    if (
      !this.avatarController ||
      !this.avatarController.isVisible() ||
      !this.roomRoot ||
      (this.cameraView !== "overview" && this.cameraView !== "avatar")
    ) {
      return null;
    }
    const st = this.avatarController.getRuntimeState();
    let dogLocalX: number | undefined;
    let dogLocalZ: number | undefined;
    if (this.dogController) {
      const dw = this.dogController.getWorldPosition(this.lastDogWorldPos);
      dogLocalX = dw.x - this.roomRoot.position.x;
      dogLocalZ = dw.z - this.roomRoot.position.z;
    }
    return resolveNearbyInteractHint({
      avatarLocalX: st.localX,
      avatarLocalZ: st.localZ,
      activeSpot: st.activeSpot,
      isWalking: st.isWalking,
      dogLocalX,
      dogLocalZ,
    });
  }

  private syncAvatarActivity(): void {
    this.avatarController?.setActivity({
      musicPlaying: Boolean(this.latestContent.soundPlaying || this.playingTrackId),
      cameraView: this.cameraView,
      recentBookTitle: this.latestContent.recentBookTitle,
    });
  }

  /** Live-update the 3 framed shelf photos (custom user uploads or default 点点读书 artwork). */
  public setCustomPhotoFrames(next: DioramaPhotoFramesConfig): void {
    this.photoFramesConfig = { ...next };
    const mat = this.frameShaderMat;
    if (!mat) return;
    void createPhotoFrameTextures(this.photoFramesConfig).then(({ dayTex, nightTex }) => {
      if (this.disposed || this.frameShaderMat !== mat) {
        dayTex.dispose();
        nightTex.dispose();
        return;
      }
      const prevDay = mat.uniforms.dbakedm?.value as THREE.Texture | undefined;
      const prevNight = mat.uniforms.nbakedm?.value as THREE.Texture | undefined;
      this.track(dayTex);
      this.track(nightTex);
      if (mat.uniforms.dbakedm) mat.uniforms.dbakedm.value = dayTex;
      if (mat.uniforms.nbakedm) mat.uniforms.nbakedm.value = nightTex;
      mat.needsUpdate = true;
      prevDay?.dispose();
      prevNight?.dispose();
    });
  }

  /** Live-update the user's Polaroids, photos, and reading notes rendered on the 3D wall pinboard. */
  public setPinboardItems(items: PinboardItem[]): void {
    this.pinboardItems = [...items];
    void this.redrawPinboardTexture();
  }

  private async redrawPinboardTexture(): Promise<void> {
    const canvas = this.pinboardCanvas;
    const tex = this.pinboardTex;
    if (!canvas || !tex) return;
    const token = ++this.pinboardRenderToken;
    await renderPinboardToCanvas(canvas, this.pinboardItems);
    if (this.disposed || token !== this.pinboardRenderToken) return;
    tex.needsUpdate = true;
  }

  public updateVinylScreen(state: VinylLaptopScreenState): void {
    this.updateVinylScreenTex?.(state);
  }

  public updateTvScreen(state: SmartTvScreenState): void {
    this.pendingTvScreenState = state;
    this.updateTvScreenTex?.(state);
  }

  public updateLiveContent(content: NeonDioramaContentSnapshot): void {
    this.latestContent = { ...content };

    if (this.monitorScreenMat) {
      const oldMap = this.monitorScreenMat.map;
      const nextMap = this.track(
        createMonitorScreenTexture(content.recentBookTitle, content.bookCount),
      );
      this.monitorScreenMat.map = nextMap;
      this.monitorScreenMat.needsUpdate = true;
      oldMap?.dispose();
    }
    this.syncAvatarActivity();
  }

  /** Toggle playback of one of the 5 clickable 3D song tracks on the laptop screen. */
  public toggleMusicTrack(trackId: DioramaMusicTrackId): void {
    if (this.playingTrackId === trackId) {
      this.stopMusic();
      return;
    }

    const row = this.musicRows.get(trackId);
    if (!row) return;

    // Reset previous track card back to Play icon
    if (this.playingTrackId) {
      const prevRow = this.musicRows.get(this.playingTrackId);
      if (prevRow) {
        prevRow.material.map = prevRow.pauseTex;
        prevRow.material.needsUpdate = true;
      }
    }

    if (this.audioEl) {
      this.audioEl.pause();
    }

    const url = resolvePublicAsset(`${ASSET_BASE}${row.info.audioPath}`);
    const audio = new Audio(url);
    audio.loop = true;
    audio.volume = this.musicVolume;
    this.audioEl = audio;
    this.playingTrackId = trackId;

    row.material.map = row.playTex;
    row.material.needsUpdate = true;
    this.callbacks.onMusicTrackChange?.(row.info);

    void audio.play().catch(() => {
      // Ignore autoplay rejections if window loses activation mid-play
    });
  }

  public stopMusic(): void {
    if (this.audioEl) {
      this.audioEl.pause();
      this.audioEl.currentTime = 0;
      this.audioEl = null;
    }
    if (this.playingTrackId) {
      const prevRow = this.musicRows.get(this.playingTrackId);
      if (prevRow) {
        prevRow.material.map = prevRow.pauseTex;
        prevRow.material.needsUpdate = true;
      }
      this.playingTrackId = null;
      this.callbacks.onMusicTrackChange?.(null);
    }
  }

  public setMusicVolume(volume: number): void {
    this.musicVolume = Math.max(0, Math.min(1, volume));
    if (this.audioEl) {
      this.audioEl.volume = this.musicVolume;
    }
  }

  /** Smoothly flies camera directly in front of a focused 3D station, matching Room_Portfolio CameraManager. */
  public focusView(view: DioramaCameraView): void {
    if (view === "overview") {
      this.returnToOverview();
      return;
    }
    const pose = this.computeStationFocusPose(view);
    if (!pose) return;

    this.cameraView = view;
    this.focusZoomDelta = 0;
    this.desiredCamPos.copy(pose.position);
    this.desiredLookAt.copy(pose.target);
    this.setOutlineVisibility(null);
    this.emitHover(null);
    this.avatarController?.setHiddenForStationFocus(view === "monitor");
    this.syncAvatarActivity();
    this.callbacks.onCameraViewChange?.(view);
  }

  /** Smoothly returns camera from any close-up view back to the room overview. */
  public returnToOverview(): void {
    const wasFocused = this.cameraView !== "overview";
    this.cameraView = "overview";
    this.focusZoomDelta = 0;
    this.syncDesiredOverviewCamera();
    this.avatarController?.setHiddenForStationFocus(false);
    this.syncAvatarActivity();
    if (wasFocused) {
      this.callbacks.onCameraViewChange?.("overview");
    }
  }

  private emitZoomPercent(): void {
    const pct = zoomScaleToPercent(this.zoomScale);
    if (pct !== this.lastEmittedZoomPercent) {
      this.lastEmittedZoomPercent = pct;
      this.callbacks.onZoomChange?.(pct);
    }
  }

  private pickCursorWorldPoint(): THREE.Vector3 | null {
    if (this.pointerNdc.x < -1 || this.pointerNdc.x > 1 || this.pointerNdc.y < -1 || this.pointerNdc.y > 1) {
      return null;
    }
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    if (this.roomRoot) {
      const hits = this.raycaster.intersectObject(this.roomRoot, true);
      for (const hit of hits) {
        if (hit.object instanceof THREE.Mesh) {
          return hit.point.clone();
        }
      }
    }
    const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -this.defaultOverviewTarget.y);
    const point = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(floorPlane, point) ? point : null;
  }

  private applyOverviewZoom(nextScale: number, cursorWorldPoint: THREE.Vector3 | null): void {
    const prevScale = this.zoomScale;
    const clamped = clampZoomScale(nextScale);
    if (Math.abs(clamped - prevScale) < 0.0005) return;

    const nextTarget = computeNextOverviewTarget({
      currentTarget: this.overviewTarget,
      defaultTarget: this.defaultOverviewTarget,
      cursorWorldPoint,
      prevZoom: prevScale,
      nextZoom: clamped,
      bounds: this.roomPanBounds,
    });
    this.overviewTarget.set(nextTarget.x, nextTarget.y, nextTarget.z);
    this.zoomScale = clamped;
    this.desiredSpherical.radius = this.computeFittedBaseRadius() / this.zoomScale;
    this.syncDesiredOverviewCamera();
    this.emitZoomPercent();
  }

  public getZoomPercent(): number {
    return zoomScaleToPercent(this.zoomScale);
  }

  public zoomBy(factor: number): void {
    if (!Number.isFinite(factor) || factor <= 0) return;
    if (this.cameraView === "overview") {
      this.applyOverviewZoom(this.zoomScale * factor, null);
    } else {
      const step = -Math.log(factor) * 1.15;
      this.focusZoomDelta = Math.max(-0.75, Math.min(2.0, this.focusZoomDelta + step));
      const pose = this.computeStationFocusPose(this.cameraView);
      if (pose) {
        this.desiredCamPos.copy(pose.position);
        this.desiredLookAt.copy(pose.target);
      }
    }
  }

  public resetZoom(): void {
    if (this.cameraView !== "overview") {
      this.focusZoomDelta = 0;
      const pose = this.computeStationFocusPose(this.cameraView);
      if (pose) {
        this.desiredCamPos.copy(pose.position);
        this.desiredLookAt.copy(pose.target);
      }
      return;
    }
    this.zoomScale = DIORAMA_DEFAULT_ZOOM_SCALE;
    this.overviewTarget.copy(this.defaultOverviewTarget);
    this.desiredSpherical.radius = this.computeFittedBaseRadius();
    this.syncDesiredOverviewCamera();
    this.emitZoomPercent();
  }

  public resetCamera(): void {
    this.zoomScale = DIORAMA_DEFAULT_ZOOM_SCALE;
    this.focusZoomDelta = 0;
    this.overviewTarget.copy(this.defaultOverviewTarget);
    this.desiredSpherical.azimuth = this.defaultSpherical.azimuth;
    this.desiredSpherical.polar = this.defaultSpherical.polar;
    this.desiredSpherical.radius = this.computeFittedBaseRadius();
    const wasFocused = this.cameraView !== "overview";
    this.cameraView = "overview";
    this.syncDesiredOverviewCamera();
    this.emitZoomPercent();
    if (wasFocused) {
      this.callbacks.onCameraViewChange?.("overview");
    }
  }

  private computeStationFocusPose(view: Exclude<DioramaCameraView, "overview">): FocusPose | null {
    if (view === "avatar") {
      if (!this.avatarController || !this.avatarController.isVisible()) return null;
      const anchor = this.avatarController.getFocusWorldAnchor();
      const st = this.avatarController.getRuntimeState();
      // Keep camera in the open cutaway side of the room so it never clips behind walls
      const isChair = st.activeSpot === "chair";
      const isBehindTv = st.activeSpot === "dog" || st.activeSpot === "tv_spot" || st.localZ < -0.9;
      const dir = isChair
        ? new THREE.Vector3(0.84, 0.2, 0.5).normalize()
        : isBehindTv
          ? new THREE.Vector3(0.58, 0.62, -0.52).normalize()
          : new THREE.Vector3(0.68, 0.28, -0.68).normalize();
      const dist = Math.max(2.1, (isChair ? 3.25 : 4.2) + this.focusZoomDelta);
      return {
        position: anchor.clone().addScaledVector(dir, dist),
        target: anchor.clone().add(new THREE.Vector3(0, isChair ? -0.06 : -0.34, isChair ? 0.08 : 0)),
      };
    }

    const mesh = this.stationMeshes.get(view);
    if (!mesh) return null;

    const box = new THREE.Box3().setFromObject(mesh);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());

    const aspect = Math.max(0.7, this.camera.aspect || 16 / 9);
    const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));

    const fitDistance = (w: number, h: number, fillW: number, fillH: number, minD: number): number => {
      const distH = h / (2 * fillH * tanHalfFov);
      const distW = w / (2 * fillW * tanHalfFov * aspect);
      return Math.max(minD, distH, distW);
    };

    if (view === "monitor") {
      // Ultrawide monitor sits on the +Z back wall facing -Z toward the chair;
      // frame generously (~84% width / 78% height) so the live Win10 desktop is crisp & spacious!
      const dist = fitDistance(size.x, size.y, 0.84, 0.78, 2.05) + this.focusZoomDelta;
      return {
        position: new THREE.Vector3(center.x, center.y + 0.02, center.z - dist),
        target: new THREE.Vector3(center.x, center.y, center.z),
      };
    }

    if (view === "laptop") {
      // Exact face-on surface normal of `laptop` decoded from RoomModel.glb;
      // frame generously (~86% width / 80% height) so the interactive Vinyl Turntable is crisp & spacious!
      const dir = new THREE.Vector3(0.82, 0.155, -0.55).normalize();
      const screenWidth = Math.hypot(size.x, size.z);
      const dist = fitDistance(screenWidth * 1.03, size.y * 1.12, 0.86, 0.8, 1.2) + this.focusZoomDelta;
      const target = new THREE.Vector3(center.x, center.y - 0.025, center.z);
      return {
        position: target.clone().addScaledVector(dir, dist),
        target,
      };
    }

    if (view === "pinboard") {
      // Neon-rimmed corkboard on the -X crimson wall facing +X; frame generously so the
      // interactive Pinboard Studio sits crisp and spacious inside the wooden picture frame.
      const dist = fitDistance(size.z, size.y, 0.82, 0.78, 2.35) + this.focusZoomDelta;
      return {
        position: new THREE.Vector3(center.x + dist, center.y + 0.02, center.z),
        target: new THREE.Vector3(center.x, center.y, center.z),
      };
    }

    if (view === "tv") {
      // Foreground TV screen facing +Z toward the center of the room;
      // frame generously (~88% width / 82% height) so camera clears the chair backrest & shows full DiscoverView UI!
      const dist = fitDistance(size.x, size.y, 0.88, 0.82, 2.75) + this.focusZoomDelta;
      return {
        position: new THREE.Vector3(center.x, center.y + 0.02, center.z + dist),
        target: new THREE.Vector3(center.x, center.y, center.z),
      };
    }

    // "ai" -> smartphone resting nearly flat on the white coffee table, viewed from above
    const span = Math.max(size.x, size.z) * 1.2;
    const dist = fitDistance(span, span, 0.52, 0.52, 1.45) + this.focusZoomDelta;
    const dir = new THREE.Vector3(0.14, 0.96, -0.24).normalize();
    return {
      position: center.clone().addScaledVector(dir, dist),
      target: center.clone(),
    };
  }

  private computeFittedBaseRadius(): number {
    const aspect = this.lastHeight > 0 ? this.lastWidth / this.lastHeight : 16 / 9;
    if (aspect < 1.38) {
      return this.baseRadius * Math.min(1.28, 1.38 / Math.max(0.75, aspect));
    }
    return this.baseRadius;
  }

  private computeSphericalPosition(
    azimuth: number,
    polar: number,
    radius: number,
    target: THREE.Vector3,
    out: THREE.Vector3,
  ): void {
    const sinPhi = Math.sin(polar);
    out.set(
      target.x + radius * sinPhi * Math.sin(azimuth),
      target.y + radius * Math.cos(polar),
      target.z + radius * sinPhi * Math.cos(azimuth),
    );
  }

  private syncDesiredOverviewCamera(): void {
    this.computeSphericalPosition(
      this.desiredSpherical.azimuth,
      this.desiredSpherical.polar,
      this.desiredSpherical.radius,
      this.overviewTarget,
      this.desiredCamPos,
    );
    this.desiredLookAt.copy(this.overviewTarget);
  }

  private updateAnalogClock(): void {
    if (!this.clockHourMesh || !this.clockMinuteMesh || !this.clockSecondMesh) return;
    const date = new Date();
    const smoothSeconds = date.getSeconds() + date.getMilliseconds() / 1000;
    const smoothMinutes = date.getMinutes() + smoothSeconds / 60;
    const smoothHours = date.getHours() + smoothMinutes / 60;

    this.clockSecondMesh.rotation.z = THREE.MathUtils.degToRad(6 * smoothSeconds);
    this.clockMinuteMesh.rotation.z = THREE.MathUtils.degToRad(6 * smoothMinutes);
    this.clockHourMesh.rotation.z = THREE.MathUtils.degToRad(30 * smoothHours);
  }

  private syncSize(immediate = false): void {
    this.needsResize = false;
    const rect = this.container.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    if (w === this.lastWidth && h === this.lastHeight && dpr === this.lastDpr) return;
    this.lastWidth = w;
    this.lastHeight = h;
    this.lastDpr = dpr;

    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();

    if (this.cameraView === "overview") {
      this.desiredSpherical.radius = this.computeFittedBaseRadius() / this.zoomScale;
      this.syncDesiredOverviewCamera();
    } else {
      const pose = this.computeStationFocusPose(this.cameraView);
      if (pose) {
        this.desiredCamPos.copy(pose.position);
        this.desiredLookAt.copy(pose.target);
      }
    }

    if (immediate) {
      this.renderer.setPixelRatio(dpr);
      this.renderer.setSize(w, h, false);
    }
  }

  private pickHotspot(): DioramaHotspotId | null {
    if (this.interactiveRoots.length === 0) return null;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.interactiveRoots, false);
    let fallbackFurniture: DioramaHotspotId | null = null;
    for (const hit of hits) {
      // Strictly gate `deskShelfStuf` hits to ONLY the upper back-wall floating bookshelves
      // so the big TV stand, coffee table, chess pieces, and desk keyboard never trigger bookshelf!
      if (hit.object === this.deskShelfMesh) {
        if (this.wallBookshelfBounds && this.wallBookshelfBounds.containsPoint(hit.point)) {
          return "bookshelf";
        }
        continue;
      }
      const id = hit.object.userData.hotspotId as DioramaHotspotId | undefined;
      if (id) {
        const isFurnitureSpot =
          id === "chessTable" || id === "beanbag" || id === "bed" || id === "deskChair";
        if (isFurnitureSpot) {
          if (
            id === "deskChair" &&
            this.avatarController?.getRuntimeState().locomotionMode === "seated_chair"
          ) {
            continue;
          }
          if (
            (this.cameraView === "overview" || this.cameraView === "avatar") &&
            !fallbackFurniture
          ) {
            fallbackFurniture = id;
          }
          continue;
        }
        // Ignore the roaming puppy while focused tightly on a screen so clicking outside returns cleanly to overview
        if (id === "dog" && this.cameraView !== "overview") {
          continue;
        }
        // In Overview mode, hovering/clicking any song row maps cleanly to the laptop station
        if (isMusicTrackId(id) && this.cameraView !== "laptop") {
          return "laptop";
        }
        return id;
      }
    }
    return fallbackFurniture;
  }

  private setOutlineVisibility(activeId: DioramaHotspotId | null): void {
    this.libraryDoorController?.setHovered(
      activeId === "libraryDoor" &&
        this.cameraView === "overview" &&
        this.libraryPortalPhase === "idle",
    );
    for (const [id, linesList] of this.hoverOutlines.entries()) {
      const shouldShow =
        activeId === id &&
        (isMusicTrackId(id)
          ? this.cameraView === "laptop"
          : this.cameraView === "overview" || (this.cameraView === id && id !== "laptop"));
      for (const obj of linesList) {
        obj.visible = shouldShow;
      }
    }
  }

  private updatePointerFromEvent(ev: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    this.lastScreenPointer = { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
  }

  private emitHover(id: DioramaHotspotId | null): void {
    if (id === this.hoveredId && !id) return;
    this.hoveredId = id;
    this.setOutlineVisibility(this.isDragging ? null : id);

    this.renderer.domElement.style.cursor = this.isDragging
      ? "grabbing"
      : id
        ? "pointer"
        : this.cameraView === "overview"
          ? "grab"
          : "zoom-out";

    if (!id) {
      this.callbacks.onHoverChange?.(null);
      return;
    }
    const meta = HOTSPOT_META[id];
    const isAlreadyFocused = this.cameraView === id;
    let sub = isAlreadyFocused && meta.focusedSub ? meta.focusedSub : meta.sub;
    if (isMusicTrackId(id)) {
      const track = MUSIC_TRACK_BY_ID.get(id);
      if (track) {
        sub =
          this.playingTrackId === id
            ? `${track.artist} · 正在播放（点击暂停）`
            : `${track.artist} · 点击播放`;
      }
    }
    this.callbacks.onHoverChange?.({
      id,
      label: meta.label,
      sub,
      x: this.lastScreenPointer.x,
      y: this.lastScreenPointer.y,
    });
  }

  private readonly onPointerDown = (ev: PointerEvent) => {
    if (ev.button !== 0 && ev.button !== 1 && ev.button !== 2) return;
    if (this.libraryPortalPhase === "opening" || this.libraryPortalPhase === "entering") return;
    this.isDragging = true;
    this.dragMode = ev.button === 2 || ev.button === 1 || ev.shiftKey ? "pan" : "orbit";
    this.dragMoved = 0;
    this.lastPointer = { x: ev.clientX, y: ev.clientY };
    this.updatePointerFromEvent(ev);
    this.renderer.domElement.setPointerCapture(ev.pointerId);
    if (this.cameraView === "overview") {
      this.renderer.domElement.style.cursor = this.dragMode === "pan" ? "move" : "grabbing";
    }
  };

  private readonly onPointerMove = (ev: PointerEvent) => {
    this.updatePointerFromEvent(ev);
    if (this.isDragging) {
      const dx = ev.clientX - this.lastPointer.x;
      const dy = ev.clientY - this.lastPointer.y;
      this.lastPointer = { x: ev.clientX, y: ev.clientY };
      this.dragMoved += Math.hypot(dx, dy);

      if (this.cameraView === "overview") {
        if (this.dragMode === "pan") {
          const panScale = (this.desiredSpherical.radius / Math.max(360, this.lastHeight || 720)) * 0.72;
          const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0).normalize();
          const up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1).normalize();
          const candidate = this.overviewTarget
            .clone()
            .addScaledVector(right, -dx * panScale)
            .addScaledVector(up, dy * panScale);
          const clamped = clampTargetToRoomBounds(candidate, this.roomPanBounds);
          this.overviewTarget.set(clamped.x, clamped.y, clamped.z);
        } else {
          this.desiredSpherical.azimuth = Math.max(
            Math.PI * 0.52,
            Math.min(Math.PI * 0.98, this.desiredSpherical.azimuth - dx * 0.0052),
          );
          this.desiredSpherical.polar = Math.max(
            Math.PI * 0.14,
            Math.min(Math.PI * 0.46, this.desiredSpherical.polar - dy * 0.0044),
          );
        }
        this.syncDesiredOverviewCamera();
      }

      if (this.dragMoved > 6 && this.hoveredId) {
        this.emitHover(null);
      }
      return;
    }

    const hitId = this.pickHotspot();
    this.emitHover(hitId);
  };

  private readonly onPointerUp = (ev: PointerEvent) => {
    if (!this.isDragging) return;
    const endedDragMode = this.dragMode;
    this.isDragging = false;
    this.dragMode = "orbit";
    try {
      this.renderer.domElement.releasePointerCapture(ev.pointerId);
    } catch {
      // Ignore if pointer capture already released
    }
    this.updatePointerFromEvent(ev);

    if (this.dragMoved < 6 && endedDragMode === "orbit") {
      const hitId = this.pickHotspot();
      if (!hitId) {
        // Clicking outside while focused smoothly glides back to room overview (exact Room_Portfolio UX)
        if (this.cameraView !== "overview") {
          this.returnToOverview();
        } else if (!this.tryWalkAvatarAtPointer()) {
          this.trySummonDogAtPointer();
        }
      } else if (hitId === "dog") {
        if (this.avatarController?.isVisible()) {
          this.walkAvatarToSpot("dog");
        } else {
          this.dogController?.pet();
          this.callbacks.onDogPetted?.();
        }
      } else if (hitId === "avatar") {
        this.avatarController?.greet();
        this.callbacks.onAvatarClicked?.();
      } else if (hitId === "chessTable") {
        this.walkAvatarToSpot("chess_table");
      } else if (hitId === "beanbag") {
        this.walkAvatarToSpot("beanbag");
      } else if (hitId === "bed") {
        this.walkAvatarToSpot("bed");
      } else if (hitId === "deskChair") {
        this.walkAvatarToSpot("chair");
      } else if (isMusicTrackId(hitId)) {
        if (this.cameraView !== "laptop") {
          this.focusView("laptop");
        } else {
          // Clicking a song row directly on the 3D laptop screen plays / pauses that track immediately!
          this.toggleMusicTrack(hitId);
        }
      } else if (FOCUSABLE_HOTSPOTS.has(hitId)) {
        const targetView = hitId as Exclude<DioramaCameraView, "overview">;
        if (this.cameraView !== targetView) {
          // 1st click: smoothly fly camera right in front of the screen instead of jumping out!
          this.focusView(targetView);
        } else if (targetView === "ai") {
          // 2nd click while already zoomed into the tabletop smartphone: open AI pane
          this.callbacks.onHotspotClick?.(hitId);
        }
      } else {
        // Immediate actions (wall bookshelf drawer, Day/Night window or 3D floating switch orb)
        this.callbacks.onHotspotClick?.(hitId);
      }
    }
    this.emitHover(this.pickHotspot());
  };

  private readonly onPointerLeave = () => {
    if (!this.isDragging) {
      this.pointerNdc.set(-9, -9);
      this.emitHover(null);
    }
  };

  private readonly onWheel = (ev: WheelEvent) => {
    ev.preventDefault();
    if (this.libraryPortalPhase === "opening" || this.libraryPortalPhase === "entering") return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      this.pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    }

    if (this.cameraView === "overview") {
      const factor = computeWheelZoomFactor({
        deltaY: ev.deltaY,
        deltaMode: ev.deltaMode,
        ctrlKey: ev.ctrlKey,
      });
      if (Math.abs(factor - 1) < 0.0002) return;
      const cursorPoint = factor > 1 ? this.pickCursorWorldPoint() : null;
      this.applyOverviewZoom(this.zoomScale * factor, cursorPoint);
    } else {
      // Smooth close-up zoom fine-tuning while focused on a screen
      const step = computeFocusZoomStep({
        deltaY: ev.deltaY,
        deltaMode: ev.deltaMode,
        ctrlKey: ev.ctrlKey,
      });
      this.focusZoomDelta = Math.max(-0.75, Math.min(2.0, this.focusZoomDelta + step));
      const pose = this.computeStationFocusPose(this.cameraView);
      if (pose) {
        this.desiredCamPos.copy(pose.position);
        this.desiredLookAt.copy(pose.target);
      }
    }
  };

  private readonly onContextMenu = (ev: MouseEvent) => {
    ev.preventDefault();
  };

  private readonly onDoubleClick = () => {
    this.resetCamera();
  };

  private static readonly MOVE_KEY_CODES = new Set([
    "KeyW",
    "KeyA",
    "KeyS",
    "KeyD",
    "ArrowUp",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
    "ShiftLeft",
    "ShiftRight",
  ]);

  private isTypingInField(): boolean {
    const el = document.activeElement as HTMLElement | null;
    if (!el) return false;
    const tag = el.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
  }

  private readonly onKeyDown = (ev: KeyboardEvent) => {
    if (!this.keyboardRoamEnabled || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    if (this.cameraView !== "overview" && this.cameraView !== "avatar") return;
    if (this.isTypingInField()) return;

    if (ev.code === "KeyE" && !ev.repeat) {
      const triggered = this.triggerNearbyInteract();
      if (triggered) {
        ev.preventDefault();
      }
      return;
    }

    if (NeonDioramaEngine.MOVE_KEY_CODES.has(ev.code)) {
      this.pressedMoveKeys.add(ev.code);
      if (ev.code.startsWith("Arrow")) {
        ev.preventDefault();
      }
    }
  };

  private readonly onKeyUp = (ev: KeyboardEvent) => {
    if (NeonDioramaEngine.MOVE_KEY_CODES.has(ev.code)) {
      this.pressedMoveKeys.delete(ev.code);
    }
  };

  private readonly onWindowBlur = () => {
    this.pressedMoveKeys.clear();
  };

  private bindEvents(): void {
    const el = this.renderer.domElement;
    el.style.cursor = "grab";
    el.addEventListener("pointerdown", this.onPointerDown);
    el.addEventListener("pointermove", this.onPointerMove);
    el.addEventListener("pointerup", this.onPointerUp);
    el.addEventListener("pointercancel", this.onPointerUp);
    el.addEventListener("pointerleave", this.onPointerLeave);
    el.addEventListener("wheel", this.onWheel, { passive: false });
    el.addEventListener("dblclick", this.onDoubleClick);
    el.addEventListener("contextmenu", this.onContextMenu);
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onWindowBlur);
  }

  private unbindEvents(): void {
    const el = this.renderer.domElement;
    el.removeEventListener("pointerdown", this.onPointerDown);
    el.removeEventListener("pointermove", this.onPointerMove);
    el.removeEventListener("pointerup", this.onPointerUp);
    el.removeEventListener("pointercancel", this.onPointerUp);
    el.removeEventListener("pointerleave", this.onPointerLeave);
    el.removeEventListener("wheel", this.onWheel);
    el.removeEventListener("dblclick", this.onDoubleClick);
    el.removeEventListener("contextmenu", this.onContextMenu);
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onWindowBlur);
  }

  private readonly tick = () => {
    if (this.disposed) return;
    this.rafId = window.requestAnimationFrame(this.tick);

    // Apply any pending window resize or cross-monitor DPR change atomically right before rendering!
    const curDpr = Math.min(1.5, window.devicePixelRatio || 1);
    if (this.needsResize || curDpr !== this.lastDpr) {
      this.syncSize(true);
    }

    const nowMs = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameTime) / 1000));
    this.lastFrameTime = nowMs;

    // 1. Silky exponential camera flight for Overview orbit/zoom, Station close-ups & Library Door glide
    const isDoorGlide =
      this.libraryPortalPhase === "opening" || this.libraryPortalPhase === "entering";
    const camSpeed = isDoorGlide ? 4.4 : this.cameraView === "overview" ? 9.4 : 6.2;
    const camDamp = 1 - Math.exp(-camSpeed * dt);
    this.currentCamPos.lerp(this.desiredCamPos, camDamp);
    this.currentLookAt.lerp(this.desiredLookAt, camDamp);
    this.camera.position.copy(this.currentCamPos);
    this.camera.lookAt(this.currentLookAt);
    this.camera.updateMatrixWorld();

    // 1b. Animate the 3D walnut Library Door swing & seamless warm sunlit portal switch
    if (isDoorGlide) {
      this.libraryDoorOpenTimer += dt;
      this.libraryDoorController?.setOpenProgress(Math.min(1, this.libraryDoorOpenTimer / 0.46));
      if (!this.libraryPortalEntered && this.libraryDoorOpenTimer >= 0.38) {
        this.libraryPortalEntered = true;
        this.libraryPortalPhase = "entering";
        this.callbacks.onLibraryPortalPhase?.("entering");
      }
      if (this.pendingLibrarySwitch && this.libraryDoorOpenTimer >= 0.62) {
        const trigger = this.pendingLibrarySwitch;
        this.pendingLibrarySwitch = null;
        trigger();
      }
    }

    // Project 3D monitor, laptop, TV & pinboard frame corners to 2D viewport coordinates for embedded live UIs
    this.syncMonitorOverlayRect();
    this.syncLaptopOverlayRect();
    this.syncTvOverlayRect();
    this.syncPinboardOverlayRect();

    // 2. Smooth Day <-> Night shader mix
    const mixDiff = this.targetNightMix - this.currentNightMix;
    if (Math.abs(mixDiff) > 0.0005) {
      this.currentNightMix += mixDiff * (1 - Math.exp(-5.2 * dt));
      if (Math.abs(this.targetNightMix - this.currentNightMix) <= 0.0005) {
        this.currentNightMix = this.targetNightMix;
      }
      this.applyNightMix(this.currentNightMix);
    }

    // 3. Spring physics for the 3D floating Day/Night orb (`TheamSwitch.jsx`)
    if (this.switchOrbGroup && this.switchOrbMesh) {
      const displacement = this.targetNightMix - this.switchSpringPos;
      const accel = (800 * displacement - 35 * this.switchSpringVel) / 4;
      this.switchSpringVel += accel * dt;
      this.switchSpringPos += this.switchSpringVel * dt;

      this.switchOrbGroup.position.z = THREE.MathUtils.lerp(0.1, 0.6, this.switchSpringPos);
      this.switchOrbMesh.rotation.x = THREE.MathUtils.lerp(0, Math.PI * 1.3, this.switchSpringPos);

      const orbDamp = 1 - Math.exp(-10 * dt);
      const targetOrbScale = this.hoveredId === "themeSwitch" ? 1.12 : 1.0;
      const nextScale = THREE.MathUtils.lerp(this.switchOrbMesh.scale.x, targetOrbScale, orbDamp);
      this.switchOrbMesh.scale.setScalar(nextScale);
    }

    // 4. Real-time local analog wall clock
    this.updateAnalogClock();

    // 5. Companion 3D Golden Retriever roaming, floor ripple, and projected speech-bubble anchor
    let dogWorldPos: THREE.Vector3 | undefined;
    if (this.dogController) {
      this.dogController.update(dt, this.camera);
      dogWorldPos = this.dogController.getWorldPosition(this.lastDogWorldPos);
      this.syncDogScreenAnchor();
    }

    // 6. 3D VRM Study Companion room locomotion, poses, expressions, blinking, props & proximity hints
    if (this.avatarController) {
      if (
        this.keyboardRoamEnabled &&
        this.libraryPortalPhase === "idle" &&
        this.avatarController.isVisible() &&
        (this.cameraView === "overview" || this.cameraView === "avatar") &&
        !this.isTypingInField()
      ) {
        const fwd =
          (this.pressedMoveKeys.has("KeyW") || this.pressedMoveKeys.has("ArrowUp") ? 1 : 0) -
          (this.pressedMoveKeys.has("KeyS") || this.pressedMoveKeys.has("ArrowDown") ? 1 : 0);
        const right =
          (this.pressedMoveKeys.has("KeyD") || this.pressedMoveKeys.has("ArrowRight") ? 1 : 0) -
          (this.pressedMoveKeys.has("KeyA") || this.pressedMoveKeys.has("ArrowLeft") ? 1 : 0);
        if (fwd !== 0 || right !== 0) {
          this.camera.getWorldDirection(this.tmpCamForward);
          this.tmpCamForward.y = 0;
          if (this.tmpCamForward.lengthSq() < 1e-5) {
            this.tmpCamForward.set(-1, 0, 1);
          }
          this.tmpCamForward.normalize();
          this.tmpCamRight.crossVectors(this.tmpCamForward, this.tmpWorldUp).normalize();
          const worldDirX = this.tmpCamForward.x * fwd + this.tmpCamRight.x * right;
          const worldDirZ = this.tmpCamForward.z * fwd + this.tmpCamRight.z * right;
          const sprint =
            this.pressedMoveKeys.has("ShiftLeft") || this.pressedMoveKeys.has("ShiftRight");
          this.avatarController.applyKeyboardMove(worldDirX, worldDirZ, sprint, dt);
          this.wasKeyboardMoving = true;
        } else if (this.wasKeyboardMoving) {
          const stillBraking = this.avatarController.applyKeyboardMove(0, 0, false, dt);
          if (!stillBraking) {
            this.wasKeyboardMoving = false;
          }
        }
      } else if (this.wasKeyboardMoving) {
        const stillBraking = this.avatarController.applyKeyboardMove(0, 0, false, dt);
        if (!stillBraking) {
          this.wasKeyboardMoving = false;
        }
      }

      this.avatarController.update(dt, dogWorldPos);

      // Follow walking avatar smoothly in closeup ("avatar") or when overview follow toggle is on
      if (this.avatarController.isVisible()) {
        if (this.cameraView === "avatar") {
          const pose = this.computeStationFocusPose("avatar");
          if (pose) {
            this.desiredCamPos.copy(pose.position);
            this.desiredLookAt.copy(pose.target);
          }
        } else if (
          this.cameraView === "overview" &&
          this.libraryPortalPhase === "idle" &&
          this.cameraFollowAvatar &&
          !this.isDragging
        ) {
          const avWorld = this.avatarController.getWorldPosition(this.tmpAvatarWorld);
          const clamped = clampTargetToRoomBounds(
            { x: avWorld.x, y: this.defaultOverviewTarget.y, z: avWorld.z },
            this.roomPanBounds,
          );
          const followDamp = 1 - Math.exp(-4.5 * dt);
          this.overviewTarget.x = THREE.MathUtils.lerp(this.overviewTarget.x, clamped.x, followDamp);
          this.overviewTarget.y = THREE.MathUtils.lerp(this.overviewTarget.y, clamped.y, followDamp);
          this.overviewTarget.z = THREE.MathUtils.lerp(this.overviewTarget.z, clamped.z, followDamp);
          this.syncDesiredOverviewCamera();
        }
      }

      this.syncAvatarScreenAnchor();
      this.syncAvatarStateAndProximity();
    }

    this.renderer.render(this.scene, this.camera);
  };

  private syncAvatarStateAndProximity(): void {
    if (!this.avatarController) return;
    if (this.callbacks.onAvatarStateChange) {
      const st = this.avatarController.getRuntimeState();
      const stateKey = `${st.locomotionMode}|${st.activeSpot ?? ""}|${st.isWalking ? 1 : 0}`;
      if (stateKey !== this.lastEmittedAvatarStateKey) {
        this.lastEmittedAvatarStateKey = stateKey;
        this.callbacks.onAvatarStateChange(st);
      }
    }
    if (this.callbacks.onNearbyInteractChange) {
      const hint = this.computeNearbyInteractHint();
      const key = hint ? `${hint.spotId}|${hint.actionPrompt}` : null;
      if (key !== this.lastEmittedNearbyKey) {
        this.lastEmittedNearbyKey = key;
        this.callbacks.onNearbyInteractChange(hint);
      }
    }
  }

  private tryWalkAvatarAtPointer(): boolean {
    if (
      !this.avatarController ||
      !this.avatarController.isVisible() ||
      !this.dogController ||
      this.cameraView !== "overview"
    ) {
      return false;
    }
    const surfaces = [this.roomFurnitureMesh, this.deskShelfMesh, this.chairTopMesh].filter(
      (m): m is THREE.Mesh => m !== null,
    );
    if (surfaces.length === 0) return false;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(surfaces, false);
    const topHit = hits[0];
    if (!topHit || !this.dogController.isPointOnOpenFloor(topHit.point)) {
      return false;
    }
    return this.avatarController.walkToWorldPoint(topHit.point, true);
  }

  private trySummonDogAtPointer(): boolean {
    if (!this.dogController || this.cameraView !== "overview") return false;
    const surfaces = [this.roomFurnitureMesh, this.deskShelfMesh, this.chairTopMesh].filter(
      (m): m is THREE.Mesh => m !== null,
    );
    if (surfaces.length === 0) return false;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(surfaces, false);
    const topHit = hits[0];
    if (!topHit || !this.dogController.isPointOnOpenFloor(topHit.point)) {
      return false;
    }
    const ok = this.dogController.summonToWorldPoint(topHit.point);
    if (ok) {
      this.callbacks.onDogSummoned?.();
    }
    return ok;
  }

  private syncDogScreenAnchor(): void {
    if (!this.callbacks.onDogScreenAnchor) return;
    if (this.cameraView !== "overview" || !this.dogController || this.lastWidth <= 0 || this.lastHeight <= 0) {
      if (this.lastEmittedDogAnchor !== null) {
        this.lastEmittedDogAnchor = null;
        this.callbacks.onDogScreenAnchor(null);
      }
      return;
    }
    const anchor = this.dogController.getHeadScreenAnchor(this.camera, this.lastWidth, this.lastHeight);
    const prev = this.lastEmittedDogAnchor;
    if (
      prev &&
      prev.visible === anchor.visible &&
      Math.abs(prev.x - anchor.x) < 0.6 &&
      Math.abs(prev.y - anchor.y) < 0.6
    ) {
      return;
    }
    this.lastEmittedDogAnchor = anchor;
    this.callbacks.onDogScreenAnchor(anchor);
  }

  private syncAvatarScreenAnchor(): void {
    if (!this.callbacks.onAvatarScreenAnchor) return;
    if (
      (this.cameraView !== "overview" && this.cameraView !== "avatar") ||
      !this.avatarController ||
      !this.avatarController.isVisible() ||
      this.lastWidth <= 0 ||
      this.lastHeight <= 0
    ) {
      if (this.lastEmittedAvatarAnchor !== null) {
        this.lastEmittedAvatarAnchor = null;
        this.callbacks.onAvatarScreenAnchor(null);
      }
      return;
    }
    const anchor = this.avatarController.getHeadScreenAnchor(this.camera, this.lastWidth, this.lastHeight);
    const prev = this.lastEmittedAvatarAnchor;
    if (
      prev &&
      prev.visible === anchor.visible &&
      Math.abs(prev.x - anchor.x) < 0.6 &&
      Math.abs(prev.y - anchor.y) < 0.6
    ) {
      return;
    }
    this.lastEmittedAvatarAnchor = anchor;
    this.callbacks.onAvatarScreenAnchor(anchor);
  }

  private syncMonitorOverlayRect(): void {
    if (!this.callbacks.onMonitorScreenRect) return;
    if (this.cameraView !== "monitor" || !this.monitorWorldBox || this.lastWidth <= 0 || this.lastHeight <= 0) {
      if (this.lastEmittedMonitorRect !== null) {
        this.lastEmittedMonitorRect = null;
        this.callbacks.onMonitorScreenRect(null);
      }
      return;
    }

    const box = this.monitorWorldBox;
    const planeZ = (box.min.z + box.max.z) * 0.5;
    const tl = new THREE.Vector3(box.max.x, box.max.y, planeZ).project(this.camera);
    const br = new THREE.Vector3(box.min.x, box.min.y, planeZ).project(this.camera);

    const x1 = (tl.x + 1) * 0.5 * this.lastWidth;
    const y1 = (1 - tl.y) * 0.5 * this.lastHeight;
    const x2 = (br.x + 1) * 0.5 * this.lastWidth;
    const y2 = (1 - br.y) * 0.5 * this.lastHeight;

    const left = Math.min(x1, x2);
    const top = Math.min(y1, y2);
    const width = Math.max(0, Math.abs(x2 - x1));
    const height = Math.max(0, Math.abs(y2 - y1));
    const visible =
      this.currentCamPos.distanceTo(this.desiredCamPos) < 1.15 &&
      width >= 260 &&
      height >= 160;

    const prev = this.lastEmittedMonitorRect;
    if (
      prev &&
      prev.visible === visible &&
      Math.abs(prev.left - left) < 0.75 &&
      Math.abs(prev.top - top) < 0.75 &&
      Math.abs(prev.width - width) < 0.75 &&
      Math.abs(prev.height - height) < 0.75
    ) {
      return;
    }

    const nextRect: MonitorScreenRect = { left, top, width, height, visible };
    this.lastEmittedMonitorRect = nextRect;
    this.callbacks.onMonitorScreenRect(nextRect);
  }

  private syncLaptopOverlayRect(): void {
    if (!this.callbacks.onLaptopScreenRect) return;
    if (
      this.cameraView !== "laptop" ||
      this.laptopWorldVertices.length === 0 ||
      this.lastWidth <= 0 ||
      this.lastHeight <= 0
    ) {
      if (this.lastEmittedLaptopRect !== null) {
        this.lastEmittedLaptopRect = null;
        this.callbacks.onLaptopScreenRect(null);
      }
      return;
    }

    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    const tmp = new THREE.Vector3();
    for (const v of this.laptopWorldVertices) {
      tmp.copy(v).project(this.camera);
      const sx = (tmp.x + 1) * 0.5 * this.lastWidth;
      const sy = (1 - tmp.y) * 0.5 * this.lastHeight;
      if (sx < minX) minX = sx;
      if (sx > maxX) maxX = sx;
      if (sy < minY) minY = sy;
      if (sy > maxY) maxY = sy;
    }

    // Slight inward inset keeps the crisp 2D vinyl turntable snug inside the angled 3D bezel.
    const rawW = Math.max(0, maxX - minX);
    const rawH = Math.max(0, maxY - minY);
    const padX = rawW * 0.015;
    const padY = rawH * 0.018;
    const left = minX + padX;
    const top = minY + padY;
    const width = Math.max(0, rawW - padX * 2);
    const height = Math.max(0, rawH - padY * 2);
    const visible =
      this.currentCamPos.distanceTo(this.desiredCamPos) < 0.85 &&
      width >= 260 &&
      height >= 160;

    const prev = this.lastEmittedLaptopRect;
    if (
      prev &&
      prev.visible === visible &&
      Math.abs(prev.left - left) < 0.75 &&
      Math.abs(prev.top - top) < 0.75 &&
      Math.abs(prev.width - width) < 0.75 &&
      Math.abs(prev.height - height) < 0.75
    ) {
      return;
    }

    const nextRect: MonitorScreenRect = { left, top, width, height, visible };
    this.lastEmittedLaptopRect = nextRect;
    this.callbacks.onLaptopScreenRect(nextRect);
  }

  private syncTvOverlayRect(): void {
    if (!this.callbacks.onTvScreenRect) return;
    if (this.cameraView !== "tv" || !this.tvWorldBox || this.lastWidth <= 0 || this.lastHeight <= 0) {
      if (this.lastEmittedTvRect !== null) {
        this.lastEmittedTvRect = null;
        this.callbacks.onTvScreenRect(null);
      }
      return;
    }

    const box = this.tvWorldBox;
    const planeZ = (box.min.z + box.max.z) * 0.5;
    const tl = new THREE.Vector3(box.min.x, box.max.y, planeZ).project(this.camera);
    const br = new THREE.Vector3(box.max.x, box.min.y, planeZ).project(this.camera);

    const x1 = (tl.x + 1) * 0.5 * this.lastWidth;
    const y1 = (1 - tl.y) * 0.5 * this.lastHeight;
    const x2 = (br.x + 1) * 0.5 * this.lastWidth;
    const y2 = (1 - br.y) * 0.5 * this.lastHeight;

    const left = Math.min(x1, x2);
    const top = Math.min(y1, y2);
    const width = Math.max(0, Math.abs(x2 - x1));
    const height = Math.max(0, Math.abs(y2 - y1));
    const visible =
      this.currentCamPos.distanceTo(this.desiredCamPos) < 1.35 &&
      width >= 300 &&
      height >= 180;

    const prev = this.lastEmittedTvRect;
    if (
      prev &&
      prev.visible === visible &&
      Math.abs(prev.left - left) < 0.75 &&
      Math.abs(prev.top - top) < 0.75 &&
      Math.abs(prev.width - width) < 0.75 &&
      Math.abs(prev.height - height) < 0.75
    ) {
      return;
    }

    const nextRect: MonitorScreenRect = { left, top, width, height, visible };
    this.lastEmittedTvRect = nextRect;
    this.callbacks.onTvScreenRect(nextRect);
  }

  private syncPinboardOverlayRect(): void {
    if (!this.callbacks.onPinboardScreenRect) return;
    if (this.cameraView !== "pinboard" || !this.pinboardWorldBox || this.lastWidth <= 0 || this.lastHeight <= 0) {
      if (this.lastEmittedPinboardRect !== null) {
        this.lastEmittedPinboardRect = null;
        this.callbacks.onPinboardScreenRect(null);
      }
      return;
    }

    const box = this.pinboardWorldBox;
    const planeX = (box.min.x + box.max.x) * 0.5;
    // Camera faces -X from +X: screen-left is +Z (max.z), screen-right is -Z (min.z)
    const tl = new THREE.Vector3(planeX, box.max.y, box.max.z).project(this.camera);
    const br = new THREE.Vector3(planeX, box.min.y, box.min.z).project(this.camera);

    const x1 = (tl.x + 1) * 0.5 * this.lastWidth;
    const y1 = (1 - tl.y) * 0.5 * this.lastHeight;
    const x2 = (br.x + 1) * 0.5 * this.lastWidth;
    const y2 = (1 - br.y) * 0.5 * this.lastHeight;

    const left = Math.min(x1, x2);
    const top = Math.min(y1, y2);
    const width = Math.max(0, Math.abs(x2 - x1));
    const height = Math.max(0, Math.abs(y2 - y1));
    const visible =
      this.currentCamPos.distanceTo(this.desiredCamPos) < 1.35 &&
      width >= 280 &&
      height >= 160;

    const prev = this.lastEmittedPinboardRect;
    if (
      prev &&
      prev.visible === visible &&
      Math.abs(prev.left - left) < 0.75 &&
      Math.abs(prev.top - top) < 0.75 &&
      Math.abs(prev.width - width) < 0.75 &&
      Math.abs(prev.height - height) < 0.75
    ) {
      return;
    }

    const nextRect: MonitorScreenRect = { left, top, width, height, visible };
    this.lastEmittedPinboardRect = nextRect;
    this.callbacks.onPinboardScreenRect(nextRect);
  }

  public dispose(): void {
    if (this.disposed) return;
    // Snapshot the settled 3D room before releasing WebGL so returning via Genie minimize stays 60fps
    // over a crisp frozen room frame while deferring WebGL re-init until after the 560ms Genie warp!
    if (
      this.libraryPortalPhase === "idle" &&
      this.roomFurnitureMesh &&
      this.lastWidth > 120 &&
      this.lastHeight > 120
    ) {
      try {
        this.renderer.render(this.scene, this.camera);
        const scale = Math.min(1, 960 / this.lastWidth);
        const snap = document.createElement("canvas");
        snap.width = Math.max(1, Math.round(this.lastWidth * scale));
        snap.height = Math.max(1, Math.round(this.lastHeight * scale));
        const sCtx = snap.getContext("2d");
        if (sCtx) {
          sCtx.drawImage(this.renderer.domElement, 0, 0, snap.width, snap.height);
          const key = this.targetNightMix >= 0.5 ? "night" : "day";
          cachedRoomPosterByTheme[key] = snap.toDataURL("image/jpeg", 0.84);
        }
      } catch {
        // Ignore snapshot capture failure
      }
    }
    this.disposed = true;
    if (this.libraryPortalWalkTimeout !== null) {
      window.clearTimeout(this.libraryPortalWalkTimeout);
      this.libraryPortalWalkTimeout = null;
    }
    this.pendingLibrarySwitch = null;
    this.stopMusic();
    window.cancelAnimationFrame(this.rafId);
    this.ro.disconnect();
    this.unbindEvents();
    this.dogController?.dispose();
    this.dogController = null;
    this.avatarController?.dispose();
    this.avatarController = null;

    for (const item of this.disposables) {
      try {
        item.dispose();
      } catch {
        // Ignore already-disposed GPU resources
      }
    }
    this.disposables.length = 0;

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
