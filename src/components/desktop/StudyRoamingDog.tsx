import React, { useCallback, useEffect, useRef, useState } from "react";
import { GoldenPet, type GoldenPetState } from "../GoldenPet";
import {
  clampToThemeWalkableFloor,
  type StudyRoomThemeConfig,
} from "./studyThemes";
import {
  type DogSummonTarget,
  type ResolvedStudyWeather,
  type RoomLightingState,
} from "./studyWeather";

interface StudyRoamingDogProps {
  roomTheme: StudyRoomThemeConfig;
  weather: ResolvedStudyWeather;
  lightingState: RoomLightingState;
  bookTitles: string[];
  summonTarget: DogSummonTarget | null;
  onOpenAi(): void;
}

interface Waypoint {
  nx: number;
  ny: number;
  kind: "window" | "bookshelf" | "rug" | "desk";
}

interface FloatingHeart {
  id: number;
  dx: number;
  delay: number;
}

function buildWeatherQuip(weather: ResolvedStudyWeather): string {
  if (weather.condition === "storm") return `${weather.city}雷阵雨啦，窝在书房最安心`;
  if (weather.condition === "rain") return `${weather.city}在下雨，听着雨声看书真舒服`;
  if (weather.condition === "snow") return `${weather.city}飘雪啦，要不要泡杯热茶翻两页？`;
  if (weather.condition === "fog") return `窗外起雾了，书房里暖烘烘的`;
  if (weather.solarPhase === "sunset") return `窗外晚霞洒在地毯上啦，歇一会儿吧`;
  if (weather.solarPhase === "dawn") return `早安！新的一天从翻开一页好书开始`;
  if (weather.solarPhase === "night") return `夜深啦，点点陪你安静再看会儿书`;
  return `${weather.city}今天${weather.label}${weather.temperatureC !== null ? ` ${weather.temperatureC}°` : ""}，地毯晒得好暖和`;
}

function pickNextWaypoint(
  roomTheme: StudyRoomThemeConfig,
  current: { nx: number; ny: number },
): Waypoint {
  const { minX, maxX, minY, maxY, deskVisitSpot } = roomTheme.walkableFloor;
  const spanX = maxX - minX;
  const spanY = maxY - minY;
  const candidates: Waypoint[] = [
    { nx: minX + spanX * (0.04 + Math.random() * 0.14), ny: minY + spanY * (0.08 + Math.random() * 0.24), kind: "window" },
    { nx: minX + spanX * (0.48 + Math.random() * 0.42), ny: minY + spanY * (0.04 + Math.random() * 0.18), kind: "bookshelf" },
    { nx: minX + spanX * (0.28 + Math.random() * 0.5), ny: minY + spanY * (0.44 + Math.random() * 0.42), kind: "rug" },
    { nx: deskVisitSpot.nx + Math.random() * 0.04, ny: deskVisitSpot.ny + (Math.random() - 0.5) * 0.05, kind: "desk" },
  ];
  const far = candidates.filter((c) => Math.hypot(c.nx - current.nx, c.ny - current.ny) > 0.1);
  const pool = far.length > 0 ? far : candidates;
  const chosen = pool[Math.floor(Math.random() * pool.length)] ?? candidates[2]!;
  const clamped = clampToThemeWalkableFloor(roomTheme, chosen.nx, chosen.ny);
  return { ...chosen, ...clamped };
}

/**
 * Autonomous roaming Golden Retriever ("小金毛可乐") living directly on the painted
 * oak plank floor & fringed woven wool rug inside the coordinate-locked 16:9 study stage:
 * - Zero React re-render 60fps rAF locomotion with 2.5D depth scaling & realistic room lighting tint
 * - Autonomously strolls between desk-side, sunlit rug, window gaze spot, and oak bookcase
 * - Trots directly to any clicked point on the floor/rug; clicking pets it with hearts & chat link
 */
export const StudyRoamingDog: React.FC<StudyRoamingDogProps> = ({
  roomTheme,
  weather,
  lightingState,
  bookTitles,
  summonTarget,
  onOpenAi,
}) => {
  const actorRef = useRef<HTMLDivElement | null>(null);
  const [petState, setPetState] = useState<GoldenPetState>("idle");
  const [bubble, setBubble] = useState<{ text: string; showAiAction?: boolean } | null>(null);
  const [hearts, setHearts] = useState<FloatingHeart[]>([]);

  const roomThemeRef = useRef(roomTheme);
  const weatherRef = useRef(weather);
  const booksRef = useRef(bookTitles);
  roomThemeRef.current = roomTheme;
  weatherRef.current = weather;
  booksRef.current = bookTitles;

  const bubbleTimerRef = useRef<number | null>(null);
  const petAnimTimerRef = useRef<number | null>(null);
  const heartSeqRef = useRef(1);

  const simRef = useRef({
    nx: roomTheme.walkableFloor.initialSpot.nx,
    ny: roomTheme.walkableFloor.initialSpot.ny,
    tx: roomTheme.walkableFloor.initialSpot.nx,
    ty: roomTheme.walkableFloor.initialSpot.ny,
    mode: "pause" as "walk" | "pause" | "petted",
    pendingKind: "rug" as Waypoint["kind"],
    pendingNote: "" as string,
    pauseUntil: performance.now() + 2400,
    lastTs: 0,
    currentPetState: "idle" as GoldenPetState,
  });

  const showBubble = useCallback((text: string, durationMs = 4800, showAiAction = false) => {
    setBubble({ text, showAiAction });
    if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
    bubbleTimerRef.current = window.setTimeout(() => {
      setBubble(null);
    }, durationMs);
  }, []);

  const setDogAnim = useCallback((next: GoldenPetState) => {
    if (simRef.current.currentPetState === next) return;
    simRef.current.currentPetState = next;
    setPetState(next);
  }, []);

  useEffect(() => {
    if (!summonTarget) return;
    const clamped = clampToThemeWalkableFloor(roomThemeRef.current, summonTarget.nx, summonTarget.ny);
    const s = simRef.current;
    s.tx = clamped.nx;
    s.ty = clamped.ny;
    s.mode = "walk";
    s.pendingKind = "desk";
    s.pendingNote = summonTarget.note || "";
    const dx = clamped.nx - s.nx;
    setDogAnim(dx < -0.004 ? "run-left" : "run-right");
  }, [summonTarget, setDogAnim]);

  useEffect(() => {
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let rafId = 0;

    const applyTransform = (nx: number, ny: number) => {
      const node = actorRef.current;
      if (!node) return;
      const { minY, maxY } = roomThemeRef.current.walkableFloor;
      const depthT = (ny - minY) / Math.max(0.01, maxY - minY);
      const depthScale = 0.86 + depthT * 0.24;
      node.style.left = `${(nx * 100).toFixed(2)}%`;
      node.style.top = `${(ny * 100).toFixed(2)}%`;
      node.style.transform = `translate(-50%, -90%) scale(${depthScale.toFixed(3)})`;
      node.style.zIndex = String(Math.round(24 + depthT * 12));
    };

    applyTransform(simRef.current.nx, simRef.current.ny);

    const tick = (now: number) => {
      const s = simRef.current;
      const dt = s.lastTs ? Math.min(0.05, (now - s.lastTs) / 1000) : 1 / 60;
      s.lastTs = now;

      if (s.mode === "walk") {
        const dx = s.tx - s.nx;
        const dy = s.ty - s.ny;
        const dist = Math.hypot(dx, dy);
        if (dist < 0.005 || reducedMotion) {
          s.nx = s.tx;
          s.ny = s.ty;
          s.mode = "pause";
          s.pauseUntil = now + 5400 + Math.random() * 4400;

          if (s.pendingNote) {
            setDogAnim("waving");
            showBubble(s.pendingNote, 4800, true);
            s.pendingNote = "";
          } else if (s.pendingKind === "window") {
            setDogAnim("waiting");
            if (Math.random() < 0.76) {
              showBubble(buildWeatherQuip(weatherRef.current), 4800, false);
            }
          } else if (s.pendingKind === "bookshelf") {
            setDogAnim("idle");
            const titles = booksRef.current;
            if (titles.length > 0 && Math.random() < 0.7) {
              const title = titles[Math.floor(Math.random() * titles.length)]!;
              const shortTitle = title.length > 12 ? `${title.slice(0, 12)}…` : title;
              showBubble(`好久没翻《${shortTitle}》啦`, 4400, false);
            }
          } else if (s.pendingKind === "desk") {
            setDogAnim("waving");
            if (Math.random() < 0.68) {
              showBubble("汪！随时叫我一起看书～", 4200, true);
            }
          } else {
            setDogAnim("idle");
          }
        } else {
          // Natural trotting velocity along 16:9 stage coordinates
          const speed = 0.068;
          const step = Math.min(dist, speed * dt);
          const clamped = clampToThemeWalkableFloor(
            roomThemeRef.current,
            s.nx + (dx / dist) * step,
            s.ny + (dy / dist) * step,
          );
          s.nx = clamped.nx;
          s.ny = clamped.ny;
          if (Math.abs(dx) > 0.003) {
            setDogAnim(dx < 0 ? "run-left" : "run-right");
          }
        }
        applyTransform(s.nx, s.ny);
      } else if (s.mode === "pause" && !reducedMotion) {
        if (now >= s.pauseUntil) {
          const next = pickNextWaypoint(roomThemeRef.current, { nx: s.nx, ny: s.ny });
          s.tx = next.nx;
          s.ty = next.ny;
          s.pendingKind = next.kind;
          s.pendingNote = "";
          s.mode = "walk";
          setDogAnim(next.nx < s.nx ? "run-left" : "run-right");
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
      if (petAnimTimerRef.current) window.clearTimeout(petAnimTimerRef.current);
    };
  }, [setDogAnim, showBubble]);

  const handlePetDog = (e: React.MouseEvent) => {
    e.stopPropagation();
    const s = simRef.current;
    s.mode = "petted";
    setDogAnim("jumping");

    const baseId = heartSeqRef.current++;
    setHearts([
      { id: baseId * 10 + 1, dx: -16, delay: 0 },
      { id: baseId * 10 + 2, dx: 4, delay: 110 },
      { id: baseId * 10 + 3, dx: 18, delay: 220 },
    ]);

    const titles = booksRef.current;
    const greetings = [
      buildWeatherQuip(weatherRef.current),
      "摸摸头好开心！今天想读点什么？",
      ...(titles.length > 0
        ? [`要不要一起聊聊《${titles[Math.floor(Math.random() * titles.length)]!.slice(0, 12)}》？`]
        : []),
    ];
    const line = greetings[Math.floor(Math.random() * greetings.length)]!;
    showBubble(line, 6200, true);

    if (petAnimTimerRef.current) window.clearTimeout(petAnimTimerRef.current);
    petAnimTimerRef.current = window.setTimeout(() => {
      setDogAnim("waving");
      petAnimTimerRef.current = window.setTimeout(() => {
        s.mode = "pause";
        s.pauseUntil = performance.now() + 3600;
        setDogAnim("idle");
        setHearts([]);
      }, 2200);
    }, 1100);
  };

  return (
    <div ref={actorRef} className={`study-roaming-dog is-lit-${lightingState}`}>
      {bubble && (
        <div className="study-dog-bubble" role="status" onClick={(e) => e.stopPropagation()}>
          <span className="study-dog-bubble-text">{bubble.text}</span>
          {bubble.showAiAction && (
            <button
              type="button"
              className="study-dog-chat-btn"
              onClick={(e) => {
                e.stopPropagation();
                onOpenAi();
              }}
            >
              找点点聊聊
            </button>
          )}
        </div>
      )}

      {hearts.length > 0 && (
        <div className="study-dog-hearts" aria-hidden="true">
          {hearts.map((h) => (
            <span
              key={h.id}
              className="study-dog-heart"
              style={{
                left: `calc(50% + ${h.dx}px)`,
                animationDelay: `${h.delay}ms`,
              }}
            >
              ♥
            </span>
          ))}
        </div>
      )}

      <button
        type="button"
        className={`study-dog-hit ${petState === "jumping" ? "is-jumping" : ""}`}
        onClick={handlePetDog}
        aria-label="摸摸伴读小金毛"
        title="摸摸小金毛 · 点击木地板或地毯可招呼它跑过来"
      >
        <span className="study-dog-shadow" aria-hidden="true" />
        <GoldenPet state={petState} height={100} className="study-dog-sprite" />
      </button>
    </div>
  );
};
