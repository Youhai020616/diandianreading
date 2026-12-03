import { describe, expect, it } from "vitest";
import viteConfig from "../vite.config";
import {
  ARCADE_SANDBOX_CSP,
  buildSandboxedArcadeSrcDoc,
  buildStudyArcadeFrameUrl,
  createArcadeEventRateLimiter,
  parseArcadeSandboxMessage,
} from "../src/components/desktop/companion/arcadeSandboxProtocol";

describe("arcadeSandboxProtocol security & messaging", () => {
  it("strips hostile CSP tags and injects strict offline CSP + DIANDIAN_GAME bridge", () => {
    const hostile = `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src * 'unsafe-eval'" /><title>Test</title></head><body>Hi</body></html>`;
    const doc = buildSandboxedArcadeSrcDoc(hostile, "nonce_abc123");

    expect(doc).not.toContain("unsafe-eval");
    expect(doc).toContain(`content="${ARCADE_SANDBOX_CSP}"`);
    expect(doc).toContain('var NONCE = "nonce_abc123"');
    expect(doc).toContain("window.DIANDIAN_GAME = Object.freeze");
  });

  it("rejects mismatched nonces and unknown events while parsing valid events and runtime errors", () => {
    expect(
      parseArcadeSandboxMessage(
        { __diandianArcade: true, nonce: "wrong", kind: "ready" },
        "expected",
      ),
    ).toBeNull();

    expect(
      parseArcadeSandboxMessage(
        { __diandianArcade: true, nonce: "expected", kind: "game_event", event: "exec_shell" },
        "expected",
      ),
    ).toBeNull();

    expect(
      parseArcadeSandboxMessage(
        { __diandianArcade: true, nonce: "expected", kind: "game_event", event: "milestone", score: 100, detail: "突破100分" },
        "expected",
      ),
    ).toEqual({
      kind: "game_event",
      event: "milestone",
      score: 100,
      detail: "突破100分",
    });

    expect(
      parseArcadeSandboxMessage(
        { __diandianArcade: true, nonce: "expected", kind: "runtime_error", message: "ReferenceError: foo is not defined" },
        "expected",
      ),
    ).toEqual({
      kind: "runtime_error",
      message: "ReferenceError: foo is not defined",
    });
  });

  it("rate-limits rapid score events without dropping win/lose/milestone events", () => {
    const allow = createArcadeEventRateLimiter(5000);
    expect(allow({ kind: "game_event", event: "score", score: 10 })).toBe(true);
    expect(allow({ kind: "game_event", event: "score", score: 20 })).toBe(false);
    expect(allow({ kind: "game_event", event: "win", score: 20 })).toBe(true);
    expect(allow({ kind: "runtime_error", message: "oops" })).toBe(true);
  });

  it("permits study-arcade: in production frame-src without weakening parent script-src", () => {
    const url = buildStudyArcadeFrameUrl("arc_1", 2, "n_xyz");
    expect(url).toBe("study-arcade://app/arc_1?v=2&nonce=n_xyz");

    const plugins = (viteConfig.plugins ?? []).flat();
    const cspPlugin = plugins.find(
      (p): p is { name: string; transformIndexHtml: (html: string, ctx: { path: string }) => { tags: Array<{ attrs?: Record<string, string> }> } } =>
        Boolean(p && typeof p === "object" && "name" in p && p.name === "diandian:inject-csp-meta"),
    );
    const transformed = cspPlugin!.transformIndexHtml("<html><head></head></html>", { path: "/index.html" });
    const csp = transformed.tags.find((t) => t.attrs?.["http-equiv"] === "Content-Security-Policy")?.attrs?.content ?? "";
    expect(csp).toContain("frame-src 'self' study-arcade:");
    expect(csp).toContain("script-src 'self' 'wasm-unsafe-eval'");
    expect(csp).not.toContain("script-src 'self' 'unsafe-inline'");
  });
});
