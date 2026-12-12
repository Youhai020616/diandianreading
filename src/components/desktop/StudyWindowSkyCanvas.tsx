import React, { useEffect, useRef } from "react";
import type { ResolvedStudyWeather } from "./studyWeather";

interface StudyWindowSkyCanvasProps {
  weather: ResolvedStudyWeather;
  windowOpen?: boolean;
  pixelated?: boolean;
}

interface CloudSpec {
  x: number;
  y: number;
  scale: number;
  speed: number;
  seed: number;
  alpha: number;
}

/**
 * Painterly Studio Ghibli / Makoto Shinkai 60fps weather canvas rendered directly BEHIND
 * the alpha-punched wooden windowpanes of the study room:
 * - Soft volumetric multi-puff cumulus clouds with lit top rims & shaded bases (zero flat ovals)
 * - Atmospheric distant hills with gentle haze gradient
 * - Delicate organic exterior foliage swaying with real windKmh
 * - Falling rain + sliding glass droplets, storm lightning, fluttering snow, mist, or starry night
 */
export const StudyWindowSkyCanvas: React.FC<StudyWindowSkyCanvasProps> = ({
  weather,
  windowOpen = false,
  pixelated = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const { condition, solarPhase, windKmh, cloudCover, rainIntensity } = weather;
    const isNight = solarPhase === "night";
    const isSunset = solarPhase === "sunset" || solarPhase === "dawn";
    const isRain = condition === "rain" || condition === "storm";
    const isStorm = condition === "storm";
    const isSnow = condition === "snow";
    const isFog = condition === "fog";
    const isOvercast = condition === "overcast" || isRain || isStorm;
    const windScale = Math.max(0.45, Math.min(2.6, (windKmh / 12) * (windowOpen ? 1.45 : 1)));

    const cloudCount = Math.max(2, Math.min(5, Math.round((cloudCover / 100) * 4) + 1));
    const clouds: CloudSpec[] = Array.from({ length: cloudCount }, (_, idx) => ({
      x: ((idx * 0.34 + 0.12) % 1.28) - 0.14,
      y: 0.24 + (idx % 3) * 0.13,
      scale: 0.78 + (idx % 3) * 0.22,
      speed: (0.0018 + (idx % 3) * 0.001) * windScale,
      seed: idx * 2.1 + 0.7,
      alpha: isOvercast ? 0.52 + (idx % 2) * 0.14 : 0.68 + (idx % 2) * 0.16,
    }));

    const stars = Array.from({ length: 58 }, (_, idx) => ({
      x: ((idx * 73.13 + 11) % 100) / 100,
      y: ((idx * 41.77 + 5) % 66) / 100,
      r: 0.55 + ((idx * 17) % 10) * 0.13,
      phase: idx * 0.85,
    }));

    const rainCount = Math.round(46 + rainIntensity * 72);
    const raindrops = Array.from({ length: rainCount }, (_, idx) => ({
      x: ((idx * 29.3 + 7) % 100) / 100,
      y: ((idx * 53.7 + 13) % 100) / 100,
      len: 12 + (idx % 14) + rainIntensity * 8,
      speed: (0.62 + (idx % 7) * 0.1) * (0.85 + rainIntensity * 0.45),
    }));

    const glassBeads = Array.from({ length: Math.round(16 + rainIntensity * 18) }, (_, idx) => ({
      x: ((idx * 61.7 + 9) % 94 + 3) / 100,
      y: ((idx * 37.9 + 5) % 95) / 100,
      r: 1.4 + (idx % 3) * 0.85,
      speed: 0.014 + (idx % 5) * 0.009,
      wobble: idx * 1.3,
    }));

    const snowflakes = Array.from({ length: 68 }, (_, idx) => ({
      x: ((idx * 31.7 + 3) % 100) / 100,
      y: ((idx * 47.3 + 11) % 100) / 100,
      r: 1.15 + (idx % 4) * 0.68,
      speed: 0.065 + (idx % 5) * 0.022,
      sway: 0.018 + (idx % 3) * 0.01,
      phase: idx * 0.9,
    }));

    const motes = Array.from({ length: 14 }, (_, idx) => ({
      x: ((idx * 37.4 + 4) % 100) / 100,
      y: ((idx * 61.9 + 8) % 100) / 100,
      r: 0.85 + (idx % 4) * 0.38,
      phase: idx * 1.1,
    }));

    let rafId = 0;
    let width = 160;
    let height = 120;
    let targetW = 160;
    let targetH = 120;
    let targetDpr = Math.min(2, window.devicePixelRatio || 1);

    const measureCanvas = () => {
      const rect = canvas.getBoundingClientRect();
      targetDpr = pixelated ? 0.33 : Math.min(2, window.devicePixelRatio || 1);
      targetW = Math.max(160, Math.round(rect.width));
      targetH = Math.max(120, Math.round(rect.height));
    };

    const syncCanvasBackingSize = () => {
      const pixelW = Math.round(targetW * targetDpr);
      const pixelH = Math.round(targetH * targetDpr);
      width = targetW;
      height = targetH;
      if (canvas.width !== pixelW || canvas.height !== pixelH) {
        canvas.width = pixelW;
        canvas.height = pixelH;
      }
      ctx.setTransform(targetDpr, 0, 0, targetDpr, 0, 0);
    };

    measureCanvas();
    // Never mutate canvas.width inside ResizeObserver (doing so clears the canvas right before paint
    // and causes visible strobing); apply any size change inside renderFrame immediately before drawing.
    const ro = new ResizeObserver(() => {
      measureCanvas();
      if (reducedMotion) {
        window.cancelAnimationFrame(rafId);
        rafId = window.requestAnimationFrame(renderFrame);
      }
    });
    ro.observe(canvas);

    /**
     * Draw a soft painterly Ghibli cumulus cloud using overlapping radial-gradient puffs
     * (warm sunlit crown + soft cool underside, feathered edges — zero sharp oval pills).
     */
    const drawPainterlyCloud = (
      cx: number,
      cy: number,
      unit: number,
      topRgb: string,
      baseRgb: string,
      alpha: number,
      seed: number,
    ) => {
      const puffs = [
        { dx: -1.35, dy: 0.28, r: 0.72 },
        { dx: -0.68, dy: -0.08, r: 0.98 },
        { dx: 0.08, dy: -0.26, r: 1.12 },
        { dx: 0.82, dy: -0.02, r: 0.9 },
        { dx: 1.45, dy: 0.3, r: 0.68 },
        { dx: -0.15, dy: 0.32, r: 0.88 },
        { dx: 0.55, dy: 0.34, r: 0.78 },
      ];

      ctx.save();
      // Pass 1: Soft shaded cloud belly
      for (let i = 0; i < puffs.length; i++) {
        const p = puffs[i]!;
        const jitter = Math.sin(seed + i * 1.7) * 0.08;
        const px = cx + (p.dx + jitter) * unit;
        const py = cy + (p.dy + 0.14) * unit;
        const pr = p.r * unit * 1.08;
        const grad = ctx.createRadialGradient(px, py - pr * 0.18, pr * 0.1, px, py, pr);
        grad.addColorStop(0, `rgba(${baseRgb}, ${(alpha * 0.68).toFixed(3)})`);
        grad.addColorStop(0.55, `rgba(${baseRgb}, ${(alpha * 0.34).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${baseRgb}, 0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(px, py, pr, 0, Math.PI * 2);
        ctx.fill();
      }

      // Pass 2: Warm sunlit upper billow highlights
      for (let i = 0; i < 5; i++) {
        const p = puffs[i]!;
        const jitter = Math.sin(seed + i * 1.7) * 0.08;
        const px = cx + (p.dx + jitter) * unit;
        const py = cy + (p.dy - 0.1) * unit;
        const pr = p.r * unit * 0.94;
        const grad = ctx.createRadialGradient(px - pr * 0.12, py - pr * 0.25, pr * 0.06, px, py, pr);
        grad.addColorStop(0, `rgba(${topRgb}, ${(alpha * 0.76).toFixed(3)})`);
        grad.addColorStop(0.52, `rgba(${topRgb}, ${(alpha * 0.32).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${topRgb}, 0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(px, py, pr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };

    const drawSoftFoliageSilhouette = (t: number) => {
      const sway = Math.sin(t * (0.75 * windScale)) * (2.6 + windScale * 1.8);
      const rgb = isNight
        ? "14, 28, 48"
        : isSunset
          ? "138, 102, 98"
          : isOvercast
            ? "92, 116, 122"
            : "88, 134, 100";

      ctx.save();
      // Soft feathered distant canopy cluster peeking gently from the upper-right exterior corner
      const clusters = [
        { x: width * 0.97 + sway * 0.4, y: height * 0.06, r: width * 0.09 },
        { x: width * 0.9 + sway * 0.7, y: height * 0.13, r: width * 0.068 },
        { x: width * 0.96 + sway * 0.5, y: height * 0.2, r: width * 0.064 },
        { x: width * 0.85 + sway * 0.9, y: height * 0.17, r: width * 0.044 },
      ];
      for (const c of clusters) {
        const g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, c.r);
        g.addColorStop(0, `rgba(${rgb}, ${isNight ? 0.42 : 0.32})`);
        g.addColorStop(0.55, `rgba(${rgb}, ${isNight ? 0.18 : 0.12})`);
        g.addColorStop(1, `rgba(${rgb}, 0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };

    const renderFrame = (timeMs: number) => {
      syncCanvasBackingSize();
      const t = reducedMotion ? 0 : timeMs / 1000;

      // 1. Painterly Ghibli sky gradient
      const sky = ctx.createLinearGradient(0, 0, 0, height);
      if (isNight) {
        if (isStorm) {
          sky.addColorStop(0, "#080d18");
          sky.addColorStop(0.58, "#141f35");
          sky.addColorStop(1, "#22324c");
        } else if (isRain || isSnow) {
          sky.addColorStop(0, "#0d172b");
          sky.addColorStop(0.56, "#1b2d4c");
          sky.addColorStop(1, "#2c4568");
        } else {
          sky.addColorStop(0, "#0b1630");
          sky.addColorStop(0.54, "#172d54");
          sky.addColorStop(1, "#294673");
        }
      } else if (isStorm) {
        sky.addColorStop(0, "#4c5d72");
        sky.addColorStop(0.54, "#72859c");
        sky.addColorStop(1, "#a4b3c3");
      } else if (isRain) {
        sky.addColorStop(0, "#7f9bb8");
        sky.addColorStop(0.56, "#b1c5d8");
        sky.addColorStop(1, "#e2ebf3");
      } else if (isSnow) {
        sky.addColorStop(0, "#94afc9");
        sky.addColorStop(0.55, "#ccdeee");
        sky.addColorStop(1, "#f4f9fe");
      } else if (isFog) {
        sky.addColorStop(0, "#becdd9");
        sky.addColorStop(0.55, "#dde5ec");
        sky.addColorStop(1, "#f3f6f8");
      } else if (isSunset) {
        sky.addColorStop(0, solarPhase === "dawn" ? "#779cd4" : "#677fb8");
        sky.addColorStop(0.38, isOvercast ? "#c39da8" : "#d89aa2");
        sky.addColorStop(0.72, isOvercast ? "#e9ba9e" : "#f7be90");
        sky.addColorStop(1, "#ffefd4");
      } else if (condition === "overcast") {
        sky.addColorStop(0, "#a6bcd0");
        sky.addColorStop(0.56, "#d2dde8");
        sky.addColorStop(1, "#eef3f8");
      } else {
        sky.addColorStop(0, "#75b5f2");
        sky.addColorStop(0.48, "#b7dfff");
        sky.addColorStop(1, "#f4faff");
      }
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, width, height);

      // Occasional distant storm lightning flash
      if (isStorm && !reducedMotion) {
        const cycle = t % 7.2;
        if (cycle > 6.82 && cycle < 6.96) {
          const flash = Math.sin(((cycle - 6.82) / 0.14) * Math.PI) * 0.34;
          ctx.fillStyle = `rgba(235, 245, 255, ${flash.toFixed(3)})`;
          ctx.fillRect(0, 0, width, height);
        }
      }

      // 2. Celestial body + painterly clouds
      const cloudUnit = Math.min(width, height) * 0.14;
      if (isNight) {
        if (!isOvercast) {
          for (const st of stars) {
            const twinkle = 0.32 + 0.68 * (0.5 + 0.5 * Math.sin(t * 1.4 + st.phase));
            ctx.fillStyle = `rgba(240, 247, 255, ${(twinkle * 0.88).toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(st.x * width, st.y * height, st.r, 0, Math.PI * 2);
            ctx.fill();
          }
          const mx = width * 0.25;
          const my = height * 0.24;
          const moonGlow = ctx.createRadialGradient(mx, my, 4, mx, my, 76);
          moonGlow.addColorStop(0, "rgba(255, 244, 214, 0.4)");
          moonGlow.addColorStop(1, "rgba(255, 244, 214, 0)");
          ctx.fillStyle = moonGlow;
          ctx.beginPath();
          ctx.arc(mx, my, 76, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = "#fff6de";
          ctx.beginPath();
          ctx.arc(mx, my, 12.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#112242";
          ctx.beginPath();
          ctx.arc(mx + 5.2, my - 2, 11, 0, Math.PI * 2);
          ctx.fill();
        }
        for (const c of clouds) {
          const cx = (((c.x + t * c.speed) % 1.44) - 0.22) * width;
          drawPainterlyCloud(
            cx,
            c.y * height,
            cloudUnit * c.scale,
            "168, 192, 226",
            "64, 86, 124",
            c.alpha * (isOvercast ? 0.44 : 0.22),
            c.seed,
          );
        }
      } else {
        const sx = isSunset ? width * 0.24 : width * 0.2;
        const sy = isSunset ? height * 0.66 : height * 0.22;
        const sunGlow = ctx.createRadialGradient(sx, sy, 6, sx, sy, width * 0.56);
        if (isSunset && !isOvercast) {
          sunGlow.addColorStop(0, "rgba(255, 246, 218, 0.92)");
          sunGlow.addColorStop(0.34, "rgba(255, 200, 148, 0.46)");
          sunGlow.addColorStop(1, "rgba(255, 200, 148, 0)");
        } else if (isOvercast || isSnow || isFog) {
          sunGlow.addColorStop(0, "rgba(255, 255, 255, 0.22)");
          sunGlow.addColorStop(1, "rgba(255, 255, 255, 0)");
        } else {
          sunGlow.addColorStop(0, "rgba(255, 253, 240, 0.88)");
          sunGlow.addColorStop(0.32, "rgba(255, 248, 224, 0.3)");
          sunGlow.addColorStop(1, "rgba(255, 248, 224, 0)");
        }
        ctx.fillStyle = sunGlow;
        ctx.fillRect(0, 0, width, height);

        const [topRgb, baseRgb] = isStorm
          ? ["168, 182, 198", "96, 112, 132"]
          : isRain || condition === "overcast"
            ? isSunset
              ? ["255, 224, 204", "178, 152, 166"]
              : ["244, 248, 252", "172, 188, 206"]
            : isSunset
              ? ["255, 236, 214", "218, 164, 168"]
              : ["255, 255, 255", "204, 224, 245"];

        for (const c of clouds) {
          const cx = (((c.x + t * c.speed) % 1.44) - 0.22) * width;
          drawPainterlyCloud(cx, c.y * height, cloudUnit * c.scale, topRgb, baseRgb, c.alpha, c.seed);
        }
      }

      // 3. Soft atmospheric haze + storybook rolling hills
      const hillGrad1 = ctx.createLinearGradient(0, height * 0.68, 0, height);
      if (isNight) {
        hillGrad1.addColorStop(0, "rgba(24, 42, 74, 0.82)");
        hillGrad1.addColorStop(1, "rgba(14, 26, 48, 0.96)");
      } else if (isSunset) {
        hillGrad1.addColorStop(0, "rgba(156, 126, 148, 0.56)");
        hillGrad1.addColorStop(1, "rgba(116, 94, 118, 0.72)");
      } else if (isOvercast || isSnow) {
        hillGrad1.addColorStop(0, "rgba(136, 158, 178, 0.52)");
        hillGrad1.addColorStop(1, "rgba(104, 126, 146, 0.66)");
      } else {
        hillGrad1.addColorStop(0, "rgba(138, 182, 216, 0.52)");
        hillGrad1.addColorStop(1, "rgba(108, 156, 186, 0.66)");
      }
      ctx.beginPath();
      ctx.moveTo(0, height);
      ctx.lineTo(0, height * 0.79);
      ctx.quadraticCurveTo(width * 0.28, height * 0.69, width * 0.56, height * 0.77);
      ctx.quadraticCurveTo(width * 0.82, height * 0.84, width, height * 0.74);
      ctx.lineTo(width, height);
      ctx.closePath();
      ctx.fillStyle = hillGrad1;
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(0, height);
      ctx.lineTo(0, height * 0.88);
      ctx.quadraticCurveTo(width * 0.28, height * 0.82, width * 0.54, height * 0.88);
      ctx.quadraticCurveTo(width * 0.8, height * 0.93, width, height * 0.85);
      ctx.lineTo(width, height);
      ctx.closePath();
      ctx.fillStyle = isNight
        ? "rgba(11, 21, 40, 0.96)"
        : isSunset
          ? "rgba(108, 86, 108, 0.66)"
          : isSnow
            ? "rgba(132, 156, 178, 0.62)"
            : isOvercast
              ? "rgba(92, 114, 134, 0.58)"
              : "rgba(96, 144, 168, 0.56)";
      ctx.fill();

      if (isNight) {
        for (let i = 0; i < 12; i++) {
          const lx = ((i * 29 + 11) % 86 + 6) * 0.01 * width;
          const ly = height * (0.89 + (i % 3) * 0.025);
          const pulse = 0.55 + 0.45 * Math.sin(t * 0.8 + i * 1.9);
          ctx.fillStyle = `rgba(255, 222, 160, ${(0.34 + pulse * 0.4).toFixed(2)})`;
          ctx.fillRect(lx, ly, 2.2, 2.8);
        }
      }

      // 4. Soft swaying exterior foliage cluster
      drawSoftFoliageSilhouette(t);

      // 5. Weather particles
      if (isRain) {
        ctx.strokeStyle = isNight ? "rgba(200, 226, 255, 0.38)" : "rgba(246, 251, 255, 0.54)";
        ctx.lineWidth = isStorm ? 1.25 : 1;
        ctx.beginPath();
        for (const d of raindrops) {
          const ry = ((d.y + t * d.speed) % 1.15) * height - 14;
          const rx = (((d.x - t * d.speed * (0.14 * windScale)) % 1) + 1) % 1 * width;
          ctx.moveTo(rx, ry);
          ctx.lineTo(rx - 3.2 * windScale, ry + d.len);
        }
        ctx.stroke();

        for (const b of glassBeads) {
          const by = ((b.y + t * b.speed) % 1.06) * height;
          const bx = b.x * width + Math.sin(t * 0.8 + b.wobble) * 1.6;
          ctx.fillStyle = isNight ? "rgba(214, 236, 255, 0.32)" : "rgba(255, 255, 255, 0.48)";
          ctx.beginPath();
          ctx.ellipse(bx, by, b.r * 0.85, b.r * 1.25, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (isSnow) {
        for (const f of snowflakes) {
          const fy = ((f.y + t * f.speed) % 1.08) * height;
          const fx =
            (((f.x + Math.sin(t * 0.9 + f.phase) * f.sway + t * 0.012 * windScale) % 1) + 1) % 1 *
            width;
          ctx.fillStyle = isNight ? "rgba(232, 244, 255, 0.78)" : "rgba(255, 255, 255, 0.9)";
          ctx.beginPath();
          ctx.arc(fx, fy, f.r, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (isFog) {
        for (let i = 0; i < 3; i++) {
          const fx = (((i * 0.35 + t * 0.008) % 1.4) - 0.2) * width;
          drawPainterlyCloud(fx, height * (0.62 + i * 0.1), cloudUnit * 1.6, "248, 251, 255", "226, 234, 242", 0.38, i);
        }
      } else if (!isNight && !isOvercast) {
        for (const m of motes) {
          const mx = (m.x + Math.sin(t * 0.35 + m.phase) * 0.024) * width;
          const my = (m.y + Math.cos(t * 0.28 + m.phase) * 0.028) * height;
          const op = 0.2 + 0.32 * (0.5 + 0.5 * Math.sin(t * 0.9 + m.phase));
          ctx.fillStyle = isSunset
            ? `rgba(255, 236, 202, ${op.toFixed(2)})`
            : `rgba(255, 255, 255, ${op.toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(mx, my, m.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    rafId = window.requestAnimationFrame(renderFrame);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [weather, windowOpen, pixelated]);

  return <canvas ref={canvasRef} className="study-sky-canvas" style={pixelated ? { imageRendering: "pixelated" } : undefined} aria-hidden="true" />;
};
