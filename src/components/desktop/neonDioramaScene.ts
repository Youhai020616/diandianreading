import * as THREE from "three";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  createBackdropSpotlightTexture,
  createMonitorScreenTexture,
  createOrbGlowSpriteTexture,
  createPhotoFrameTextures,
  createTvScreenTexture,
  type DioramaPhotoFramesConfig,
} from "./neonDioramaTextures";
import { renderPinboardToCanvas, type PinboardItem } from "./pinboardModel";

export type { DioramaPhotoFramesConfig };

export type DioramaMusicTrackId = "music1" | "music2" | "music3" | "music4" | "music5";

export interface DioramaMusicTrackInfo {
  id: DioramaMusicTrackId;
  title: string;
  artist: string;
  audioPath: string;
  pauseTex: string;
  playTex: string;
}

export const DIORAMA_MUSIC_TRACKS: ReadonlyArray<DioramaMusicTrackInfo> = [
  {
    id: "music1",
    title: "Autumn Leaves - Guitar Version",
    artist: "Manuel Granada",
    audioPath: "laptopDisp/audio/AutumnLeavesCover.mp3",
    pauseTex: "laptopDisp/AutumnPaus.jpg",
    playTex: "laptopDisp/AutumnPlay.jpg",
  },
  {
    id: "music2",
    title: "Christmas Lights",
    artist: "Zach Seabaugh",
    audioPath: "laptopDisp/audio/ChristmasLights.mp3",
    pauseTex: "laptopDisp/christmasLightPaus.jpg",
    playTex: "laptopDisp/christmasLightPlay.jpg",
  },
  {
    id: "music3",
    title: "Clarity - Remix",
    artist: "Zedd",
    audioPath: "laptopDisp/audio/Clarity.mp3",
    pauseTex: "laptopDisp/clarityPaus.jpg",
    playTex: "laptopDisp/clarityPlay.jpg",
  },
  {
    id: "music4",
    title: "Come and Get Your Love",
    artist: "Redbone",
    audioPath: "laptopDisp/audio/ComeAndGetYourLove.mp3",
    pauseTex: "laptopDisp/comeAndGetYourLovePause.jpg",
    playTex: "laptopDisp/comeAndGetYourLovePlay.jpg",
  },
  {
    id: "music5",
    title: "Sunflower",
    artist: "Post Malone",
    audioPath: "laptopDisp/audio/Sunflower.mp3",
    pauseTex: "laptopDisp/sunflowerPaus.jpg",
    playTex: "laptopDisp/sunflowerPlay.jpg",
  },
];

export type DioramaHotspotId =
  | "bookshelf"
  | "monitor"
  | "laptop"
  | "pinboard"
  | "window"
  | "themeSwitch"
  | "ai"
  | "tv"
  | DioramaMusicTrackId;

export type DioramaCameraView =
  | "overview"
  | "monitor"
  | "laptop"
  | "pinboard"
  | "ai"
  | "tv";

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
  onMusicTrackChange?: (track: DioramaMusicTrackInfo | null) => void;
  onMonitorScreenRect?: (rect: MonitorScreenRect | null) => void;
  onTvScreenRect?: (rect: MonitorScreenRect | null) => void;
  onPinboardScreenRect?: (rect: MonitorScreenRect | null) => void;
  onLoadStateChange?: (state: DioramaLoadState, errorMessage?: string) => void;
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
  bookshelf: { label: "墙面悬浮书架", sub: "点击抽出 3D 白橡木书柜与档案袋" },
  monitor: {
    label: "书房电脑 · 点点 Win10 桌面",
    sub: "点击拉近到电脑屏幕前使用桌面系统",
    focusedSub: "点桌面外空白处或按 Esc 返回书房全景",
  },
  laptop: {
    label: "书房音乐笔记本",
    sub: "点击拉近到笔记本前点歌播放",
    focusedSub: "直接点击屏幕上的歌曲卡片即可播放 / 暂停",
  },
  music1: { label: "Autumn Leaves - Guitar Version", sub: "Manuel Granada · 点击播放 / 暂停" },
  music2: { label: "Christmas Lights", sub: "Zach Seabaugh · 点击播放 / 暂停" },
  music3: { label: "Clarity - Remix", sub: "Zedd · 点击播放 / 暂停" },
  music4: { label: "Come and Get Your Love", sub: "Redbone · 点击播放 / 暂停" },
  music5: { label: "Sunflower", sub: "Post Malone · 点击播放 / 暂停" },
  pinboard: {
    label: "灵感照片墙 · 拍立得与读书笔记",
    sub: "点击拉近上传拍立得、贴照片或导入书架划线",
    focusedSub: "点墙外空白处或按 Esc 返回书房全景",
  },
  window: { label: "落地光影窗", sub: "点击切换白昼落日 / 霓虹静夜" },
  themeSwitch: { label: "昼夜光影悬浮开关", sub: "点击拨动光球切换落日 / 霓虹静夜" },
  ai: {
    label: "桌面随身屏 · 问点点",
    sub: "点击拉近查看随身屏",
    focusedSub: "再次点击打开「问点点」AI",
  },
  tv: {
    label: "书房大屏 · 点点搜书",
    sub: "点击拉近到大屏直接使用「点点搜书」",
    focusedSub: "点电视外空白处或按 Esc 返回书房全景",
  },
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

async function loadGlbAsset(loader: GLTFLoader, fileName: string): Promise<GLTF> {
  const url = resolvePublicAsset(`${ASSET_BASE}${fileName}`);
  const buffer = await loadLocalResource(url, "arraybuffer");
  return new Promise<GLTF>((resolve, reject) => {
    loader.parse(buffer, "", resolve, reject);
  });
}

function loadWebpTexture(
  loader: THREE.TextureLoader,
  fileName: string,
  options: { flipY: boolean; colorSpace: THREE.ColorSpace; maxAnisotropy: number },
): Promise<THREE.Texture> {
  const url = resolvePublicAsset(`${ASSET_BASE}${fileName}`);
  return new Promise<THREE.Texture>((resolve, reject) => {
    loader.load(
      url,
      (tex) => {
        tex.flipY = options.flipY;
        tex.colorSpace = options.colorSpace;
        tex.magFilter = THREE.LinearFilter;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.generateMipmaps = true;
        tex.anisotropy = Math.min(4, options.maxAnisotropy);
        tex.needsUpdate = true;
        resolve(tex);
      },
      undefined,
      (err) => reject(err instanceof Error ? err : new Error(`Failed to load texture ${fileName}`)),
    );
  });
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
  private deskShelfMesh: THREE.Mesh | null = null;

  // Smooth camera state: supports both bounded spherical Overview orbit and smooth Close-Up station flights
  private cameraView: DioramaCameraView = "overview";
  private readonly overviewTarget = new THREE.Vector3(0, -1, 0);
  private readonly baseRadius = 22.65;
  private readonly defaultSpherical = {
    azimuth: Math.PI * 0.75,
    polar: 1.064,
    radius: 22.65,
  };
  private desiredSpherical = { ...this.defaultSpherical };
  private userZoomOffset = 0;

  private readonly currentCamPos = new THREE.Vector3();
  private readonly desiredCamPos = new THREE.Vector3();
  private readonly currentLookAt = new THREE.Vector3(0, -1, 0);
  private readonly desiredLookAt = new THREE.Vector3(0, -1, 0);

  private readonly stationMeshes = new Map<Exclude<DioramaCameraView, "overview">, THREE.Object3D>();
  private monitorWorldBox: THREE.Box3 | null = null;
  private tvWorldBox: THREE.Box3 | null = null;
  private pinboardWorldBox: THREE.Box3 | null = null;
  private lastEmittedMonitorRect: MonitorScreenRect | null = null;
  private lastEmittedTvRect: MonitorScreenRect | null = null;
  private lastEmittedPinboardRect: MonitorScreenRect | null = null;
  private focusZoomDelta = 0;

  private isDragging = false;
  private dragMoved = 0;
  private lastPointer = { x: 0, y: 0 };
  private hoveredId: DioramaHotspotId | null = null;
  private lastScreenPointer = { x: 0, y: 0 };

  // Dynamic Day <-> Night & RGB Neon lighting state
  private targetNightMix = 0;
  private currentNightMix = 0;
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
  /** Set when a resize changed the measured size but the WebGL drawing buffer has not been resized yet. */
  private canvasSizeDirty = false;
  private ro: ResizeObserver;
  private startTime = performance.now();
  private lastFrameTime = performance.now();

  constructor(
    container: HTMLElement,
    initialNight: boolean,
    initialNeon: DioramaNeonConfig,
    initialContent: NeonDioramaContentSnapshot,
    callbacks: NeonDioramaCallbacks = {},
    initialPhotoFrames: DioramaPhotoFramesConfig = {},
    initialPinboardItems: PinboardItem[] = [],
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

    this.scene = new THREE.Scene();
    this.scene.background = this.track(createBackdropSpotlightTexture());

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

    // Never resize the WebGL drawing buffer inside ResizeObserver: `setSize` resets the canvas, which
    // clears it right before paint and strobes on every step of a window drag-resize. Only measure here
    // and let `tick` apply the size immediately before rendering.
    this.ro = new ResizeObserver(() => this.syncSize(false));
    this.ro.observe(this.container);

    this.callbacks.onLoadStateChange?.("loading");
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
        spotifyBgTex,
        ...trackCardTextures
      ] = await Promise.all([
        loadGlbAsset(gltfLoader, "RoomModel.glb"),
        loadGlbAsset(gltfLoader, "chairtopDraco.glb"),
        loadGlbAsset(gltfLoader, "clock.glb"),
        loadWebpTexture(texLoader, "bakedTextureDaycmp.webp", {
          flipY: false,
          colorSpace: THREE.SRGBColorSpace,
          maxAnisotropy,
        }),
        loadWebpTexture(texLoader, "roomTextureNightcmp.webp", {
          flipY: false,
          colorSpace: THREE.SRGBColorSpace,
          maxAnisotropy,
        }),
        loadWebpTexture(texLoader, "roomTextureLightMapcmp.webp", {
          flipY: false,
          colorSpace: THREE.NoColorSpace,
          maxAnisotropy,
        }),
        createPhotoFrameTextures(this.photoFramesConfig),
        loadWebpTexture(texLoader, "bakeFrameLightMapcmp.webp", {
          flipY: false,
          colorSpace: THREE.NoColorSpace,
          maxAnisotropy,
        }),
        loadWebpTexture(texLoader, "smartphoneWallpaper.webp", {
          flipY: true,
          colorSpace: THREE.SRGBColorSpace,
          maxAnisotropy,
        }),
        loadWebpTexture(texLoader, "SpotifyClone.webp", {
          flipY: true,
          colorSpace: THREE.SRGBColorSpace,
          maxAnisotropy,
        }),
        ...DIORAMA_MUSIC_TRACKS.flatMap((track) => [
          loadWebpTexture(texLoader, track.pauseTex, {
            flipY: true,
            colorSpace: THREE.SRGBColorSpace,
            maxAnisotropy,
          }),
          loadWebpTexture(texLoader, track.playTex, {
            flipY: true,
            colorSpace: THREE.SRGBColorSpace,
            maxAnisotropy,
          }),
        ]),
      ]);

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
        spotifyBgTex,
        ...trackCardTextures,
      ];

      if (this.disposed) {
        loadedTextures.forEach((t) => t.dispose());
        this.disposeGltfScene(roomGltf);
        this.disposeGltfScene(chairGltf);
        this.disposeGltfScene(clockGltf);
        return;
      }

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
        usedGeometries.add(src.geometry);
        this.track(src.geometry);
        const mesh = new THREE.Mesh(src.geometry, material);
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

      // 1. Core Room Shell, Furniture, Props & Swiveling Chair
      // NOTE: `deskShelfStuf` contains props across the whole room (wall shelves, desk items, chess set, TV console).
      // We do NOT tag the whole mesh as `"bookshelf"`; instead we only recognize hits inside `wallBookshelfBounds`!
      mountNode(roomGltf, "roomFurniture", roomShaderMat);
      this.deskShelfMesh = mountNode(roomGltf, "deskShelfStuf", roomShaderMat);
      if (this.deskShelfMesh) {
        this.interactiveRoots.push(this.deskShelfMesh);
      }
      this.chairTopMesh = mountNode(chairGltf, "chairTop", roomShaderMat);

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
        usedGeometries.add(sphereSrc.geometry);
        this.track(sphereSrc.geometry);
        const sphereMat = this.track(
          new THREE.MeshBasicMaterial({ color: "#e8f8ff", toneMapped: false }),
        );
        const orbGroup = new THREE.Group();
        orbGroup.position.z = THREE.MathUtils.lerp(0.1, 0.6, this.switchSpringPos);

        const orbMesh = new THREE.Mesh(sphereSrc.geometry, sphereMat);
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

      // Laptop display uses exact SpotifyClone.webp + 5 interactive 3D song rows (`music1`..`music5`)
      const laptopBgMat = this.track(
        new THREE.MeshBasicMaterial({ map: spotifyBgTex, toneMapped: false }),
      );
      const laptopMesh = mountNode(roomGltf, "laptop", laptopBgMat, "laptop");
      if (laptopMesh) {
        this.stationMeshes.set("laptop", laptopMesh);
        this.addHoverOutline(laptopMesh, "laptop");
      }

      // Mount all 5 clickable 3D song cards flush in front of the laptop screen (+5mm along screen normal)
      const laptopNormal = new THREE.Vector3(0.82, 0.155, -0.55).normalize();
      DIORAMA_MUSIC_TRACKS.forEach((track, idx) => {
        const pauseTex = trackCardTextures[idx * 2]!;
        const playTex = trackCardTextures[idx * 2 + 1]!;
        const rowMat = this.track(
          new THREE.MeshBasicMaterial({ map: pauseTex, toneMapped: false }),
        );
        const rowMesh = mountNode(roomGltf, track.id, rowMat, track.id);
        if (rowMesh) {
          rowMesh.position.addScaledVector(laptopNormal, 0.005);
          this.addHoverOutline(rowMesh, track.id, 15);
          this.musicRows.set(track.id, {
            info: track,
            material: rowMat,
            pauseTex,
            playTex,
          });
        }
      });

      const tvTex = this.track(createTvScreenTexture());
      const tvMat = this.track(new THREE.MeshBasicMaterial({ map: tvTex, toneMapped: false }));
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
        usedGeometries.add(src.geometry);
        this.track(src.geometry);
        const mesh = new THREE.Mesh(src.geometry, clockHandMat);
        mesh.position.copy(src.position);
        mesh.rotation.set(0, 0, 0);
        roomRoot.add(mesh);
        return mesh;
      };
      this.clockHourMesh = mountClockHand("clockHour");
      this.clockMinuteMesh = mountClockHand("clockMinute");
      this.clockSecondMesh = mountClockHand("clockSecond");

      this.disposeUnusedGltfGeometries(roomGltf, usedGeometries);
      this.disposeUnusedGltfGeometries(chairGltf, usedGeometries);
      this.disposeUnusedGltfGeometries(clockGltf, usedGeometries);

      // Center the entire room assembly identically to `@react-three/drei`'s `<Center>`
      roomRoot.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(roomRoot);
      const center = box.getCenter(new THREE.Vector3());
      roomRoot.position.sub(center);
      roomRoot.updateMatrixWorld(true);

      if (monitorMesh) {
        this.monitorWorldBox = new THREE.Box3().setFromObject(monitorMesh);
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

      this.scene.add(roomRoot);
      this.applyNightMix(this.currentNightMix);
      this.applyNeonConfig();
      this.updateAnalogClock();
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
  }

  public setNightMode(isNight: boolean): void {
    this.targetNightMix = isNight ? 1 : 0;
  }

  public setNeonConfig(next: DioramaNeonConfig): void {
    this.neonConfig = { ...next };
    this.applyNeonConfig();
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
    this.callbacks.onCameraViewChange?.(view);
  }

  /** Smoothly returns camera from any close-up view back to the room overview. */
  public returnToOverview(): void {
    const wasFocused = this.cameraView !== "overview";
    this.cameraView = "overview";
    this.focusZoomDelta = 0;
    this.syncDesiredOverviewCamera();
    if (wasFocused) {
      this.callbacks.onCameraViewChange?.("overview");
    }
  }

  public resetCamera(): void {
    this.userZoomOffset = 0;
    this.focusZoomDelta = 0;
    this.desiredSpherical.azimuth = this.defaultSpherical.azimuth;
    this.desiredSpherical.polar = this.defaultSpherical.polar;
    this.desiredSpherical.radius = this.computeFittedBaseRadius();
    const wasFocused = this.cameraView !== "overview";
    this.cameraView = "overview";
    this.syncDesiredOverviewCamera();
    if (wasFocused) {
      this.callbacks.onCameraViewChange?.("overview");
    }
  }

  private computeStationFocusPose(view: Exclude<DioramaCameraView, "overview">): FocusPose | null {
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
      // Exact face-on surface normal of `laptop` & `music1..music5` decoded from RoomModel.glb
      const dir = new THREE.Vector3(0.82, 0.155, -0.55).normalize();
      const screenWidth = Math.hypot(size.x, size.z);
      const dist = fitDistance(screenWidth * 1.06, size.y * 1.18, 0.78, 0.72, 1.38) + this.focusZoomDelta;
      const target = new THREE.Vector3(center.x, center.y - 0.035, center.z);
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
    const rect = this.container.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    if (w === this.lastWidth && h === this.lastHeight) return;
    this.lastWidth = w;
    this.lastHeight = h;

    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();

    if (this.cameraView === "overview") {
      this.desiredSpherical.radius = Math.max(
        9.5,
        Math.min(34, this.computeFittedBaseRadius() + this.userZoomOffset),
      );
      this.syncDesiredOverviewCamera();
    } else {
      const pose = this.computeStationFocusPose(this.cameraView);
      if (pose) {
        this.desiredCamPos.copy(pose.position);
        this.desiredLookAt.copy(pose.target);
      }
    }

    if (immediate) {
      this.renderer.setSize(w, h, false);
    } else {
      this.canvasSizeDirty = true;
    }
  }

  private pickHotspot(): DioramaHotspotId | null {
    if (this.interactiveRoots.length === 0) return null;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.interactiveRoots, false);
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
        // In Overview mode, hovering/clicking any song row maps cleanly to the laptop station
        if (isMusicTrackId(id) && this.cameraView !== "laptop") {
          return "laptop";
        }
        return id;
      }
    }
    return null;
  }

  private setOutlineVisibility(activeId: DioramaHotspotId | null): void {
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
    if (ev.button !== 0) return;
    this.isDragging = true;
    this.dragMoved = 0;
    this.lastPointer = { x: ev.clientX, y: ev.clientY };
    this.updatePointerFromEvent(ev);
    this.renderer.domElement.setPointerCapture(ev.pointerId);
    if (this.cameraView === "overview") {
      this.renderer.domElement.style.cursor = "grabbing";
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
        this.desiredSpherical.azimuth = Math.max(
          Math.PI * 0.52,
          Math.min(Math.PI * 0.98, this.desiredSpherical.azimuth - dx * 0.0052),
        );
        this.desiredSpherical.polar = Math.max(
          Math.PI * 0.14,
          Math.min(Math.PI * 0.46, this.desiredSpherical.polar - dy * 0.0044),
        );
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
    this.isDragging = false;
    try {
      this.renderer.domElement.releasePointerCapture(ev.pointerId);
    } catch {
      // Ignore if pointer capture already released
    }
    this.updatePointerFromEvent(ev);

    if (this.dragMoved < 6) {
      const hitId = this.pickHotspot();
      if (!hitId) {
        // Clicking outside while focused smoothly glides back to room overview (exact Room_Portfolio UX)
        if (this.cameraView !== "overview") {
          this.returnToOverview();
        }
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
    if (this.cameraView === "overview") {
      const base = this.computeFittedBaseRadius();
      this.userZoomOffset = Math.max(
        9.5 - base,
        Math.min(34 - base, this.userZoomOffset + ev.deltaY * 0.015),
      );
      this.desiredSpherical.radius = Math.max(9.5, Math.min(34, base + this.userZoomOffset));
      this.syncDesiredOverviewCamera();
    } else {
      // Gentle close-up zoom fine-tuning while focused on a screen
      this.focusZoomDelta = Math.max(-0.7, Math.min(1.8, this.focusZoomDelta + ev.deltaY * 0.0025));
      const pose = this.computeStationFocusPose(this.cameraView);
      if (pose) {
        this.desiredCamPos.copy(pose.position);
        this.desiredLookAt.copy(pose.target);
      }
    }
  };

  private readonly onDoubleClick = () => {
    this.resetCamera();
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
  }

  private readonly tick = () => {
    if (this.disposed) return;
    this.rafId = window.requestAnimationFrame(this.tick);

    const nowMs = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameTime) / 1000));
    this.lastFrameTime = nowMs;
    const elapsed = (nowMs - this.startTime) * 0.001;

    // Apply a pending drawing-buffer resize in the same task as the render below so the cleared
    // canvas is never presented on its own (see constructor note about ResizeObserver strobing).
    if (this.canvasSizeDirty) {
      this.canvasSizeDirty = false;
      this.renderer.setSize(this.lastWidth, this.lastHeight, false);
    }

    // 1. Silky exponential camera flight for both Overview orbit & Station close-ups
    const camSpeed = this.cameraView === "overview" ? 6.8 : 5.6;
    const camDamp = 1 - Math.exp(-camSpeed * dt);
    this.currentCamPos.lerp(this.desiredCamPos, camDamp);
    this.currentLookAt.lerp(this.desiredLookAt, camDamp);
    this.camera.position.copy(this.currentCamPos);
    this.camera.lookAt(this.currentLookAt);
    this.camera.updateMatrixWorld();

    // Project 3D monitor, TV & pinboard frame corners to 2D viewport coordinates for embedded live UIs
    this.syncMonitorOverlayRect();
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

    // 4. Gently swiveling study chair (`roomModel.jsx`: Math.sin(t * 0.3))
    if (this.chairTopMesh) {
      this.chairTopMesh.rotation.set(0, Math.sin(elapsed * 0.3), 0);
    }

    // 5. Real-time local analog wall clock
    this.updateAnalogClock();

    this.renderer.render(this.scene, this.camera);
  };

  /**
   * Embedded OS overlays fade via a 0.22s CSS transition, so `visible` must not chatter. Show once the
   * camera is within `showDistance` of its target, but only hide again past twice that distance: a window
   * drag-resize keeps shifting the focus pose (it depends on aspect ratio) and would otherwise blink the
   * overlay on every resize step. View switches reset the emitted rect, so leaving a station is unaffected.
   */
  private isOverlaySettled(currentlyVisible: boolean, showDistance: number): boolean {
    const distance = this.currentCamPos.distanceTo(this.desiredCamPos);
    return distance < (currentlyVisible ? showDistance * 2 : showDistance);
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
      this.isOverlaySettled(Boolean(this.lastEmittedMonitorRect?.visible), 1.15) &&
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
      this.isOverlaySettled(Boolean(this.lastEmittedTvRect?.visible), 1.35) &&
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
      this.isOverlaySettled(Boolean(this.lastEmittedPinboardRect?.visible), 1.35) &&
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
    this.disposed = true;
    this.stopMusic();
    window.cancelAnimationFrame(this.rafId);
    this.ro.disconnect();
    this.unbindEvents();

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
