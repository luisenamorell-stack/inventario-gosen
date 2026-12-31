import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Sparkles, Rocket, X, CheckCircle2, Eye, ArrowRight } from 'lucide-react';
import { SaaSAnnouncement, SaaSAnnouncementAccentTheme } from '../types';

interface WhatsNewModalProps {
  announcement: SaaSAnnouncement;
  brandName?: string;
  isPreview?: boolean;
  onDismiss: () => void;
  onRemindLater?: () => void;
}

interface ThemeStyles {
  gradientHeader: string;
  glowBg: string;
  badgeBg: string;
  buttonBg: string;
  featureBorder: string;
  featureIconBg: string;
  accentText: string;
  particleColors: string[];
}

const THEME_MAP: Record<SaaSAnnouncementAccentTheme, ThemeStyles> = {
  emerald: {
    gradientHeader: 'from-emerald-600 via-teal-600 to-emerald-800',
    glowBg: 'bg-emerald-500/25',
    badgeBg: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    buttonBg: 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/25',
    featureBorder: 'border-emerald-100 hover:border-emerald-300',
    featureIconBg: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
    accentText: 'text-emerald-600',
    particleColors: ['#10b981', '#34d399', '#fbbf24', '#38bdf8', '#ffffff'],
  },
  violet: {
    gradientHeader: 'from-violet-600 via-purple-600 to-indigo-800',
    glowBg: 'bg-violet-500/25',
    badgeBg: 'bg-violet-50 text-violet-700 border-violet-200',
    buttonBg: 'bg-violet-600 hover:bg-violet-700 shadow-violet-600/25',
    featureBorder: 'border-violet-100 hover:border-violet-300',
    featureIconBg: 'bg-violet-50 text-violet-700 border-violet-200/80',
    accentText: 'text-violet-600',
    particleColors: ['#8b5cf6', '#c084fc', '#fbbf24', '#38bdf8', '#ffffff'],
  },
  indigo: {
    gradientHeader: 'from-indigo-600 via-blue-600 to-slate-900',
    glowBg: 'bg-indigo-500/25',
    badgeBg: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    buttonBg: 'bg-indigo-600 hover:bg-indigo-700 shadow-indigo-600/25',
    featureBorder: 'border-indigo-100 hover:border-indigo-300',
    featureIconBg: 'bg-indigo-50 text-indigo-700 border-indigo-200/80',
    accentText: 'text-indigo-600',
    particleColors: ['#6366f1', '#60a5fa', '#fbbf24', '#34d399', '#ffffff'],
  },
  amber: {
    gradientHeader: 'from-amber-500 via-orange-500 to-amber-700',
    glowBg: 'bg-amber-500/25',
    badgeBg: 'bg-amber-50 text-amber-800 border-amber-200',
    buttonBg: 'bg-amber-600 hover:bg-amber-700 shadow-amber-600/25',
    featureBorder: 'border-amber-100 hover:border-amber-300',
    featureIconBg: 'bg-amber-50 text-amber-700 border-amber-200/80',
    accentText: 'text-amber-600',
    particleColors: ['#f59e0b', '#fbbf24', '#fb7185', '#fde68a', '#ffffff'],
  },
};

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  rotation: number;
  vRot: number;
  alpha: number;
  shape: 'rect' | 'circle' | 'star';
}

export const WhatsNewModal: React.FC<WhatsNewModalProps> = ({
  announcement,
  brandName = 'MIAPPHN',
  isPreview = false,
  onDismiss,
  onRemindLater,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isClosing, setIsClosing] = useState(false);

  const themeKey: SaaSAnnouncementAccentTheme =
    announcement.accentTheme && THEME_MAP[announcement.accentTheme]
      ? announcement.accentTheme
      : 'emerald';
  const theme = THEME_MAP[themeKey];
  const features = announcement.features || [];

  const triggerClose = (callback: () => void) => {
    setIsClosing(true);
    window.setTimeout(callback, 200);
  };

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        triggerClose(onRemindLater || onDismiss);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onDismiss, onRemindLater]);

  // Lightweight 60fps confetti / sparkle burst canvas (respects prefers-reduced-motion)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const cx = canvas.width / 2;
    const cy = Math.min(canvas.height * 0.34, 290);
    const colors = theme.particleColors;
    const shapes: Particle['shape'][] = ['rect', 'circle', 'star'];

    const particles: Particle[] = Array.from({ length: 68 }, (_, i) => {
      const angle = (Math.PI * 2 * i) / 68 + (Math.random() - 0.5) * 0.4;
      const speed = 2.6 + Math.random() * 6.8;
      return {
        x: cx + (Math.random() - 0.5) * 60,
        y: cy + (Math.random() - 0.5) * 30,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 3.6 - Math.random() * 2.5,
        size: 4 + Math.random() * 5.5,
        color: colors[i % colors.length],
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.16,
        alpha: 1,
        shape: shapes[i % shapes.length],
      };
    });

    const startTime = performance.now();
    const duration = 4200;

    const drawStar = (c: CanvasRenderingContext2D, r: number) => {
      c.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        c.lineTo(Math.cos(a + Math.PI / 4) * (r * 0.38), Math.sin(a + Math.PI / 4) * (r * 0.38));
      }
      c.closePath();
      c.fill();
    };

    const tick = (now: number) => {
      const elapsed = now - startTime;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= 0.985;
        p.vy += 0.14;
        p.rotation += p.vRot;
        const lifeFade = Math.max(0, 1 - elapsed / duration);
        p.alpha = lifeFade;

        if (p.alpha <= 0.01) continue;
        ctx.save();
        ctx.globalAlpha = p.alpha * 0.92;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;

        if (p.shape === 'rect') {
          ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65);
        } else if (p.shape === 'circle') {
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.45, 0, Math.PI * 2);
          ctx.fill();
        } else {
          drawStar(ctx, p.size * 0.85);
        }
        ctx.restore();
      }

      if (elapsed < duration) {
        rafId = requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [theme.particleColors]);

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="whats-new-title"
      className={`fixed inset-0 w-screen h-[100dvh] z-[9990] flex items-center justify-center p-3 sm:p-6 overflow-y-auto transition-opacity duration-200 ${
        isClosing ? 'opacity-0' : 'opacity-100'
      }`}
    >
      {/* Full-viewport Backdrop */}
      <div
        className="fixed inset-0 w-screen h-[100dvh] bg-slate-950/75 backdrop-blur-md"
        onClick={() => triggerClose(onRemindLater || onDismiss)}
        aria-hidden="true"
      />

      {/* Full-viewport Confetti / Sparkle Burst Canvas */}
      <canvas
        ref={canvasRef}
        className="fixed inset-0 w-screen h-[100dvh] pointer-events-none z-[9991]"
        aria-hidden="true"
      />

      {/* Centered Card */}
      <div
        className={`relative z-[9992] w-full max-w-lg rounded-3xl bg-white shadow-2xl border border-white/40 overflow-hidden my-auto transform transition-all duration-300 ${
          isClosing ? 'scale-95 opacity-0 translate-y-2' : 'whatsnew-card-enter'
        }`}
      >
        {/* Preview Ribbon */}
        {isPreview && (
          <div className="bg-slate-900 text-amber-300 px-4 py-1.5 text-[11px] font-bold flex items-center justify-center gap-1.5 border-b border-white/10">
            <Eye className="w-3.5 h-3.5 shrink-0" />
            <span>Vista previa · Así lo verán tus clientes al abrir la app</span>
          </div>
        )}

        {/* Animated Gradient Header */}
        <div className={`relative bg-gradient-to-br ${theme.gradientHeader} px-5 sm:px-7 pt-6 pb-6 text-white overflow-hidden`}>
          {/* Ambient drifting glow orbs */}
          <div className="absolute -top-12 -right-12 w-40 h-40 rounded-full bg-white/15 blur-2xl whatsnew-orb-float" />
          <div className="absolute -bottom-10 -left-10 w-36 h-36 rounded-full bg-amber-300/20 blur-2xl whatsnew-orb-float-slow" />

          <button
            type="button"
            onClick={() => triggerClose(onRemindLater || onDismiss)}
            aria-label="Cerrar anuncio"
            className="absolute top-3.5 right-3.5 p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="relative flex flex-col items-center text-center">
            <div className="relative mb-3.5">
              <div className={`absolute inset-0 rounded-2xl ${theme.glowBg} blur-xl animate-pulse`} />
              <div className="relative w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-white/20 border border-white/35 backdrop-blur-md flex items-center justify-center shadow-lg whatsnew-rocket-float">
                <Rocket className="w-7 h-7 sm:w-8 sm:h-8 text-white drop-shadow-sm" />
              </div>
              <Sparkles className="w-5 h-5 text-amber-300 absolute -top-2 -right-2 whatsnew-sparkle-spin" />
            </div>

            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/18 border border-white/25 text-[11px] font-bold tracking-wide uppercase mb-2.5">
              <Sparkles className="w-3 h-3 text-amber-300" />
              <span>{announcement.versionLabel || `Novedades en ${brandName}`}</span>
            </div>

            <h2
              id="whats-new-title"
              className="text-xl sm:text-2xl font-black tracking-tight leading-tight text-white drop-shadow-xs"
            >
              {announcement.title}
            </h2>

            <p className="mt-2 text-xs sm:text-sm text-white/90 leading-relaxed max-w-md">
              {announcement.message}
            </p>
          </div>
        </div>

        {/* Features Showcase Body */}
        <div className="px-5 sm:px-7 py-5 max-h-[50vh] overflow-y-auto bg-white">
          {features.length > 0 ? (
            <div className="space-y-2.5">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 mb-2">
                Qué hay de nuevo para tu negocio
              </div>
              {features.map((feat, idx) => (
                <div
                  key={`${feat.title}-${idx}`}
                  style={{ animationDelay: `${140 + idx * 90}ms` }}
                  className={`whatsnew-feature-enter flex items-start gap-3 p-3 rounded-2xl bg-slate-50/80 border ${theme.featureBorder} transition-colors`}
                >
                  <div
                    className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 text-base shadow-2xs ${theme.featureIconBg}`}
                  >
                    {feat.emoji ? (
                      <span aria-hidden="true">{feat.emoji}</span>
                    ) : (
                      <CheckCircle2 className="w-4 h-4" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs sm:text-sm font-extrabold text-slate-900 leading-snug">
                      {feat.title}
                    </div>
                    {feat.description && (
                      <p className="text-[11px] sm:text-xs text-slate-600 mt-0.5 leading-relaxed">
                        {feat.description}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className={`p-3.5 rounded-2xl border flex items-center gap-3 text-xs font-semibold ${theme.badgeBg}`}>
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>Ya tienes activadas estas mejoras en tu cuenta. ¡Aprovéchalas hoy mismo!</span>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 sm:px-7 py-4 bg-slate-50 border-t border-slate-100 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2">
          {!isPreview && onRemindLater && (
            <button
              type="button"
              onClick={() => triggerClose(onRemindLater)}
              className="h-10 px-4 rounded-xl text-xs font-bold text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 transition-colors cursor-pointer"
            >
              Ver más tarde
            </button>
          )}
          <button
            type="button"
            onClick={() => triggerClose(onDismiss)}
            className={`h-10 px-5 rounded-xl text-xs sm:text-sm font-extrabold text-white shadow-md transition-all cursor-pointer inline-flex items-center justify-center gap-1.5 active:scale-95 ${theme.buttonBg}`}
          >
            <span>{isPreview ? 'Cerrar vista previa' : announcement.ctaLabel || '¡Genial, empezar!'}</span>
            {!isPreview && <ArrowRight className="w-4 h-4 shrink-0" />}
          </button>
        </div>
      </div>

      {/* Inline keyframes scoped cleanly for the modal */}
      <style>{`
        @keyframes whatsnewCardEnter {
          0% { opacity: 0; transform: scale(0.88) translateY(20px); }
          65% { opacity: 1; transform: scale(1.015) translateY(-2px); }
          100% { opacity: 1; transform: scale(1) translateY(0); }
        }
        @keyframes whatsnewFeatureEnter {
          0% { opacity: 0; transform: translateX(-14px); }
          100% { opacity: 1; transform: translateX(0); }
        }
        @keyframes whatsnewRocketFloat {
          0%, 100% { transform: translateY(0) rotate(-3deg); }
          50% { transform: translateY(-6px) rotate(3deg); }
        }
        @keyframes whatsnewOrbFloat {
          0%, 100% { transform: translate(0, 0) scale(1); }
          50% { transform: translate(-10px, 10px) scale(1.08); }
        }
        @keyframes whatsnewSparkleSpin {
          0%, 100% { transform: scale(1) rotate(0deg); opacity: 0.9; }
          50% { transform: scale(1.22) rotate(22deg); opacity: 1; }
        }
        .whatsnew-card-enter {
          animation: whatsnewCardEnter 0.48s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
        .whatsnew-feature-enter {
          opacity: 0;
          animation: whatsnewFeatureEnter 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
        .whatsnew-rocket-float {
          animation: whatsnewRocketFloat 3.2s ease-in-out infinite;
        }
        .whatsnew-orb-float {
          animation: whatsnewOrbFloat 6s ease-in-out infinite;
        }
        .whatsnew-orb-float-slow {
          animation: whatsnewOrbFloat 8s ease-in-out infinite reverse;
        }
        .whatsnew-sparkle-spin {
          animation: whatsnewSparkleSpin 2.4s ease-in-out infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .whatsnew-card-enter,
          .whatsnew-feature-enter,
          .whatsnew-rocket-float,
          .whatsnew-orb-float,
          .whatsnew-orb-float-slow,
          .whatsnew-sparkle-spin {
            animation: none !important;
            opacity: 1 !important;
            transform: none !important;
          }
        }
      `}</style>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
};
