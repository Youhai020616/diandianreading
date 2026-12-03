import { describe, expect, it } from "vitest";
import {
  resolveLibraryBookGuideTarget,
  selectCompanionToolsForScene,
} from "../electron/companion/companionService";
import {
  buildCompanionSystemPrompt,
  getCompanionPersona,
} from "../electron/companion/companionPersonas";

describe("Companion Library scene tools and book matching", () => {
  const sampleCatalog = [
    { id: "local:santi", title: "三体", author: "刘慈欣", owned: true },
    { id: "live:1024", title: "人类简史：从动物到上帝", author: "尤瓦尔·赫拉利", owned: false },
    { id: "curated:meditations", title: "沉思录", author: "马可·奥勒留", owned: false },
  ];

  it("scopes LLM tool definitions strictly to library tools when inside 3D Library", () => {
    const libTools = selectCompanionToolsForScene("library").map((t) => t.function.name);
    expect(libTools).toContain("guide_to_library_book");
    expect(libTools).toContain("remember_moment");
    expect(libTools).not.toContain("move_and_act");
    expect(libTools).not.toContain("open_board_game");

    const studyTools = selectCompanionToolsForScene("study_room").map((t) => t.function.name);
    expect(studyTools).toContain("move_and_act");
    expect(studyTools).toContain("open_board_game");
    expect(studyTools).not.toContain("guide_to_library_book");
  });

  it("resolves target library books by exact id, normalized title, or partial title", () => {
    expect(resolveLibraryBookGuideTarget(sampleCatalog, "local:santi", "")?.title).toBe("三体");
    expect(resolveLibraryBookGuideTarget(sampleCatalog, undefined, "《沉思录》")?.id).toBe(
      "curated:meditations",
    );
    expect(resolveLibraryBookGuideTarget(sampleCatalog, undefined, "人类简史")?.id).toBe("live:1024");
    expect(resolveLibraryBookGuideTarget(sampleCatalog, "missing", "不存在的书")).toBeNull();
  });

  it("builds a library-scoped system prompt listing real on-shelf books", () => {
    const prompt = buildCompanionSystemPrompt({
      persona: getCompanionPersona("shibu"),
      roomContext: {
        scene: "library",
        avatarId: "shibu",
        avatarName: "点点",
        currentSpot: null,
        isWalking: false,
        isNight: false,
        musicPlaying: false,
        libraryContext: {
          totalBooks: 250,
          heldBookTitle: "三体",
          catalogSample: sampleCatalog,
        },
      },
      memories: [],
      gameStats: [],
    });
    expect(prompt).toContain("guide_to_library_book");
    expect(prompt).toContain("《三体》");
    expect(prompt).toContain("《沉思录》");
    expect(prompt).not.toContain("茶几上的棋局战绩");
  });
});
