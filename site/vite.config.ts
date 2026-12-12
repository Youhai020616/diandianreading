import { fileURLToPath, URL } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, type Connect, type Plugin } from "vite";
import { imagetools } from "vite-imagetools";
import { accountPage, accountPaths } from "./src/account/routes.ts";
import vercel from "./vercel.json" with { type: "json" };

const privateHeaders = vercel.headers.filter(group => group.source === "/(.*)" || group.source.startsWith("/(login|"));

function siteRoutes(mode: "dev" | "preview"): Connect.NextHandleFunction {
  return (req, res, next) => {
    const path = (req.url ?? "").split("?")[0]!;
    const page = accountPage(path);
    const redirect = vercel.redirects.find(rule => rule.source === path);
    if (page || redirect) {
      for (const group of privateHeaders) {
        for (const { key, value } of group.headers) {
          // The development-only React refresh client needs inline scripts.
          if (mode !== "dev" || key !== "Content-Security-Policy") res.setHeader(key, value);
        }
      }
    }
    if (redirect) {
      const query = new URLSearchParams(req.url?.slice(path.length));
      const lang = query.get("lang") === "en" ? "?lang=en" : "";
      res.writeHead(redirect.permanent ? 308 : 307, { Location: redirect.destination + lang });
      res.end();
      return;
    }
    if (page) {
      req.url = mode === "dev" ? "/account/index.html" : accountPaths[page] + "index.html";
      next();
      return;
    }
    // Reserved paths must never reach Vite's default SPA fallback.
    if (/^\/(?:admin|market\/v1|v1|login|authorize|account|creator)(?:\/|$)/.test(path)) {
      res.writeHead(404, { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" });
      res.end();
      return;
    }
    // Room IDs can contain dots. Preview serves the localized prerendered page.
    const market = path.match(/^(\/(?:en\/)?market)(?:\/[^/]+)?\/?$/);
    if (market) {
      req.url = mode === "dev" ? "/index.html" : market[1] + "/index.html";
    }
    next();
  };
}

const siteRouter: Plugin = {
  name: "diandian-site-routes",
  configureServer({ middlewares }) { middlewares.use(siteRoutes("dev")); },
  configurePreviewServer({ middlewares }) { middlewares.use(siteRoutes("preview")); },
};

const repoRoot = fileURLToPath(new URL("..", import.meta.url));

// The site reuses the app's own pieces instead of copying them: the pull-cord lamp from src/ and the
// README screenshots from docs/screenshots. `dedupe` keeps those files on the site's single React copy.
export default defineConfig(({ isSsrBuild }) => ({
  base: "/",
  // imagetools turns `?w=…&format=webp` imports into resized WebP files at build time.
  plugins: [siteRouter, react(), imagetools()],
  resolve: {
    alias: {
      "@app": fileURLToPath(new URL("../src", import.meta.url)),
      "@shots": fileURLToPath(new URL("../docs/screenshots", import.meta.url)),
      "@icons": fileURLToPath(new URL("../build/icons", import.meta.url)),
    },
    dedupe: ["react", "react-dom"],
  },
  build: isSsrBuild
    ? undefined
    : {
        rolldownOptions: {
          input: ["index.html", "account/index.html"],
          output: {
            codeSplitting: {
              groups: [{ name: "react-vendor", test: /node_modules[\\/](?:react|react-dom|scheduler)[\\/]/ }],
            },
          },
        },
      },
  server: { port: 5180, strictPort: true, fs: { allow: [repoRoot] } },
  preview: { port: 5181, strictPort: true },
}));
