import zlib from "node:zlib";

export type SwfCompression = "FWS" | "CWS" | "ZWS";

export interface SwfHeaderMetadata {
  compression: SwfCompression;
  version: number;
  uncompressedLength: number;
  stageWidth?: number;
  stageHeight?: number;
  frameRate?: number;
  frameCount?: number;
}

class BitReader {
  private bitPos = 0;

  constructor(private readonly buf: Buffer, byteOffset = 0) {
    this.bitPos = byteOffset * 8;
  }

  readUnsigned(bits: number): number {
    let val = 0;
    for (let i = 0; i < bits; i++) {
      const byteIdx = this.bitPos >> 3;
      if (byteIdx >= this.buf.length) return val;
      const shift = 7 - (this.bitPos & 7);
      val = (val << 1) | ((this.buf[byteIdx]! >> shift) & 1);
      this.bitPos += 1;
    }
    return val;
  }

  readSigned(bits: number): number {
    if (bits === 0) return 0;
    const raw = this.readUnsigned(bits);
    const signBit = 1 << (bits - 1);
    return (raw & signBit) !== 0 ? raw - (1 << bits) : raw;
  }

  alignByte(): number {
    const rem = this.bitPos & 7;
    if (rem !== 0) this.bitPos += 8 - rem;
    return this.bitPos >> 3;
  }
}

class BitWriter {
  private readonly bytes: number[] = [];
  private current = 0;
  private bitCount = 0;

  writeUnsigned(value: number, bits: number): void {
    for (let i = bits - 1; i >= 0; i--) {
      this.current = (this.current << 1) | ((value >>> i) & 1);
      this.bitCount += 1;
      if (this.bitCount === 8) {
        this.bytes.push(this.current);
        this.current = 0;
        this.bitCount = 0;
      }
    }
  }

  writeSigned(value: number, bits: number): void {
    const mask = bits >= 32 ? 0xffffffff : (1 << bits) - 1;
    this.writeUnsigned(value & mask, bits);
  }

  flush(): Buffer {
    if (this.bitCount > 0) {
      this.bytes.push(this.current << (8 - this.bitCount));
      this.current = 0;
      this.bitCount = 0;
    }
    return Buffer.from(this.bytes);
  }
}

function signedBitsNeeded(...values: number[]): number {
  let maxBits = 1;
  for (const v of values) {
    if (v === 0) continue;
    // Two's complement signed integer bits needed to represent v
    const mag = v < 0 ? -v - 1 : v;
    const needed = Math.floor(Math.log2(Math.max(1, mag))) + 2;
    if (needed > maxBits) maxBits = needed;
  }
  return Math.min(31, maxBits);
}

/**
 * Validates SWF magic header (`FWS`, `CWS`, `ZWS`) and extracts version, stage dimensions,
 * frame rate, and frame count when readable (`FWS` and zlib `CWS`).
 */
export function parseSwfHeader(buf: Buffer): SwfHeaderMetadata | null {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  const sig = buf.subarray(0, 3).toString("ascii");
  if (sig !== "FWS" && sig !== "CWS" && sig !== "ZWS") return null;

  const version = buf.readUInt8(3);
  if (version < 1 || version > 80) return null;

  const uncompressedLength = buf.readUInt32LE(4);
  if (uncompressedLength < 12 || uncompressedLength > 256 * 1024 * 1024) return null;

  let body: Buffer | null = null;
  if (sig === "FWS") {
    body = buf.subarray(8);
  } else if (sig === "CWS") {
    try {
      // Only decompress the leading header slice needed for RECT + frameRate + frameCount
      body = zlib.inflateSync(buf.subarray(8), { maxOutputLength: Math.min(uncompressedLength, 4096) });
    } catch {
      try {
        body = zlib.inflateSync(buf.subarray(8));
      } catch {
        body = null;
      }
    }
  }

  if (!body || body.length < 9) {
    return { compression: sig, version, uncompressedLength };
  }

  const reader = new BitReader(body, 0);
  const nbits = reader.readUnsigned(5);
  if (nbits > 31) {
    return { compression: sig, version, uncompressedLength };
  }
  const xmin = reader.readSigned(nbits);
  const xmax = reader.readSigned(nbits);
  const ymin = reader.readSigned(nbits);
  const ymax = reader.readSigned(nbits);
  const afterRect = reader.alignByte();

  const stageWidth = Math.max(1, Math.round((xmax - xmin) / 20));
  const stageHeight = Math.max(1, Math.round((ymax - ymin) / 20));

  let frameRate: number | undefined;
  let frameCount: number | undefined;
  if (afterRect + 4 <= body.length) {
    const rateFixed = body.readUInt16LE(afterRect);
    frameRate = Math.round((rateFixed / 256) * 10) / 10;
    frameCount = body.readUInt16LE(afterRect + 2);
  }

  return {
    compression: sig,
    version,
    uncompressedLength,
    stageWidth: stageWidth <= 8192 ? stageWidth : undefined,
    stageHeight: stageHeight <= 8192 ? stageHeight : undefined,
    frameRate: frameRate && frameRate > 0 && frameRate <= 240 ? frameRate : undefined,
    frameCount,
  };
}

/** Validates HTTPS remote SWF URLs while blocking localhost/private IP SSRF targets. */
export function isAllowedRemoteSwfUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) {
      return false;
    }
    // Reject IPv4 / IPv6 literals outright
    if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.includes(":")) {
      return false;
    }
    return host.includes(".");
  } catch {
    return false;
  }
}

export function deriveFlashGameTitle(rawPathOrUrl: string): string {
  const cleaned = rawPathOrUrl.trim().replace(/[?#].*$/, "");
  const lastSeg = cleaned.split(/[\\/]/).filter(Boolean).pop() ?? "Flash 小游戏";
  let decoded = lastSeg;
  try {
    decoded = decodeURIComponent(lastSeg);
  } catch {
    // Keep raw segment if invalid percent encoding
  }
  const stripped = decoded.replace(/\.swf$/i, "").replace(/[_-]+/g, " ").trim();
  return stripped || "Flash 小游戏";
}

function buildSwfTag(tagType: number, payload: Buffer): Buffer {
  if (payload.length < 63) {
    const hdr = Buffer.alloc(2);
    hdr.writeUInt16LE((tagType << 6) | payload.length, 0);
    return Buffer.concat([hdr, payload]);
  }
  const hdr = Buffer.alloc(6);
  hdr.writeUInt16LE((tagType << 6) | 63, 0);
  hdr.writeUInt32LE(payload.length, 2);
  return Buffer.concat([hdr, payload]);
}

function encodeRect(xmin: number, xmax: number, ymin: number, ymax: number): Buffer {
  const nbits = signedBitsNeeded(xmin, xmax, ymin, ymax);
  const bw = new BitWriter();
  bw.writeUnsigned(nbits, 5);
  bw.writeSigned(xmin, nbits);
  bw.writeSigned(xmax, nbits);
  bw.writeSigned(ymin, nbits);
  bw.writeSigned(ymax, nbits);
  return bw.flush();
}

function encodePolygonShapeTag(
  shapeId: number,
  points: ReadonlyArray<[number, number]>,
  fillRgb: readonly [number, number, number],
  strokeRgb: readonly [number, number, number],
  strokeWidthTwips: number,
): Buffer {
  let xmin = Infinity;
  let xmax = -Infinity;
  let ymin = Infinity;
  let ymax = -Infinity;
  for (const [x, y] of points) {
    if (x < xmin) xmin = x;
    if (x > xmax) xmax = x;
    if (y < ymin) ymin = y;
    if (y > ymax) ymax = y;
  }
  const pad = Math.ceil(strokeWidthTwips / 2);
  const idBuf = Buffer.alloc(2);
  idBuf.writeUInt16LE(shapeId, 0);
  const boundsBuf = encodeRect(xmin - pad, xmax + pad, ymin - pad, ymax + pad);

  // FILLSTYLEARRAY (1 solid fill) + LINESTYLEARRAY (1 stroke) + NumFillBits/NumLineBits
  const styles = Buffer.from([
    1, // FillStyleCount
    0x00, // Solid fill
    fillRgb[0],
    fillRgb[1],
    fillRgb[2],
    1, // LineStyleCount
    strokeWidthTwips & 0xff,
    (strokeWidthTwips >> 8) & 0xff,
    strokeRgb[0],
    strokeRgb[1],
    strokeRgb[2],
    0x11, // NumFillBits = 1, NumLineBits = 1
  ]);

  const bw = new BitWriter();
  const [startX, startY] = points[0]!;
  const moveBits = signedBitsNeeded(startX, startY);
  // StyleChangeRecord: TypeFlag=0, StateNewStyles=0, StateLineStyle=1, StateFillStyle1=0, StateFillStyle0=1, StateMoveTo=1
  bw.writeUnsigned(0, 1);
  bw.writeUnsigned(0, 1);
  bw.writeUnsigned(1, 1);
  bw.writeUnsigned(0, 1);
  bw.writeUnsigned(1, 1);
  bw.writeUnsigned(1, 1);
  bw.writeUnsigned(moveBits, 5);
  bw.writeSigned(startX, moveBits);
  bw.writeSigned(startY, moveBits);
  bw.writeUnsigned(1, 1); // FillStyle0 = 1
  bw.writeUnsigned(1, 1); // LineStyle = 1

  let prevX = startX;
  let prevY = startY;
  for (let i = 1; i <= points.length; i++) {
    const [nx, ny] = points[i % points.length]!;
    const dx = nx - prevX;
    const dy = ny - prevY;
    prevX = nx;
    prevY = ny;
    const bits = Math.max(2, signedBitsNeeded(dx, dy));
    // StraightEdgeRecord: TypeFlag=1, StraightFlag=1, NumBits=(bits-2), GeneralLineFlag=1
    bw.writeUnsigned(1, 1);
    bw.writeUnsigned(1, 1);
    bw.writeUnsigned(bits - 2, 4);
    bw.writeUnsigned(1, 1);
    bw.writeSigned(dx, bits);
    bw.writeSigned(dy, bits);
  }

  // EndShapeRecord (6 zero bits)
  bw.writeUnsigned(0, 6);

  return buildSwfTag(2, Buffer.concat([idBuf, boundsBuf, styles, bw.flush()]));
}

function encodeMatrix(
  txTwips: number,
  tyTwips: number,
  scale = 1,
  angleRad = 0,
): Buffer {
  const bw = new BitWriter();
  const cos = Math.cos(angleRad) * scale;
  const sin = Math.sin(angleRad) * scale;
  const scaleX = Math.round(cos * 65536);
  const scaleY = Math.round(cos * 65536);
  const skew0 = Math.round(sin * 65536);
  const skew1 = Math.round(-sin * 65536);

  // HasScale = 1
  bw.writeUnsigned(1, 1);
  const sBits = signedBitsNeeded(scaleX, scaleY);
  bw.writeUnsigned(sBits, 5);
  bw.writeSigned(scaleX, sBits);
  bw.writeSigned(scaleY, sBits);

  // HasRotate = 1
  bw.writeUnsigned(1, 1);
  const rBits = signedBitsNeeded(skew0, skew1);
  bw.writeUnsigned(rBits, 5);
  bw.writeSigned(skew0, rBits);
  bw.writeSigned(skew1, rBits);

  // Translate
  const tBits = signedBitsNeeded(txTwips, tyTwips);
  bw.writeUnsigned(tBits, 5);
  bw.writeSigned(txTwips, tBits);
  bw.writeSigned(tyTwips, tBits);

  return bw.flush();
}

function encodePlaceObject2Tag(options: {
  depth: number;
  characterId?: number;
  move?: boolean;
  tx: number;
  ty: number;
  scale?: number;
  angleRad?: number;
}): Buffer {
  let flags = 0x04; // HasMatrix
  if (options.move) flags |= 0x01;
  if (options.characterId !== undefined) flags |= 0x02;

  const head = Buffer.alloc(options.characterId !== undefined ? 5 : 3);
  head.writeUInt8(flags, 0);
  head.writeUInt16LE(options.depth, 1);
  if (options.characterId !== undefined) {
    head.writeUInt16LE(options.characterId, 3);
  }
  const matrix = encodeMatrix(
    Math.round(options.tx),
    Math.round(options.ty),
    options.scale ?? 1,
    options.angleRad ?? 0,
  );
  return buildSwfTag(26, Buffer.concat([head, matrix]));
}

function makeStarPoints(outerR: number, innerR: number, spikes: number): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i * Math.PI) / spikes - Math.PI / 2;
    pts.push([Math.round(Math.cos(a) * r), Math.round(Math.sin(a) * r)]);
  }
  return pts;
}

function makeRegularPolygon(radius: number, sides: number): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < sides; i++) {
    const a = (i * Math.PI * 2) / sides;
    pts.push([Math.round(Math.cos(a) * radius), Math.round(Math.sin(a) * radius)]);
  }
  return pts;
}

let cachedDemoSwf: Buffer | null = null;

/**
 * Generates a 100% original, zero-copyright, valid SWF v6 looping vector animation
 * ("点点书房 · Flash 试机卡带", 640x400 @ 30fps) so users can verify Ruffle WASM playback
 * immediately out of the box without bundling third-party copyrighted SWFs.
 */
export function buildDemoTestCartridgeSwf(): Buffer {
  if (cachedDemoSwf) return cachedDemoSwf;

  const widthPx = 640;
  const heightPx = 400;
  const cx = (widthPx * 20) / 2;
  const cy = (heightPx * 20) / 2;
  const totalFrames = 90;

  const tags: Buffer[] = [];
  // SetBackgroundColor: deep study indigo #141022
  tags.push(buildSwfTag(9, Buffer.from([0x14, 0x10, 0x22])));

  // Shape 1: Outer dark-violet vinyl hexagon halo
  tags.push(
    encodePolygonShapeTag(1, makeRegularPolygon(2650, 24), [0x1f, 0x18, 0x33], [0x60, 0xa5, 0xfa], 55),
  );
  // Shape 2: Center warm-amber 8-point starburst
  tags.push(
    encodePolygonShapeTag(2, makeStarPoints(1750, 920, 8), [0xd9, 0x77, 0x06], [0xfd, 0xe6, 0x8a], 60),
  );
  // Shape 3: Orbiting neon-rose diamond satellite
  tags.push(
    encodePolygonShapeTag(3, makeRegularPolygon(520, 4), [0xfb, 0x72, 0x99], [0xfc, 0xe7, 0xf3], 50),
  );
  // Shape 4: Counter-orbiting emerald sparkle
  tags.push(
    encodePolygonShapeTag(4, makeStarPoints(440, 200, 4), [0x10, 0xb9, 0x81], [0xd1, 0xfa, 0xe5], 40),
  );

  for (let frame = 0; frame < totalFrames; frame++) {
    const t = (frame / totalFrames) * Math.PI * 2;
    const isFirst = frame === 0;
    const pulse = 1 + Math.sin(t * 2) * 0.08;

    tags.push(
      encodePlaceObject2Tag({
        depth: 1,
        characterId: isFirst ? 1 : undefined,
        move: !isFirst,
        tx: cx,
        ty: cy,
        scale: 1 + Math.cos(t) * 0.04,
        angleRad: -t * 0.5,
      }),
    );

    tags.push(
      encodePlaceObject2Tag({
        depth: 2,
        characterId: isFirst ? 2 : undefined,
        move: !isFirst,
        tx: cx,
        ty: cy,
        scale: pulse,
        angleRad: t,
      }),
    );

    tags.push(
      encodePlaceObject2Tag({
        depth: 3,
        characterId: isFirst ? 3 : undefined,
        move: !isFirst,
        tx: cx + Math.cos(t) * 3200,
        ty: cy + Math.sin(t) * 2000,
        scale: 0.92 + Math.sin(t * 3) * 0.14,
        angleRad: t * 2,
      }),
    );

    tags.push(
      encodePlaceObject2Tag({
        depth: 4,
        characterId: isFirst ? 4 : undefined,
        move: !isFirst,
        tx: cx + Math.cos(-t + Math.PI) * 3500,
        ty: cy + Math.sin(-t + Math.PI) * 2150,
        scale: 0.9 + Math.cos(t * 2) * 0.15,
        angleRad: -t * 3,
      }),
    );

    // ShowFrame
    tags.push(buildSwfTag(1, Buffer.alloc(0)));
  }

  // End tag
  tags.push(Buffer.from([0x00, 0x00]));

  const rectBuf = encodeRect(0, widthPx * 20, 0, heightPx * 20);
  const frameHeader = Buffer.alloc(4);
  frameHeader.writeUInt16LE(30 << 8, 0); // 30.0 fps
  frameHeader.writeUInt16LE(totalFrames, 2);

  const body = Buffer.concat([rectBuf, frameHeader, ...tags]);
  const totalLen = 8 + body.length;
  const header = Buffer.alloc(8);
  header.write("FWS", 0, "ascii");
  header.writeUInt8(6, 3); // SWF version 6
  header.writeUInt32LE(totalLen, 4);

  cachedDemoSwf = Buffer.concat([header, body]);
  return cachedDemoSwf;
}
