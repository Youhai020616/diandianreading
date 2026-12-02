import { describe, expect, it } from "vitest";
import { deriveChannelNameFromUrl, normalizeTvWebUrl } from "../electron/tv/tvUrlUtils";

describe("Study Smart TV URL policy & channel helpers", () => {
  it("normalizes bare domains and valid http/https URLs while rejecting unsafe protocols", () => {
    expect(normalizeTvWebUrl("bilibili.com")).toBe("https://bilibili.com/");
    expect(normalizeTvWebUrl("https://www.youtube.com/watch?v=abc")).toBe(
      "https://www.youtube.com/watch?v=abc",
    );
    expect(() => normalizeTvWebUrl("file:///etc/passwd")).toThrow();
    expect(() => normalizeTvWebUrl("javascript:alert(1)")).toThrow();
    expect(() => normalizeTvWebUrl("data:text/html,<h1>hi</h1>")).toThrow();
    expect(() => normalizeTvWebUrl("   ")).toThrow();
  });

  it("derives readable channel display names from hostnames", () => {
    expect(deriveChannelNameFromUrl("https://www.bilibili.com/")).toBe("Bilibili");
    expect(deriveChannelNameFromUrl("https://v.qq.com/")).toBe("v.qq.com");
    expect(deriveChannelNameFromUrl("https://www.yangshipin.cn/")).toBe("Yangshipin");
  });
});
