import React, { useEffect, useRef } from 'react';
import { StoreSettings, CompanyTenant } from '../types';
import { normalizeCompanySlug } from '../firebase/firestoreService';
import { MiAppHNBannerLogo, MiAppHNCashRegisterIcon } from './MiAppHNLogo';

interface SplashScreenProps {
  storeSettings?: StoreSettings;
  companyId?: string;
  companies?: CompanyTenant[];
  isSaaSAdmin?: boolean;
  isExiting: boolean;
  welcomeUser?: string | null;
  welcomeRole?: 'admin' | 'collaborator' | null;
  onSkip?: () => void;
  durationMs?: number;
}

/**
 * Active throughout the Christmas & New Year 2027 season (through Jan 31, 2027).
 */
export function isHoliday2027SeasonActive(now: Date = new Date()): boolean {
  const year = now.getFullYear();
  const month = now.getMonth(); // 0 = Jan, 11 = Dec
  if (year === 2026 && month === 11) return true;
  if (year === 2027 && month === 0) return true;
  return false;
}

/**
 * Exclusive Tienda Gosén 3D Metallic "G-Shoe" SVG (ONLY rendered when companyId === 'gosen' and !isSaaSAdmin)
 */
const GosenShoeSvg: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    viewBox="0 0 260 155"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="silverMain" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#ffffff" />
        <stop offset="28%" stopColor="#cbd5e1" />
        <stop offset="52%" stopColor="#64748b" />
        <stop offset="78%" stopColor="#f1f5f9" />
        <stop offset="100%" stopColor="#334155" />
      </linearGradient>

      <linearGradient id="silverDark" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stopColor="#94a3b8" />
        <stop offset="50%" stopColor="#334155" />
        <stop offset="100%" stopColor="#0f172a" />
      </linearGradient>

      <linearGradient id="emeraldGlow" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stopColor="#10b981" />
        <stop offset="50%" stopColor="#f5d076" />
        <stop offset="100%" stopColor="#059669" />
      </linearGradient>

      <filter id="shoeDropShadow" x="-15%" y="-15%" width="130%" height="140%">
        <feDropShadow dx="0" dy="8" stdDeviation="6" floodColor="#000000" floodOpacity="0.6" />
      </filter>
    </defs>

    <g filter="url(#shoeDropShadow)">
      <path
        d="M 18 118 C 18 110, 28 106, 45 108 L 195 108 C 222 108, 244 114, 246 125 C 248 134, 236 138, 212 138 L 32 138 C 20 138, 18 128, 18 118 Z"
        fill="url(#silverMain)"
        stroke="#e2e8f0"
        strokeWidth="1.5"
      />
      <path
        d="M 24 126 L 238 126"
        stroke="url(#emeraldGlow)"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <path
        d="M 35 138 L 42 142 L 54 138 M 70 138 L 77 142 L 89 138 M 105 138 L 112 142 L 124 138 M 140 138 L 147 142 L 159 138 M 175 138 L 182 142 L 194 138 M 208 138 L 215 142 L 226 138"
        stroke="#94a3b8"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M 24 108 C 16 74, 30 34, 68 24 C 98 16, 128 24, 146 46 L 194 84 C 218 90, 238 98, 242 112 L 22 112 Z"
        fill="url(#silverDark)"
        stroke="#cbd5e1"
        strokeWidth="1.5"
      />
      <path
        d="M 92 22 C 48 22, 24 52, 24 88 C 24 106, 44 112, 86 112 L 172 112 C 195 112, 212 104, 212 90 C 212 76, 196 68, 174 68 L 116 68 L 116 84 L 168 84 C 176 84, 182 87, 182 92 C 182 97, 175 99, 164 99 L 84 99 C 56 99, 44 88, 44 68 C 44 46, 62 36, 94 36 L 138 36 L 148 22 Z"
        fill="url(#silverMain)"
        stroke="#ffffff"
        strokeWidth="1.8"
      />
      <path d="M 118 32 L 138 50" stroke="#f8fafc" strokeWidth="4" strokeLinecap="round" />
      <path d="M 132 44 L 152 62" stroke="#f8fafc" strokeWidth="4" strokeLinecap="round" />
      <path d="M 146 56 L 166 74" stroke="#f8fafc" strokeWidth="4" strokeLinecap="round" />
      <path d="M 160 68 L 178 84" stroke="#f5d076" strokeWidth="4" strokeLinecap="round" />
      <circle cx="52" cy="86" r="5" fill="#10b981" />
    </g>
  </svg>
);

/**
 * Minimal Evergreen Pine & Hanging Glass Ornament Corner Accent
 */
const HolidayCornerBough: React.FC<{ side: 'left' | 'right' }> = ({ side }) => (
  <svg
    viewBox="0 0 220 170"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    className={`pointer-events-none select-none w-40 sm:w-56 md:w-64 h-auto opacity-90 ${
      side === 'right' ? 'scale-x-[-1]' : ''
    }`}
  >
    <defs>
      <radialGradient id={`ornGold-${side}`} cx="35%" cy="30%" r="70%">
        <stop offset="0%" stopColor="#fff4d1" />
        <stop offset="45%" stopColor="#eab34b" />
        <stop offset="100%" stopColor="#855613" />
      </radialGradient>
      <radialGradient id={`ornRuby-${side}`} cx="35%" cy="30%" r="70%">
        <stop offset="0%" stopColor="#fca5a5" />
        <stop offset="45%" stopColor="#b91c1c" />
        <stop offset="100%" stopColor="#450a0a" />
      </radialGradient>
      <radialGradient id={`bulbGlow-${side}`} cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#fde68a" stopOpacity="0.95" />
        <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
      </radialGradient>
    </defs>

    {/* Layered pine branches */}
    <path
      d="M-8 -6 C38 8, 86 22, 134 12 C164 6, 188 0, 208 2"
      stroke="#0f3d2e"
      strokeWidth="6"
      strokeLinecap="round"
    />
    <path
      d="M-8 10 C32 34, 68 50, 108 42 C136 36, 158 26, 178 18"
      stroke="#14533e"
      strokeWidth="4.5"
      strokeLinecap="round"
    />
    <path
      d="M-6 26 C22 56, 46 82, 72 96"
      stroke="#0c2f24"
      strokeWidth="4"
      strokeLinecap="round"
    />

    {/* Crisp pine needles */}
    <g stroke="#1b6b4f" strokeWidth="1.6" strokeLinecap="round" opacity="0.85">
      <path d="M18 4 L12 22 M30 8 L24 28 M42 12 L38 34 M56 15 L52 37 M72 17 L68 38 M88 18 L86 38 M106 16 L108 35 M124 14 L128 31 M144 10 L152 25 M164 5 L176 17" />
      <path d="M16 26 L8 46 M30 34 L22 56 M46 41 L42 62 M64 45 L62 66 M84 44 L86 64 M106 41 L112 58 M128 35 L138 50 M150 27 L162 40" />
      <path d="M8 46 L2 68 M22 60 L14 82 M36 72 L30 94 M52 84 L48 104" />
    </g>

    {/* Soft warm string lights */}
    <g>
      <circle cx="34" cy="24" r="9" fill={`url(#bulbGlow-${side})`} className="animate-HolidayTwinkleA" />
      <circle cx="34" cy="24" r="2.2" fill="#fef3c7" />
      <circle cx="94" cy="28" r="8" fill={`url(#bulbGlow-${side})`} className="animate-HolidayTwinkleB" />
      <circle cx="94" cy="28" r="2" fill="#fef3c7" />
      <circle cx="152" cy="14" r="7" fill={`url(#bulbGlow-${side})`} className="animate-HolidayTwinkleC" />
      <circle cx="152" cy="14" r="1.8" fill="#fef3c7" />
      <circle cx="48" cy="70" r="7" fill={`url(#bulbGlow-${side})`} className="animate-HolidayTwinkleB" />
      <circle cx="48" cy="70" r="1.8" fill="#fef3c7" />
    </g>

    {/* Swaying hanging ornaments */}
    <g className="animate-OrnamentSwayA" style={{ transformOrigin: '62px 18px' }}>
      <line x1="62" y1="18" x2="62" y2="76" stroke="#d4a243" strokeWidth="1" strokeOpacity="0.85" />
      <rect x="58.5" y="74" width="7" height="4" rx="1" fill="#f5d076" />
      <circle cx="62" cy="90" r="12" fill={`url(#ornRuby-${side})`} />
      <ellipse cx="57.5" cy="85.5" rx="3.2" ry="2" fill="#ffffff" fillOpacity="0.35" transform="rotate(-25 57.5 85.5)" />
    </g>

    <g className="animate-OrnamentSwayB" style={{ transformOrigin: '122px 16px' }}>
      <line x1="122" y1="16" x2="122" y2="58" stroke="#d4a243" strokeWidth="1" strokeOpacity="0.8" />
      <rect x="119" y="56" width="6" height="3.5" rx="1" fill="#fef08a" />
      <circle cx="122" cy="69" r="9.5" fill={`url(#ornGold-${side})`} />
      <ellipse cx="118.5" cy="65.5" rx="2.6" ry="1.6" fill="#ffffff" fillOpacity="0.4" transform="rotate(-25 118.5 65.5)" />
    </g>

    <g className="animate-OrnamentSwayC" style={{ transformOrigin: '172px 8px' }}>
      <line x1="172" y1="8" x2="172" y2="44" stroke="#d4a243" strokeWidth="0.9" strokeOpacity="0.7" />
      <path
        d="M172 44 L174.2 49.5 L180 51.5 L174.2 53.5 L172 59 L169.8 53.5 L164 51.5 L169.8 49.5 Z"
        fill="#fde68a"
      />
    </g>
  </svg>
);

/**
 * 60fps Canvas Snowfall + New Year 2027 Golden Fireworks Layer
 */
const HolidaySkyCanvas: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = 0;
    let height = 0;
    let dpr = 1;

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    // Subtle background twinkling stars
    const starCount = Math.min(65, Math.max(32, Math.floor((width * height) / 22000)));
    const stars = Array.from({ length: starCount }, () => ({
      x: Math.random() * width,
      y: Math.random() * (height * 0.72),
      r: 0.6 + Math.random() * 1.4,
      phase: Math.random() * Math.PI * 2,
      speed: 0.015 + Math.random() * 0.025,
      gold: Math.random() > 0.55,
    }));

    // Multi-depth soft snowfall
    const flakeCount = Math.min(90, Math.max(40, Math.floor((width * height) / 14500)));
    const flakes = Array.from({ length: flakeCount }, () => {
      const depth = Math.random();
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        r: 0.9 + depth * 2.5,
        vy: 0.35 + depth * 1.15,
        vx: (Math.random() - 0.5) * 0.3,
        swayPhase: Math.random() * Math.PI * 2,
        swayAmp: 0.25 + depth * 0.55,
        alpha: 0.2 + depth * 0.55,
        warm: Math.random() > 0.86,
      };
    });

    interface FireworkParticle {
      x: number;
      y: number;
      vx: number;
      vy: number;
      life: number;
      maxLife: number;
      color: string;
      size: number;
      trail: Array<{ x: number; y: number }>;
    }

    interface Rocket {
      x: number;
      y: number;
      vx: number;
      vy: number;
      targetY: number;
      palette: string[];
      trail: Array<{ x: number; y: number }>;
    }

    const PALETTES = [
      ['#fff7d6', '#f5d076', '#eab34b', '#fde68a'],
      ['#fff7ed', '#f5d076', '#34d399', '#a7f3d0'],
      ['#fff1f2', '#f5d076', '#f87171', '#fde68a'],
      ['#f8fafc', '#fde68a', '#fbbf24', '#d4a243'],
    ];

    const rockets: Rocket[] = [];
    const particles: FireworkParticle[] = [];

    const spawnRocket = (preferredSide?: 'left' | 'right' | 'center') => {
      let x = width * (0.14 + Math.random() * 0.72);
      if (preferredSide === 'left') x = width * (0.12 + Math.random() * 0.24);
      if (preferredSide === 'right') x = width * (0.64 + Math.random() * 0.24);
      if (preferredSide === 'center') x = width * (0.36 + Math.random() * 0.28);

      const targetY = height * (0.14 + Math.random() * 0.26);
      const vy = -(Math.sqrt(2 * 0.11 * Math.max(120, height - targetY)) * (0.94 + Math.random() * 0.08));
      rockets.push({
        x,
        y: height + 10,
        vx: (Math.random() - 0.5) * 1.1,
        vy,
        targetY,
        palette: PALETTES[Math.floor(Math.random() * PALETTES.length)],
        trail: [],
      });
    };

    const explode = (r: Rocket) => {
      const count = 34 + Math.floor(Math.random() * 18);
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.18;
        const speed = 1.2 + Math.random() * 3.1;
        particles.push({
          x: r.x,
          y: r.y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 0,
          maxLife: 48 + Math.random() * 34,
          color: r.palette[Math.floor(Math.random() * r.palette.length)],
          size: 1.3 + Math.random() * 1.9,
          trail: [],
        });
      }
      // Inner glittering halo
      for (let i = 0; i < 14; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 0.4 + Math.random() * 1.15;
        particles.push({
          x: r.x,
          y: r.y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 0,
          maxLife: 32 + Math.random() * 20,
          color: '#fffbeb',
          size: 1.1 + Math.random() * 1.2,
          trail: [],
        });
      }
    };

    // Draw a serene static holiday sky if user prefers reduced motion
    if (prefersReduced) {
      for (const s of stars) {
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fillStyle = s.gold ? 'rgba(245, 208, 118, 0.55)' : 'rgba(248, 250, 252, 0.45)';
        ctx.fill();
      }
      for (const f of flakes.slice(0, 40)) {
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 255, 255, ${f.alpha * 0.65})`;
        ctx.fill();
      }
      window.addEventListener('resize', resize);
      return () => window.removeEventListener('resize', resize);
    }

    // Choreographed opening fireworks burst right away
    spawnRocket('left');
    const t1 = window.setTimeout(() => spawnRocket('right'), 320);
    const t2 = window.setTimeout(() => spawnRocket('center'), 950);
    const t3 = window.setTimeout(() => spawnRocket('left'), 1650);
    const t4 = window.setTimeout(() => spawnRocket('right'), 2100);

    let rafId = 0;
    let lastLaunchAt = performance.now();
    let tick = 0;

    const render = (now: number) => {
      tick += 1;
      ctx.clearRect(0, 0, width, height);

      // Gentle ambient stars
      for (const s of stars) {
        const twinkle = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(tick * s.speed + s.phase));
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fillStyle = s.gold
          ? `rgba(245, 208, 118, ${twinkle * 0.7})`
          : `rgba(241, 245, 249, ${twinkle * 0.55})`;
        ctx.fill();
      }

      // Soft periodic fireworks
      if (now - lastLaunchAt > 1250 + Math.random() * 800 && rockets.length < 2) {
        spawnRocket();
        lastLaunchAt = now;
      }

      // Update & draw rockets
      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i];
        r.trail.push({ x: r.x, y: r.y });
        if (r.trail.length > 9) r.trail.shift();
        r.x += r.vx;
        r.y += r.vy;
        r.vy += 0.11;

        for (let t = 0; t < r.trail.length; t++) {
          const pt = r.trail[t];
          const alpha = (t + 1) / r.trail.length;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 1.2 + alpha * 1.1, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(245, 208, 118, ${alpha * 0.45})`;
          ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(r.x, r.y, 2.2, 0, Math.PI * 2);
        ctx.fillStyle = '#fffbeb';
        ctx.fill();

        if (r.vy >= -0.6 || r.y <= r.targetY) {
          explode(r);
          rockets.splice(i, 1);
        }
      }

      // Update & draw firework sparks
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life += 1;
        if (p.life >= p.maxLife) {
          particles.splice(i, 1);
          continue;
        }
        p.trail.push({ x: p.x, y: p.y });
        if (p.trail.length > 5) p.trail.shift();

        p.vx *= 0.975;
        p.vy *= 0.975;
        p.vy += 0.036;
        p.x += p.vx;
        p.y += p.vy;

        const progress = p.life / p.maxLife;
        const alpha = Math.max(0, 1 - progress * progress);

        if (p.trail.length > 1) {
          ctx.beginPath();
          ctx.moveTo(p.trail[0].x, p.trail[0].y);
          for (let t = 1; t < p.trail.length; t++) {
            ctx.lineTo(p.trail[t].x, p.trail[t].y);
          }
          ctx.strokeStyle = p.color;
          ctx.globalAlpha = alpha * 0.35;
          ctx.lineWidth = p.size * 0.7;
          ctx.lineCap = 'round';
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.55 + 0.45 * alpha), 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.globalAlpha = alpha * 0.95;
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Update & draw gentle snowfall
      for (const f of flakes) {
        f.y += f.vy;
        f.x += f.vx + Math.sin(tick * 0.015 + f.swayPhase) * f.swayAmp;

        if (f.y > height + 8) {
          f.y = -8;
          f.x = Math.random() * width;
        }
        if (f.x > width + 10) f.x = -10;
        if (f.x < -10) f.x = width + 10;

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = f.warm
          ? `rgba(253, 230, 138, ${f.alpha * 0.78})`
          : `rgba(241, 245, 249, ${f.alpha})`;
        ctx.fill();
      }

      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    window.addEventListener('resize', resize);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.clearTimeout(t4);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 w-full h-full z-0"
    />
  );
};

export const SplashScreen: React.FC<SplashScreenProps> = ({
  storeSettings,
  companyId,
  companies = [],
  isSaaSAdmin = false,
  isExiting,
  welcomeUser,
  welcomeRole,
  onSkip,
  durationMs,
}) => {
  const isHoliday = isHoliday2027SeasonActive();
  const resolvedSlug = normalizeCompanySlug(companyId || storeSettings?.companyId || 'gosen');
  const isPreLogin = !welcomeUser;
  const isGosenStore = !isPreLogin && !isSaaSAdmin && resolvedSlug === 'gosen';

  const matchingCompany = companies.find(
    (c) => normalizeCompanySlug(c.slug) === resolvedSlug
  );

  const storeName = isPreLogin
    ? 'MIAPPHN'
    : isSaaSAdmin
    ? 'MIAPPHN · Consola Central'
    : matchingCompany?.name ||
      (isGosenStore
        ? storeSettings?.storeName || 'Tienda Gosén'
        : storeSettings?.storeName || resolvedSlug.toUpperCase());

  const clientLogoUrl =
    !isPreLogin && !isSaaSAdmin && !isGosenStore
      ? matchingCompany?.logoUrl || storeSettings?.logoUrl
      : undefined;

  const effectiveDurationMs = durationMs || (isHoliday ? (welcomeUser ? 2800 : 6500) : 750);

  // Allow Escape key to dismiss splash immediately
  useEffect(() => {
    if (!onSkip) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onSkip();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onSkip]);

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={isHoliday ? 'Feliz Navidad y Próspero Año Nuevo 2027' : 'Cargando aplicación'}
      className={`fixed inset-0 z-[9999] flex flex-col items-center justify-between text-white select-none overflow-hidden px-6 py-8 sm:py-10 transition-all duration-500 ease-out ${
        isHoliday
          ? 'bg-[radial-gradient(ellipse_at_top,#122d2b_0%,#091620_48%,#050b12_100%)]'
          : 'bg-slate-950'
      } ${isExiting ? 'opacity-0 scale-[1.03] pointer-events-none' : 'opacity-100 scale-100'}`}
    >
      {/* Holiday Sky Canvas (Snowfall + Golden 2027 Fireworks) */}
      {isHoliday && <HolidaySkyCanvas />}

      {/* Ambient radial lighting */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden z-0">
        {isHoliday ? (
          <>
            <div className="absolute -top-28 left-1/2 -translate-x-1/2 w-[560px] h-[380px] rounded-full bg-amber-300/10 blur-3xl" />
            <div className="absolute bottom-8 left-1/2 -translate-x-1/2 w-[420px] h-[220px] rounded-full bg-emerald-600/15 blur-3xl" />
            <div className="absolute top-0 left-0">
              <HolidayCornerBough side="left" />
            </div>
            <div className="absolute top-0 right-0">
              <HolidayCornerBough side="right" />
            </div>
          </>
        ) : (
          <>
            <div
              className={`absolute -top-24 left-1/2 -translate-x-1/2 w-[420px] h-[420px] rounded-full blur-3xl ${
                isSaaSAdmin ? 'bg-teal-500/15' : 'bg-emerald-500/15'
              }`}
            />
            <div className="absolute bottom-10 left-1/2 -translate-x-1/2 w-[320px] h-[220px] bg-teal-500/10 rounded-full blur-3xl" />
          </>
        )}
      </div>

      {/* Top Row: Quiet Unboxed Kicker + Accessible Skip Button */}
      <div className="relative z-10 w-full max-w-5xl flex items-center justify-between gap-4 min-h-[44px]">
        <div className="w-28 sm:w-32 shrink-0" aria-hidden="true" />
        <p
          className={`text-xs font-medium tracking-[0.16em] text-center uppercase whitespace-nowrap truncate ${
            isHoliday ? 'text-amber-200/90' : 'text-emerald-400'
          }`}
        >
          {welcomeUser
            ? isSaaSAdmin
              ? 'MIAPPHN · Acceso Maestro'
              : `${welcomeRole === 'admin' ? 'Administrador' : 'Colaborador'} · ${storeName}`
            : isHoliday
            ? 'Felices Fiestas · 2026 — 2027'
            : 'MIAPPHN · Acceso Seguro'}
        </p>
        <div className="w-28 sm:w-32 flex justify-end shrink-0">
          {onSkip && (
            <button
              type="button"
              onClick={onSkip}
              className={`relative min-h-[40px] sm:min-h-[38px] px-4 py-1.5 rounded-full text-xs sm:text-[13px] font-extrabold tracking-wide whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5 transition-transform duration-150 active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200 animate-SkipPressPulse ${
                isHoliday
                  ? 'bg-gradient-to-r from-amber-400 via-amber-300 to-orange-400 text-slate-950 shadow-[0_0_20px_rgba(251,191,36,0.5)] border border-amber-100/80 hover:brightness-110'
                  : 'bg-gradient-to-r from-emerald-500 to-teal-400 text-slate-950 shadow-[0_0_18px_rgba(16,185,129,0.45)] border border-emerald-200/80 hover:brightness-110'
              }`}
            >
              <span
                className={`pointer-events-none absolute inset-0 rounded-full animate-SkipRipple ${
                  isHoliday ? 'border-2 border-amber-300/80' : 'border-2 border-emerald-300/80'
                }`}
                aria-hidden="true"
              />
              <span>Omitir</span>
              <svg
                className="w-3.5 h-3.5 shrink-0 animate-SkipArrowNudge"
                viewBox="0 0 20 20"
                fill="currentColor"
                aria-hidden="true"
              >
                <path
                  fillRule="evenodd"
                  d="M7.21 14.77a.75.75 0 01.02-1.06L11.168 10 7.23 6.29a.75.75 0 111.04-1.08l4.5 4.25a.75.75 0 010 1.08l-4.5 4.25a.75.75 0 01-1.06-.02z"
                  clipRule="evenodd"
                />
              </svg>
            </button>
          )}
        </div>
      </div>

      {/* Center Stage — Brand Identity + Festive 2027 Celebration */}
      <div className="relative z-10 flex flex-col items-center justify-center w-full max-w-lg my-auto text-center">
        {/* Contextual Brand Mark */}
        {isPreLogin || isSaaSAdmin ? (
          <div className="relative flex flex-col items-center justify-center mb-5 animate-HolidayFadeUp">
            <MiAppHNBannerLogo className="h-14 sm:h-18 w-auto drop-shadow-[0_10px_28px_rgba(245,208,118,0.22)]" />
          </div>
        ) : isGosenStore ? (
          <div className="relative w-64 sm:w-76 h-36 sm:h-40 flex items-center justify-center mb-4">
            <div className="absolute bottom-2 w-44 h-4 bg-amber-300/20 rounded-full blur-md animate-FloorShadow" />

            <div className="relative w-full h-full flex items-center justify-center">
              <div className="absolute w-40 sm:w-44 opacity-35 scale-90 -translate-x-5 -translate-y-2 animate-ShoeStepBack">
                <GosenShoeSvg className="w-full h-auto" />
              </div>

              <div className="relative w-44 sm:w-48 z-10 animate-ShoeStepFront">
                <GosenShoeSvg className="w-full h-auto" />
              </div>
            </div>

            <div className="absolute bottom-1 inset-x-4 h-[2px] bg-gradient-to-r from-transparent via-amber-300/70 to-transparent overflow-hidden rounded-full">
              <div className="w-24 h-full bg-white animate-RoadTrack" />
            </div>
          </div>
        ) : (
          <div className="relative flex flex-col items-center justify-center mb-5 animate-HolidayFadeUp">
            {clientLogoUrl ? (
              <div className="w-32 h-24 sm:w-40 sm:h-28 rounded-2xl bg-slate-900/80 border border-amber-200/25 p-3 flex items-center justify-center shadow-2xl">
                <img
                  src={clientLogoUrl}
                  alt={storeName}
                  referrerPolicy="no-referrer"
                  className="max-w-full max-h-full object-contain rounded-xl"
                />
              </div>
            ) : (
              <MiAppHNCashRegisterIcon
                className="w-24 h-24 sm:w-28 sm:h-28 rounded-3xl shadow-2xl shadow-amber-900/30"
                iconClassName="w-16 h-16 sm:w-20 sm:h-20"
              />
            )}
          </div>
        )}

        {isHoliday ? (
          <>
            {/* Minimal Golden Bethlehem Star */}
            <div className="mb-2 flex items-center justify-center gap-3 text-amber-200/80 animate-HolidayFadeUpDelay1">
              <span className="h-px w-10 sm:w-14 bg-gradient-to-r from-transparent to-amber-300/60" />
              <svg
                viewBox="0 0 24 24"
                className="w-5 h-5 text-amber-200 animate-StarPulse"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M12 1.5 L14.4 9.6 L22.5 12 L14.4 14.4 L12 22.5 L9.6 14.4 L1.5 12 L9.6 9.6 Z" />
              </svg>
              <span className="h-px w-10 sm:w-14 bg-gradient-to-l from-transparent to-amber-300/60" />
            </div>

            {/* Expressive Holiday Headline */}
            <h1
              className="text-3xl sm:text-4xl font-bold tracking-tight leading-tight text-balance bg-gradient-to-b from-amber-50 via-amber-200 to-amber-400 bg-clip-text text-transparent animate-HolidayFadeUpDelay1"
              style={{ fontFamily: "'Bricolage Grotesque', 'Hanken Grotesk', system-ui, sans-serif" }}
            >
              {welcomeUser ? `¡Feliz Navidad, ${welcomeUser}!` : 'Feliz Navidad'}
            </h1>

            {/* Animated 2026 -> 2027 Year Reveal */}
            <div className="mt-1 flex items-center justify-center gap-2.5 sm:gap-3 animate-HolidayFadeUpDelay2">
              <span className="text-sm sm:text-base font-medium text-slate-300/90">
                y Próspero Año Nuevo
              </span>
            </div>

            <div className="mt-1.5 relative h-14 sm:h-16 flex items-center justify-center overflow-hidden">
              <span
                className="absolute text-4xl sm:text-5xl font-bold tracking-[0.06em] tabular-nums text-slate-400/75 animate-Year2026Exit"
                style={{ fontFamily: "'Bricolage Grotesque', system-ui, sans-serif" }}
                aria-hidden="true"
              >
                2026
              </span>
              <span
                className="text-5xl sm:text-6xl font-extrabold tracking-[0.08em] tabular-nums bg-gradient-to-b from-white via-amber-100 to-amber-400 bg-clip-text text-transparent drop-shadow-[0_6px_26px_rgba(245,208,118,0.38)] animate-Year2027Enter"
                style={{ fontFamily: "'Bricolage Grotesque', system-ui, sans-serif" }}
              >
                2027
              </span>
            </div>

            <p className="mt-3 text-sm text-slate-300/85 max-w-sm leading-relaxed animate-HolidayFadeUpDelay3">
              {welcomeUser
                ? isSaaSAdmin
                  ? 'Abriendo tu Consola Central para un gran 2027.'
                  : `Gracias por confiar en ${storeName}. Preparando tu sistema...`
                : 'Que esta temporada traiga paz, abundancia y grandes éxitos a tu negocio.'}
            </p>
          </>
        ) : (
          <>
            <h1 className="text-2xl sm:text-3xl font-black tracking-wider text-center uppercase bg-gradient-to-r from-white via-slate-100 to-emerald-300 bg-clip-text text-transparent drop-shadow-xs">
              {welcomeUser ? `¡HOLA, ${welcomeUser.toUpperCase()}!` : storeName}
            </h1>
            <p className="mt-1.5 text-xs sm:text-sm font-medium text-slate-400 text-center max-w-xs">
              {welcomeUser
                ? isSaaSAdmin
                  ? 'Abriendo tu Panel Central de Clientes y Control de Mora...'
                  : `Preparando tu espacio de trabajo en ${storeName}...`
                : 'Plataforma inteligente de inventario y facturación POS'}
            </p>
          </>
        )}

        {/* Smooth Progress Line */}
        <div className="mt-7 w-48 sm:w-56 h-[3px] bg-white/10 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full animate-SplashProgress ${
              isHoliday
                ? 'bg-gradient-to-r from-emerald-400 via-amber-200 to-amber-400'
                : 'bg-gradient-to-r from-emerald-500 via-teal-400 to-emerald-300'
            }`}
            style={{ animationDuration: `${Math.max(500, effectiveDurationMs - 250)}ms` }}
          />
        </div>
      </div>

      {/* Subtle Footer */}
      <div className="relative z-10 flex flex-col items-center gap-1 text-center">
        <span className="text-xs font-medium text-slate-400/90 tracking-wide">
          {welcomeUser
            ? 'Sesión verificada'
            : isHoliday
            ? `${storeName === 'MIAPPHN' ? 'MIAPPHN' : storeName} · Iniciando sistema`
            : 'Sincronizando base de datos...'}
        </span>
      </div>

      {/* Compositor-Only Holiday & Shoe Animations */}
      <style>{`
        @keyframes ShoeStepFront {
          0%, 100% { transform: translateY(0px) translateX(6px) rotate(-6deg); }
          25% { transform: translateY(-16px) translateX(14px) rotate(8deg); }
          50% { transform: translateY(-2px) translateX(-10px) rotate(2deg); }
          75% { transform: translateY(-10px) translateX(-2px) rotate(-10deg); }
        }
        @keyframes ShoeStepBack {
          0%, 100% { transform: translateY(-10px) translateX(-12px) rotate(8deg) scale(0.88); }
          25% { transform: translateY(0px) translateX(-18px) rotate(0deg) scale(0.88); }
          50% { transform: translateY(-14px) translateX(10px) rotate(-8deg) scale(0.88); }
          75% { transform: translateY(0px) translateX(4px) rotate(4deg) scale(0.88); }
        }
        @keyframes FloorShadow {
          0%, 100% { transform: scaleX(1); opacity: 0.35; }
          25%, 75% { transform: scaleX(0.78); opacity: 0.18; }
          50% { transform: scaleX(1.08); opacity: 0.4; }
        }
        @keyframes RoadTrack {
          0% { transform: translateX(180%); }
          100% { transform: translateX(-180%); }
        }
        @keyframes SplashProgress {
          0% { transform: translateX(-100%); }
          100% { transform: translateX(0%); }
        }
        @keyframes HolidayFadeUp {
          0% { opacity: 0; transform: translateY(14px) scale(0.98); }
          100% { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes StarPulse {
          0%, 100% { opacity: 0.8; transform: scale(0.94) rotate(0deg); }
          50% { opacity: 1; transform: scale(1.12) rotate(12deg); }
        }
        @keyframes Year2026Exit {
          0%, 28% { opacity: 0.85; transform: translateY(0) scale(1); }
          52%, 100% { opacity: 0; transform: translateY(-28px) scale(0.9); }
        }
        @keyframes Year2027Enter {
          0%, 30% { opacity: 0; transform: translateY(30px) scale(0.88); }
          58% { opacity: 1; transform: translateY(-2px) scale(1.04); }
          78%, 100% { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes OrnamentSwayA {
          0%, 100% { transform: rotate(-3.5deg); }
          50% { transform: rotate(3.5deg); }
        }
        @keyframes OrnamentSwayB {
          0%, 100% { transform: rotate(3deg); }
          50% { transform: rotate(-3deg); }
        }
        @keyframes OrnamentSwayC {
          0%, 100% { transform: rotate(-2.5deg) scale(0.92); }
          50% { transform: rotate(2.5deg) scale(1.06); }
        }
        @keyframes HolidayTwinkle {
          0%, 100% { opacity: 0.4; }
          50% { opacity: 1; }
        }
        @keyframes SkipPressPulse {
          0%, 100% { transform: scale(1); }
          45% { transform: scale(1.06); }
          55% { transform: scale(0.95); }
          68% { transform: scale(1.03); }
        }
        @keyframes SkipRipple {
          0% { transform: scale(1); opacity: 0.75; }
          100% { transform: scale(1.38); opacity: 0; }
        }
        @keyframes SkipArrowNudge {
          0%, 100% { transform: translateX(0); }
          50% { transform: translateX(2.5px); }
        }
        .animate-ShoeStepFront { animation: ShoeStepFront 0.85s infinite ease-in-out; }
        .animate-ShoeStepBack { animation: ShoeStepBack 0.85s infinite ease-in-out; }
        .animate-FloorShadow { animation: FloorShadow 0.85s infinite ease-in-out; }
        .animate-RoadTrack { animation: RoadTrack 0.65s infinite linear; }
        .animate-SplashProgress { animation: SplashProgress 0.75s cubic-bezier(0.22, 1, 0.36, 1) forwards; }
        .animate-HolidayFadeUp { animation: HolidayFadeUp 0.65s cubic-bezier(0.16, 1, 0.3, 1) both; }
        .animate-HolidayFadeUpDelay1 { animation: HolidayFadeUp 0.7s cubic-bezier(0.16, 1, 0.3, 1) 0.12s both; }
        .animate-HolidayFadeUpDelay2 { animation: HolidayFadeUp 0.7s cubic-bezier(0.16, 1, 0.3, 1) 0.24s both; }
        .animate-HolidayFadeUpDelay3 { animation: HolidayFadeUp 0.7s cubic-bezier(0.16, 1, 0.3, 1) 0.42s both; }
        .animate-StarPulse { animation: StarPulse 2.6s ease-in-out infinite; }
        .animate-Year2026Exit { animation: Year2026Exit 1.9s cubic-bezier(0.16, 1, 0.3, 1) forwards; }
        .animate-Year2027Enter { animation: Year2027Enter 1.9s cubic-bezier(0.16, 1, 0.3, 1) forwards; }
        .animate-OrnamentSwayA { animation: OrnamentSwayA 3.8s ease-in-out infinite; }
        .animate-OrnamentSwayB { animation: OrnamentSwayB 4.4s ease-in-out infinite; }
        .animate-OrnamentSwayC { animation: OrnamentSwayC 3.2s ease-in-out infinite; }
        .animate-HolidayTwinkleA { animation: HolidayTwinkle 2.1s ease-in-out infinite; }
        .animate-HolidayTwinkleB { animation: HolidayTwinkle 2.8s ease-in-out 0.6s infinite; }
        .animate-HolidayTwinkleC { animation: HolidayTwinkle 2.4s ease-in-out 1.1s infinite; }
        .animate-SkipPressPulse { animation: SkipPressPulse 2.1s ease-in-out infinite; }
        .animate-SkipRipple { animation: SkipRipple 2.1s ease-out infinite; }
        .animate-SkipArrowNudge { animation: SkipArrowNudge 1.4s ease-in-out infinite; }

        @media (prefers-reduced-motion: reduce) {
          .animate-ShoeStepFront,
          .animate-ShoeStepBack,
          .animate-FloorShadow,
          .animate-RoadTrack,
          .animate-HolidayFadeUp,
          .animate-HolidayFadeUpDelay1,
          .animate-HolidayFadeUpDelay2,
          .animate-HolidayFadeUpDelay3,
          .animate-StarPulse,
          .animate-OrnamentSwayA,
          .animate-OrnamentSwayB,
          .animate-OrnamentSwayC,
          .animate-HolidayTwinkleA,
          .animate-HolidayTwinkleB,
          .animate-HolidayTwinkleC,
          .animate-SkipPressPulse,
          .animate-SkipRipple,
          .animate-SkipArrowNudge {
            animation: none !important;
            opacity: 1 !important;
            transform: none !important;
          }
          .animate-Year2026Exit {
            animation: none !important;
            opacity: 0 !important;
          }
          .animate-Year2027Enter {
            animation: none !important;
            opacity: 1 !important;
            transform: none !important;
          }
        }
      `}</style>
    </div>
  );
};
