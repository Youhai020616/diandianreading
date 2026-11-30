import type { LocalWeatherSnapshot, SolarPhase, WeatherCondition } from "../../src/types/desktop";

interface ResolvedLocation {
  city: string;
  region?: string;
  latitude: number;
  longitude: number;
  live: boolean;
}

const CACHE_TTL_MS = 15 * 60 * 1000;
const weatherCache = new Map<string, { expiresAt: number; data: LocalWeatherSnapshot }>();

/** Instant built-in city coordinates for fast Chinese/global lookup & offline resilience. */
const BUILTIN_CITIES: ReadonlyArray<{
  aliases: string[];
  city: string;
  latitude: number;
  longitude: number;
}> = [
  { aliases: ["北京", "beijing"], city: "北京", latitude: 39.9042, longitude: 116.4074 },
  { aliases: ["上海", "shanghai"], city: "上海", latitude: 31.2304, longitude: 121.4737 },
  { aliases: ["广州", "guangzhou"], city: "广州", latitude: 23.1291, longitude: 113.2644 },
  { aliases: ["深圳", "shenzhen"], city: "深圳", latitude: 22.5431, longitude: 114.0579 },
  { aliases: ["杭州", "hangzhou"], city: "杭州", latitude: 30.2741, longitude: 120.1551 },
  { aliases: ["成都", "chengdu"], city: "成都", latitude: 30.5728, longitude: 104.0668 },
  { aliases: ["南京", "nanjing"], city: "南京", latitude: 32.0603, longitude: 118.7969 },
  { aliases: ["武汉", "wuhan"], city: "武汉", latitude: 30.5928, longitude: 114.3055 },
  { aliases: ["西安", "xian", "xi'an"], city: "西安", latitude: 34.3416, longitude: 108.9398 },
  { aliases: ["苏州", "suzhou"], city: "苏州", latitude: 31.2989, longitude: 120.5853 },
  { aliases: ["重庆", "chongqing"], city: "重庆", latitude: 29.563, longitude: 106.5516 },
  { aliases: ["厦门", "xiamen"], city: "厦门", latitude: 24.4798, longitude: 118.0894 },
  { aliases: ["长沙", "changsha"], city: "长沙", latitude: 28.2282, longitude: 112.9388 },
  { aliases: ["天津", "tianjin"], city: "天津", latitude: 39.0842, longitude: 117.2009 },
  { aliases: ["青岛", "qingdao"], city: "青岛", latitude: 36.0671, longitude: 120.3826 },
  { aliases: ["大连", "dalian"], city: "大连", latitude: 38.914, longitude: 121.6147 },
  { aliases: ["香港", "hong kong", "hongkong"], city: "香港", latitude: 22.3193, longitude: 114.1694 },
  { aliases: ["台北", "taipei"], city: "台北", latitude: 25.033, longitude: 121.5654 },
  { aliases: ["东京", "tokyo"], city: "东京", latitude: 35.6762, longitude: 139.6503 },
  { aliases: ["首尔", "seoul"], city: "首尔", latitude: 37.5665, longitude: 126.978 },
  { aliases: ["新加坡", "singapore"], city: "新加坡", latitude: 1.3521, longitude: 103.8198 },
  { aliases: ["伦敦", "london"], city: "伦敦", latitude: 51.5072, longitude: -0.1276 },
  { aliases: ["纽约", "new york"], city: "纽约", latitude: 40.7128, longitude: -74.006 },
  { aliases: ["旧金山", "san francisco"], city: "旧金山", latitude: 37.7749, longitude: -122.4194 },
];

const TIMEZONE_FALLBACKS: Record<string, { city: string; latitude: number; longitude: number }> = {
  "Asia/Shanghai": { city: "上海", latitude: 31.2304, longitude: 121.4737 },
  "Asia/Chongqing": { city: "重庆", latitude: 29.563, longitude: 106.5516 },
  "Asia/Hong_Kong": { city: "香港", latitude: 22.3193, longitude: 114.1694 },
  "Asia/Taipei": { city: "台北", latitude: 25.033, longitude: 121.5654 },
  "Asia/Tokyo": { city: "东京", latitude: 35.6762, longitude: 139.6503 },
  "Asia/Seoul": { city: "首尔", latitude: 37.5665, longitude: 126.978 },
  "Asia/Singapore": { city: "新加坡", latitude: 1.3521, longitude: 103.8198 },
  "Europe/London": { city: "伦敦", latitude: 51.5072, longitude: -0.1276 },
  "America/New_York": { city: "纽约", latitude: 40.7128, longitude: -74.006 },
  "America/Los_Angeles": { city: "旧金山", latitude: 37.7749, longitude: -122.4194 },
};

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 4500): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "DiandianReading/2.0 (StudyWindowWeather)",
        Accept: "application/json",
      },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function matchBuiltinCity(query: string): ResolvedLocation | null {
  const clean = query.trim().toLowerCase().replace(/市$/u, "");
  if (!clean) return null;
  for (const item of BUILTIN_CITIES) {
    if (item.aliases.some((alias) => alias === clean)) {
      return {
        city: item.city,
        latitude: item.latitude,
        longitude: item.longitude,
        live: true,
      };
    }
  }
  return null;
}

function timezoneFallbackLocation(): ResolvedLocation {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Shanghai";
  const found = TIMEZONE_FALLBACKS[tz] ?? TIMEZONE_FALLBACKS["Asia/Shanghai"]!;
  return {
    city: found.city,
    latitude: found.latitude,
    longitude: found.longitude,
    live: false,
  };
}

async function resolveCityCoordinates(cityQuery: string): Promise<ResolvedLocation | null> {
  const builtin = matchBuiltinCity(cityQuery);
  if (builtin) return builtin;

  const encoded = encodeURIComponent(cityQuery.trim());
  const data = await fetchJsonWithTimeout<{
    results?: Array<{
      name?: string;
      admin1?: string;
      latitude?: number;
      longitude?: number;
    }>;
  }>(`https://geocoding-api.open-meteo.com/v1/search?name=${encoded}&count=1&language=zh&format=json`, 4500);

  const first = data?.results?.[0];
  if (first && typeof first.latitude === "number" && typeof first.longitude === "number") {
    return {
      city: first.name || cityQuery.trim(),
      region: first.admin1,
      latitude: first.latitude,
      longitude: first.longitude,
      live: true,
    };
  }
  return null;
}

function isLikelyProxyMismatch(longitude: number, tzOffsetSeconds?: number): boolean {
  const localOffsetHours = -new Date().getTimezoneOffset() / 60;
  const remoteOffsetHours =
    typeof tzOffsetSeconds === "number" && Number.isFinite(tzOffsetSeconds)
      ? tzOffsetSeconds / 3600
      : longitude / 15;
  let diff = Math.abs(remoteOffsetHours - localOffsetHours);
  if (diff > 12) diff = 24 - diff;
  return diff > 3.5;
}

async function detectAutoLocation(): Promise<ResolvedLocation> {
  // 1. ipwho.is (fast, clean JSON, supports zh-CN city names)
  const ipwho = await fetchJsonWithTimeout<{
    success?: boolean;
    city?: string;
    region?: string;
    latitude?: number;
    longitude?: number;
    timezone?: { offset?: number };
  }>("https://ipwho.is/?lang=zh-CN", 3200);

  if (
    ipwho?.success &&
    typeof ipwho.latitude === "number" &&
    typeof ipwho.longitude === "number" &&
    ipwho.city &&
    !isLikelyProxyMismatch(ipwho.longitude, ipwho.timezone?.offset)
  ) {
    return {
      city: ipwho.city.replace(/市$/u, ""),
      region: ipwho.region,
      latitude: ipwho.latitude,
      longitude: ipwho.longitude,
      live: true,
    };
  }

  // 2. geojs.io fallback
  const geojs = await fetchJsonWithTimeout<{
    city?: string;
    region?: string;
    latitude?: string;
    longitude?: string;
  }>("https://get.geojs.io/v1/ip/geo.json", 3200);

  if (geojs?.latitude && geojs?.longitude) {
    const lat = Number(geojs.latitude);
    const lon = Number(geojs.longitude);
    if (Number.isFinite(lat) && Number.isFinite(lon) && !isLikelyProxyMismatch(lon)) {
      const normalized = geojs.city ? matchBuiltinCity(geojs.city)?.city ?? geojs.city : "";
      return {
        city: normalized || timezoneFallbackLocation().city,
        region: geojs.region,
        latitude: lat,
        longitude: lon,
        live: true,
      };
    }
  }

  // 3. Offline / blocked / overseas proxy fallback from local system timezone
  return timezoneFallbackLocation();
}

function mapWmoWeather(code: number): {
  condition: WeatherCondition;
  label: string;
  rainIntensity: number;
} {
  if (code === 0) return { condition: "clear", label: "晴空", rainIntensity: 0 };
  if (code === 1) return { condition: "partly-cloudy", label: "少云", rainIntensity: 0 };
  if (code === 2) return { condition: "partly-cloudy", label: "多云", rainIntensity: 0 };
  if (code === 3) return { condition: "overcast", label: "阴天", rainIntensity: 0 };
  if (code === 45 || code === 48) return { condition: "fog", label: "轻雾", rainIntensity: 0 };
  if (code === 51 || code === 56) return { condition: "rain", label: "毛毛雨", rainIntensity: 0.35 };
  if (code === 53 || code === 55 || code === 57) return { condition: "rain", label: "细雨", rainIntensity: 0.55 };
  if (code === 61 || code === 80) return { condition: "rain", label: "小雨", rainIntensity: 0.5 };
  if (code === 63 || code === 66 || code === 81) return { condition: "rain", label: "中雨", rainIntensity: 0.78 };
  if (code === 65 || code === 67 || code === 82) return { condition: "rain", label: "大雨", rainIntensity: 1 };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    return { condition: "snow", label: code >= 75 || code === 86 ? "大雪" : "飘雪", rainIntensity: 0.6 };
  }
  if (code >= 95) return { condition: "storm", label: "雷阵雨", rainIntensity: 1 };
  return { condition: "partly-cloudy", label: "多云", rainIntensity: 0 };
}

function parseMinutesOfDay(isoLocal?: string): number | null {
  if (!isoLocal) return null;
  const match = isoLocal.match(/T(\d{2}):(\d{2})/);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function computeSolarPhase(
  nowMinutes: number,
  isDay: boolean,
  sunriseIso?: string,
  sunsetIso?: string,
): SolarPhase {
  const sunrise = parseMinutesOfDay(sunriseIso) ?? 6 * 60 + 15;
  const sunset = parseMinutesOfDay(sunsetIso) ?? 18 * 60 + 15;
  if (Math.abs(nowMinutes - sunrise) <= 45) return "dawn";
  if (Math.abs(nowMinutes - sunset) <= 55) return "sunset";
  if (!isDay || nowMinutes < sunrise - 45 || nowMinutes > sunset + 55) return "night";
  return "day";
}

function buildFallbackSnapshot(city: string): LocalWeatherSnapshot {
  const now = new Date();
  const mins = now.getHours() * 60 + now.getMinutes();
  const isDay = mins >= 6 * 60 && mins <= 18 * 60 + 30;
  const solarPhase = computeSolarPhase(mins, isDay);
  return {
    ok: false,
    source: "fallback",
    city,
    temperatureC: null,
    condition: "clear",
    conditionLabel: solarPhase === "night" ? "晴夜" : solarPhase === "sunset" ? "日落" : "晴空",
    rainIntensity: 0,
    cloudCover: 18,
    solarPhase,
    isDay,
    fetchedAt: Date.now(),
  };
}

export async function getLocalWeather(input?: {
  city?: string;
  forceRefresh?: boolean;
}): Promise<LocalWeatherSnapshot> {
  const requestedCity = input?.city?.trim() || "";
  const cacheKey = requestedCity ? requestedCity.toLowerCase() : "__auto__";
  const now = Date.now();

  if (!input?.forceRefresh) {
    const cached = weatherCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      return cached.data;
    }
  }

  let location: ResolvedLocation | null = null;
  if (requestedCity) {
    location = await resolveCityCoordinates(requestedCity);
    if (!location) {
      return buildFallbackSnapshot(requestedCity);
    }
  } else {
    location = await detectAutoLocation();
  }

  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${location.latitude.toFixed(4)}&longitude=${location.longitude.toFixed(4)}` +
    "&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,is_day,wind_speed_10m,cloud_cover" +
    "&daily=sunrise,sunset&timezone=auto&forecast_days=1";

  const payload = await fetchJsonWithTimeout<{
    current?: {
      time?: string;
      temperature_2m?: number;
      apparent_temperature?: number;
      relative_humidity_2m?: number;
      weather_code?: number;
      is_day?: number;
      wind_speed_10m?: number;
      cloud_cover?: number;
    };
    daily?: {
      sunrise?: string[];
      sunset?: string[];
    };
  }>(url, 5000);

  if (!payload?.current) {
    const fallback = buildFallbackSnapshot(location.city);
    weatherCache.set(cacheKey, { expiresAt: now + 2 * 60 * 1000, data: fallback });
    return fallback;
  }

  const current = payload.current;
  const wmo = mapWmoWeather(typeof current.weather_code === "number" ? current.weather_code : 0);
  const isDay = current.is_day !== 0;
  const sunrise = payload.daily?.sunrise?.[0];
  const sunset = payload.daily?.sunset?.[0];
  const localMins =
    parseMinutesOfDay(current.time) ?? new Date().getHours() * 60 + new Date().getMinutes();
  const solarPhase = computeSolarPhase(localMins, isDay, sunrise, sunset);

  const label =
    wmo.condition === "clear" && solarPhase === "night"
      ? "晴夜"
      : wmo.condition === "clear" && solarPhase === "sunset"
        ? "晚霞"
        : wmo.label;

  const snapshot: LocalWeatherSnapshot = {
    ok: true,
    source: "live",
    city: location.city,
    region: location.region,
    temperatureC: typeof current.temperature_2m === "number" ? Math.round(current.temperature_2m) : null,
    apparentC: typeof current.apparent_temperature === "number" ? Math.round(current.apparent_temperature) : undefined,
    humidity: typeof current.relative_humidity_2m === "number" ? Math.round(current.relative_humidity_2m) : undefined,
    windKmh: typeof current.wind_speed_10m === "number" ? Math.round(current.wind_speed_10m) : undefined,
    condition: wmo.condition,
    conditionLabel: label,
    rainIntensity: wmo.rainIntensity,
    cloudCover: typeof current.cloud_cover === "number" ? Math.round(current.cloud_cover) : undefined,
    solarPhase,
    isDay,
    sunrise,
    sunset,
    fetchedAt: now,
  };

  weatherCache.set(cacheKey, { expiresAt: now + CACHE_TTL_MS, data: snapshot });
  return snapshot;
}
