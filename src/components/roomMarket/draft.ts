import type { RoomLight, RoomManifest, RoomData, RoomPoint, RoomRect } from "../../types/desktop/roomMarket";
import { lightKeys } from "./renderRoom";

export type MaskStroke = { erase: boolean; points: RoomPoint[] };
export interface Draft {
  localId: string;
  requestId: string;
  previous?: string;
  owner?: string;
  manifest: RoomManifest;
  images: Partial<Record<RoomLight, Blob>>;
  brush: MaskStroke[];
}
export function newDraft(prefix?: string): Draft {
  return {
    localId: crypto.randomUUID(),
    requestId: crypto.randomUUID(),
    images: {},
    brush: [],
    manifest: {
      format: "diandian-room/1",
      renderer: "illustrated-v1",
      id: (prefix || "artist-" + crypto.randomUUID().slice(0, 6)) + ".room-" + crypto.randomUUID().slice(0, 5),
      name: "",
      author: "",
      source: "",
      description: "",
      license: "CC-BY-4.0",
      version: "1.0.0",
      stage: { width: 1280, height: 720, essentialX: [0, 1280], scaling: "smooth" },
      layers: { day: "day.png", sunset: "sunset.png", nightOn: "night-on.png", nightOff: "night-off.png" },
      sky: { preset: "weather-v1", rect: [337, 90, 330, 242] },
      hotspots: {
        window: [337, 90, 330, 242],
        lamp: [70, 286, 95, 250],
        mug: [181, 498, 58, 67],
        laptop: [251, 432, 196, 143],
        notebook: [458, 535, 162, 73],
        bookcase: [879, 64, 270, 443],
      },
      anchors: { steam: [208, 478], bulb: [120, 342], screen: [270, 441, 153, 90], ceilingLamp: [783, 0] },
      pet: { floor: [675, 564, 463, 113], start: [895, 630], desk: [710, 620] },
    },
  };
}
export const editorFields = {
  window: "窗景",
  lamp: "台灯",
  mug: "咖啡杯",
  laptop: "电脑",
  notebook: "笔记本",
  bookcase: "书柜",
  floor: "活动范围",
  start: "小狗起点",
  desk: "小狗桌边",
  steam: "蒸汽",
  bulb: "灯泡",
  screen: "屏幕",
  ceilingLamp: "吊灯",
};
export type EditorField = keyof typeof editorFields;
export function areas(m: RoomManifest) {
  return { ...m.hotspots, ...m.anchors, ...m.pet };
}
export function changeArea(m: RoomManifest, key: EditorField, from: RoomPoint, to: RoomPoint): RoomManifest {
  const shape = areas(m)[key];
  const r: RoomRect | RoomPoint =
    shape.length === 2
      ? to
      : [
          Math.min(from[0], to[0]),
          Math.min(from[1], to[1]),
          Math.abs(from[0] - to[0]) + 1,
          Math.abs(from[1] - to[1]) + 1,
        ];
  if (key in m.pet) return { ...m, pet: { ...m.pet, [key]: r } };
  if (key in m.anchors) return { ...m, anchors: { ...m.anchors, [key]: r } };
  return {
    ...m,
    hotspots: { ...m.hotspots, [key]: r },
    sky: key === "window" ? { ...m.sky, rect: r as RoomRect } : m.sky,
  };
}

// IndexedDB stores original images and authoring marks separately from the exported PNG layers.
let opening: Promise<IDBDatabase> | undefined;
function database() {
  return (opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("diandian.room-creator", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("drafts");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
}
async function storage<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("drafts", mode);
    const request = fn(tx.objectStore("drafts"));
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error);
  });
}
export const saveDraft = (draft: Draft, key = draft.localId) => storage("readwrite", (s) => s.put(draft, key));
export const deleteDraft = (key: string) => storage("readwrite", (s) => s.delete(key));
export const getDraft = (key: string): Promise<Draft | undefined> => storage("readonly", (s) => s.get(key));
export async function listDrafts() {
  const ids = await storage("readonly", (s) => s.getAllKeys());
  return Promise.all(
    ids
      .filter((id): id is string => typeof id === "string" && !id.startsWith("submission/"))
      .map(async (id) => {
        const draft = await getDraft(id);
        return { id, name: draft?.manifest.name || "未命名书房", roomId: draft?.manifest.id };
      }),
  );
}

const color: Record<RoomLight, string> = {
  day: "none",
  sunset: "sepia(.5) saturate(1.4) brightness(.88)",
  nightOn: "brightness(.59) saturate(.92)",
  nightOff: "brightness(.34) saturate(.68)",
};

async function exportLight(draft: Draft, light: RoomLight, mask: HTMLCanvasElement): Promise<Uint8Array> {
  const original = draft.images[light] ?? draft.images.day;
  if (!original) throw new Error("请先导入白昼底图");
  const image = await createImageBitmap(original);
  const { width, height } = draft.manifest.stage;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingEnabled = draft.manifest.stage.scaling !== "pixelated";
  ctx.filter = draft.images[light] ? "none" : color[light];
  const scale = Math.max(width / image.width, height / image.height);
  ctx.drawImage(
    image,
    (width - image.width * scale) / 2,
    (height - image.height * scale) / 2,
    image.width * scale,
    image.height * scale,
  );
  image.close();
  ctx.filter = "none";
  if (!draft.images[light] && light === "nightOn") {
    const [x, y] = draft.manifest.anchors.bulb;
    const gradient = ctx.createRadialGradient(x, y, 1, x, y, 268);
    gradient.addColorStop(0, "#ffcd79c4");
    gradient.addColorStop(1, "#ffa84600");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
  }
  ctx.globalCompositeOperation = "destination-out";
  ctx.drawImage(mask, 0, 0);
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((value) => (value ? resolve(value) : reject(new Error("导出图层失败"))), "image/png"),
  );
  return new Uint8Array(await blob.arrayBuffer());
}

export async function exportDraft(draft: Draft): Promise<RoomData> {
  const manifest = draft.manifest;
  const mask = document.createElement("canvas");
  mask.width = manifest.stage.width;
  mask.height = manifest.stage.height;
  const ctx = mask.getContext("2d")!;
  ctx.fillRect(...manifest.sky.rect);
  ctx.lineWidth = 16;
  ctx.lineJoin = ctx.lineCap = "round";
  for (const stroke of draft.brush) {
    ctx.globalCompositeOperation = stroke.erase ? "source-over" : "destination-out";
    ctx.beginPath();
    const start = stroke.points[0]!;
    ctx.moveTo(start[0] - 0.1, start[1]);
    for (const p of stroke.points) ctx.lineTo(...p);
    ctx.stroke();
  }
  const layers = {} as RoomData["layers"];
  for (const light of lightKeys) layers[light] = await exportLight(draft, light, mask);
  return { manifest, layers };
}
