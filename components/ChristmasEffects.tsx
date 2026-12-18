import React, { useEffect, useMemo, useState } from 'react';

/**
 * Efeitos de Natal do Kantinho Delícia (só no site dos clientes).
 *
 * Para desligar depois das festas: mudar CHRISTMAS_ENABLED para false
 * (ou passar enabled={false}). Nada mais precisa de ser alterado.
 */
export const CHRISTMAS_ENABLED = true;

interface OverlayProps {
  /** Pausa/esconde os efeitos (ex.: jogo ou painel admin abertos). */
  paused?: boolean;
  enabled?: boolean;
}

const useIsDesktop = () => {
  const [desktop, setDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 768px)').matches : false
  );
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = () => setDesktop(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return desktop;
};

// Números pseudo-aleatórios determinísticos (mesmo aspeto em cada render).
const rand = (seed: number) => {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
};

const CSS = [
  '.kd-xmas-snow{position:fixed;inset:0;z-index:20;pointer-events:none;overflow:hidden;contain:strict}',
  '.kd-xmas-flake{position:absolute;top:-16px;border-radius:50%;background:radial-gradient(circle at 35% 35%,#fff 0%,rgba(255,255,255,.85) 45%,rgba(226,236,255,.35) 100%);box-shadow:0 0 6px rgba(255,255,255,.35);will-change:transform;animation-name:kdXmasFall;animation-timing-function:linear;animation-iteration-count:infinite}',
  '.kd-xmas-flake.s{filter:blur(.4px)}',
  '@keyframes kdXmasFall{0%{transform:translate3d(0,-4vh,0)}25%{transform:translate3d(var(--sw),26vh,0)}50%{transform:translate3d(calc(var(--sw) * -0.6),54vh,0)}75%{transform:translate3d(var(--sw),80vh,0)}100%{transform:translate3d(0,108vh,0)}}',
  '.kd-xmas-lights{position:absolute;top:0;left:0;right:0;height:34px;z-index:21;pointer-events:none}',
  '.kd-xmas-lights svg{display:block;width:100%;height:100%;overflow:visible}',
  '.kd-xmas-bulb{animation:kdXmasTwinkle 2.6s ease-in-out infinite}',
  '@keyframes kdXmasTwinkle{0%,100%{opacity:.55}50%{opacity:1}}',
  '.kd-xmas-glow{opacity:.55;animation:kdXmasGlow 2.6s ease-in-out infinite}',
  '@keyframes kdXmasGlow{0%,100%{opacity:.25}50%{opacity:.7}}',
  '.kd-xmas-greet-wrap{position:relative;z-index:10;display:flex;justify-content:center;margin-top:-76px;margin-bottom:44px;padding:0 16px;pointer-events:none}',
  '.kd-xmas-greet{display:inline-flex;align-items:center;gap:8px;height:32px;padding:0 14px;border-radius:999px;background:linear-gradient(180deg,rgba(15,23,42,.82),rgba(2,6,23,.78));backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);border:1px solid rgba(250,204,21,.38);box-shadow:0 0 0 1px rgba(220,38,38,.18),0 6px 22px rgba(0,0,0,.35),0 0 18px rgba(250,204,21,.10);font-size:12px;line-height:1;font-weight:800;letter-spacing:.14em;text-transform:uppercase;color:#fde68a;white-space:nowrap}',
  '.kd-xmas-greet .sep{color:#f87171;font-weight:900}',
  '.kd-xmas-greet .ico{font-size:13px;letter-spacing:0}',
  '.kd-xmas-greet .red{color:#fca5a5}',
  '@media (min-width:768px){.kd-xmas-greet-wrap{margin-top:-84px;margin-bottom:52px}.kd-xmas-greet{height:34px;font-size:13px;padding:0 18px}}',
  '@media (max-width:359px){.kd-xmas-greet{letter-spacing:.08em;gap:6px;padding:0 10px}}',
  '@media (prefers-reduced-motion:reduce){.kd-xmas-snow{display:none}.kd-xmas-bulb,.kd-xmas-glow{animation:none}.kd-xmas-bulb{opacity:.9}}',
].join('\n');

const BULB_COLORS = [
  { core: '#fcd34d', glow: '#f59e0b' }, // dourado
  { core: '#f87171', glow: '#dc2626' }, // vermelho rubi
  { core: '#6ee7b7', glow: '#059669' }, // verde esmeralda
  { core: '#fff7e6', glow: '#fde68a' }, // branco quente
];

/** Luzinhas de Natal ao longo do topo. */
const FairyLights: React.FC<{ desktop: boolean }> = ({ desktop }) => {
  const W = 1200;
  const bulbs = desktop ? 30 : 13;
  const sag = desktop ? 9 : 11;
  const step = W / bulbs;
  const pts = useMemo(() => {
    const arr: { x: number; y: number; i: number }[] = [];
    const seg = desktop ? 5 : 4;
    for (let i = 0; i < bulbs; i++) {
      const x = step * (i + 0.5);
      // Fio com pequenas curvas pendentes entre pontos de fixação.
      const t = ((i + 0.5) % seg) / seg;
      const y = 2 + Math.sin(Math.PI * t) * sag;
      arr.push({ x, y, i });
    }
    return arr;
  }, [bulbs, step, sag, desktop]);

  const wire = useMemo(() => {
    let d = 'M 0 2';
    const seg = desktop ? 5 : 4;
    const span = step * seg;
    for (let x = 0; x < W; x += span) {
      d += ' Q ' + (x + span / 2) + ' ' + (2 + sag * 2) + ' ' + (x + span) + ' 2';
    }
    return d;
  }, [desktop, step, sag]);

  return (
    <div className="kd-xmas-lights" aria-hidden="true">
      <svg viewBox={'0 0 ' + W + ' 34'} preserveAspectRatio="none">
        <path d={wire} fill="none" stroke="rgba(148,163,184,.45)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
      </svg>
      {/* Lâmpadas em HTML para ficarem redondas (o SVG estica na horizontal). */}
      {pts.map(({ x, y, i }) => {
        const c = BULB_COLORS[i % BULB_COLORS.length];
        const delay = (-(rand(i + 1) * 2.6)).toFixed(2);
        const left = (x / W) * 100 + '%';
        return (
          <React.Fragment key={i}>
            <span
              className="kd-xmas-glow"
              style={{
                position: 'absolute', left, top: y + 9, width: 20, height: 20,
                marginLeft: -10, marginTop: -10, borderRadius: '50%',
                background: 'radial-gradient(circle,' + c.glow + '99 0%,transparent 70%)',
                animationDelay: delay + 's',
              }}
            />
            <span style={{ position: 'absolute', left, top: y, width: 1, height: 5, background: 'rgba(148,163,184,.6)' }} />
            <span
              className="kd-xmas-bulb"
              style={{
                position: 'absolute', left, top: y + 4, width: 7, height: 10, marginLeft: -3.5,
                borderRadius: '45% 45% 50% 50%',
                background: 'radial-gradient(circle at 40% 30%,#fff 0%,' + c.core + ' 45%,' + c.glow + ' 100%)',
                boxShadow: '0 0 8px 1px ' + c.glow + 'cc',
                animationDelay: delay + 's',
              }}
            />
          </React.Fragment>
        );
      })}
    </div>
  );
};

/** Neve suave a cair. */
const Snow: React.FC<{ desktop: boolean }> = ({ desktop }) => {
  const count = desktop ? 38 : 24;
  const flakes = useMemo(() => {
    return Array.from({ length: count }, (_, i) => {
      const r1 = rand(i + 11), r2 = rand(i + 101), r3 = rand(i + 211), r4 = rand(i + 307), r5 = rand(i + 401);
      const size = 2 + r3 * (desktop ? 4 : 3.5);
      const dur = 11 + r2 * 10;
      return {
        left: (r1 * 100).toFixed(2),
        size: size.toFixed(1),
        dur: dur.toFixed(1),
        delay: (-r4 * dur).toFixed(1),
        opacity: (0.28 + r5 * 0.4).toFixed(2),
        sway: ((r5 - 0.5) * 60).toFixed(0),
        soft: size < 3.2,
      };
    });
  }, [count, desktop]);

  return (
    <div className="kd-xmas-snow" aria-hidden="true">
      {flakes.map((f, i) => (
        <span
          key={i}
          className={'kd-xmas-flake' + (f.soft ? ' s' : '')}
          style={{
            left: f.left + '%',
            width: f.size + 'px',
            height: f.size + 'px',
            opacity: Number(f.opacity),
            animationDuration: f.dur + 's',
            animationDelay: f.delay + 's',
            ['--sw' as any]: f.sway + 'px',
          }}
        />
      ))}
    </div>
  );
};

/** Neve + luzinhas (camadas fixas, não bloqueiam cliques). */
const ChristmasEffects: React.FC<OverlayProps> = ({ paused = false, enabled = CHRISTMAS_ENABLED }) => {
  const desktop = useIsDesktop();
  if (!enabled || paused) return null;
  return (
    <>
      <style>{CSS}</style>
      <Snow desktop={desktop} />
      <FairyLights desktop={desktop} />
    </>
  );
};

/** Saudação discreta de Natal, colocada no espaço livre abaixo do título. */
export const ChristmasGreeting: React.FC<{ enabled?: boolean }> = ({ enabled = CHRISTMAS_ENABLED }) => {
  if (!enabled) return null;
  return (
    <div className="kd-xmas-greet-wrap">
      <style>{CSS}</style>
      <div className="kd-xmas-greet" role="note" aria-label="Boas Festas, Feliz Natal">
        <span className="ico" aria-hidden="true">✨</span>
        <span>Boas Festas</span>
        <span className="sep" aria-hidden="true">•</span>
        <span className="red">Feliz Natal</span>
        <span className="ico" aria-hidden="true">🎄</span>
      </div>
    </div>
  );
};

export default ChristmasEffects;
