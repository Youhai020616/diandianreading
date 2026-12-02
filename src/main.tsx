import React, { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { BrowserMenuOverlay } from "./components/BrowserMenuOverlay";
import { FloatingVinylOverlay } from "./components/FloatingVinylOverlay";
import { PetOverlayApp } from "./components/PetOverlayApp";
import "./styles.css";

interface RootErrorBoundaryState {
  error: Error | null;
}

class RootErrorBoundary extends React.Component<
  { children: React.ReactNode },
  RootErrorBoundaryState
> {
  override state: RootErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): RootErrorBoundaryState {
    return { error };
  }

  override render() {
    if (this.state.error) {
      return (
        <div
          style={{
            height: "100vh",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 14,
            padding: 32,
            background: "var(--bg-canvas, #f6f3ec)",
            color: "var(--text-primary, #2b231b)",
            fontFamily: "-apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif",
            textAlign: "center",
          }}
        >
          <strong style={{ fontSize: 16 }}>界面遇到异常，已自动拦截白屏</strong>
          <pre
            style={{
              maxWidth: 640,
              maxHeight: 180,
              overflow: "auto",
              padding: "10px 14px",
              borderRadius: 10,
              background: "rgba(0,0,0,0.06)",
              fontSize: 12,
              textAlign: "left",
              whiteSpace: "pre-wrap",
              wordBreak: "break-word",
            }}
          >
            {this.state.error.message}
          </pre>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              height: 34,
              padding: "0 16px",
              borderRadius: 999,
              border: "none",
              background: "#9e6224",
              color: "#fff",
              fontSize: 13,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            重新加载界面
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const isPetMode = window.location.hash === "#pet";
const isBrowserMenuMode = window.location.hash === "#browser-menu";
const isMiniVinylMode = window.location.hash === "#mini-vinyl";

if (isPetMode || isBrowserMenuMode || isMiniVinylMode) {
  document.documentElement.classList.add("pet-mode");
  document.body.classList.add("pet-mode");
}

try {
  const savedTheme = window.localStorage.getItem("diandian.theme") === "dark" ? "dark" : "light";
  document.documentElement.dataset.theme = savedTheme;
  document.documentElement.classList.toggle("dark", savedTheme === "dark");
  document.documentElement.classList.toggle("light", savedTheme === "light");
} catch {
  document.documentElement.dataset.theme = "light";
  document.documentElement.classList.add("light");
}

const rootEl = document.getElementById("root");
if (!rootEl) {
  throw new Error("Missing #root element");
}

createRoot(rootEl).render(
  <StrictMode>
    <RootErrorBoundary>
      {isPetMode ? (
        <PetOverlayApp />
      ) : isBrowserMenuMode ? (
        <BrowserMenuOverlay />
      ) : isMiniVinylMode ? (
        <FloatingVinylOverlay />
      ) : (
        <App />
      )}
    </RootErrorBoundary>
  </StrictMode>,
);
