import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

interface Props {
  onOpenGame: () => void;
  hidden?: boolean;
}

const SHOW_MS = 7000;
const FADE_MS = 500;

// Pódio discreto no fundo do site: mostra o 1.º lugar durante 7 s e desaparece sozinho.
const GamePodiumBanner: React.FC<Props> = ({ onOpenGame, hidden }) => {
  const [top, setTop] = useState<{ player_name: string; score: number } | null>(null);
  const [fading, setFading] = useState(false);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data, error } = await supabase
          .from('game_scores')
          .select('player_name, score')
          .order('score', { ascending: false })
          .order('created_at', { ascending: true })
          .limit(1);
        if (cancelled || error || !data || data.length === 0) return;
        setTop({ player_name: String(data[0].player_name ?? ''), score: Number(data[0].score) || 0 });
      } catch {
        /* sem pódio: não mostra nada */
      }
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!top) return;
    const t1 = window.setTimeout(() => setFading(true), SHOW_MS);
    const t2 = window.setTimeout(() => setGone(true), SHOW_MS + FADE_MS);
    return () => { window.clearTimeout(t1); window.clearTimeout(t2); };
  }, [top]);

  if (!top || gone || hidden) return null;

  return (
    <div
      className="fixed left-0 right-0 z-[45] flex justify-center pointer-events-none px-3 transition-opacity duration-500"
      style={{
        bottom: 'calc(112px + env(safe-area-inset-bottom))',
        opacity: fading ? 0 : 1,
      }}
      aria-live="polite"
    >
      <button
        type="button"
        onClick={onOpenGame}
        aria-label={`Pódio do jogo: 1.º lugar ${top.player_name} com ${top.score} pontos. Abrir o jogo`}
        className={`pointer-events-auto max-w-[calc(100vw-160px)] min-h-[44px] flex items-center gap-2 px-4 rounded-full bg-slate-950/80 backdrop-blur-md border border-yellow-500/25 shadow-lg text-[12px] font-bold text-slate-300 active:scale-95 transition-transform ${fading ? 'pointer-events-none' : ''}`}
      >
        <span aria-hidden="true">🏆</span>
        <span className="text-yellow-400/90 font-black">1.º</span>
        <span className="truncate max-w-[140px] text-slate-200">{top.player_name}</span>
        <span className="text-slate-500">·</span>
        <span className="whitespace-nowrap text-slate-300">{top.score} pts</span>
      </button>
    </div>
  );
};

export default GamePodiumBanner;
