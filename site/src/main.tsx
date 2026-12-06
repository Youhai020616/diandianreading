import { StrictMode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { App } from "./App";
import { parseRoute, type SiteRoute } from "./routes";
// 霞鹜文楷 (LXGW WenKai, OFL-1.1), split by unicode-range: a browser fetches only the chunks it needs,
// and none at all when an earlier font in --hand (e.g. macOS 手札体) already covers the text.
import "lxgw-wenkai-webfont/lxgwwenkai-regular.css";
import "./styles.css";

const route: SiteRoute = parseRoute(window.location.pathname) ?? { kind: "home", lang: "zh" };
const container = document.getElementById("root")!;
const tree = (
  <StrictMode>
    <App route={route} />
  </StrictMode>
);

if (container.hasChildNodes()) {
  hydrateRoot(container, tree);
} else {
  createRoot(container).render(tree);
}
