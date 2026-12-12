import type { CSSProperties } from "react";
import type { RoomData, RoomLight, RoomManifest, RoomPoint, RoomRect } from "../../types/desktop/roomMarket";
import type { StudyRoomThemeConfig } from "../desktop/studyThemes";

export const lightLabels = { day: "白昼", sunset: "落日", nightOn: "夜读", nightOff: "静夜" };
export const lightKeys = Object.keys(lightLabels) as RoomLight[];
export const spotNames = {
  window: "窗外听声",
  lamp: "开关台灯",
  mug: "呼唤小狗",
  laptop: "打开阅读窗",
  notebook: "打开草稿",
  bookcase: "打开书柜",
};
export const spotKeys = Object.keys(spotNames) as (keyof typeof spotNames)[];

export function rectStyle(m: RoomManifest, p: RoomRect | RoomPoint): CSSProperties {
  const { width, height } = m.stage;
  return {
    left: (100 * p[0]) / width + "%",
    top: (100 * p[1]) / height + "%",
    ...(p.length === 4 ? { width: (100 * p[2]) / width + "%", height: (100 * p[3]) / height + "%" } : {}),
  };
}

export function roomImage(data: Uint8Array) {
  return URL.createObjectURL(
    new Blob([new Uint8Array(data)], { type: data[0] === 137 ? "image/png" : "image/webp" }),
  );
}

export function fromDownload({ manifest: m, layers }: RoomData): StudyRoomThemeConfig {
  const { width, height, essentialX } = m.stage;
  const [x, y, w, h] = m.pet.floor;
  const pos = ([px, py]: RoomPoint) => ({ nx: px / width, ny: py / height });
  return {
    id: `market:${m.id}`,
    renderer: "illustrated",
    name: m.name,
    subtitle: m.description,
    tags: [m.author, m.version],
    cssClass: "room-theme-community" + (m.stage.scaling === "pixelated" ? " is-pixel" : ""),
    sceneWidth: width,
    sceneHeight: height,
    essentialSpanX: { left: essentialX[0] / width, right: essentialX[1] / width },
    assets: {
      day: roomImage(layers.day),
      sunset: roomImage(layers.sunset),
      nightOn: roomImage(layers.nightOn),
      nightOff: roomImage(layers.nightOff),
    },
    walkableFloor: {
      minX: x / width,
      maxX: (x + w) / width,
      minY: y / height,
      maxY: (y + h) / height,
      initialSpot: pos(m.pet.start),
      deskVisitSpot: pos(m.pet.desk),
    },
    layout: m,
  };
}
