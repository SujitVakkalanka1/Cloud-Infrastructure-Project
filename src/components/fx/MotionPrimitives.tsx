import {
  type ButtonHTMLAttributes,
  type MouseEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
import { motion } from 'motion/react';

interface SplitHeadingProps {
  index: string;
  title: string;
  subtitle: string;
  motionEnabled: boolean;
}

export function SplitHeading({ index, title, subtitle, motionEnabled }: SplitHeadingProps) {
  const letters = title.split('');
  const headingRef = useRef<HTMLDivElement | null>(null);
  const [revealed, setRevealed] = useState(!motionEnabled);

  useEffect(() => {
    if (!motionEnabled) {
      setRevealed(true);
      return;
    }
    const el = headingRef.current;
    if (!el) {
      setRevealed(true);
      return;
    }
    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight * 1.05) {
      setRevealed(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setRevealed(true);
          io.disconnect();
        }
      },
      { threshold: 0.05 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [motionEnabled]);

  return (
    <div ref={headingRef} className="mb-8 border-t border-black/10 pt-6 dark:border-white/10">
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <div className="flex items-baseline gap-4">
          <span className="font-mono text-xs tabular-nums text-[#5A5955] dark:text-[#9E9C94]">
            {index}
          </span>
          <h2
            aria-label={title}
            className="font-display text-3xl font-bold tracking-tight text-[#111111] sm:text-4xl dark:text-[#F4F3EF]"
          >
            {motionEnabled ? (
              <span className="inline-flex flex-wrap overflow-hidden" aria-hidden="true">
                {letters.map((char, idx) => (
                  <motion.span
                    key={`${char}-${idx}`}
                    initial={{ y: '85%', opacity: 0 }}
                    animate={revealed ? { y: '0%', opacity: 1 } : { y: '85%', opacity: 0 }}
                    transition={{
                      duration: 0.36,
                      delay: idx * 0.014,
                      ease: [0.16, 1, 0.3, 1],
                    }}
                    className="inline-block"
                  >
                    {char === ' ' ? '\u00A0' : char}
                  </motion.span>
                ))}
              </span>
            ) : (
              title
            )}
          </h2>
        </div>
        <p className="font-mono text-xs text-[#5A5955] dark:text-[#9E9C94]">{subtitle}</p>
      </div>
    </div>
  );
}

interface MagneticButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  motionEnabled: boolean;
  children: ReactNode;
}

export function MagneticButton({
  motionEnabled,
  children,
  className = '',
  onMouseMove,
  onMouseLeave,
  ...rest
}: MagneticButtonProps) {
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  const handleMove = (e: MouseEvent<HTMLButtonElement>) => {
    if (motionEnabled) {
      const rect = e.currentTarget.getBoundingClientRect();
      const dx = (e.clientX - (rect.left + rect.width / 2)) * 0.16;
      const dy = (e.clientY - (rect.top + rect.height / 2)) * 0.22;
      setOffset({ x: dx, y: dy });
    }
    onMouseMove?.(e);
  };

  const handleLeave = (e: MouseEvent<HTMLButtonElement>) => {
    setOffset({ x: 0, y: 0 });
    onMouseLeave?.(e);
  };

  return (
    <button
      {...rest}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      style={
        motionEnabled
          ? {
              transform: `translate3d(${offset.x.toFixed(1)}px, ${offset.y.toFixed(1)}px, 0)`,
              transition: 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)',
            }
          : undefined
      }
      className={className}
    >
      {children}
    </button>
  );
}

interface SpotlightCardProps {
  children: ReactNode;
  className?: string;
  motionEnabled: boolean;
  tilt?: boolean;
}

export function SpotlightCard({
  children,
  className = '',
  motionEnabled,
  tilt = false,
}: SpotlightCardProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [tiltStyle, setTiltStyle] = useState<string>('');

  const handleMove = (e: MouseEvent<HTMLDivElement>) => {
    if (!motionEnabled || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    ref.current.style.setProperty('--mx', `${x}px`);
    ref.current.style.setProperty('--my', `${y}px`);
    if (tilt) {
      const rx = ((y / rect.height) - 0.5) * -4.5;
      const ry = ((x / rect.width) - 0.5) * 4.5;
      setTiltStyle(`perspective(900px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`);
    }
  };

  const handleLeave = () => {
    setTiltStyle('');
  };

  return (
    <div
      ref={ref}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      style={
        motionEnabled && tiltStyle
          ? {
              transform: tiltStyle,
              transition: 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)',
            }
          : { transition: 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)' }
      }
      className={`spotlight-card rounded-2xl border border-black/10 bg-[#FAF9F6] dark:border-white/10 dark:bg-[#141418] ${className}`}
    >
      {children}
    </div>
  );
}

export function ScrollProgressBar() {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      if (max <= 0) {
        setProgress(0);
        return;
      }
      setProgress(Math.min(1, Math.max(0, window.scrollY / max)));
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed left-0 right-0 top-0 z-50 h-[2px] bg-transparent"
    >
      <div
        className="h-full origin-left bg-[#2563EB] dark:bg-[#3B82F6]"
        style={{ transform: `scaleX(${progress.toFixed(4)})` }}
      />
    </div>
  );
}

interface GenerativePreviewCanvasProps {
  seed: number;
  label: string;
  sublabel: string;
  visible: boolean;
  pos: { x: number; y: number };
}

export function GenerativePreviewCanvas({
  seed,
  label,
  sublabel,
  visible,
  pos,
}: GenerativePreviewCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    const w = 210;
    const h = 132;
    c.width = w * 2;
    c.height = h * 2;
    ctx.setTransform(2, 0, 0, 2, 0, 0);

    const palettes = [
      ['#18181B', '#2563EB', '#93C5FD'],
      ['#1C1917', '#D97706', '#FDE68A'],
      ['#0F172A', '#16A34A', '#86EFAC'],
      ['#18181B', '#DC2626', '#FCA5A5'],
    ];
    const [bg, primary, soft] = palettes[Math.abs(seed) % palettes.length];
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const mode = Math.abs(seed) % 3;
    ctx.strokeStyle = soft;
    ctx.globalAlpha = 0.45;
    if (mode === 0) {
      // Off-centre moiré rings
      for (let r = 10; r < 150; r += 7) {
        ctx.beginPath();
        ctx.arc(w * 0.72, h * 0.35, r, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (mode === 1) {
      // Sine dot field
      ctx.fillStyle = primary;
      for (let y = 10; y < h - 10; y += 10) {
        for (let x = 10; x < w - 10; x += 10) {
          const r = 1.2 + Math.sin(x * 0.08 + y * 0.06 + seed) * 1.4;
          ctx.beginPath();
          ctx.arc(x, y, Math.max(0.5, r), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else {
      // Stacked waves
      for (let row = 0; row < 10; row++) {
        ctx.beginPath();
        for (let x = 0; x <= w; x += 6) {
          const y = 18 + row * 11 + Math.sin(x * 0.05 + row * 0.7 + seed) * 6;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }, [seed]);

  if (!visible) return null;

  return (
    <div
      aria-hidden="true"
      style={{
        transform: `translate3d(${pos.x}px, ${pos.y}px, 0)`,
        transition: 'transform 110ms cubic-bezier(0.16, 1, 0.3, 1)',
      }}
      className="pointer-events-none fixed left-0 top-0 z-40 hidden w-[210px] overflow-hidden rounded-xl border border-black/15 bg-[#111111] shadow-xl lg:block dark:border-white/15"
    >
      <canvas ref={canvasRef} className="block h-[132px] w-[210px]" />
      <div className="bg-black/80 px-3 py-2 text-white">
        <p className="font-mono text-[10px] text-white/70">{sublabel}</p>
        <p className="truncate font-display text-sm font-semibold">{label}</p>
      </div>
    </div>
  );
}
