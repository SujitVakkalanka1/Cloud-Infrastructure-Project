import { useEffect, useRef } from 'react';

interface Particle {
  hx: number;
  hy: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  releaseAt: number;
  phase: number;
}

interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
}

interface ParticleWordmarkProps {
  text: string;
  darkMode: boolean;
  motionEnabled: boolean;
  height?: number;
  compact?: boolean;
}

export function ParticleWordmark({
  text,
  darkMode,
  motionEnabled,
  height = 240,
  compact = false,
}: ParticleWordmarkProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const darkRef = useRef(darkMode);
  const motionRef = useRef(motionEnabled);

  darkRef.current = darkMode;
  motionRef.current = motionEnabled;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let isVisible = true;
    let lastDraw = 0;
    let particles: Particle[] = [];
    const shockwaves: Shockwave[] = [];
    let width = 0;
    let canvasHeight = height;
    let cellSize = compact ? 5 : 6;
    const startTime = performance.now();

    const io = new IntersectionObserver(
      (entries) => {
        isVisible = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0.02 }
    );
    io.observe(canvas);

    const pointer = {
      x: -9999,
      y: -9999,
      vx: 0,
      vy: 0,
      active: false,
      lastMove: 0,
    };
    const ghost = {
      x: -9999,
      y: -9999,
      initialized: false,
    };

    const buildParticles = (snapHome: boolean) => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(320, Math.floor(rect.width));
      canvasHeight = height;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(canvasHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Rasterize the wordmark using Bricolage Grotesque on an offscreen canvas
      const off = document.createElement('canvas');
      off.width = width;
      off.height = canvasHeight;
      const octx = off.getContext('2d');
      if (!octx) return;

      const fontSize = Math.min(
        canvasHeight * (compact ? 0.74 : 0.78),
        (width * 0.88) / Math.max(4.8, text.length * 0.56)
      );

      octx.clearRect(0, 0, width, canvasHeight);
      octx.fillStyle = '#000000';
      octx.textAlign = 'center';
      octx.textBaseline = 'middle';
      octx.font = `800 ${Math.round(fontSize)}px "Bricolage Grotesque", system-ui, sans-serif`;
      octx.fillText(text, width / 2, canvasHeight / 2 + fontSize * 0.03);

      const img = octx.getImageData(0, 0, width, canvasHeight).data;
      cellSize = width < 640 ? 4 : compact ? 5 : 6;
      const step = cellSize + (width < 640 ? 2 : 2);
      const next: Particle[] = [];

      let minX = width;
      let maxX = 0;
      const rawPoints: Array<{ x: number; y: number }> = [];

      for (let y = 0; y < canvasHeight; y += step) {
        for (let x = 0; x < width; x += step) {
          const alpha = img[(y * width + x) * 4 + 3];
          if (alpha > 110) {
            rawPoints.push({ x, y });
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
          }
        }
      }

      const spanX = Math.max(1, maxX - minX);
      for (const pt of rawPoints) {
        const progress = (pt.x - minX) / spanX;
        const spreadX = (Math.random() - 0.5) * 90;
        const spreadY = (Math.random() - 0.5) * 70;
        next.push({
          hx: pt.x,
          hy: pt.y,
          x: snapHome || !motionRef.current ? pt.x : pt.x + spreadX,
          y: snapHome || !motionRef.current ? pt.y : pt.y + spreadY,
          vx: 0,
          vy: 0,
          releaseAt: snapHome ? 0 : progress * 240 + Math.random() * 50,
          phase: Math.random() * Math.PI * 2,
        });
      }

      particles = next;
    };

    const drawFrame = (now: number) => {
      rafId = window.requestAnimationFrame(drawFrame);
      if (!isVisible) return;
      if (now - lastDraw < 28) return; // ~36fps smooth cap to keep UI crisp everywhere
      lastDraw = now;

      const elapsed = now - startTime;
      ctx.clearRect(0, 0, width, canvasHeight);

      const isDark = darkRef.current;
      const inkColor = isDark ? '#F4F3EF' : '#111111';
      const accentColor = isDark ? '#3B82F6' : '#2563EB';
      const allowMotion = motionRef.current;

      // Idle ghost cursor sweeps gently across the wordmark when user hasn't moved recently
      let px = pointer.x;
      let py = pointer.y;
      let pvx = Math.max(-18, Math.min(18, pointer.vx));
      let pvy = Math.max(-18, Math.min(18, pointer.vy));
      let usingPointer = pointer.active;
      let isGhost = false;

      if (allowMotion && elapsed > 600 && (!pointer.active || now - pointer.lastMove > 2600)) {
        const t = now * 0.0011;
        const nextGx = width * (0.5 + 0.34 * Math.sin(t * 0.85));
        const nextGy = canvasHeight * (0.5 + 0.2 * Math.sin(t * 1.45));
        if (!ghost.initialized) {
          ghost.x = nextGx;
          ghost.y = nextGy;
          ghost.initialized = true;
        }
        pvx = Math.max(-8, Math.min(8, (nextGx - ghost.x) * 0.25));
        pvy = Math.max(-8, Math.min(8, (nextGy - ghost.y) * 0.25));
        ghost.x = nextGx;
        ghost.y = nextGy;
        px = nextGx;
        py = nextGy;
        usingPointer = true;
        isGhost = true;
      }

      const pushRadius = isGhost ? (compact ? 48 : 62) : compact ? 74 : 96;
      const pushRadiusSq = pushRadius * pushRadius;
      const pushStrength = isGhost ? 2.1 : 5.4;
      const fastPixels: Particle[] = [];

      // Advance shockwaves
      for (let i = shockwaves.length - 1; i >= 0; i--) {
        const sw = shockwaves[i];
        sw.radius += 11;
        sw.alpha *= 0.91;
        if (sw.radius > sw.maxRadius || sw.alpha < 0.02) {
          shockwaves.splice(i, 1);
        }
      }

      ctx.fillStyle = inkColor;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];

        if (!allowMotion) {
          ctx.fillRect(p.hx, p.hy, cellSize, cellSize);
          continue;
        }

        if (elapsed >= p.releaseAt) {
          const breatheX = Math.sin(now * 0.0016 + p.phase) * 0.45;
          const breatheY = Math.cos(now * 0.0019 + p.phase) * 0.45;
          const dxHome = p.hx + breatheX - p.x;
          const dyHome = p.hy + breatheY - p.y;

          p.vx += dxHome * 0.12;
          p.vy += dyHome * 0.12;
        }

        if (usingPointer) {
          const dx = p.x - px;
          const dy = p.y - py;
          const distSq = dx * dx + dy * dy;
          if (distSq < pushRadiusSq && distSq > 0.01) {
            const dist = Math.sqrt(distSq);
            const force = (1 - dist / pushRadius) * pushStrength;
            p.vx += (dx / dist) * force + pvx * 0.1;
            p.vy += (dy / dist) * force + pvy * 0.1;
          }
        }

        for (let s = 0; s < shockwaves.length; s++) {
          const sw = shockwaves[s];
          const dx = p.x - sw.x;
          const dy = p.y - sw.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (Math.abs(dist - sw.radius) < 26 && dist > 0.5) {
            const impulse = 10.5 * sw.alpha;
            p.vx += (dx / dist) * impulse;
            p.vy += (dy / dist) * impulse;
          }
        }

        p.vx *= 0.82;
        p.vy *= 0.82;
        p.x += p.vx;
        p.y += p.vy;

        const speedSq = p.vx * p.vx + p.vy * p.vy;
        const dispSq = (p.x - p.hx) * (p.x - p.hx) + (p.y - p.hy) * (p.y - p.hy);
        if (speedSq > 2.4 || dispSq > 16) {
          fastPixels.push(p);
        } else {
          ctx.fillRect(p.x, p.y, cellSize, cellSize);
        }
      }

      // Pass 2: fast / displaced pixels light up in signature electric cobalt
      if (fastPixels.length > 0) {
        ctx.fillStyle = accentColor;
        for (let i = 0; i < fastPixels.length; i++) {
          const p = fastPixels[i];
          ctx.fillRect(p.x, p.y, cellSize, cellSize);
        }
      }

      // Subtle shockwave rings
      for (let s = 0; s < shockwaves.length; s++) {
        const sw = shockwaves[s];
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
        ctx.strokeStyle = isDark
          ? `rgba(59, 130, 246, ${sw.alpha * 0.45})`
          : `rgba(37, 99, 235, ${sw.alpha * 0.4})`;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      pointer.vx *= 0.7;
      pointer.vy *= 0.7;
    };

    const handleMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const nx = e.clientX - rect.left;
      const ny = e.clientY - rect.top;
      pointer.vx = nx - pointer.x;
      pointer.vy = ny - pointer.y;
      pointer.x = nx;
      pointer.y = ny;
      pointer.active = true;
      pointer.lastMove = performance.now();
    };

    const handleLeave = () => {
      pointer.active = false;
    };

    const handleDown = (e: PointerEvent) => {
      if (!motionRef.current) return;
      const rect = canvas.getBoundingClientRect();
      shockwaves.push({
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
        radius: 6,
        maxRadius: Math.max(width * 0.45, 240),
        alpha: 1,
      });
    };

    const handleResize = () => buildParticles(true);

    // Wait for display font so rasterized shape matches Bricolage Grotesque
    const readyPromise = document.fonts ? document.fonts.ready : Promise.resolve();
    let mounted = true;
    readyPromise.then(() => {
      if (!mounted) return;
      buildParticles(false);
      rafId = window.requestAnimationFrame(drawFrame);
    });

    canvas.addEventListener('pointermove', handleMove);
    canvas.addEventListener('pointerleave', handleLeave);
    canvas.addEventListener('pointerdown', handleDown);
    window.addEventListener('resize', handleResize);

    return () => {
      mounted = false;
      io.disconnect();
      window.cancelAnimationFrame(rafId);
      canvas.removeEventListener('pointermove', handleMove);
      canvas.removeEventListener('pointerleave', handleLeave);
      canvas.removeEventListener('pointerdown', handleDown);
      window.removeEventListener('resize', handleResize);
    };
  }, [text, height, compact]);

  return (
    <div className="relative w-full select-none" data-testid="particle-wordmark">
      <span className="sr-only">{text}</span>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        style={{ height: `${height}px` }}
        className="block w-full cursor-crosshair touch-pan-y"
      />
    </div>
  );
}
