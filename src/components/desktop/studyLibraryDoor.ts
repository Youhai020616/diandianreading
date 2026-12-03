import * as THREE from "three";

/**
 * Exact architectural coordinates (in `roomRoot` local units) matching `RoomModel.glb`:
 * - Existing +Z cream wall ends at X = 5.271, inner surface Z = 4.081, outer surface Z = 4.296, Y = 0.001..5.378
 * - Existing oak floor top sits at Y = 0.140, Z = -4.060..4.296
 * - Potted Alocasia leaves extend to X = 5.51, so the dark-walnut doorway casing starts cleanly at X = 5.88
 */
export const STUDY_LIBRARY_DOOR_SPEC = {
  bayMinX: 5.265,
  bayMaxX: 7.82,
  floorMinZ: -4.06,
  floorMaxZ: 4.296,
  floorTopY: 0.14,
  wallInnerZ: 4.081,
  wallOuterZ: 4.296,
  wallTopY: 5.378,
  doorMinX: 5.88,
  doorMaxX: 7.34,
  doorCenterX: 6.61,
  doorWidth: 1.46,
  doorHeight: 3.02,
  transomMinY: 3.28,
  transomMaxY: 3.98,
  /** Right jamb hinge X (closer to desk) so leaf swings outward (+Z) giving camera an unobstructed portal view */
  hingeX: 5.89,
  hingeZ: 4.21,
  maxOpenAngleRad: 1.18,
  avatarApproachLocal: [6.56, 0.14, 2.85] as const,
  avatarStandLocal: [6.56, 0.14, 2.95] as const,
} as const;

export interface StudyLibraryDoorController {
  root: THREE.Group;
  /** Walkable oak floor slab passed into `buildSharedRoomNavGrid` so avatar & dog roam onto the doorway foyer */
  walkableFloorMesh: THREE.Mesh;
  /** Primary interactive hit volume for raycasting `"libraryDoor"` */
  hitMesh: THREE.Mesh;
  /** Crisp hover outline around the walnut doorway casing */
  hoverOutlineMesh: THREE.LineSegments;
  /** World-space center of the open doorway for camera glide targeting */
  getPortalWorldCenter(target: THREE.Vector3): THREE.Vector3;
  /** Smoothly updates Day <-> Night tinting across walls, oak floor, transom, and sconce */
  setNightMix(mix: number): void;
  /** Sets physical door swing progress (0 = closed, 1 = wide open into sunlit library) */
  setOpenProgress(progress: number): void;
  /** Subtle warm highlight when pointer hovers over the doorway */
  setHovered(hovered: boolean): void;
}

function createCreamWallTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;

  // Soft Cycles-baked warm blush-ivory plaster matching RoomModel.glb's +Z cream wall
  const bg = ctx.createLinearGradient(0, 0, 0, 512);
  bg.addColorStop(0, "#f5e9e6");
  bg.addColorStop(0.55, "#efe0dc");
  bg.addColorStop(0.88, "#e6d3cf");
  bg.addColorStop(1, "#d8c1bc");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle horizontal corner warmth & fine plaster texture
  const sideGrad = ctx.createLinearGradient(0, 0, 512, 0);
  sideGrad.addColorStop(0, "rgba(255, 248, 244, 0.14)");
  sideGrad.addColorStop(1, "rgba(180, 152, 146, 0.08)");
  ctx.fillStyle = sideGrad;
  ctx.fillRect(0, 0, 512, 512);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createOakFloorExtensionTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 1024;
  const ctx = canvas.getContext("2d")!;

  // Warm honey-oak hardwood planks aligned with RoomModel.glb's floorboard grain
  ctx.fillStyle = "#eeb684";
  ctx.fillRect(0, 0, 512, 1024);

  const plankCols = 6;
  const colW = 512 / plankCols;
  const plankTones = ["#f1bc8c", "#eab07e", "#f3c090", "#e6aa76", "#efb787", "#e8ae7a"];

  for (let c = 0; c < plankCols; c++) {
    const x = c * colW;
    const rows = 5;
    const rowH = 1024 / rows;
    const stagger = (c % 2) * (rowH * 0.48);

    for (let r = -1; r <= rows; r++) {
      const y = r * rowH + stagger;
      ctx.fillStyle = plankTones[(c + Math.abs(r) * 2) % plankTones.length]!;
      ctx.fillRect(x + 1, y + 1, colW - 2, rowH - 2);

      // Subtle lengthwise grain lines
      ctx.fillStyle = "rgba(154, 98, 52, 0.08)";
      for (let g = 8; g < colW - 6; g += 14) {
        ctx.fillRect(x + g, y + 4, 2, rowH - 8);
      }

      // Plank seams
      ctx.fillStyle = "rgba(128, 76, 38, 0.28)";
      ctx.fillRect(x, y, colW, 2);
    }
    ctx.fillStyle = "rgba(128, 76, 38, 0.24)";
    ctx.fillRect(x, 0, 2, 1024);
  }

  // Soft baked ambient occlusion near the +Z wall (bottom of UV space)
  const wallAo = ctx.createLinearGradient(0, 880, 0, 1024);
  wallAo.addColorStop(0, "rgba(92, 52, 28, 0)");
  wallAo.addColorStop(1, "rgba(74, 40, 22, 0.24)");
  ctx.fillStyle = wallAo;
  ctx.fillRect(0, 880, 512, 144);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createWalnutDoorLeafTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 1024;
  const ctx = canvas.getContext("2d")!;

  // Rich dark walnut timber matching `bookshopScene.ts` north entrance door
  const base = ctx.createLinearGradient(0, 0, 512, 1024);
  base.addColorStop(0, "#4b2e1e");
  base.addColorStop(0.5, "#3d2417");
  base.addColorStop(1, "#301b11");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 512, 1024);

  // Subtle vertical wood grain streaks
  for (let x = 0; x < 512; x += 6) {
    const alpha = 0.04 + ((x * 13) % 7) * 0.012;
    ctx.fillStyle = x % 12 === 0 ? `rgba(20, 10, 5, ${alpha})` : `rgba(116, 74, 46, ${alpha * 0.7})`;
    ctx.fillRect(x, 0, 3, 1024);
  }

  // Outer frame stiles & rails subtle bevel highlight
  ctx.strokeStyle = "rgba(214, 174, 126, 0.14)";
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 10, 492, 1004);

  // Upper & lower sculpted recessed door panels
  const drawPanel = (x: number, y: number, w: number, h: number) => {
    ctx.fillStyle = "rgba(20, 10, 6, 0.42)";
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = "#372014";
    ctx.fillRect(x + 12, y + 12, w - 24, h - 24);
    // Warm top-left inner catchlight + bottom-right shadow
    ctx.strokeStyle = "rgba(178, 128, 86, 0.24)";
    ctx.lineWidth = 4;
    ctx.strokeRect(x + 14, y + 14, w - 28, h - 28);
    ctx.strokeStyle = "rgba(14, 7, 4, 0.48)";
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 3, y + 3, w - 6, h - 6);
  };

  drawPanel(64, 96, 384, 382);
  drawPanel(64, 548, 384, 372);

  // Brushed brass plaque centered in the upper rail: "点点图书馆"
  const px = 122;
  const py = 204;
  const pw = 268;
  const ph = 78;
  const plaqueGrad = ctx.createLinearGradient(px, py, px + pw, py + ph);
  plaqueGrad.addColorStop(0, "#d7b36b");
  plaqueGrad.addColorStop(0.5, "#f0d394");
  plaqueGrad.addColorStop(1, "#be9449");
  ctx.fillStyle = plaqueGrad;
  ctx.beginPath();
  ctx.roundRect(px, py, pw, ph, 10);
  ctx.fill();

  ctx.strokeStyle = "rgba(74, 48, 22, 0.55)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(px + 6, py + 6, pw - 12, ph - 12, 6);
  ctx.stroke();

  ctx.fillStyle = "#2b190d";
  ctx.font = '700 30px "Songti SC", "STSong", "PingFang SC", serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("点点图书馆", px + pw * 0.5, py + ph * 0.52);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createTransomGlassTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;

  // Warm sunlit bookstore glass transom glow
  const grad = ctx.createLinearGradient(0, 0, 512, 256);
  grad.addColorStop(0, "#fff8e4");
  grad.addColorStop(0.48, "#ffe4ad");
  grad.addColorStop(1, "#f7c77a");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // Soft diagonal sunlight reflection streaks on glass panes
  ctx.fillStyle = "rgba(255, 255, 255, 0.34)";
  ctx.beginPath();
  ctx.moveTo(68, 0);
  ctx.lineTo(148, 0);
  ctx.lineTo(74, 256);
  ctx.lineTo(-4, 256);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "rgba(255, 255, 255, 0.22)";
  ctx.beginPath();
  ctx.moveTo(270, 0);
  ctx.lineTo(332, 0);
  ctx.lineTo(258, 256);
  ctx.lineTo(196, 256);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Luminous soft-focus sunlit 3D Bookstore vignette visible inside the doorway as the walnut door swings open. */
function createBookstorePortalBackdropTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 1024;
  const ctx = canvas.getContext("2d")!;

  // Warm golden sunlit loft interior matching `bookshopScene.ts`
  const bg = ctx.createLinearGradient(0, 0, 0, 1024);
  bg.addColorStop(0, "#fff8e8");
  bg.addColorStop(0.42, "#f8e3bd");
  bg.addColorStop(0.78, "#e6c392");
  bg.addColorStop(1, "#c89d6c");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 1024);

  // Soft sunlit aisle floor perspective
  const aisle = ctx.createLinearGradient(0, 680, 0, 1024);
  aisle.addColorStop(0, "rgba(255, 242, 206, 0.85)");
  aisle.addColorStop(1, "rgba(206, 152, 92, 0.92)");
  ctx.fillStyle = aisle;
  ctx.beginPath();
  ctx.moveTo(155, 680);
  ctx.lineTo(357, 680);
  ctx.lineTo(512, 1024);
  ctx.lineTo(0, 1024);
  ctx.closePath();
  ctx.fill();

  // Warm oak bookshelf silhouettes along left & right walls of the bookstore beyond the door
  const drawShelfBay = (x: number, w: number) => {
    ctx.fillStyle = "rgba(136, 86, 46, 0.56)";
    ctx.fillRect(x, 150, w, 660);
    const spineColors = ["#8b3a3a", "#325849", "#345075", "#b27c3b", "#64405d", "#b55d42", "#d8c8ae"];
    for (let tier = 0; tier < 5; tier++) {
      const ty = 190 + tier * 116;
      ctx.fillStyle = "rgba(104, 62, 32, 0.65)";
      ctx.fillRect(x, ty + 88, w, 12);
      let bx = x + 8;
      let idx = tier * 3;
      while (bx < x + w - 18) {
        const bw = 16 + ((idx * 7) % 14);
        const bh = 62 + ((idx * 11) % 22);
        ctx.fillStyle = spineColors[idx % spineColors.length]!;
        ctx.globalAlpha = 0.62;
        ctx.fillRect(bx, ty + 88 - bh, bw, bh);
        bx += bw + 4;
        idx += 1;
      }
      ctx.globalAlpha = 1;
    }
  };
  drawShelfBay(18, 134);
  drawShelfBay(360, 134);

  // Radiant golden sunlight bloom down the center aisle
  const bloom = ctx.createRadialGradient(256, 370, 24, 256, 460, 340);
  bloom.addColorStop(0, "rgba(255, 251, 232, 0.92)");
  bloom.addColorStop(0.48, "rgba(255, 224, 156, 0.45)");
  bloom.addColorStop(1, "rgba(255, 206, 124, 0)");
  ctx.fillStyle = bloom;
  ctx.fillRect(0, 0, 512, 1024);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createDoormatTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 160;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#c9a57e";
  ctx.fillRect(0, 0, 256, 160);

  // Woven coir texture
  for (let y = 0; y < 160; y += 6) {
    ctx.fillStyle = y % 12 === 0 ? "rgba(122, 82, 46, 0.14)" : "rgba(255, 244, 224, 0.12)";
    ctx.fillRect(0, y, 256, 3);
  }

  // Warm terracotta border & minimalist welcome motif
  ctx.strokeStyle = "#7a3b2a";
  ctx.lineWidth = 8;
  ctx.strokeRect(14, 14, 228, 132);

  ctx.fillStyle = "#4d271b";
  ctx.font = '700 24px "Courier New", Georgia, serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("LIBRARY", 128, 82);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createWarmLightSpillTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;

  // Soft trapezoid golden light beam pouring across the oak floor from the doorway
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, "rgba(255, 232, 168, 0.95)");
  grad.addColorStop(0.45, "rgba(255, 212, 132, 0.42)");
  grad.addColorStop(1, "rgba(255, 198, 110, 0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(54, 0);
  ctx.lineTo(202, 0);
  ctx.lineTo(256, 256);
  ctx.lineTo(0, 256);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createSconceHaloTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
  grad.addColorStop(0, "rgba(255, 236, 178, 0.95)");
  grad.addColorStop(0.42, "rgba(255, 196, 112, 0.42)");
  grad.addColorStop(1, "rgba(255, 176, 84, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds the Study Room's physical architectural Library Entrance Bay:
 * - Seamlessly continues the +Z cream wall & oak plank floor to the left of the potted Alocasia
 * - Embeds a true recessed dark-walnut paneled Library Door + 3-pane sunlit glass transom + brass sconce
 * - Hinged door leaf swings smoothly outward into a glowing sunlit bookstore portal vignette
 * - Uses baked-style CanvasTextures + Day/Night tinting to match `RoomModel.glb`'s unlit Cycles shader
 */
export function buildStudyLibraryDoorwayBay(
  track: <T extends { dispose(): void }>(resource: T) => T,
  initialNightMix: number,
): StudyLibraryDoorController {
  const S = STUDY_LIBRARY_DOOR_SPEC;
  const root = new THREE.Group();
  root.name = "studyLibraryDoorwayBay";

  const bayW = S.bayMaxX - S.bayMinX;
  const bayCenterX = (S.bayMinX + S.bayMaxX) * 0.5;
  const floorDepth = S.floorMaxZ - S.floorMinZ;
  const floorCenterZ = (S.floorMinZ + S.floorMaxZ) * 0.5;
  const wallDepth = S.wallOuterZ - S.wallInnerZ;
  const wallCenterZ = (S.wallInnerZ + S.wallOuterZ) * 0.5;

  // Baked-style Day/Night tintable materials
  const wallTex = track(createCreamWallTexture());
  const wallDayTint = new THREE.Color("#ffffff");
  const wallNightTint = new THREE.Color("#3b2e4c");
  const wallMat = track(
    new THREE.MeshBasicMaterial({
      map: wallTex,
      color: wallDayTint.clone(),
    }),
  );

  const wallEdgeDay = new THREE.Color("#d5cbd2");
  const wallEdgeNight = new THREE.Color("#2b2238");
  const wallEdgeMat = track(new THREE.MeshBasicMaterial({ color: wallEdgeDay.clone() }));

  const floorTex = track(createOakFloorExtensionTexture());
  const floorDayTint = new THREE.Color("#ffffff");
  const floorNightTint = new THREE.Color("#48374a");
  const floorMat = track(
    new THREE.MeshBasicMaterial({
      map: floorTex,
      color: floorDayTint.clone(),
    }),
  );

  const slabEdgeDay = new THREE.Color("#201c22");
  const slabEdgeNight = new THREE.Color("#110e16");
  const slabEdgeMat = track(new THREE.MeshBasicMaterial({ color: slabEdgeDay.clone() }));

  const walnutDay = new THREE.Color("#4b2e1e");
  const walnutNight = new THREE.Color("#2a1a16");
  const walnutFrameMat = track(new THREE.MeshBasicMaterial({ color: walnutDay.clone() }));

  const doorTex = track(createWalnutDoorLeafTexture());
  const doorDayTint = new THREE.Color("#ffffff");
  const doorNightTint = new THREE.Color("#6e575e");
  const doorLeafMat = track(
    new THREE.MeshBasicMaterial({
      map: doorTex,
      color: doorDayTint.clone(),
    }),
  );

  const brassDay = new THREE.Color("#e4c074");
  const brassNight = new THREE.Color("#c89f54");
  const brassMat = track(new THREE.MeshBasicMaterial({ color: brassDay.clone() }));

  const baseboardDay = new THREE.Color("#e8dad3");
  const baseboardNight = new THREE.Color("#352842");
  const baseboardMat = track(new THREE.MeshBasicMaterial({ color: baseboardDay.clone() }));

  const transomTex = track(createTransomGlassTexture());
  const transomDayTint = new THREE.Color("#ffffff");
  const transomNightTint = new THREE.Color("#ffbe6e");
  const transomMat = track(
    new THREE.MeshBasicMaterial({
      map: transomTex,
      color: transomDayTint.clone(),
      toneMapped: false,
    }),
  );

  const portalTex = track(createBookstorePortalBackdropTexture());
  const portalDayTint = new THREE.Color("#ffffff");
  const portalNightTint = new THREE.Color("#ffc880");
  const portalBackdropMat = track(
    new THREE.MeshBasicMaterial({
      map: portalTex,
      color: portalDayTint.clone(),
      toneMapped: false,
    }),
  );

  const matTex = track(createDoormatTexture());
  const matDayTint = new THREE.Color("#ffffff");
  const matNightTint = new THREE.Color("#5c4752");
  const doormatMat = track(
    new THREE.MeshBasicMaterial({
      map: matTex,
      color: matDayTint.clone(),
    }),
  );

  // 1. Seamless Oak Floor Slab Extension (walkable top at Y = 0.140 + matching dark cutaway base)
  const floorGeo = track(new THREE.BoxGeometry(bayW, 0.139, floorDepth));
  const floorMaterials = [
    slabEdgeMat, // +X cutaway outer left edge
    slabEdgeMat, // -X seam
    floorMat, // +Y oak floor top
    slabEdgeMat, // -Y bottom
    slabEdgeMat, // +Z back
    slabEdgeMat, // -Z front cutaway edge
  ];
  const walkableFloorMesh = new THREE.Mesh(floorGeo, floorMaterials);
  walkableFloorMesh.name = "libraryBayFloor";
  walkableFloorMesh.position.set(bayCenterX, 0.0705, floorCenterZ);
  root.add(walkableFloorMesh);

  // 2. Seamless +Z Cream Wall Pier Assembly Framing the Recessed Doorway & Transom Opening
  const addWallSegment = (x0: number, x1: number, y0: number, y1: number) => {
    const w = x1 - x0;
    const h = y1 - y0;
    const geo = track(new THREE.BoxGeometry(w, h, wallDepth));
    const mesh = new THREE.Mesh(geo, [
      wallEdgeMat,
      wallEdgeMat,
      wallEdgeMat,
      wallEdgeMat,
      wallEdgeMat,
      wallMat, // -Z inner face facing into the study room
    ]);
    mesh.position.set((x0 + x1) * 0.5, (y0 + y1) * 0.5, wallCenterZ);
    root.add(mesh);
  };

  // Right pier (between RoomModel wall edge X=5.265 and door X=5.88)
  addWallSegment(S.bayMinX, S.doorMinX, 0.001, S.wallTopY);
  // Left pier (between door X=7.34 and bay outer edge X=7.82)
  addWallSegment(S.doorMaxX, S.bayMaxX, 0.001, S.wallTopY);
  // Mid lintel band between door top & glass transom
  addWallSegment(S.doorMinX, S.doorMaxX, S.floorTopY + S.doorHeight, S.transomMinY);
  // Top wall header above glass transom
  addWallSegment(S.doorMinX, S.doorMaxX, S.transomMaxY, S.wallTopY);

  // Baseboard trim along right & left piers
  const addBaseboard = (x0: number, x1: number) => {
    const bb = new THREE.Mesh(track(new THREE.BoxGeometry(x1 - x0, 0.16, 0.035)), baseboardMat);
    bb.position.set((x0 + x1) * 0.5, S.floorTopY + 0.08, S.wallInnerZ - 0.015);
    root.add(bb);
  };
  addBaseboard(S.bayMinX, S.doorMinX - 0.06);
  addBaseboard(S.doorMaxX + 0.06, S.bayMaxX);

  // 3. Sculpted Dark Walnut Door Casing & Transom Mullions
  const casingDepth = wallDepth + 0.08;
  const casingZ = wallCenterZ - 0.03;
  const fullOpeningH = S.transomMaxY - S.floorTopY + 0.09;

  const rightJamb = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.11, fullOpeningH, casingDepth)),
    walnutFrameMat,
  );
  rightJamb.position.set(S.doorMinX - 0.035, S.floorTopY + fullOpeningH * 0.5, casingZ);
  root.add(rightJamb);

  const leftJamb = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.11, fullOpeningH, casingDepth)),
    walnutFrameMat,
  );
  leftJamb.position.set(S.doorMaxX + 0.035, S.floorTopY + fullOpeningH * 0.5, casingZ);
  root.add(leftJamb);

  const topHeaderTrim = new THREE.Mesh(
    track(new THREE.BoxGeometry(S.doorWidth + 0.24, 0.12, casingDepth + 0.03)),
    walnutFrameMat,
  );
  topHeaderTrim.position.set(S.doorCenterX, S.transomMaxY + 0.05, casingZ - 0.01);
  root.add(topHeaderTrim);

  const transomBar = new THREE.Mesh(
    track(new THREE.BoxGeometry(S.doorWidth + 0.14, 0.11, casingDepth)),
    walnutFrameMat,
  );
  transomBar.position.set(S.doorCenterX, (S.floorTopY + S.doorHeight + S.transomMinY) * 0.5, casingZ);
  root.add(transomBar);

  // Threshold sill
  const sill = new THREE.Mesh(
    track(new THREE.BoxGeometry(S.doorWidth + 0.16, 0.036, casingDepth + 0.04)),
    walnutFrameMat,
  );
  sill.position.set(S.doorCenterX, S.floorTopY + 0.018, casingZ - 0.01);
  root.add(sill);

  // 4. Sunlit 3-Pane Glass Transom Window
  const transomH = S.transomMaxY - S.transomMinY;
  const transomCenterY = (S.transomMinY + S.transomMaxY) * 0.5;
  const transomGlass = new THREE.Mesh(
    track(new THREE.PlaneGeometry(S.doorWidth - 0.02, transomH - 0.02)),
    transomMat,
  );
  transomGlass.position.set(S.doorCenterX, transomCenterY, S.wallInnerZ + 0.06);
  transomGlass.rotation.y = Math.PI; // faces -Z toward camera
  root.add(transomGlass);

  for (const frac of [-0.17, 0.17]) {
    const muntin = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.045, transomH, 0.06)),
      walnutFrameMat,
    );
    muntin.position.set(S.doorCenterX + frac * S.doorWidth, transomCenterY, S.wallInnerZ + 0.03);
    root.add(muntin);
  }

  // 5. Glowing Sunlit Bookstore Portal Backdrop recessed behind the hinged door leaf
  const portalBackdrop = new THREE.Mesh(
    track(new THREE.PlaneGeometry(S.doorWidth - 0.02, S.doorHeight - 0.02)),
    portalBackdropMat,
  );
  portalBackdrop.position.set(S.doorCenterX, S.floorTopY + S.doorHeight * 0.5, S.wallOuterZ - 0.015);
  portalBackdrop.rotation.y = Math.PI; // faces -Z into the study room
  root.add(portalBackdrop);

  // 6. Hinged Dark Walnut 2-Panel Door Leaf (swings outward into +Z on right jamb hinge X = 5.89)
  const doorPivot = new THREE.Group();
  doorPivot.name = "libraryDoorLeafPivot";
  doorPivot.position.set(S.hingeX, S.floorTopY, S.hingeZ);

  const leafW = S.doorWidth - 0.04;
  const leafH = S.doorHeight - 0.03;
  const leafD = 0.085;
  const leafGeo = track(new THREE.BoxGeometry(leafW, leafH, leafD));
  const leafMesh = new THREE.Mesh(leafGeo, [
    walnutFrameMat,
    walnutFrameMat,
    walnutFrameMat,
    walnutFrameMat,
    walnutFrameMat, // +Z outer back face
    doorLeafMat, // -Z inner study-room face with panels & "点点图书馆" brass plaque
  ]);
  leafMesh.position.set(leafW * 0.5, leafH * 0.5 + 0.015, -leafD * 0.5);
  doorPivot.add(leafMesh);

  // Brushed brass escutcheon & lever handle on inner face near free edge (+X)
  const escutcheon = new THREE.Mesh(track(new THREE.BoxGeometry(0.068, 0.24, 0.02)), brassMat);
  escutcheon.position.set(leafW - 0.16, 1.44, -leafD - 0.01);
  doorPivot.add(escutcheon);

  const leverStem = new THREE.Mesh(track(new THREE.BoxGeometry(0.032, 0.032, 0.075)), brassMat);
  leverStem.position.set(leafW - 0.16, 1.48, -leafD - 0.048);
  doorPivot.add(leverStem);

  const leverGrip = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 0.032, 0.028)), brassMat);
  leverGrip.position.set(leafW - 0.23, 1.48, -leafD - 0.078);
  doorPivot.add(leverGrip);

  root.add(doorPivot);

  // 7. Cozy Woven Doormat & Dynamic Warm Sunlight Floor Spill
  const doormat = new THREE.Mesh(track(new THREE.BoxGeometry(1.36, 0.024, 0.78)), doormatMat);
  doormat.position.set(S.doorCenterX, S.floorTopY + 0.012, 3.36);
  root.add(doormat);

  const spillTex = track(createWarmLightSpillTexture());
  const spillMat = track(
    new THREE.MeshBasicMaterial({
      map: spillTex,
      transparent: true,
      opacity: 0.08,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    }),
  );
  const floorSpill = new THREE.Mesh(track(new THREE.PlaneGeometry(2.15, 2.35)), spillMat);
  floorSpill.rotation.x = -Math.PI * 0.5;
  floorSpill.rotation.z = Math.PI; // bright edge right along doorway threshold at Z=4.06, fading toward -Z
  floorSpill.position.set(S.doorCenterX, S.floorTopY + 0.028, 2.92);
  root.add(floorSpill);

  // 8. Warm Brass Wall Sconce beside the door (left pier X = 7.58)
  const sconceBack = new THREE.Mesh(track(new THREE.BoxGeometry(0.12, 0.24, 0.04)), brassMat);
  sconceBack.position.set(7.58, 3.24, S.wallInnerZ - 0.02);
  root.add(sconceBack);

  const sconceGlobeMat = track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color("#fff0c6"),
      toneMapped: false,
    }),
  );
  const sconceGlobe = new THREE.Mesh(track(new THREE.SphereGeometry(0.125, 16, 12)), sconceGlobeMat);
  sconceGlobe.position.set(7.58, 3.36, S.wallInnerZ - 0.11);
  root.add(sconceGlobe);

  const sconceHaloTex = track(createSconceHaloTexture());
  const sconceHaloMat = track(
    new THREE.SpriteMaterial({
      map: sconceHaloTex,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    }),
  );
  const sconceHalo = new THREE.Sprite(sconceHaloMat);
  sconceHalo.position.set(7.58, 3.36, S.wallInnerZ - 0.14);
  sconceHalo.scale.set(1.15, 1.15, 1);
  root.add(sconceHalo);

  // 9. Interactive Hit Volume & Warm Gold Hover Outline
  const hitGeo = track(new THREE.BoxGeometry(S.doorWidth + 0.22, fullOpeningH + 0.08, 0.42));
  const hitMat = track(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
  const hitMesh = new THREE.Mesh(hitGeo, hitMat);
  hitMesh.name = "libraryDoorHitVolume";
  hitMesh.position.set(S.doorCenterX, S.floorTopY + fullOpeningH * 0.5, S.wallInnerZ - 0.02);
  root.add(hitMesh);

  const outlineGeo = track(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(S.doorWidth + 0.22, fullOpeningH + 0.06, casingDepth + 0.05)),
  );
  const outlineMat = track(
    new THREE.LineBasicMaterial({
      color: "#ffe19e",
      transparent: true,
      opacity: 0.92,
      toneMapped: false,
    }),
  );
  const hoverOutlineMesh = new THREE.LineSegments(outlineGeo, outlineMat);
  hoverOutlineMesh.position.set(S.doorCenterX, S.floorTopY + fullOpeningH * 0.5, casingZ - 0.01);
  hoverOutlineMesh.visible = false;
  root.add(hoverOutlineMesh);

  let currentNightMix = initialNightMix;
  let currentOpen = 0;
  let isHovered = false;

  const syncLightGlow = () => {
    const baseSpill = THREE.MathUtils.lerp(0.05, 0.16, currentNightMix);
    const hoverBoost = isHovered ? 0.1 : 0;
    const openBoost = currentOpen * THREE.MathUtils.lerp(0.56, 0.68, currentNightMix);
    spillMat.opacity = Math.min(0.85, baseSpill + hoverBoost + openBoost);
    sconceHaloMat.opacity = THREE.MathUtils.lerp(0.24, 0.72, currentNightMix) + (isHovered ? 0.12 : 0);
  };

  const setNightMix = (mix: number) => {
    currentNightMix = Math.max(0, Math.min(1, mix));
    wallMat.color.copy(wallDayTint).lerp(wallNightTint, currentNightMix);
    wallEdgeMat.color.copy(wallEdgeDay).lerp(wallEdgeNight, currentNightMix);
    floorMat.color.copy(floorDayTint).lerp(floorNightTint, currentNightMix);
    slabEdgeMat.color.copy(slabEdgeDay).lerp(slabEdgeNight, currentNightMix);
    walnutFrameMat.color.copy(walnutDay).lerp(walnutNight, currentNightMix);
    doorLeafMat.color.copy(doorDayTint).lerp(doorNightTint, currentNightMix);
    brassMat.color.copy(brassDay).lerp(brassNight, currentNightMix);
    baseboardMat.color.copy(baseboardDay).lerp(baseboardNight, currentNightMix);
    transomMat.color.copy(transomDayTint).lerp(transomNightTint, currentNightMix);
    portalBackdropMat.color.copy(portalDayTint).lerp(portalNightTint, currentNightMix);
    doormatMat.color.copy(matDayTint).lerp(matNightTint, currentNightMix);
    syncLightGlow();
  };

  const setOpenProgress = (progress: number) => {
    currentOpen = Math.max(0, Math.min(1, progress));
    // Smooth cubic ease-out swing into +Z (outward into the bookstore)
    const eased = 1 - Math.pow(1 - currentOpen, 3);
    doorPivot.rotation.y = -eased * S.maxOpenAngleRad;
    syncLightGlow();
  };

  const setHovered = (hovered: boolean) => {
    isHovered = hovered;
    hoverOutlineMesh.visible = hovered;
    syncLightGlow();
  };

  setNightMix(initialNightMix);
  setOpenProgress(0);

  return {
    root,
    walkableFloorMesh,
    hitMesh,
    hoverOutlineMesh,
    getPortalWorldCenter(target: THREE.Vector3): THREE.Vector3 {
      root.updateMatrixWorld(true);
      target.set(S.doorCenterX, S.floorTopY + S.doorHeight * 0.56, S.wallInnerZ);
      return target.applyMatrix4(root.matrixWorld);
    },
    setNightMix,
    setOpenProgress,
    setHovered,
  };
}
