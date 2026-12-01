import React, { useEffect, useState } from "react";
import {
  loadSavedStudyRoomThemeId,
  saveStudyRoomThemeId,
  STUDY_ROOM_THEMES,
  subscribeStudyRoomTheme,
  type StudyRoomThemeConfig,
  type StudyRoomThemeId,
} from "../desktop/studyThemes";
import { IconCheck, IconEye, IconSparkles } from "../Icons";
import { PixelRoomCanvas } from "../desktop/PixelRoomCanvas";
import type { ResolvedStudyWeather, RoomLightingState } from "../desktop/studyWeather";

type PreviewLightKey = keyof StudyRoomThemeConfig["assets"];

const ILLUSTRATED_PREVIEW_LIGHTS: ReadonlyArray<{ id: PreviewLightKey; label: string }> = [
  { id: "day", label: "白昼" },
  { id: "sunset", label: "落日" },
  { id: "nightOn", label: "夜读" },
  { id: "nightOff", label: "静夜" },
];

/** Synthetic clear-ish weather so the live pixel preview matches the selected lighting pill. */
const PIXEL_PREVIEW_WEATHER: Record<PreviewLightKey, ResolvedStudyWeather> = {
  day: { condition: "partly-cloudy", solarPhase: "day", label: "晴", city: "", temperatureC: null, windKmh: 10, cloudCover: 45, rainIntensity: 0, isLive: false },
  sunset: { condition: "clear", solarPhase: "sunset", label: "落日", city: "", temperatureC: null, windKmh: 6, cloudCover: 30, rainIntensity: 0, isLive: false },
  nightOn: { condition: "clear", solarPhase: "night", label: "星夜", city: "", temperatureC: null, windKmh: 4, cloudCover: 20, rainIntensity: 0, isLive: false },
  nightOff: { condition: "clear", solarPhase: "night", label: "星夜", city: "", temperatureC: null, windKmh: 4, cloudCover: 20, rainIntensity: 0, isLive: false },
};

const PIXEL_PREVIEW_LIGHTING: Record<PreviewLightKey, RoomLightingState> = {
  day: "day",
  sunset: "sunset",
  nightOn: "night-on",
  nightOff: "night-off",
};

interface StudyThemesSectionProps {
  onPreviewStudyDesktop?: () => void;
  onNotify: (msg: string, tone?: "info" | "success" | "error") => void;
}

/**
 * Study Room theme showcase inside「连接与偏好」:
 * archives Theme #1「暖木绘本」, Theme #2「霓虹微缩书房」and Theme #3「像素书房」side-by-side with live previews
 * and instant switching without overwriting either design.
 */
export const StudyThemesSection: React.FC<StudyThemesSectionProps> = ({
  onPreviewStudyDesktop,
  onNotify,
}) => {
  const [activeThemeId, setActiveThemeId] = useState<StudyRoomThemeId>(loadSavedStudyRoomThemeId);
  const [previewLightByTheme, setPreviewLightByTheme] = useState<Record<string, PreviewLightKey>>({});

  useEffect(() => subscribeStudyRoomTheme(setActiveThemeId), []);

  const handleSelectTheme = (theme: StudyRoomThemeConfig) => {
    setActiveThemeId(theme.id);
    saveStudyRoomThemeId(theme.id);
    onNotify(`已切换书房主题为「${theme.name}」`, "success");
  };

  return (
    <div className="study-theme-prefs">
      <section className="editorial-card study-theme-header-card">
        <div className="study-theme-header-copy">
          <div className="study-theme-kicker">
            <IconSparkles size={13} />
            <span>点点书房 · 主题风格库（已收录 {STUDY_ROOM_THEMES.length} 套）</span>
          </div>
          <h3 className="study-theme-heading">收藏并随时切换你的沉浸式书房</h3>
          <p className="study-theme-desc">
            收起全部窗口即可回到点点书房。所有已定稿的主题都会完整保留在这里，一键无损切换、互不覆盖。
          </p>
        </div>
        {onPreviewStudyDesktop && (
          <button
            type="button"
            className="btn sm primary study-theme-goto-btn"
            onClick={onPreviewStudyDesktop}
          >
            <IconEye size={13} />
            <span>前往书房查看</span>
          </button>
        )}
      </section>

      <div className="study-theme-grid">
        {STUDY_ROOM_THEMES.map((item) => {
          const isActive = item.id === activeThemeId;
          const isDiorama = item.renderer === "three-diorama";
          const isPixel = item.renderer === "pixel-canvas";
          const lightKey: PreviewLightKey = previewLightByTheme[item.id] ?? "day";
          const previewSrc = item.assets[lightKey];
          const lightPills = (
            <div className="study-theme-light-pills" role="group" aria-label="切换预览光照">
              {ILLUSTRATED_PREVIEW_LIGHTS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`study-theme-light-pill ${lightKey === opt.id ? "active" : ""}`}
                  onClick={() =>
                    setPreviewLightByTheme((prev) => ({ ...prev, [item.id]: opt.id }))
                  }
                >
                  {opt.label}
                </button>
              ))}
            </div>
          );

          return (
            <article
              key={item.id}
              className={`study-theme-card ${isActive ? "is-active" : ""}`}
            >
              {isDiorama ? (
                <div className="study-theme-preview is-diorama">
                  <img
                    src={item.previewImage ?? previewSrc}
                    alt={`${item.name} 3D 烘焙书房预览`}
                    className="study-theme-preview-img"
                    draggable={false}
                  />
                </div>
              ) : isPixel ? (
                <div className={`study-theme-preview is-pixel is-light-${lightKey}`}>
                  <PixelRoomCanvas
                    lightingState={PIXEL_PREVIEW_LIGHTING[lightKey]}
                    weather={PIXEL_PREVIEW_WEATHER[lightKey]}
                  />
                  {lightPills}
                </div>
              ) : (
                <div className={`study-theme-preview is-light-${lightKey}`}>
                  <div className="study-theme-preview-sky" aria-hidden="true" />
                  <img
                    src={previewSrc}
                    alt={`${item.name} 书房主题预览`}
                    className="study-theme-preview-img"
                    draggable={false}
                  />
                  {lightPills}
                </div>
              )}

              <div className="study-theme-card-body">
                <div className="study-theme-card-head">
                  <div className="study-theme-card-title-row">
                    <h4 className="study-theme-card-title">{item.name}</h4>
                    {item.badge && (
                      <span className={`study-theme-archive-badge ${isDiorama ? "is-neon" : ""}`}>
                        {item.badge}
                      </span>
                    )}
                  </div>
                  {isActive && (
                    <span className="study-theme-active-badge">
                      <IconCheck size={11} />
                      <span>当前使用</span>
                    </span>
                  )}
                </div>

                <p className="study-theme-card-sub">{item.subtitle}</p>

                <div className="study-theme-tag-list">
                  {item.tags.map((tag) => (
                    <span key={tag} className="study-theme-tag">
                      {tag}
                    </span>
                  ))}
                </div>

                <div className="study-theme-card-actions">
                  {isActive ? (
                    <button type="button" className="btn sm soft" disabled>
                      <IconCheck size={12} />
                      <span>已启用此主题</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn sm primary"
                      onClick={() => handleSelectTheme(item)}
                    >
                      启用此主题
                    </button>
                  )}
                  {onPreviewStudyDesktop && (
                    <button
                      type="button"
                      className="btn sm ghost"
                      onClick={() => {
                        if (!isActive) handleSelectTheme(item);
                        onPreviewStudyDesktop();
                      }}
                    >
                      进入书房
                    </button>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
};
