import { useEffect, useRef } from "react";
import { mapShotToSector } from "../../shared/cricket.ts";
import type { BallEvent } from "../../shared/types.ts";

interface SpidercamCanvasProps {
  latestBall: BallEvent | null;
  colorA: string;
  colorB: string;
  nightRed?: boolean;
}

const FIELDER_ANGLES = [0, 34, 72, 118, 152, 198, 232, 268, 304, 336, 180];

/**
 * Full-viewport 60fps overhead floodlit stadium canvas with 11 moving fielders,
 * team-jersey corner floodlights, and live ball trajectory vectors (Theme 25).
 */
export function SpidercamBackgroundCanvas({
  latestBall,
  colorA,
  colorB,
  nightRed = false,
}: SpidercamCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef({
    latestBall,
    colorA,
    colorB,
    nightRed,
    anim: 1,
    lastSeq: latestBall?.seq ?? 0,
  });

  useEffect(() => {
    const seq = latestBall?.seq ?? 0;
    const isNew = seq !== stateRef.current.lastSeq && seq > 0;
    stateRef.current = {
      latestBall,
      colorA,
      colorB,
      nightRed,
      anim: isNew ? 0 : stateRef.current.anim,
      lastSeq: seq,
    };
  }, [latestBall, colorA, colorB, nightRed]);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let t = 0;
    let W = 0;
    let H = 0;

    const resize = () => {
      W = cv.width = window.innerWidth;
      H = cv.height = window.innerHeight;
    };
    resize();
    window.addEventListener("resize", resize);

    const frame = () => {
      t += 0.0045;
      const cur = stateRef.current;
      if (cur.anim < 1) cur.anim = Math.min(1, cur.anim + 0.036);

      ctx.clearRect(0, 0, W, H);
      const cx = W / 2;
      const cy = H / 2;
      const R = Math.min(W, H) * 0.43;

      const turf = ctx.createRadialGradient(cx, cy, R * 0.08, cx, cy, R * 1.4);
      if (cur.nightRed) {
        turf.addColorStop(0, "#240709");
        turf.addColorStop(0.68, "#120305");
        turf.addColorStop(1, "#040102");
      } else {
        turf.addColorStop(0, "#0b3622");
        turf.addColorStop(0.68, "#051911");
        turf.addColorStop(1, "#02060a");
      }
      ctx.fillStyle = turf;
      ctx.fillRect(0, 0, W, H);

      const corners: Array<[number, number, string]> = [
        [0, 0, cur.colorA],
        [W, 0, cur.colorB],
        [0, H, cur.colorA],
        [W, H, cur.colorB],
      ];
      corners.forEach(([fx, fy, col]) => {
        const g = ctx.createRadialGradient(fx, fy, 10, cx, cy, R * 1.25);
        g.addColorStop(0, cur.nightRed ? "rgba(255,69,58,0.16)" : `${col}33`);
        g.addColorStop(1, "transparent");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
      });

      ctx.strokeStyle = cur.nightRed ? "rgba(255,69,58,0.45)" : "rgba(255,184,0,0.45)";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = "rgba(255,255,255,0.2)";
      ctx.setLineDash([7, 5]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 0.54, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = "rgba(217,155,67,0.34)";
      ctx.fillRect(cx - 10, cy - 38, 20, 76);

      FIELDER_ANGLES.forEach((deg, idx) => {
        const a = ((deg + Math.sin(t + idx) * 4.5) * Math.PI) / 180;
        const dist = idx < 4 ? R * 0.44 : R * 0.85;
        ctx.fillStyle = idx === 10 ? "#60a5fa" : "#f8fafc";
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * dist, cy + Math.sin(a) * dist, 4.5, 0, Math.PI * 2);
        ctx.fill();
      });

      const ball = cur.latestBall;
      const sector = ball ? mapShotToSector(ball.shotType, ball.seq) : { angleDeg: 158 };
      const power = ball?.runsOffBat === 6 ? 1.04 : ball?.runsOffBat === 4 ? 0.96 : 0.48;
      const shotColor = ball?.isWicket
        ? "#f43f5e"
        : (ball?.runsOffBat ?? 0) >= 4
          ? "#ffb800"
          : "#34d399";
      const rad = ((sector.angleDeg - 90) * Math.PI) / 180;
      const tx = cx + Math.cos(rad) * (R * power * cur.anim);
      const ty = cy + 28 + Math.sin(rad) * (R * power * cur.anim);
      ctx.strokeStyle = shotColor;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(cx, cy + 28);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.fillStyle = shotColor;
      ctx.beginPath();
      ctx.arc(tx, ty, 6.5, 0, Math.PI * 2);
      ctx.fill();

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 h-full w-full"
    />
  );
}

interface HawkEyePitchCanvasProps {
  latestBall: BallEvent | null;
}

/**
 * Interactive 60fps 3D perspective pitch, LED wicket stumps, and animated
 * bounce-to-stump trajectory renderer (Themes 26 & 29).
 */
export function HawkEyePitchCanvas({ latestBall }: HawkEyePitchCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animRef = useRef({ ball: latestBall, anim: 1, lastSeq: latestBall?.seq ?? 0 });

  useEffect(() => {
    const seq = latestBall?.seq ?? 0;
    const isNew = seq !== animRef.current.lastSeq && seq > 0;
    animRef.current = {
      ball: latestBall,
      anim: isNew ? 0 : animRef.current.anim,
      lastSeq: seq,
    };
  }, [latestBall]);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const c = cv.getContext("2d");
    if (!c) return;

    let rafId = 0;
    const drawHawkEye = () => {
      const state = animRef.current;
      if (state.anim < 1) state.anim = Math.min(1, state.anim + 0.032);
      const b = state.ball;
      const W = cv.width;
      const H = cv.height;
      c.clearRect(0, 0, W, H);

      const grd = c.createLinearGradient(0, 0, 0, H);
      grd.addColorStop(0, "#051a14");
      grd.addColorStop(1, "#04080f");
      c.fillStyle = grd;
      c.fillRect(0, 0, W, H);

      c.fillStyle = "rgba(217,155,67,0.24)";
      c.strokeStyle = "rgba(251,191,36,0.5)";
      c.lineWidth = 1.5;
      c.beginPath();
      c.moveTo(W * 0.41, 44);
      c.lineTo(W * 0.59, 44);
      c.lineTo(W * 0.74, H - 22);
      c.lineTo(W * 0.26, H - 22);
      c.closePath();
      c.fill();
      c.stroke();

      c.strokeStyle = "rgba(255,255,255,0.6)";
      c.beginPath();
      c.moveTo(W * 0.22, H - 54);
      c.lineTo(W * 0.78, H - 54);
      c.stroke();

      const drawStumps = (cx: number, by: number, h: number, gap: number, lit: boolean) => {
        c.strokeStyle = lit ? "#ff2e63" : "#e2e8f0";
        c.lineWidth = 3;
        for (let i = -1; i <= 1; i++) {
          c.beginPath();
          c.moveTo(cx + i * gap, by);
          c.lineTo(cx + i * gap, by - h);
          c.stroke();
        }
        c.fillStyle = lit ? "#ff2e63" : "#fbbf24";
        c.fillRect(cx - gap - 2, by - h - 2, gap * 2 + 4, 3);
      };
      drawStumps(W * 0.5, 44, 22, 5, false);
      drawStumps(W * 0.5, H - 44, 74, 18, Boolean(b?.isWicket));

      const seq = b?.seq || 1;
      const pitchX = W * (0.43 + (seq % 5) * 0.035);
      const isShort = /pull|hook|short|cut/i.test(b?.shotType ?? "");
      const isFull = /drive|loft|yorker/i.test(b?.shotType ?? "") || b?.isWicket;
      const pitchY = b?.isWicket ? H - 72 : isFull ? H - 110 : isShort ? H - 178 : H - 142;
      const endX = b?.isWicket ? W * 0.5 : W * (0.39 + (seq % 4) * 0.075);
      const endY = b?.isWicket ? H - 82 : H - 98;
      const col = b?.isWicket ? "#f43f5e" : b?.runsOffBat === 6 ? "#fbbf24" : "#22d3ee";

      c.strokeStyle = col;
      c.lineWidth = 4;
      c.beginPath();
      c.moveTo(W * 0.52, 32);
      if (state.anim < 0.55) {
        const p = state.anim / 0.55;
        c.quadraticCurveTo(
          W * 0.5,
          pitchY * 0.5,
          W * 0.52 + (pitchX - W * 0.52) * p,
          32 + (pitchY - 32) * p
        );
      } else {
        c.quadraticCurveTo(W * 0.5, pitchY * 0.5, pitchX, pitchY);
        const p = (state.anim - 0.55) / 0.45;
        c.lineTo(pitchX + (endX - pitchX) * p, pitchY + (endY - pitchY) * p);
      }
      c.stroke();

      if (state.anim >= 0.55) {
        c.strokeStyle = col;
        c.lineWidth = 2;
        c.beginPath();
        c.ellipse(pitchX, pitchY, 14, 6, 0, 0, Math.PI * 2);
        c.stroke();
      }

      rafId = requestAnimationFrame(drawHawkEye);
    };

    rafId = requestAnimationFrame(drawHawkEye);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return (
    <canvas
      ref={canvasRef}
      width={760}
      height={295}
      className="block h-auto w-full rounded-xl border border-white/10 bg-[#04080f]"
    />
  );
}
