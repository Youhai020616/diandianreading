import type { LocalWeatherSnapshot, SolarPhase, WeatherCondition } from "../../types/desktop";

export type StudyAtmosphereOverride =
  | "auto"
  | "clear"
  | "rain"
  | "storm"
  | "snow"
  | "sunset"
  | "night";

export interface ResolvedStudyWeather {
  condition: WeatherCondition;
  solarPhase: SolarPhase;
  label: string;
  city: string;
  temperatureC: number | null;
  windKmh: number;
  cloudCover: number;
  rainIntensity: number;
  isLive: boolean;
}

export const WEATHER_MODE_OPTIONS: ReadonlyArray<{ id: StudyAtmosphereOverride; label: string }> = [
  { id: "auto", label: "实时" },
  { id: "clear", label: "晴空" },
  { id: "rain", label: "微雨" },
  { id: "storm", label: "雷雨" },
  { id: "snow", label: "飘雪" },
  { id: "sunset", label: "落日" },
  { id: "night", label: "星夜" },
];

export function getWeatherGlyph(condition: WeatherCondition, phase: SolarPhase): string {
  if (condition === "storm") return "⛈";
  if (condition === "snow") return "❄";
  if (condition === "rain") return "🌧";
  if (condition === "fog") return "🌫";
  if (condition === "overcast") return "☁";
  if (phase === "night") return "☽";
  if (phase === "sunset" || phase === "dawn") return "🌇";
  if (condition === "partly-cloudy") return "⛅";
  return "☀";
}

export type RoomLightingState = "day" | "sunset" | "night-on" | "night-off";

export interface DogSummonTarget {
  nx: number;
  ny: number;
  seq: number;
  note?: string;
}

/**
 * Constrain normalized 16:9 stage coordinates (nx, ny) strictly onto the visible
 * painted oak plank floor & fringed oatmeal woven rug (x: 54.5%..91.5%, y: 76.5%..93.5%),
 * right beside the white-oak desk and right in front of the tall bookcase.
 */
export function clampToWalkableFloor(rawNx: number, rawNy: number): { nx: number; ny: number } {
  const ny = Math.max(0.765, Math.min(0.935, rawNy));
  const nx = Math.max(0.545, Math.min(0.915, rawNx));
  return { nx, ny };
}

export function resolveVisualWeather(
  weather: LocalWeatherSnapshot | null,
  override: StudyAtmosphereOverride,
  theme: "light" | "dark",
): ResolvedStudyWeather {
  const baseCity = weather?.city || "本地";
  const baseTemp = weather?.temperatureC ?? null;
  const baseWind = weather?.windKmh ?? 9;

  if (override === "clear") {
    return {
      condition: "clear",
      solarPhase: theme === "dark" ? "night" : "day",
      label: theme === "dark" ? "晴夜" : "晴空",
      city: baseCity,
      temperatureC: baseTemp,
      windKmh: 8,
      cloudCover: 18,
      rainIntensity: 0,
      isLive: false,
    };
  }
  if (override === "rain") {
    return {
      condition: "rain",
      solarPhase: theme === "dark" ? "night" : "day",
      label: theme === "dark" ? "夜雨" : "微雨",
      city: baseCity,
      temperatureC: baseTemp,
      windKmh: 16,
      cloudCover: 84,
      rainIntensity: 0.62,
      isLive: false,
    };
  }
  if (override === "storm") {
    return {
      condition: "storm",
      solarPhase: theme === "dark" ? "night" : "day",
      label: "雷阵雨",
      city: baseCity,
      temperatureC: baseTemp,
      windKmh: 28,
      cloudCover: 96,
      rainIntensity: 1,
      isLive: false,
    };
  }
  if (override === "snow") {
    return {
      condition: "snow",
      solarPhase: theme === "dark" ? "night" : "day",
      label: theme === "dark" ? "夜雪" : "飘雪",
      city: baseCity,
      temperatureC: baseTemp,
      windKmh: 12,
      cloudCover: 74,
      rainIntensity: 0.6,
      isLive: false,
    };
  }
  if (override === "sunset") {
    return {
      condition: "partly-cloudy",
      solarPhase: "sunset",
      label: "落日",
      city: baseCity,
      temperatureC: baseTemp,
      windKmh: 10,
      cloudCover: 34,
      rainIntensity: 0,
      isLive: false,
    };
  }
  if (override === "night") {
    return {
      condition: "clear",
      solarPhase: "night",
      label: "星夜",
      city: baseCity,
      temperatureC: baseTemp,
      windKmh: 7,
      cloudCover: 14,
      rainIntensity: 0,
      isLive: false,
    };
  }

  const condition: WeatherCondition = weather?.condition ?? "clear";
  const rawPhase: SolarPhase = weather?.solarPhase ?? "day";
  // Let the ceiling lamp (light/dark theme) authoritatively control day vs night room ambience;
  // in light mode, never let an overseas/nighttime weather feed force the sunlit room dark.
  const solarPhase: SolarPhase =
    theme === "dark" ? "night" : rawPhase === "night" ? "day" : rawPhase;
  const rawLabel = weather?.conditionLabel;
  const label =
    solarPhase === "night"
      ? rawLabel === "晴空" || !rawLabel
        ? "晴夜"
        : rawLabel
      : rawLabel === "晴夜" || !rawLabel
        ? "晴空"
        : rawLabel;
  return {
    condition,
    solarPhase,
    label,
    city: baseCity,
    temperatureC: baseTemp,
    windKmh: baseWind,
    cloudCover: weather?.cloudCover ?? (condition === "clear" ? 15 : 58),
    rainIntensity:
      weather?.rainIntensity ?? (condition === "rain" ? 0.55 : condition === "storm" ? 1 : 0),
    isLive: weather?.source === "live",
  };
}
