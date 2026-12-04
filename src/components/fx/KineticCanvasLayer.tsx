import { useEffect, useRef } from 'react';

interface ConstellationNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
}

interface TrailPoint {
  x: number;
  y: number;
  age: number;
}

interface ClickRipple {
  x: number;
  y: number;
  radius: number;
  alpha: number;
}

interface ThemeParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  accent: boolean;
}

interface KineticCanvasLayerProps {
  darkMode: boolean;
  motionEnabled: boolean;
  burstTrigger: { id: number; x: number; y: number } | null;
}

export function KineticCanvasLayer({
  darkMode,
  motionEnabled,
  burstTrigger,
}: KineticCanvasLayerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const darkRef = useRef(darkMode);
  const motionRef = useRef(motionEnabled);
  const burstParticlesRef = useRef<ThemeParticle[]>([]);

  darkRef.current = darkMode;
  motionRef.current = motionEnabled;

  // Spawn a radial particle burst whenever the theme toggle is clicked
  useEffect(() => {
    if (!burstTrigger || !motionRef.current) return;
    const count = 48;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.25;
      const speed = 3.5 + Math.random() * 8;
      burstParticlesRef.current.push({
        x: burstTrigger.x,
        y: burstTrigger.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 2,
        size: 3 + Math.random() * 3.5,
        alpha: 1,
        accent: i % 3 === 0,
      });
    }
  }, [burstTrigger]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let W = window.innerWidth;
    let H = window.innerHeight;
    let rafId = 0;
    let lastDraw = 0;

    const nodes: ConstellationNode[] = [];
    const trail: TrailPoint[] = [];
    const ripples: ClickRipple[] = [];
    const mouse = { x: -9999, y: -9999 };

    const initNodes = () => {
      nodes.length = 0;
      const count = W < 768 ? 14 : 24;
      for (let i = 0; i < count; i++) {
        nodes.push({
          x: Math.random() * W,
          y: Math.random() * H,
          vx: (Math.random() - 0.5) * 0.35,
          vy: (Math.random() - 0.5) * 0.35,
          r: 1.5 + Math.random() * 1.4,
        });
      }
    };

    const resize = () => {
      W = window.innerWidth;
      H = window.innerHeight;
      // Single 1x full-screen overlay keeps CPU/GPU overhead minimal while staying sharp
      canvas.width = W;
      canvas.height = H;
      canvas.style.width = `${W}px`;
      canvas.style.height = `${H}px`;
      initNodes();
    };

    resize();

    const onMove = (e: PointerEvent) => {
      mouse.x = e.clientX;
      mouse.y = e.clientY;
      if (motionRef.current && e.pointerType === 'mouse') {
        trail.push({ x: e.clientX, y: e.clientY, age: 0 });
        if (trail.length > 22) trail.shift();
      }
    };

    const onDown = (e: PointerEvent) => {
      if (!motionRef.current) return;
      ripples.push({ x: e.clientX, y: e.clientY, radius: 4, alpha: 0.72 });
    };

    const tick = (now: number) => {
      rafId = window.requestAnimationFrame(tick);
      if (now - lastDraw < 32) return; // ~30fps smooth ambient layer
      lastDraw = now;

      ctx.clearRect(0, 0, W, H);
      if (!motionRef.current) return;

      const isDark = darkRef.current;
      const dotRgba = isDark ? 'rgba(244,243,239,0.16)' : 'rgba(17,17,17,0.14)';
      const lineRgba = isDark ? 'rgba(244,243,239,' : 'rgba(17,17,17,';
      const accentRgb = isDark ? '59, 130, 246' : '37, 99, 235';

      // 1. Subtle interactive constellation mesh
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        n.x += n.vx;
        n.y += n.vy;
        if (n.x < 0 || n.x > W) n.vx *= -1;
        if (n.y < 0 || n.y > H) n.vy *= -1;

        const dx = n.x - mouse.x;
        const dy = n.y - mouse.y;
        const dSq = dx * dx + dy * dy;
        if (dSq < 14000 && dSq > 1) {
          const d = Math.sqrt(dSq);
          n.x += (dx / d) * 0.45;
          n.y += (dy / d) * 0.45;
        }

        ctx.fillStyle = dotRgba;
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
        ctx.fill();

        for (let j = i + 1; j < nodes.length; j++) {
          const m = nodes[j];
          const ldx = n.x - m.x;
          const ldy = n.y - m.y;
          const dist = Math.sqrt(ldx * ldx + ldy * ldy);
          if (dist < 130) {
            const alpha = (1 - dist / 130) * 0.07;
            ctx.strokeStyle = `${lineRgba}${alpha.toFixed(3)})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(n.x, n.y);
            ctx.lineTo(m.x, m.y);
            ctx.stroke();
          }
        }
      }

      // 2. osu!-style tapered cursor trail
      for (let i = trail.length - 1; i >= 0; i--) {
        trail[i].age += 1;
        if (trail[i].age > 14) trail.splice(i, 1);
      }
      if (trail.length > 2) {
        for (let i = 1; i < trail.length; i++) {
          const p0 = trail[i - 1];
          const p1 = trail[i];
          const ratio = i / trail.length;
          ctx.strokeStyle = `rgba(${accentRgb}, ${(ratio * 0.4).toFixed(3)})`;
          ctx.lineWidth = ratio * 3.2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();
        }
      }

      // 3. Click ripples
      for (let i = ripples.length - 1; i >= 0; i--) {
        const r = ripples[i];
        r.radius += 3;
        r.alpha *= 0.87;
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${accentRgb}, ${r.alpha.toFixed(3)})`;
        ctx.lineWidth = 1.4;
        ctx.stroke();
        if (r.alpha < 0.02) ripples.splice(i, 1);
      }

      // 4. Theme toggle particle burst
      const burst = burstParticlesRef.current;
      for (let i = burst.length - 1; i >= 0; i--) {
        const bp = burst[i];
        bp.x += bp.vx;
        bp.y += bp.vy;
        bp.vy += 0.28;
        bp.vx *= 0.96;
        bp.alpha *= 0.93;
        ctx.fillStyle = bp.accent
          ? `rgba(${accentRgb}, ${bp.alpha.toFixed(3)})`
          : isDark
          ? `rgba(244, 243, 239, ${bp.alpha.toFixed(3)})`
          : `rgba(17, 17, 17, ${bp.alpha.toFixed(3)})`;
        ctx.fillRect(bp.x, bp.y, bp.size, bp.size);
        if (bp.alpha < 0.03) burst.splice(i, 1);
      }
    };

    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onDown, { passive: true });
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onDown);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-30"
    />
  );
}
