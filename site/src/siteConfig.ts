import type { DesktopOS, InstallerCPU } from "./installerDevice";

export const SITE_ORIGIN = "https://diandianreading.com";
export const SITE_NAME_ZH = "点点读书";
export const SITE_NAME_EN = "diandianreading";
export const SITE_BRAND_PAIR = "点点读书 (diandianreading)";
export const SITE_ALTERNATE_NAMES = ["点点读书", "diandianreading", "Diandian Reading"];
export const REPO = "https://github.com/Youhai020616/diandianreading";
export const VERSION = "2.0.0-beta.6";
/** Last substantive content & release date (YYYY-MM-DD), used for sitemap lastmod and JSON-LD dateModified. */
export const SITE_UPDATED_AT = "2026-12-06";
export const RELEASES_URL = `${REPO}/releases`;
export const SECURITY_URL = `${REPO}/blob/main/SECURITY.md`;
export const PLUGINS_URL = `${REPO}/tree/main/plugins`;
export const LICENSE_URL = `${REPO}/blob/main/LICENSE`;
export const OG_IMAGE_ZH = `${SITE_ORIGIN}/og-zh.png`;
export const OG_IMAGE_EN = `${SITE_ORIGIN}/og-en.png`;

const mirrorBase = import.meta.env.VITE_CN_DOWNLOAD_BASE_URL?.trim().replace(/\/+$/, "");

function parseHttpsUrl(raw?: string): string | null {
  const value = raw?.trim();
  if (!value) return null;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" ? parsed.href : null;
  } catch {
    return null;
  }
}

/** Optional external HTTPS store link where users can purchase 32-char bean redemption codes. */
export const REDEEM_STORE_URL = parseHttpsUrl(import.meta.env.VITE_REDEEM_STORE_URL);

const packages = [
  { platform: "macOS", cpu: "arm64", arch: "Apple Silicon", format: "DMG", file: "mac-arm64.dmg" },
  { platform: "macOS", cpu: "x64", arch: "Intel", format: "DMG", file: "mac-x64.dmg" },
  { platform: "Windows", cpu: "x64", arch: "x64", format: "EXE", file: "win-x64.exe" },
  { platform: "Linux", cpu: "x64", arch: "x64", format: "AppImage", file: "linux-x86_64.AppImage" },
] satisfies Array<{ platform: DesktopOS; cpu: InstallerCPU; arch: string; format: string; file: string }>;

export const INSTALLERS = packages.map(({ file, ...installer }) => {
  const assetPath = `v${VERSION}/diandianreading-${VERSION}-${file}`;
  const githubUrl = `${REPO}/releases/download/${assetPath}`;
  return {
    ...installer,
    url: mirrorBase ? `${mirrorBase}/${assetPath}` : githubUrl,
    fallbackUrl: mirrorBase ? githubUrl : undefined,
  };
});
