"use client";

import { useEffect, useRef } from "react";

export type AgentState = "idle" | "listening" | "thinking" | "speaking";

export const STATE_LABEL: Record<AgentState, string> = {
  idle: "EN ESPERA",
  listening: "ESCUCHANDO",
  thinking: "PROCESANDO",
  speaking: "RESPONDIENDO",
};

export const STATE_HINT: Record<AgentState, string> = {
  idle: "Tocá el micrófono y preguntale lo que quieras a tu negocio.",
  listening: "Te escucho. Hablá normal, sin apurarte.",
  thinking: "Buscando en transacciones, inventario y clientes…",
  speaking: "Podés interrumpirlo cuando quieras.",
};

const TARGET: Record<AgentState, number> = {
  idle: 0.22,
  listening: 0.72,
  thinking: 1,
  speaking: 0.85,
};

// Tres órbitas inclinadas, cada una con su electrón y su estela.
// Los radios están en "espacio de 96px" y se escalan por k.
const ORBITS = [
  { rx: 38, ry: 13, rot: 0, sp: 1, col: "255,176,32" },
  { rx: 38, ry: 13, rot: Math.PI / 3, sp: -1.3, col: "255,122,26" },
  { rx: 38, ry: 13, rot: -Math.PI / 3, sp: 1.7, col: "111,168,220" },
];

/**
 * Núcleo atómico del asistente, en canvas.
 *
 * `state` controla la energía: el suavizado exponencial hace que el
 * cambio entre estados sea continuo en vez de un salto.
 * `onVu` recibe la energía en cada frame para alimentar el vúmetro
 * sin montar un segundo bucle de animación.
 */
export default function Reactor({
  state,
  size = 96,
  className,
  onVu,
}: {
  state: AgentState;
  size?: number;
  className?: string;
  onVu?: (energy: number, t: number) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<AgentState>(state);
  const vuRef = useRef(onVu);

  stateRef.current = state;
  vuRef.current = onVu;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.scale(dpr, dpr);

    const k = size / 96;
    const C = size / 2;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let t = 0;
    let spin = 0;
    let energy = 0;
    let pulseT = 0;
    let tiltX = 0;
    let tiltY = 0;
    let pulses: { r: number; a: number }[] = [];
    let raf = 0;
    let last = performance.now();

    // El plano orbital se inclina hacia el puntero (parallax al 25%).
    const onMove = (e: PointerEvent) => {
      tiltX = Math.max(-1, Math.min(1, (e.clientX - innerWidth / 2) / (innerWidth / 2)));
      tiltY = Math.max(-1, Math.min(1, (e.clientY - innerHeight / 2) / (innerHeight / 2)));
    };
    if (!reduce) window.addEventListener("pointermove", onMove, { passive: true });

    function paint() {
      if (!ctx) return;
      const E = energy;
      const breathe = 1 + Math.sin(t * 2.1) * 0.035 * (1 - E * 0.5);

      ctx.clearRect(0, 0, size, size);
      ctx.save();
      ctx.translate(C, C);

      const glow = ctx.createRadialGradient(0, 0, 4 * k, 0, 0, 44 * k);
      glow.addColorStop(0, `rgba(255,176,32,${0.3 + E * 0.34})`);
      glow.addColorStop(0.55, `rgba(255,122,26,${0.13 + E * 0.2})`);
      glow.addColorStop(1, "rgba(255,61,31,0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, 44 * k, 0, Math.PI * 2);
      ctx.fill();

      // Pulsos concéntricos mientras escucha
      for (const p of pulses) {
        ctx.strokeStyle = `rgba(111,168,220,${p.a})`;
        ctx.lineWidth = 1.4 * k;
        ctx.beginPath();
        ctx.arc(0, 0, p.r * k, 0, Math.PI * 2);
        ctx.stroke();
      }

      ORBITS.forEach((o, i) => {
        const tilt = o.rot + tiltX * 0.22 + Math.sin(t * 0.4 + i) * 0.05;
        const ry = o.ry * (1 + tiltY * 0.3);
        ctx.save();
        ctx.rotate(tilt);
        ctx.strokeStyle = `rgba(${o.col},${0.2 + E * 0.42})`;
        ctx.lineWidth = 1 * k;
        ctx.beginPath();
        ctx.ellipse(0, 0, o.rx * k, Math.abs(ry) * k, 0, 0, Math.PI * 2);
        ctx.stroke();

        const a = spin * o.sp + i * 2.1;
        for (let j = 0; j < 7; j++) {
          const aa = a - j * 0.1 * (1 + E);
          ctx.fillStyle = `rgba(${o.col},${(1 - j / 7) * (0.55 + E * 0.45)})`;
          ctx.beginPath();
          ctx.arc(
            Math.cos(aa) * o.rx * k,
            Math.sin(aa) * ry * k,
            (2.6 - j * 0.3) * (1 + E * 0.3) * k,
            0,
            Math.PI * 2
          );
          ctx.fill();
        }
        ctx.restore();
      });

      const rCore = 13 * k * breathe * (1 + E * 0.16);
      const core = ctx.createRadialGradient(-3 * k, -4 * k, 1, 0, 0, rCore);
      core.addColorStop(0, "#FFF6E0");
      core.addColorStop(0.38, "#FFB020");
      core.addColorStop(0.72, "#FF7A1A");
      core.addColorStop(1, "#FF3D1F");
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(0, 0, rCore, 0, Math.PI * 2);
      ctx.fill();

      // Barrido láser vertical sobre el núcleo
      const sy = ((t * 38) % size) - C;
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, rCore + 2 * k, 0, Math.PI * 2);
      ctx.clip();
      const lg = ctx.createLinearGradient(0, sy - 7 * k, 0, sy + 7 * k);
      lg.addColorStop(0, "rgba(255,246,224,0)");
      lg.addColorStop(0.5, `rgba(255,246,224,${0.5 + E * 0.4})`);
      lg.addColorStop(1, "rgba(255,246,224,0)");
      ctx.fillStyle = lg;
      ctx.fillRect(-C, sy - 7 * k, size, 14 * k);
      ctx.restore();

      if (stateRef.current === "speaking") {
        for (let i = 0; i < 40; i++) {
          const a = (i / 40) * Math.PI * 2;
          const r0 = 21 * k;
          const r1 = r0 + (4 + Math.abs(Math.sin(t * 7 + i * 0.55)) * 9 * E) * k;
          ctx.strokeStyle = `rgba(255,176,32,${0.28 + E * 0.5})`;
          ctx.lineWidth = 1.8 * k;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
          ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    function loop(now: number) {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      t += dt;
      energy += (TARGET[stateRef.current] - energy) * Math.min(1, dt * 6);
      spin += dt * (0.5 + energy * 3.6);

      if (stateRef.current === "listening") {
        pulseT += dt;
        if (pulseT > 0.8) {
          pulseT = 0;
          pulses.push({ r: 16, a: 0.62 });
        }
      }
      pulses = pulses.filter((p) => {
        p.r += dt * 48;
        p.a -= dt * 0.66;
        return p.a > 0;
      });

      paint();
      vuRef.current?.(energy, t);
      raf = requestAnimationFrame(loop);
    }

    if (reduce) {
      energy = TARGET[stateRef.current];
      paint();
    } else {
      raf = requestAnimationFrame(loop);
    }

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
    };
  }, [size]);

  return (
    <canvas
      ref={canvasRef}
      className={className}
      style={{ width: size, height: size }}
    />
  );
}
