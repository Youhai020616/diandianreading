import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_STUDY_ROOM_THEME_ID,
  getStudyRoomTheme,
  STUDY_ROOM_THEMES,
} from "../src/components/desktop/studyThemes";

const PROJECT_ROOT = path.resolve(__dirname, "..");

describe("built-in study room themes", () => {
  it("registers all three built-in themes with distinct renderers", () => {
    const ids = STUDY_ROOM_THEMES.map((t) => t.id);
    expect(ids).toEqual(["nordic-storybook", "neon-diorama", "pixel-retro"]);

    const nordic = getStudyRoomTheme("nordic-storybook");
    const neon = getStudyRoomTheme("neon-diorama");
    const pixel = getStudyRoomTheme("pixel-retro");
    expect(nordic.renderer).toBe("illustrated");
    expect(neon.renderer).toBe("three-diorama");
    expect(neon.previewImage).toBeTruthy();
    // The pixel room is drawn procedurally, so it ships no artwork of its own.
    expect(pixel.renderer).toBe("pixel-canvas");
    expect(pixel.previewImage).toBeUndefined();
    expect(pixel.assets).toEqual(nordic.assets);
    expect(pixel.walkableFloor).toEqual(nordic.walkableFloor);
    expect(getStudyRoomTheme("non-existent").id).toBe(DEFAULT_STUDY_ROOM_THEME_ID);
  });

  it("bundles every offline 3D asset and Draco decoder required by neon-diorama", () => {
    const requiredPublicFiles = [
      "public/draco/draco_decoder.wasm",
      "public/draco/draco_wasm_wrapper.js",
      "public/themes/neon-diorama/RoomModel.glb",
      "public/themes/neon-diorama/chairtopDraco.glb",
      "public/themes/neon-diorama/clock.glb",
      "public/themes/neon-diorama/bakedTextureDaycmp.webp",
      "public/themes/neon-diorama/roomTextureNightcmp.webp",
      "public/themes/neon-diorama/roomTextureLightMapcmp.webp",
      "public/themes/neon-diorama/bakeFrameLightMapcmp.webp",
      "public/themes/neon-diorama/smartphoneWallpaper.webp",
      "public/themes/neon-diorama/SpotifyClone.webp",
      "public/themes/neon-diorama/laptopDisp/AutumnPaus.jpg",
      "public/themes/neon-diorama/laptopDisp/AutumnPlay.jpg",
      "public/themes/neon-diorama/laptopDisp/christmasLightPaus.jpg",
      "public/themes/neon-diorama/laptopDisp/christmasLightPlay.jpg",
      "public/themes/neon-diorama/laptopDisp/clarityPaus.jpg",
      "public/themes/neon-diorama/laptopDisp/clarityPlay.jpg",
      "public/themes/neon-diorama/laptopDisp/comeAndGetYourLovePause.jpg",
      "public/themes/neon-diorama/laptopDisp/comeAndGetYourLovePlay.jpg",
      "public/themes/neon-diorama/laptopDisp/sunflowerPaus.jpg",
      "public/themes/neon-diorama/laptopDisp/sunflowerPlay.jpg",
      "public/themes/neon-diorama/laptopDisp/audio/AutumnLeavesCover.mp3",
      "public/themes/neon-diorama/laptopDisp/audio/ChristmasLights.mp3",
      "public/themes/neon-diorama/laptopDisp/audio/Clarity.mp3",
      "public/themes/neon-diorama/laptopDisp/audio/ComeAndGetYourLove.mp3",
      "public/themes/neon-diorama/laptopDisp/audio/Sunflower.mp3",
    ];

    for (const rel of requiredPublicFiles) {
      expect(fs.existsSync(path.join(PROJECT_ROOT, rel)), `Missing built-in asset: ${rel}`).toBe(true);
    }

    // Ensure third-party personal portrait/pinboard baked textures stay removed
    const removedLegacyFiles = [
      "public/themes/neon-diorama/boardBakedDcmp.webp",
      "public/themes/neon-diorama/boardBakedNcmp.webp",
      "public/themes/neon-diorama/boardBakedLMAPcmp.webp",
      "public/themes/neon-diorama/bakeFrameDaycmp.webp",
      "public/themes/neon-diorama/bakeFrameNightcmp.webp",
    ];
    for (const rel of removedLegacyFiles) {
      expect(fs.existsSync(path.join(PROJECT_ROOT, rel)), `Legacy texture should be removed: ${rel}`).toBe(false);
    }
  });
});
