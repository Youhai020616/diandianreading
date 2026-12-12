import { crc32 } from "node:zlib";
import { fromBufferPromise, type Entry, type ZipFile } from "yauzl";
import type { RoomLight, RoomManifest, RoomPoint, RoomRect } from "../../src/types/desktop/roomMarket";
export type { RoomManifest } from "../../src/types/desktop/roomMarket";

export const MAX_ROOM_BYTES = 24 * 1024 * 1024;
const MAX_EXPANDED = 2 * MAX_ROOM_BYTES;
const MAX_TEXT = 64 * 1024;
export const lights: readonly RoomLight[] = ["day", "sunset", "nightOn", "nightOff"];
const spots = ["window", "lamp", "mug", "laptop", "notebook", "bookcase"] as const;
const names = ["day", "sunset", "night-on", "night-off"];
const decoder = new TextDecoder("utf-8", { fatal: true });

function check(condition: unknown, reason: string): asserts condition {
  if (!condition) throw new Error(reason);
}

export function checkRoomId(id: unknown): asserts id is string {
  check(
    typeof id === "string" &&
      /^[a-z][a-z0-9-]{1,39}\.[a-z][a-z0-9-]{1,39}$/.test(id) &&
      !/^(con|prn|aux|nul|com[0-9]|lpt[0-9])\./.test(id),
    "作品 ID 格式有误，请使用作者标识.作品标识",
  );
}

export function checkVersion(version: unknown): asserts version is string {
  check(
    typeof version === "string" && /^(?:0|[1-9]\d{0,5})(?:\.(?:0|[1-9]\d{0,5})){2}$/.test(version),
    "版本号需为三段数字，如 1.0.0",
  );
}

function fields(obj: unknown, keys: readonly string[]): void {
  check(
    obj &&
      typeof obj === "object" &&
      !Array.isArray(obj) &&
      Object.keys(obj).length === keys.length &&
      keys.every((k) => Object.hasOwn(obj, k)),
    "书房描述字段缺失或包含不支持的字段",
  );
}

function point(p: RoomPoint | RoomRect, bounds: RoomRect): void {
  const [x, y, w, h] = bounds;
  check(
    Array.isArray(p) && p.every(Number.isSafeInteger) && p[0] >= x && p[0] < x + w && p[1] >= y && p[1] < y + h,
    "请将标记点置于指定范围内",
  );
}
function rect(r: RoomRect, stage: RoomRect): void {
  point(r, stage);
  check(
    r.length === 4 && r[2] > 0 && r[3] > 0 && r[0] + r[2] <= stage[2] && r[1] + r[3] <= stage[3],
    "书房交互框超出画面范围",
  );
}

export function validateManifest(value: unknown): RoomManifest {
  fields(value, [
    "format",
    "id",
    "version",
    "name",
    "author",
    "description",
    "source",
    "license",
    "renderer",
    "stage",
    "layers",
    "sky",
    "hotspots",
    "anchors",
    "pet",
  ]);
  const m = value as RoomManifest;
  check(m.format === "diandian-room/1" && m.renderer === "illustrated-v1", "需要更新客户端以支持此书房格式");
  checkRoomId(m.id);
  checkVersion(m.version);
  for (const [k, max] of Object.entries({ name: 60, author: 60, description: 500, source: 500, license: 128 })) {
    const text = m[k as "name" | "author" | "description" | "source" | "license"];
    check(
      typeof text === "string" &&
        text.trim() &&
        text.length <= max &&
        !/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(text),
      "请填写书房名称、署名、描述、素材来源及授权",
    );
  }
  check(!/^(NOASSERTION|NONE)$/i.test(m.license.trim()), "素材许可尚未确认，无法发布");
  fields(m.stage, ["width", "height", "scaling", "essentialX"]);
  const { width, height, essentialX, scaling } = m.stage;
  check(
    Number.isSafeInteger(width) &&
      Number.isSafeInteger(height) &&
      width > 0 &&
      height > 0 &&
      width <= 2560 &&
      height <= 1440 &&
      (scaling === "smooth" || scaling === "pixelated"),
    "舞台尺寸或缩放方式不受支持",
  );
  check(
    Array.isArray(essentialX) &&
      essentialX.length === 2 &&
      essentialX.every(Number.isSafeInteger) &&
      essentialX[0] >= 0 &&
      essentialX[1] <= width &&
      essentialX[1] > essentialX[0],
    "场景可视范围无效",
  );
  const stage: RoomRect = [0, 0, width, height];
  fields(m.layers, lights);
  lights.forEach((light, i) => {
    const file = m.layers[light];
    check(file === names[i] + ".png" || file === names[i] + ".webp", "书房图层文件名无效");
  });
  fields(m.sky, ["preset", "rect"]);
  check(m.sky.preset === "pixel-v1" || m.sky.preset === "weather-v1", "未知窗景预设");
  rect(m.sky.rect, stage);
  fields(m.hotspots, spots);
  const used: RoomRect[] = [];
  for (const key of spots) {
    const r = m.hotspots[key];
    rect(r, stage);
    if (key === "window") {
      check(
        m.sky.rect.every((n, i) => r[i] === n),
        "窗景与窗户交互框必须一致",
      );
    } else {
      check(
        used.every(
          (b) => r[0] >= b[0] + b[2] || b[0] >= r[0] + r[2] || r[1] >= b[1] + b[3] || b[1] >= r[1] + r[3],
        ),
        "台灯、咖啡、电脑、笔记本和书柜的交互框不能重叠",
      );
      used.push(r);
    }
  }
  fields(m.anchors, ["steam", "bulb", "screen", "ceilingLamp"]);
  rect(m.anchors.screen, stage);
  fields(m.pet, ["floor", "start", "desk"]);
  rect(m.pet.floor, stage);
  for (const p of [m.anchors.steam, m.anchors.bulb, m.anchors.ceilingLamp, m.pet.start, m.pet.desk]) {
    point(p, p === m.pet.start || p === m.pet.desk ? m.pet.floor : stage);
    check(p.length === 2, "锚点坐标无效");
  }
  return m;
}

async function extract(zip: ZipFile, entry: Entry): Promise<Buffer> {
  const stream = await zip.openReadStreamPromise(entry);
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const data of stream) {
    size += data.length;
    check(size <= entry.uncompressedSize, "解压数据超出限制");
    chunks.push(data);
  }
  const bytes = Buffer.concat(chunks);
  check(bytes.length === entry.uncompressedSize && crc32(bytes) === entry.crc32, "书房文件校验失败");
  return bytes;
}

export async function validateImage(
  bytes: Buffer,
  expected?: RoomManifest["stage"],
  file?: string,
): Promise<void> {
  const { default: sharp } = await import("sharp");
  const image = sharp(bytes, { limitInputPixels: 2560 * 1440, failOn: "warning" });
  const info = await image.metadata();
  check(
    (info.format === "png" || info.format === "webp") &&
      (!file || file.endsWith("." + info.format)) &&
      (info.pages ?? 1) === 1 &&
      info.width <= 2560 &&
      info.height <= 1440 &&
      (!expected || (info.width === expected.width && info.height === expected.height)),
    "请使用同尺寸单帧 PNG 或 WebP 图层",
  );
  // PNG support in libvips may only decode the first APNG frame.
  if (info.format === "png") {
    for (let i = 8; i + 12 <= bytes.length; i += 12 + bytes.readUInt32BE(i)) {
      check(bytes.toString("ascii", i + 4, i + 8) !== "acTL", "不支持动画图层");
    }
  }
  await image.raw().toBuffer();
}

export async function validateRoomPackage(bytes: Uint8Array) {
  check(
    bytes instanceof Uint8Array && bytes.length > 0 && bytes.length <= MAX_ROOM_BYTES,
    "书房包大于 24 MiB 或为空",
  );
  const zip = await fromBufferPromise(Buffer.from(bytes), { validateEntrySizes: true, strictFileNames: true });
  try {
    check(zip.entryCount === 6, "书房包需包含描述、许可和四张图层");
    const files = new Map<string, Entry>();
    let total = 0;
    for await (const entry of zip.eachEntry()) {
      const name = entry.fileName;
      const type = (entry.externalFileAttributes >>> 16) & 0xf000;
      check(
        (type === 0 || type === 0x8000) &&
          !entry.isEncrypted() &&
          entry.canDecodeFileData() &&
          /^(room\.json|LICENSE\.txt|(day|sunset|night-on|night-off)\.(png|webp))$/.test(name) &&
          !files.has(name),
        "书房包包含重复、加密或不支持的文件",
      );
      total += entry.uncompressedSize;
      check(
        entry.uncompressedSize > 0 &&
          total <= MAX_EXPANDED &&
          ((!name.endsWith(".json") && !name.endsWith(".txt")) || entry.uncompressedSize <= MAX_TEXT),
        "解压大小超出限制",
      );
      files.set(name, entry);
    }
    const read = (name: string) => {
      const entry = files.get(name);
      check(entry, "书房包缺少文件 " + name);
      return extract(zip, entry);
    };
    const manifest = validateManifest(JSON.parse(decoder.decode(await read("room.json"))));
    const license = decoder.decode(await read("LICENSE.txt"));
    check(license.trim() && !license.includes("\0"), "许可文件内容无效");
    const layers = {} as Record<RoomLight, Buffer>;
    for (const light of lights) {
      const name = manifest.layers[light];
      const bytes = await read(name);
      await validateImage(bytes, manifest.stage, name);
      layers[light] = bytes;
    }
    return { manifest, layers, license };
  } finally {
    zip.close();
  }
}
