/** Desktop pet and app-level events. */

export type PetWindowMode = "collapsed" | "nudge" | "expanded";

export interface PetWindowState {
  visible: boolean;
  expanded: boolean;
  mode: PetWindowMode;
  showJumpToMain?: boolean;
}

export interface AppQuickActionEvent {
  kind: "saved" | "draft" | "ask";
  text: string;
  title: string;
  comment?: string;
  author?: string;
  url?: string;
  deduplicated?: boolean;
}

export interface AppMenuActionEvent {
  action: "preferences" | "new-book" | "import-notes" | "sync-obsidian" | "open-downloads";
}

export interface PetQuickQuoteEvent {
  text: string;
  title: string;
  url?: string;
  source: "selection" | "shortcut";
}

export type WeatherCondition =
  | "clear"
  | "partly-cloudy"
  | "overcast"
  | "fog"
  | "rain"
  | "storm"
  | "snow";

export type SolarPhase = "dawn" | "day" | "sunset" | "night";

export interface LocalWeatherSnapshot {
  ok: boolean;
  source: "live" | "fallback";
  city: string;
  region?: string;
  temperatureC: number | null;
  apparentC?: number;
  humidity?: number;
  windKmh?: number;
  condition: WeatherCondition;
  conditionLabel: string;
  rainIntensity: number;
  cloudCover?: number;
  solarPhase: SolarPhase;
  isDay: boolean;
  sunrise?: string;
  sunset?: string;
  fetchedAt: number;
}

export interface DockContextMenuItem {
  id: string;
  label?: string;
  sublabel?: string;
  enabled?: boolean;
  type?: "normal" | "separator" | "header";
  tone?: "default" | "danger";
}

export interface DockContextMenuRequest {
  anchorCenterX: number;
  anchorTopY: number;
  items: DockContextMenuItem[];
}
