import fs from "node:fs";
import { createPublicKey } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// A packaged client trusts only the public half of the release key. Never
// inherit a previous build's pin when switching releases or environments.
const keyPath = path.join(rootDir, "dist-electron/assets/market-key.spki");
const publicKey = process.env.DIANDIAN_MARKET_PUBLIC_KEY?.trim();
if (publicKey) {
  const key = createPublicKey({ key: Buffer.from(publicKey, "base64"), type: "spki", format: "der" });
  if (key.asymmetricKeyType !== "ed25519" || key.export({ type: "spki", format: "der" }).toString("base64") !== publicKey)
    throw new Error("DIANDIAN_MARKET_PUBLIC_KEY 必须是 Ed25519 SPKI 公钥的 Base64");
  fs.mkdirSync(path.dirname(keyPath), { recursive: true });
  fs.writeFileSync(keyPath, publicKey + "\n");
} else {
  if (fs.existsSync(keyPath)) fs.unlinkSync(keyPath);
}
const filesToCopy = [
  ["electron/agent/sdkBridge.mjs", "dist-electron/agent/sdkBridge.mjs"],
  ["build/icons/icon.png", "dist-electron/assets/icon.png"],
];

const dirsToCopy = [
  ["src/assets/sites", "dist-electron/assets/sites"],
];

const ruffleSrcDir = path.join(rootDir, "node_modules", "@ruffle-rs", "ruffle");
const ruffleDestDir = path.join(rootDir, "dist-electron", "ruffle");
if (fs.existsSync(ruffleSrcDir)) {
  fs.mkdirSync(ruffleDestDir, { recursive: true });
  for (const entry of fs.readdirSync(ruffleSrcDir)) {
    if (!/^(?:ruffle\.js|.*\.wasm|LICENSE_.*)$/.test(entry)) continue;
    const srcFile = path.join(ruffleSrcDir, entry);
    if (!fs.statSync(srcFile).isFile()) continue;
    fs.copyFileSync(srcFile, path.join(ruffleDestDir, entry));
  }
}

for (const [srcRel, destRel] of filesToCopy) {
  const src = path.join(rootDir, srcRel);
  const dest = path.join(rootDir, destRel);
  if (!fs.existsSync(src)) continue;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}

for (const [srcRel, destRel] of dirsToCopy) {
  const srcDir = path.join(rootDir, srcRel);
  const destDir = path.join(rootDir, destRel);
  if (!fs.existsSync(srcDir)) continue;
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir)) {
    const srcFile = path.join(srcDir, entry);
    if (!fs.statSync(srcFile).isFile()) continue;
    fs.copyFileSync(srcFile, path.join(destDir, entry));
  }
}
