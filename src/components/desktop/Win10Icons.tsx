import React from "react";

export type Win10IconId =
  | "this-pc"
  | "recycle-bin"
  | "recycle-bin-full"
  | "browser"
  | "reader"
  | "library"
  | "notes"
  | "drafts"
  | "ai"
  | "discover"
  | "pomodoro"
  | "sticky"
  | "calculator"
  | "minesweeper"
  | "paint"
  | "terminal"
  | "settings"
  | "arcade"
  | "flash";

interface Win10AppIconProps {
  id: Win10IconId;
  size?: number;
}

/**
 * Crisp Windows 10 Fluent-style SVG app icons (zero raw emoji fallbacks)
 * designed to stay razor sharp at 16px titlebars, 20px taskbar pins, and 36px desktop tiles.
 */
export const Win10AppIcon: React.FC<Win10AppIconProps> = ({ id, size = 32 }) => {
  switch (id) {
    case "this-pc":
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <rect x="3" y="4" width="26" height="18" rx="1.5" fill="#1e293b" stroke="#64748b" strokeWidth="1.2" />
          <rect x="4.8" y="5.8" width="22.4" height="14.4" rx="0.6" fill="url(#win10-pc-grad)" />
          <path d="M12 22h8l1.2 4.2H10.8L12 22z" fill="#94a3b8" />
          <rect x="8.5" y="26" width="15" height="2" rx="1" fill="#cbd5e1" />
          <defs>
            <linearGradient id="win10-pc-grad" x1="5" y1="6" x2="27" y2="20" gradientUnits="userSpaceOnUse">
              <stop stopColor="#0284c7" />
              <stop offset="0.55" stopColor="#38bdf8" />
              <stop offset="1" stopColor="#0369a1" />
            </linearGradient>
          </defs>
        </svg>
      );

    case "recycle-bin":
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <path
            d="M7.5 9.2h17l-1.7 18.2a2 2 0 01-2 1.8h-9.6a2 2 0 01-2-1.8L7.5 9.2z"
            fill="url(#win10-bin-glass)"
            stroke="#cbd5e1"
            strokeWidth="1.25"
          />
          <ellipse cx="16" cy="9.2" rx="8.6" ry="2.2" fill="#e2e8f0" fillOpacity="0.35" stroke="#e2e8f0" strokeWidth="1.2" />
          <path d="M12.2 13.4l.6 12.2M16 13.4v12.2M19.8 13.4l-.6 12.2" stroke="#cbd5e1" strokeOpacity="0.72" strokeWidth="1.2" strokeLinecap="round" />
          <defs>
            <linearGradient id="win10-bin-glass" x1="8" y1="9" x2="24" y2="29" gradientUnits="userSpaceOnUse">
              <stop stopColor="#e2e8f0" stopOpacity="0.42" />
              <stop offset="1" stopColor="#94a3b8" stopOpacity="0.22" />
            </linearGradient>
          </defs>
        </svg>
      );

    case "recycle-bin-full":
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <path
            d="M10.5 9.5l3.2-4.2 4.6 1.8 2.8-2.4 2.3 4.8H10.5z"
            fill="#f8fafc"
            stroke="#cbd5e1"
            strokeWidth="0.9"
          />
          <path
            d="M7.5 9.2h17l-1.7 18.2a2 2 0 01-2 1.8h-9.6a2 2 0 01-2-1.8L7.5 9.2z"
            fill="url(#win10-bin-full-glass)"
            stroke="#e2e8f0"
            strokeWidth="1.25"
          />
          <path d="M11 15.5l4-2.5 5 3-2.5 6.5-5.5-1.5-1-5.5z" fill="#fef08a" fillOpacity="0.72" />
          <ellipse cx="16" cy="9.2" rx="8.6" ry="2.2" fill="#e2e8f0" fillOpacity="0.42" stroke="#e2e8f0" strokeWidth="1.2" />
          <path d="M12.2 13.4l.6 12.2M16 13.4v12.2M19.8 13.4l-.6 12.2" stroke="#e2e8f0" strokeOpacity="0.78" strokeWidth="1.2" strokeLinecap="round" />
          <defs>
            <linearGradient id="win10-bin-full-glass" x1="8" y1="9" x2="24" y2="29" gradientUnits="userSpaceOnUse">
              <stop stopColor="#f1f5f9" stopOpacity="0.5" />
              <stop offset="1" stopColor="#94a3b8" stopOpacity="0.28" />
            </linearGradient>
          </defs>
        </svg>
      );

    case "browser":
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <circle cx="16" cy="16" r="12.5" fill="url(#win10-edge-bg)" />
          <path
            d="M27.6 18.2c-1.8 4.4-6.4 7.3-11.5 7.3-5.2 0-9.6-3.2-11-7.8 1.7 2.2 4.6 3.5 8.1 3.5 4.4 0 8.5-2.1 10.6-5.3 1.4-2.1 1.4-4.7-.1-6.5-1.4-1.7-3.8-2.5-6.6-2.5-4.3 0-7.7 2.6-8.4 6.2 1.4-1.4 3.5-2.2 6-2.2 3.1 0 5.4 1.6 5.4 3.8 0 1.3-.7 2.3-1.8 3 3.7.4 7.2-.2 9.3.5z"
            fill="url(#win10-edge-wave)"
          />
          <defs>
            <linearGradient id="win10-edge-bg" x1="4" y1="4" x2="28" y2="28" gradientUnits="userSpaceOnUse">
              <stop stopColor="#38bdf8" />
              <stop offset="0.55" stopColor="#0284c7" />
              <stop offset="1" stopColor="#1d4ed8" />
            </linearGradient>
            <linearGradient id="win10-edge-wave" x1="6" y1="10" x2="26" y2="25" gradientUnits="userSpaceOnUse">
              <stop stopColor="#5eead4" />
              <stop offset="1" stopColor="#0ea5e9" />
            </linearGradient>
          </defs>
        </svg>
      );

    case "reader":
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <path d="M4.5 7.5C4.5 6.4 5.4 5.5 6.5 5.5H15v20H6.5a2 2 0 01-2-2v-16z" fill="#38bdf8" />
          <path d="M27.5 7.5c0-1.1-.9-2-2-2H17v20h8.5a2 2 0 002-2v-16z" fill="#0284c7" />
          <rect x="14.6" y="5.5" width="2.8" height="20" fill="#bae6fd" />
          <path d="M7.5 10.5h5M7.5 14h5M7.5 17.5h4M19.5 10.5h5M19.5 14h5M19.5 17.5h4" stroke="#f0f9ff" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      );

    case "library":
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <path d="M3.5 8.2A2.2 2.2 0 015.7 6h6.4l2.4 2.4h11.8a2.2 2.2 0 012.2 2.2v13.2a2.2 2.2 0 01-2.2 2.2H5.7a2.2 2.2 0 01-2.2-2.2V8.2z" fill="#f59e0b" />
          <path d="M3.5 11.2h25v12.6a2.2 2.2 0 01-2.2 2.2H5.7a2.2 2.2 0 01-2.2-2.2V11.2z" fill="#fbbf24" />
          <rect x="8" y="22.8" width="16" height="3.2" rx="1" fill="#0284c7" />
        </svg>
      );

    case "notes":
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <rect x="5" y="4" width="20" height="24" rx="2" fill="#10b981" />
          <rect x="23" y="7" width="4" height="5" rx="0.8" fill="#34d399" />
          <rect x="23" y="13.5" width="4" height="5" rx="0.8" fill="#059669" />
          <rect x="23" y="20" width="4" height="5" rx="0.8" fill="#047857" />
          <rect x="8.5" y="8.5" width="12" height="15" rx="1" fill="#ecfdf5" />
          <path d="M11 12.5h7M11 16h7M11 19.5h5" stroke="#047857" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );

    case "drafts":
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <rect x="5.5" y="5" width="21" height="23" rx="2" fill="#f8fafc" stroke="#94a3b8" strokeWidth="1.1" />
          <rect x="5.5" y="5" width="21" height="5.5" rx="1.6" fill="#0284c7" />
          <path d="M10 3.5v3.2M16 3.5v3.2M22 3.5v3.2" stroke="#38bdf8" strokeWidth="2" strokeLinecap="round" />
          <path d="M9.5 14.5h13M9.5 18.5h13M9.5 22.5h9" stroke="#64748b" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );

    case "ai":
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <circle cx="16" cy="16" r="12" fill="url(#win10-ai-bg)" />
          <path
            d="M16 7.5l2.1 6.4 6.4 2.1-6.4 2.1-2.1 6.4-2.1-6.4-6.4-2.1 6.4-2.1L16 7.5z"
            fill="#ffffff"
          />
          <defs>
            <linearGradient id="win10-ai-bg" x1="5" y1="4" x2="27" y2="28" gradientUnits="userSpaceOnUse">
              <stop stopColor="#38bdf8" />
              <stop offset="0.55" stopColor="#6366f1" />
              <stop offset="1" stopColor="#a855f7" />
            </linearGradient>
          </defs>
        </svg>
      );

    case "discover":
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <path d="M11 9.5V7.8a5 5 0 0110 0v1.7" stroke="#cbd5e1" strokeWidth="2" strokeLinecap="round" />
          <rect x="5" y="9.5" width="22" height="18" rx="2" fill="#e2e8f0" />
          <rect x="11" y="13.5" width="4.5" height="4.5" fill="#f25022" />
          <rect x="16.5" y="13.5" width="4.5" height="4.5" fill="#7fba00" />
          <rect x="11" y="19" width="4.5" height="4.5" fill="#00a4ef" />
          <rect x="16.5" y="19" width="4.5" height="4.5" fill="#ffb900" />
        </svg>
      );

    case "pomodoro":
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <circle cx="16" cy="16.5" r="11" fill="#1e293b" stroke="#fb7185" strokeWidth="2.2" />
          <path d="M16 10v6.5l4.2 2.8" stroke="#f8fafc" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M9.5 6.5l3-2.2M22.5 6.5l-3-2.2" stroke="#fda4af" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );

    case "sticky":
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <path d="M5 5h22v16.5L21.5 27H5V5z" fill="#fde047" />
          <path d="M5 5h22v4H5V5z" fill="#eab308" />
          <path d="M21.5 27v-5.5H27L21.5 27z" fill="#ca8a04" />
          <path d="M9 13.5h12M9 17.5h10" stroke="#713f12" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );

    case "calculator":
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <rect x="6" y="3.5" width="20" height="25" rx="2.2" fill="#334155" stroke="#64748b" strokeWidth="1.1" />
          <rect x="9" y="6.5" width="14" height="5" rx="1" fill="#bae6fd" />
          <rect x="9" y="14" width="3.5" height="3.2" rx="0.6" fill="#e2e8f0" />
          <rect x="14.2" y="14" width="3.5" height="3.2" rx="0.6" fill="#e2e8f0" />
          <rect x="19.5" y="14" width="3.5" height="3.2" rx="0.6" fill="#e2e8f0" />
          <rect x="9" y="18.6" width="3.5" height="3.2" rx="0.6" fill="#e2e8f0" />
          <rect x="14.2" y="18.6" width="3.5" height="3.2" rx="0.6" fill="#e2e8f0" />
          <rect x="19.5" y="18.6" width="3.5" height="7.6" rx="0.6" fill="#0078d4" />
          <rect x="9" y="23" width="8.7" height="3.2" rx="0.6" fill="#e2e8f0" />
        </svg>
      );

    case "minesweeper":
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <rect x="4" y="4" width="24" height="24" rx="2.5" fill="#475569" stroke="#94a3b8" strokeWidth="1.2" />
          <circle cx="16" cy="16" r="6" fill="#0f172a" />
          <path d="M16 7.5v17M7.5 16h17M10 10l12 12M22 10L10 22" stroke="#0f172a" strokeWidth="2" strokeLinecap="round" />
          <circle cx="14" cy="14" r="1.6" fill="#f8fafc" />
          <circle cx="22.5" cy="9.5" r="3" fill="#ef4444" />
        </svg>
      );

    case "paint":
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <path
            d="M16 5C9.7 5 4.5 9.8 4.5 15.8c0 5.5 4.2 9.7 9.6 9.7 1.6 0 2.9-1.1 2.9-2.5 0-.8-.3-1.4-.3-2.1 0-1.1.9-1.9 2-1.9h2.2c3.7 0 6.6-2.7 6.6-6.2C27.5 8.4 22.3 5 16 5z"
            fill="#f1f5f9"
            stroke="#94a3b8"
            strokeWidth="1.1"
          />
          <circle cx="10.2" cy="13.5" r="2.1" fill="#ef4444" />
          <circle cx="14.8" cy="10" r="2.1" fill="#f59e0b" />
          <circle cx="20.2" cy="10.8" r="2.1" fill="#10b981" />
          <circle cx="22.5" cy="15.2" r="2.1" fill="#3b82f6" />
        </svg>
      );

    case "terminal":
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <rect x="3.5" y="5" width="25" height="22" rx="2" fill="#0f172a" stroke="#64748b" strokeWidth="1.2" />
          <rect x="3.5" y="5" width="25" height="4.5" rx="1.5" fill="#334155" />
          <path d="M8.5 14l4.5 3.5-4.5 3.5" stroke="#38bdf8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M15 21h7" stroke="#f8fafc" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );

    case "settings":
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <path
            d="M14 4.5h4l.7 3a9.2 9.2 0 012.4 1l2.6-1.6 2.8 2.8-1.6 2.6c.4.8.8 1.6 1 2.4l3 .7v4l-3 .7a9.2 9.2 0 01-1 2.4l1.6 2.6-2.8 2.8-2.6-1.6a9.2 9.2 0 01-2.4 1l-.7 3h-4l-.7-3a9.2 9.2 0 01-2.4-1l-2.6 1.6-2.8-2.8 1.6-2.6a9.2 9.2 0 01-1-2.4l-3-.7v-4l3-.7a9.2 9.2 0 011-2.4L5.5 9.7l2.8-2.8 2.6 1.6a9.2 9.2 0 012.4-1l.7-3z"
            fill="#0078d4"
            stroke="#7dd3fc"
            strokeWidth="0.9"
          />
          <circle cx="16" cy="16" r="4.4" fill="#0f172a" stroke="#bae6fd" strokeWidth="1.3" />
        </svg>
      );

    case "arcade":
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <rect x="3" y="7" width="26" height="18" rx="6" fill="url(#win10-arcade-bg)" stroke="#c4b5fd" strokeWidth="1.2" />
          <path d="M10.5 12.5v7M7 16h7" stroke="#ffffff" strokeWidth="2.1" strokeLinecap="round" />
          <circle cx="20.5" cy="14" r="1.5" fill="#fde047" />
          <circle cx="24" cy="16.5" r="1.5" fill="#f472b6" />
          <circle cx="20.5" cy="18.8" r="1.5" fill="#38bdf8" />
          <defs>
            <linearGradient id="win10-arcade-bg" x1="3" y1="7" x2="29" y2="25" gradientUnits="userSpaceOnUse">
              <stop stopColor="#6366f1" />
              <stop offset="1" stopColor="#ec4899" />
            </linearGradient>
          </defs>
        </svg>
      );

    case "flash":
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <rect x="3.5" y="3.5" width="25" height="25" rx="5.5" fill="url(#win10-flash-bg)" stroke="#fca5a5" strokeWidth="1.15" />
          <path
            d="M11 23.2c3.2-.4 5.2-2.6 6.2-6h4.2v-3.1h-3.1c.6-1.9 1.8-3.1 3.9-3.3V7.6c-4 .3-6.6 2.9-7.8 7.5-.9 3.4-2 4.8-4.2 5v3.1h.8Z"
            fill="#ffffff"
          />
          <defs>
            <linearGradient id="win10-flash-bg" x1="4" y1="4" x2="28" y2="28" gradientUnits="userSpaceOnUse">
              <stop stopColor="#dc2626" />
              <stop offset="0.55" stopColor="#b91c1c" />
              <stop offset="1" stopColor="#7f1d1d" />
            </linearGradient>
          </defs>
        </svg>
      );
  }
};

export const WinStartLogo: React.FC<{ size?: number }> = ({ size = 15 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
    <path d="M1 2.5L7.4 1.6V7.6H1V2.5ZM8.4 1.5L15 0.6V7.6H8.4V1.5ZM1 8.5H7.4V14.5L1 13.6V8.5ZM8.4 8.5H15V15.4L8.4 14.5V8.5Z" />
  </svg>
);

export const WinSearchGlyph: React.FC<{ size?: number }> = ({ size = 13 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
    <circle cx="7" cy="7" r="4.8" />
    <path d="M10.7 10.7L14.2 14.2" strokeLinecap="round" />
  </svg>
);

export const WinWifiGlyph: React.FC<{ size?: number }> = ({ size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" aria-hidden="true">
    <path d="M2 6.2a8.8 8.8 0 0112 0" />
    <path d="M4.5 8.8a5.3 5.3 0 017 0" />
    <path d="M7 11.4a1.8 1.8 0 012 0" />
    <circle cx="8" cy="13.2" r="0.8" fill="currentColor" stroke="none" />
  </svg>
);

export const WinVolumeGlyph: React.FC<{ size?: number; muted?: boolean }> = ({ size = 14, muted = false }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2.5 6.2h2.8l3.5-2.8v9.2l-3.5-2.8H2.5V6.2z" />
    {muted ? (
      <path d="M11 6l3 4M14 6l-3 4" />
    ) : (
      <>
        <path d="M11 5.8a3.2 3.2 0 010 4.4" />
        <path d="M12.8 4a5.6 5.6 0 010 8" />
      </>
    )}
  </svg>
);

export const WinActionCenterGlyph: React.FC<{ size?: number }> = ({ size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" aria-hidden="true">
    <path d="M2.2 3h11.6v8.2H7.6L4.5 13.8v-2.6H2.2V3z" />
    <path d="M4.8 6h6.4M4.8 8.4h4.4" strokeLinecap="round" />
  </svg>
);

export const WinTaskViewGlyph: React.FC<{ size?: number }> = ({ size = 15 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.25" aria-hidden="true">
    <rect x="2.2" y="3.2" width="7.2" height="7.2" rx="0.7" />
    <path d="M6.6 10.6v2.2h7.2V5.6h-2.2" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M1.2 13.2h3.4" strokeLinecap="round" />
  </svg>
);

export const WinTrayChevronGlyph: React.FC<{ size?: number; open?: boolean }> = ({ size = 12, open = false }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 12 12"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.35"
    strokeLinecap="round"
    strokeLinejoin="round"
    style={{ transform: open ? "rotate(180deg)" : undefined, transition: "transform 0.16s ease" }}
    aria-hidden="true"
  >
    <path d="M2.6 7.5L6 4.1l3.4 3.4" />
  </svg>
);

export const WinUserGlyph: React.FC<{ size?: number }> = ({ size = 15 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
    <circle cx="8" cy="5.4" r="2.7" />
    <path d="M3 13.5c.8-2.6 2.8-3.8 5-3.8s4.2 1.2 5 3.8" strokeLinecap="round" />
  </svg>
);

export const WinPowerGlyph: React.FC<{ size?: number }> = ({ size = 15 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" aria-hidden="true">
    <path d="M8 2.2v5.2" />
    <path d="M4.6 4.3a5 5 0 106.8 0" />
  </svg>
);

export const WinLockGlyph: React.FC<{ size?: number }> = ({ size = 15 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" aria-hidden="true">
    <rect x="3.2" y="7.2" width="9.6" height="6.6" rx="1" />
    <path d="M5.4 7.2V5.3a2.6 2.6 0 015.2 0v1.9" />
  </svg>
);

export const WinSettingsGlyph: React.FC<{ size?: number }> = ({ size = 15 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round" aria-hidden="true">
    <circle cx="8" cy="8" r="2.2" />
    <path d="M8 2.1v1.4M8 12.5v1.4M2.1 8h1.4M12.5 8h1.4M3.8 3.8l1 1M11.2 11.2l1 1M12.2 3.8l-1 1M4.8 11.2l-1 1" strokeLinecap="round" />
  </svg>
);

export const WinMoonGlyph: React.FC<{ size?: number }> = ({ size = 15 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" aria-hidden="true">
    <path d="M12.8 9.8A5.2 5.2 0 016.2 3.2a5.4 5.4 0 106.6 6.6z" />
  </svg>
);

export const WinSunGlyph: React.FC<{ size?: number }> = ({ size = 15 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" aria-hidden="true">
    <circle cx="8" cy="8" r="2.6" />
    <path d="M8 2v1.3M8 12.7V14M2 8h1.3M12.7 8H14M3.8 3.8l.9.9M11.3 11.3l.9.9M12.2 3.8l-.9.9M4.7 11.3l-.9.9" />
  </svg>
);

export const WinThemeGlyph: React.FC<{ size?: number }> = ({ size = 15 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
    <circle cx="8" cy="8" r="5.5" />
    <path d="M8 2.5a5.5 5.5 0 010 11V2.5z" fill="currentColor" stroke="none" />
  </svg>
);

export const WinBookcaseGlyph: React.FC<{ size?: number }> = ({ size = 15 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" aria-hidden="true">
    <rect x="2.6" y="2.4" width="10.8" height="11.2" rx="1" />
    <path d="M2.6 8h10.8M6 2.4V8M9.8 8v5.6" />
  </svg>
);

export const WinExitDesktopGlyph: React.FC<{ size?: number }> = ({ size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M6.5 3H3.2a1 1 0 00-1 1v8a1 1 0 001 1h3.3" />
    <path d="M10.2 5.2L13.5 8l-3.3 2.8" />
    <path d="M6 8h7.2" />
  </svg>
);
