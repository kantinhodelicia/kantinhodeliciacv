import React, { useState, useEffect, useRef, useCallback, useLayoutEffect } from 'react';
import { supabase } from '../lib/supabase';
import { X, Gamepad2, Play, Trophy, RotateCcw, Pizza, Flame, Beer, Star, ChevronUp, ChevronDown, ChevronLeft, ChevronRight, Maximize, Minimize, Pause } from 'lucide-react';

interface Props {
  onClose: () => void;
}

interface Particle {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
}

interface FloatingText {
  id: number;
  x: number;
  y: number;
  text: string;
  life: number;
}

type FoodType = 'NORMAL' | 'CHILI' | 'DRINK' | 'GOLDEN';

interface FoodItem {
  x: number;
  y: number;
  type: FoodType;
}

interface Point { x: number; y: number }

const CELL = 20;           // px lógicos por célula
const DESKTOP_COLS = 20;   // computador: grelha 20 x 20
const DESKTOP_ROWS = 20;
const PODIUM_SHOW_MS = 7000;
const PODIUM_FADE_MS = 500;

interface PodiumEntry { id?: string; player_name: string; score: number }

const readStoredName = () => {
  try {
    return (localStorage.getItem('kd_player_name') || localStorage.getItem('kd_checkout_name') || '').trim().slice(0, 30);
  } catch {
    return '';
  }
};

const fetchTopScores = async (limit = 3): Promise<PodiumEntry[] | null> => {
  try {
    const { data, error } = await supabase
      .from('game_scores')
      .select('id, player_name, score')
      .order('score', { ascending: false })
      .order('created_at', { ascending: true })
      .limit(limit);
    if (error || !data) return null;
    return data as PodiumEntry[];
  } catch {
    return null;
  }
};

const TARGET_CELL_PX = 18; // telemóvel: tamanho de célula desejado (a grelha adapta-se ao ecrã)
const START_SPEED = 130;

const FOOD_EMOJI: Record<FoodType, string> = {
  NORMAL: '🍕',
  CHILI: '🌶️',
  DRINK: '🥤',
  GOLDEN: '⭐',
};
const FOOD_COLOR: Record<FoodType, string> = {
  NORMAL: '#ef4444',
  CHILI: '#f97316',
  DRINK: '#3b82f6',
  GOLDEN: '#fbbf24',
};

const GameModal: React.FC<Props> = ({ onClose }) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isGameOver, setIsGameOver] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [score, setScore] = useState(0);
  const [isNewRecord, setIsNewRecord] = useState(false);
  // Pódio (top 3) mostrado discretamente ao abrir o jogo, durante 7 s
  const [podium, setPodium] = useState<PodiumEntry[] | null>(null);
  const [podiumLoaded, setPodiumLoaded] = useState(false);
  const [podiumVisible, setPodiumVisible] = useState(false);
  const [podiumFading, setPodiumFading] = useState(false);
  // Envio da pontuação para o pódio
  const [playerName, setPlayerName] = useState(readStoredName);
  const [submitState, setSubmitState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const submittedRef = useRef(false);
  const mountedRef = useRef(true);

  const loadPodium = async () => {
    const rows = await fetchTopScores(3);
    if (!mountedRef.current) return;
    if (rows) setPodium(rows);
    setPodiumLoaded(true);
  };

  useEffect(() => {
    mountedRef.current = true;
    loadPodium();
    return () => { mountedRef.current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Ao entrar no jogo: 7 s visível, depois desvanece e desaparece (temporizadores limpos ao fechar)
  useEffect(() => {
    if (!podiumLoaded) return;
    setPodiumVisible(true);
    setPodiumFading(false);
    const t1 = window.setTimeout(() => setPodiumFading(true), PODIUM_SHOW_MS);
    const t2 = window.setTimeout(() => setPodiumVisible(false), PODIUM_SHOW_MS + PODIUM_FADE_MS);
    return () => { window.clearTimeout(t1); window.clearTimeout(t2); };
  }, [podiumLoaded]);

  const [highScore, setHighScore] = useState(() => {
    try {
      const saved = parseInt(localStorage.getItem('kd_snake_highscore') || '0', 10);
      return Number.isFinite(saved) && saved > 0 ? saved : 0;
    } catch {
      return 0;
    }
  });
  const [isFullscreen, setIsFullscreen] = useState(false);
  // Telemóvel/tablet (toque): sem setas no ecrã, ecrã inteiro. Computador (rato): setas no ecrã.
  const [isTouchLayout, setIsTouchLayout] = useState(() =>
    typeof window !== 'undefined' && !!window.matchMedia &&
    (window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 768)
  );
  const [boardPx, setBoardPx] = useState({ w: 300, h: 300 });
  const [grid, setGrid] = useState({ cols: DESKTOP_COLS, rows: DESKTOP_ROWS });
  const gridRef = useRef({ cols: DESKTOP_COLS, rows: DESKTOP_ROWS });
  const isPlayingRef = useRef(false);
  isPlayingRef.current = isPlaying;
  const [isCaliente, setIsCaliente] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boardAreaRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<HTMLDivElement>(null);
  const bgCanvasRef = useRef<(HTMLCanvasElement & { __key?: string }) | null>(null);
  const gameLoopRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(0);
  const speedRef = useRef(START_SPEED);
  const shakeRef = useRef(0);
  const isCalienteRef = useRef(false);
  const pausedRef = useRef(false);
  const prevSnakeRef = useRef<Point[]>([]);
  const progressRef = useRef(1);
  const scoreRef = useRef(0);

  const touchStartRef = useRef<{x: number, y: number} | null>(null);

  const makeInitialSnake = (): Point[] => {
    const cx = Math.floor(gridRef.current.cols / 2);
    const cy = Math.floor(gridRef.current.rows / 2);
    return [{ x: cx, y: cy }, { x: cx, y: cy + 1 }, { x: cx, y: cy + 2 }];
  };
  const snakeRef = useRef<Point[]>([{ x: 10, y: 10 }, { x: 10, y: 11 }, { x: 10, y: 12 }]);
  const foodRef = useRef<FoodItem>({ x: 5, y: 5, type: 'NORMAL' });
  const directionRef = useRef<Point>({ x: 0, y: -1 });

  // Buffer de input para evitar suicídio por giro rápido
  const inputQueueRef = useRef<Point[]>([]);

  const particlesRef = useRef<Particle[]>([]);
  const floatingTextsRef = useRef<FloatingText[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  // Temporizadores do modo Caliente, limpos ao recomeçar, perder ou fechar o jogo
  const calienteTimersRef = useRef<{ id: number; endsAt: number; remaining: number }[]>([]);

  const clearCalienteTimers = () => {
    calienteTimersRef.current.forEach(t => window.clearTimeout(t.id));
    calienteTimersRef.current = [];
  };

  const scheduleCalienteEnd = (t: { id: number; endsAt: number; remaining: number }) => {
    t.endsAt = Date.now() + t.remaining;
    t.id = window.setTimeout(() => {
      calienteTimersRef.current = calienteTimersRef.current.filter(x => x !== t);
      if (calienteTimersRef.current.length === 0) {
        isCalienteRef.current = false;
        setIsCaliente(false);
        speedRef.current = Math.min(START_SPEED, speedRef.current + 30);
      }
    }, t.remaining);
  };

  // Pausa: o jogo pára e os temporizadores do Caliente ficam congelados
  const pauseGame = useCallback(() => {
    if (pausedRef.current) return;
    pausedRef.current = true;
    const now = Date.now();
    calienteTimersRef.current.forEach(t => {
      window.clearTimeout(t.id);
      t.remaining = Math.max(0, t.endsAt - now);
    });
    setIsPaused(true);
  }, []);

  const resumeGame = useCallback(() => {
    if (!pausedRef.current) return;
    pausedRef.current = false;
    calienteTimersRef.current.forEach(scheduleCalienteEnd);
    lastTimeRef.current = performance.now();
    setIsPaused(false);
  }, []);

  useEffect(() => () => {
    calienteTimersRef.current.forEach(t => window.clearTimeout(t.id));
    calienteTimersRef.current = [];
    audioCtxRef.current?.close().catch(() => {});
    audioCtxRef.current = null;
  }, []);

  // Bloqueia o scroll / puxar-para-atualizar da página por trás enquanto o jogo está aberto
  useEffect(() => {
    const body = document.body;
    const html = document.documentElement;
    const prev = {
      bodyOverflow: body.style.overflow,
      htmlOverflow: html.style.overflow,
      bodyOverscroll: body.style.overscrollBehavior,
      htmlOverscroll: html.style.overscrollBehavior,
    };
    body.style.overflow = 'hidden';
    html.style.overflow = 'hidden';
    body.style.overscrollBehavior = 'none';
    html.style.overscrollBehavior = 'none';
    return () => {
      body.style.overflow = prev.bodyOverflow;
      html.style.overflow = prev.htmlOverflow;
      body.style.overscrollBehavior = prev.bodyOverscroll;
      html.style.overscrollBehavior = prev.htmlOverscroll;
    };
  }, []);

  // Pausa quando a app vai para segundo plano
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && isPlaying) pauseGame();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [isPlaying, pauseGame]);

  // Estado do ecrã inteiro (botão opcional)
  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia('(pointer: coarse)');
    const update = () => setIsTouchLayout(mq.matches || window.innerWidth < 768);
    update();
    mq.addEventListener?.('change', update);
    window.addEventListener('resize', update);
    return () => { mq.removeEventListener?.('change', update); window.removeEventListener('resize', update); };
  }, []);

  useEffect(() => {
    const onFs = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // Tamanho do tabuleiro: ocupa o espaço livre.
  // Computador: quadrado 20x20. Telemóvel: grelha retangular com células quadradas do mesmo tamanho,
  // escolhida fora do jogo (não muda a meio de uma partida).
  useLayoutEffect(() => {
    const el = boardAreaRef.current;
    if (!el) return;
    const measure = () => {
      const cs = getComputedStyle(el);
      const w = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const ctrl = controlsRef.current;
      const ctrlH = ctrl ? ctrl.getBoundingClientRect().height + 12 : 0;
      const h = el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - ctrlH;
      const availW = Math.floor(w) - 6;
      const availH = Math.floor(h) - 6;
      if (availW <= 0 || availH <= 0) return;
      let g = gridRef.current;
      if (!isTouchLayout) {
        g = { cols: DESKTOP_COLS, rows: DESKTOP_ROWS };
        const side = Math.max(200, Math.min(availW, availH, 560));
        setBoardPx({ w: side, h: side });
      } else {
        if (!isPlayingRef.current) {
          g = {
            cols: Math.max(12, Math.min(30, Math.round(availW / TARGET_CELL_PX))),
            rows: Math.max(12, Math.min(48, Math.round(availH / TARGET_CELL_PX))),
          };
        }
        const cell = Math.min(availW / g.cols, availH / g.rows);
        setBoardPx({ w: Math.floor(cell * g.cols), h: Math.floor(cell * g.rows) });
      }
      if (g.cols !== gridRef.current.cols || g.rows !== gridRef.current.rows) {
        gridRef.current = g;
        setGrid(g);
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    if (controlsRef.current) ro.observe(controlsRef.current);
    window.addEventListener('resize', measure);
    return () => { ro.disconnect(); window.removeEventListener('resize', measure); };
  }, [isPlaying, isGameOver, isTouchLayout]);

  const playSound = (type: 'eat' | 'powerup' | 'death') => {
    try {
      if (!audioCtxRef.current) audioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') ctx.resume();

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      if (type === 'eat') {
        osc.frequency.setValueAtTime(440, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.1);
        gain.gain.setValueAtTime(0.1, ctx.currentTime);
        gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.1);
        osc.start(); osc.stop(ctx.currentTime + 0.1);
      } else if (type === 'powerup') {
        osc.type = 'square';
        osc.frequency.setValueAtTime(220, ctx.currentTime);
        osc.frequency.linearRampToValueAtTime(660, ctx.currentTime + 0.3);
        gain.gain.setValueAtTime(0.1, ctx.currentTime);
        gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.3);
        osc.start(); osc.stop(ctx.currentTime + 0.3);
      } else {
        osc.frequency.setValueAtTime(150, ctx.currentTime);
        osc.frequency.linearRampToValueAtTime(50, ctx.currentTime + 0.5);
        gain.gain.setValueAtTime(0.2, ctx.currentTime);
        gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.5);
        osc.start(); osc.stop(ctx.currentTime + 0.5);
      }
    } catch (e) {
      console.warn("Audio Context error:", e);
    }
  };

  const createParticles = (x: number, y: number, color: string, count = 8) => {
    for (let i = 0; i < count; i++) {
      particlesRef.current.push({
        id: Math.random(),
        x: x * CELL + CELL / 2,
        y: y * CELL + CELL / 2,
        vx: (Math.random() - 0.5) * 8,
        vy: (Math.random() - 0.5) * 8,
        life: 1.0,
        color
      });
    }
  };

  const addFloatingText = (x: number, y: number, text: string) => {
    floatingTextsRef.current.push({
      id: Math.random(),
      x: x * CELL,
      y: y * CELL,
      text,
      life: 1.0
    });
  };

  const spawnFood = useCallback((currentSnake: Point[]): FoodItem => {
    let newFood = { x: 5, y: 5 };
    let guard = 0;
    do {
      newFood = {
        x: Math.floor(Math.random() * gridRef.current.cols),
        y: Math.floor(Math.random() * gridRef.current.rows)
      };
      guard++;
    } while (guard < 500 && currentSnake.some(p => p.x === newFood.x && p.y === newFood.y));

    const rand = Math.random();
    let type: FoodType = 'NORMAL';
    if (rand > 0.95) type = 'GOLDEN';
    else if (rand > 0.88) type = 'CHILI';
    else if (rand > 0.82) type = 'DRINK';

    return { ...newFood, type };
  }, []);

  const startGame = () => {
    submittedRef.current = false;
    setSubmitState('idle');
    const initialSnake = makeInitialSnake();
    snakeRef.current = initialSnake.map(p => ({ ...p }));
    prevSnakeRef.current = snakeRef.current.map(p => ({ ...p }));
    progressRef.current = 1;
    directionRef.current = { x: 0, y: -1 };
    inputQueueRef.current = [];
    foodRef.current = spawnFood(initialSnake);
    scoreRef.current = 0;
    setScore(0);
    speedRef.current = START_SPEED;
    isCalienteRef.current = false;
    setIsCaliente(false);
    setIsGameOver(false);
    setIsNewRecord(false);
    shakeRef.current = 0;
    pausedRef.current = false;
    setIsPaused(false);
    setIsPlaying(true);
    particlesRef.current = [];
    floatingTextsRef.current = [];
    clearCalienteTimers();
    lastTimeRef.current = performance.now();
  };

  const toggleFullScreen = () => {
    const el = document.documentElement;
    if (!document.fullscreenElement) {
      if (el.requestFullscreen) {
        el.requestFullscreen().catch(() => {});
      } else if ((el as any).webkitRequestFullscreen) {
        (el as any).webkitRequestFullscreen();
      }
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen();
      } else if ((document as any).webkitExitFullscreen) {
        (document as any).webkitExitFullscreen();
      }
    }
  };

  const highScoreRef = useRef(highScore);
  highScoreRef.current = highScore;

  const handleGameOver = useCallback(() => {
    shakeRef.current = 25;
    playSound('death');
    setIsPlaying(false);
    setIsGameOver(true);
    isCalienteRef.current = false;
    setIsCaliente(false);
    clearCalienteTimers();
    pausedRef.current = false;
    setIsPaused(false);
    const finalScore = scoreRef.current;
    if (finalScore > highScoreRef.current) {
      setIsNewRecord(true);
      setHighScore(finalScore);
      try { localStorage.setItem('kd_snake_highscore', finalScore.toString()); } catch { /* sem armazenamento */ }
    } else {
      setIsNewRecord(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Handler de Teclado
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { onClose(); return; }
      if (!isPlaying) return;
      if (e.key === ' ' || e.key === 'p' || e.key === 'P') {
        e.preventDefault();
        if (pausedRef.current) resumeGame(); else pauseGame();
        return;
      }
      let nextDir: Point | null = null;
      switch (e.key) {
        case 'ArrowUp': case 'w': case 'W': nextDir = { x: 0, y: -1 }; break;
        case 'ArrowDown': case 's': case 'S': nextDir = { x: 0, y: 1 }; break;
        case 'ArrowLeft': case 'a': case 'A': nextDir = { x: -1, y: 0 }; break;
        case 'ArrowRight': case 'd': case 'D': nextDir = { x: 1, y: 0 }; break;
      }

      if (nextDir) {
        e.preventDefault(); // evita que as setas façam scroll à página por trás
        if (pausedRef.current) return;
        // Evita duplicatas na fila e giros 180 imediatos baseados no último item da fila ou direção atual
        const lastInQueue = inputQueueRef.current[inputQueueRef.current.length - 1] || directionRef.current;
        if (nextDir.x !== -lastInQueue.x || nextDir.y !== -lastInQueue.y) {
          if (inputQueueRef.current.length < 3) { // Limita buffer para evitar "lag" de comando
            inputQueueRef.current.push(nextDir);
          }
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPlaying, onClose, pauseGame, resumeGame]);

  // Fundo do tabuleiro pré-desenhado (xadrez subtil), só refeito quando muda o modo Caliente
  const getBackground = (caliente: boolean) => {
    const { cols, rows } = gridRef.current;
    const bw = cols * CELL, bh = rows * CELL;
    const key = (caliente ? 'hot' : 'normal') + cols + 'x' + rows;
    let bg = bgCanvasRef.current;
    if (bg && bg.__key === key) return bg;
    bg = document.createElement('canvas') as HTMLCanvasElement & { __key?: string };
    bg.width = bw;
    bg.height = bh;
    bg.__key = key;
    const c = bg.getContext('2d');
    if (c) {
      c.fillStyle = caliente ? '#1a0505' : '#020617';
      c.fillRect(0, 0, bw, bh);
      c.fillStyle = caliente ? 'rgba(127, 29, 29, 0.22)' : 'rgba(30, 41, 59, 0.45)';
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          if ((x + y) % 2 === 0) c.fillRect(x * CELL, y * CELL, CELL, CELL);
        }
      }
      const rad = Math.max(bw, bh);
      const g = c.createRadialGradient(bw / 2, bh / 2, rad * 0.35, bw / 2, bh / 2, rad * 0.75);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(0,0,0,0.45)');
      c.fillStyle = g;
      c.fillRect(0, 0, bw, bh);
    }
    bgCanvasRef.current = bg;
    return bg;
  };

  // Ciclo do jogo: lógica a passo fixo + desenho suave (interpolado) a cada frame
  useEffect(() => {
    if (!isPlaying || !canvasRef.current) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const update = (): boolean => {
      if (inputQueueRef.current.length > 0) {
        directionRef.current = inputQueueRef.current.shift()!;
      }

      const snake = snakeRef.current;
      prevSnakeRef.current = snake;
      const dir = directionRef.current;
      const head = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };

      const eats = head.x === foodRef.current.x && head.y === foodRef.current.y;
      // A cauda sai da célula neste passo (se não comer), por isso não conta como colisão
      const body = eats ? snake : snake.slice(0, -1);

      const { cols, rows } = gridRef.current;
      if (head.x < 0 || head.x >= cols || head.y < 0 || head.y >= rows ||
          body.some(p => p.x === head.x && p.y === head.y)) {
        handleGameOver();
        return false;
      }

      const newSnake = [head, ...snake];

      if (eats) {
        const foodType = foodRef.current.type;
        let points = 10;
        const color = FOOD_COLOR[foodType];

        if (foodType === 'GOLDEN') {
          points = 100;
          playSound('powerup');
          shakeRef.current = 15;
          addFloatingText(head.x, head.y, "DOURADA! +100");
        } else if (foodType === 'CHILI') {
          points = 20;
          isCalienteRef.current = true;
          setIsCaliente(true);
          speedRef.current = 70;
          playSound('powerup');
          addFloatingText(head.x, head.y, "CALIENTE! x2");
          const t = { id: 0, endsAt: 0, remaining: 6000 };
          scheduleCalienteEnd(t);
          calienteTimersRef.current.push(t);
        } else if (foodType === 'DRINK') {
          points = 5;
          speedRef.current = Math.min(180, speedRef.current + 25);
          addFloatingText(head.x, head.y, "RELAX... +5");
          playSound('eat');
        } else {
          playSound('eat');
          addFloatingText(head.x, head.y, "+10");
        }

        const gained = isCalienteRef.current ? points * 2 : points;
        scoreRef.current += gained;
        setScore(scoreRef.current);
        createParticles(head.x, head.y, color, 12);
        foodRef.current = spawnFood(newSnake);
      } else {
        newSnake.pop();
      }

      snakeRef.current = newSnake;
      return true;
    };

    const roundedRect = (x: number, y: number, w: number, h: number, r: number) => {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    };

    const draw = (now: number) => {
      const scale = canvas.width / (gridRef.current.cols * CELL) || 1;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.save();

      if (shakeRef.current > 0) {
        const s = shakeRef.current;
        ctx.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
        if (!pausedRef.current) shakeRef.current = Math.max(0, s - 1.2);
      }

      const caliente = isCalienteRef.current;
      ctx.drawImage(getBackground(caliente), 0, 0);

      // Comida (emoji com halo suave, sem filtros por frame)
      const food = foodRef.current;
      const fcx = food.x * CELL + CELL / 2;
      const fcy = food.y * CELL + CELL / 2;
      const pulse = 1 + Math.sin(now / 220) * 0.08;
      ctx.fillStyle = FOOD_COLOR[food.type];
      ctx.globalAlpha = 0.2;
      ctx.beginPath();
      ctx.arc(fcx, fcy, CELL * 0.66 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.35;
      ctx.beginPath();
      ctx.arc(fcx, fcy, CELL * 0.46 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.font = `${Math.round(CELL * 0.95)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(FOOD_EMOJI[food.type], fcx, fcy + 1);

      // Cobra: posições interpoladas entre o passo anterior e o atual
      const snake = snakeRef.current;
      const prev = prevSnakeRef.current;
      const t = Math.min(1, progressRef.current);
      const pts = snake.map((p, i) => {
        const from = prev[i] ?? prev[prev.length - 1] ?? p;
        return {
          x: (from.x + (p.x - from.x) * t) * CELL + CELL / 2,
          y: (from.y + (p.y - from.y) * t) * CELL + CELL / 2,
        };
      });

      const n = pts.length;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      // Contorno escuro para destacar do fundo
      ctx.strokeStyle = caliente ? '#450a0a' : '#052e16';
      ctx.lineWidth = CELL * 0.86;
      ctx.beginPath();
      pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      if (n === 1) ctx.lineTo(pts[0].x + 0.1, pts[0].y);
      ctx.stroke();
      // Corpo em gradiente (cabeça clara, cauda escura), um segmento de cada vez
      for (let i = n - 1; i >= 1; i--) {
        const k = n > 1 ? i / (n - 1) : 0;
        if (caliente) {
          ctx.strokeStyle = `rgb(${Math.round(239 - 70 * k)},${Math.round(68 - 40 * k)},${Math.round(68 - 40 * k)})`;
        } else {
          ctx.strokeStyle = `rgb(${Math.round(74 - 52 * k)},${Math.round(222 - 120 * k)},${Math.round(128 - 75 * k)})`;
        }
        ctx.lineWidth = CELL * 0.72 * (1 - 0.25 * k);
        ctx.beginPath();
        ctx.moveTo(pts[i].x, pts[i].y);
        ctx.lineTo(pts[i - 1].x, pts[i - 1].y);
        ctx.stroke();
      }

      // Cabeça com olhos virados para a direção
      const hd = pts[0];
      const dir = directionRef.current;
      ctx.fillStyle = caliente ? '#fca5a5' : '#86efac';
      roundedRect(hd.x - CELL * 0.46, hd.y - CELL * 0.46, CELL * 0.92, CELL * 0.92, CELL * 0.34);
      ctx.fill();
      ctx.strokeStyle = caliente ? '#7f1d1d' : '#14532d';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      const side = { x: -dir.y, y: dir.x };
      const eyeFwd = CELL * 0.14;
      const eyeSide = CELL * 0.2;
      for (const sgn of [-1, 1]) {
        const ex = hd.x + dir.x * eyeFwd + side.x * eyeSide * sgn;
        const ey = hd.y + dir.y * eyeFwd + side.y * eyeSide * sgn;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ex, ey, CELL * 0.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(ex + dir.x * CELL * 0.05, ey + dir.y * CELL * 0.05, CELL * 0.075, 0, Math.PI * 2);
        ctx.fill();
      }
      // Língua
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(hd.x + dir.x * CELL * 0.45, hd.y + dir.y * CELL * 0.45);
      ctx.lineTo(hd.x + dir.x * CELL * 0.68, hd.y + dir.y * CELL * 0.68);
      ctx.stroke();

      // Partículas
      const particles = particlesRef.current;
      for (let idx = particles.length - 1; idx >= 0; idx--) {
        const p = particles[idx];
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.2, 0, Math.PI * 2);
        ctx.fill();
        if (!pausedRef.current) {
          p.x += p.vx;
          p.y += p.vy;
          p.vy += 0.1;
          p.life -= 0.03;
          if (p.life <= 0) particles.splice(idx, 1);
        }
      }
      ctx.globalAlpha = 1.0;

      // Textos flutuantes
      const texts = floatingTextsRef.current;
      ctx.font = 'bold 15px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      for (let idx = texts.length - 1; idx >= 0; idx--) {
        const ft = texts[idx];
        const bw = gridRef.current.cols * CELL;
        const tx = Math.min(bw - 55, Math.max(55, ft.x + CELL / 2));
        ctx.lineWidth = 3;
        ctx.strokeStyle = `rgba(2, 6, 23, ${Math.max(0, ft.life) * 0.8})`;
        ctx.strokeText(ft.text, tx, ft.y);
        ctx.fillStyle = `rgba(255, 255, 255, ${Math.max(0, ft.life)})`;
        ctx.fillText(ft.text, tx, ft.y);
        if (!pausedRef.current) {
          ft.y -= 0.9;
          ft.life -= 0.018;
          if (ft.life <= 0) texts.splice(idx, 1);
        }
      }

      ctx.restore();
    };

    let stopped = false;
    const loop = (timestamp: number) => {
      if (stopped) return;
      gameLoopRef.current = requestAnimationFrame(loop);
      if (pausedRef.current) {
        lastTimeRef.current = timestamp;
        draw(timestamp);
        return;
      }
      let elapsed = timestamp - lastTimeRef.current;
      // Evita saltos grandes (ex.: separador bloqueado)
      if (elapsed > 1000) { lastTimeRef.current = timestamp; elapsed = 0; }
      let steps = 0;
      while (elapsed >= speedRef.current && steps < 3) {
        lastTimeRef.current += speedRef.current;
        elapsed -= speedRef.current;
        steps++;
        if (!update()) {
          stopped = true;
          if (gameLoopRef.current) cancelAnimationFrame(gameLoopRef.current);
          draw(timestamp);
          return;
        }
      }
      progressRef.current = Math.min(1, Math.max(0, (timestamp - lastTimeRef.current) / speedRef.current));
      draw(timestamp);
    };

    gameLoopRef.current = requestAnimationFrame(loop);
    return () => { stopped = true; if (gameLoopRef.current) cancelAnimationFrame(gameLoopRef.current); };
  }, [isPlaying, spawnFood, handleGameOver]);

  // Resolução do canvas ajustada ao tamanho no ecrã (nítido em ecrãs retina)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const px = Math.round(boardPx.w * dpr);
    const py = Math.round(boardPx.h * dpr);
    if (canvas.width !== px) canvas.width = px;
    if (canvas.height !== py) canvas.height = py;
  }, [boardPx, grid, isPlaying, isGameOver]);

  const setDirection = (x: number, y: number) => {
    if (!isPlaying || pausedRef.current) return;
    const lastInQueue = inputQueueRef.current[inputQueueRef.current.length - 1] || directionRef.current;
    if (x !== -lastInQueue.x || y !== -lastInQueue.y) {
      if (inputQueueRef.current.length < 3) {
        inputQueueRef.current.push({ x, y });
      }
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    const target = e.target as HTMLElement | null;
    if (target && target.closest('button')) { touchStartRef.current = null; return; }
    touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!touchStartRef.current) return;
    const diffX = e.changedTouches[0].clientX - touchStartRef.current.x;
    const diffY = e.changedTouches[0].clientY - touchStartRef.current.y;
    touchStartRef.current = null;
    if (Math.abs(diffX) < 24 && Math.abs(diffY) < 24) {
      if (pausedRef.current) resumeGame();
      return;
    }
    if (Math.abs(diffX) > Math.abs(diffY)) setDirection(diffX > 0 ? 1 : -1, 0);
    else setDirection(0, diffY > 0 ? 1 : -1);
  };

  const submitScore = async () => {
    if (submittedRef.current || submitState === 'saving') return;
    const name = playerName.trim().slice(0, 30);
    if (name.length < 1) {
      setSubmitState('error');
      return;
    }
    submittedRef.current = true; // impede envio duplo na mesma partida
    setSubmitState('saving');
    try { localStorage.setItem('kd_player_name', name); } catch { /* sem armazenamento */ }
    try {
      const { error } = await supabase
        .from('game_scores')
        .insert({ player_name: name, score: Math.max(0, Math.min(100000, Math.round(score))) });
      if (error) throw error;
      if (!mountedRef.current) return;
      setSubmitState('saved');
      await loadPodium();
    } catch {
      submittedRef.current = false; // permite tentar de novo se falhou
      if (mountedRef.current) setSubmitState('error');
    }
  };

  const dpadBtn = "w-14 h-14 rounded-2xl bg-slate-800/80 border border-slate-700 text-slate-200 flex items-center justify-center active:bg-red-600 active:text-white active:scale-95 transition-transform touch-none select-none shadow-lg";
  const pressDir = (x: number, y: number) => (e: React.PointerEvent) => { e.preventDefault(); setDirection(x, y); };

  return (
    <div
      className={`fixed inset-0 z-[450] overscroll-none ${isTouchLayout ? '' : 'flex items-center justify-center p-6'}`}
      role="dialog"
      aria-modal="true"
      aria-label="Jogo Pizza Snake Arcade"
      style={{ overscrollBehavior: 'none' }}
    >
      <div className={`absolute inset-0 ${isTouchLayout ? 'bg-slate-950' : 'bg-black/90 backdrop-blur-xl'}`} onClick={onClose}></div>

      <div
        className={`relative overflow-hidden flex flex-col bg-slate-950 transition-colors duration-300 ${isTouchLayout ? 'w-full h-[100dvh]' : `h-[min(94vh,900px)] w-[min(92vw,600px)] rounded-[32px] border ${isCaliente ? 'border-red-600 shadow-[0_0_80px_rgba(220,38,38,0.4)]' : 'border-slate-800 shadow-2xl'}`}`}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        style={{
          touchAction: 'none',
          paddingTop: 'env(safe-area-inset-top)',
          paddingBottom: 'env(safe-area-inset-bottom)',
          paddingLeft: 'env(safe-area-inset-left)',
          paddingRight: 'env(safe-area-inset-right)',
        }}
      >
        {/* Cabeçalho */}
        <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-2 md:px-5 md:py-3 bg-slate-900/70 border-b border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className={`w-10 h-10 shrink-0 rounded-xl flex items-center justify-center shadow-lg bg-red-600 ${isCaliente ? 'animate-pulse' : ''}`}>
              <Gamepad2 className="text-white w-5 h-5" />
            </div>
            <div className="flex flex-col min-w-0">
              <h2 className="font-black text-[13px] min-[370px]:text-base md:text-xl tracking-tight text-white uppercase italic leading-tight whitespace-nowrap">
                Pizza Snake <span className="text-red-500">Arcade</span>
              </h2>
              <div className="flex items-center gap-2">
                <span className="flex items-center gap-1 text-[12px] font-black text-yellow-400 uppercase tracking-wider whitespace-nowrap">
                  <Trophy className="w-3.5 h-3.5" /> Recorde: {highScore}
                </span>
                {isCaliente && (
                  <span className="text-[12px] font-black text-orange-400 uppercase tracking-wider animate-pulse whitespace-nowrap">🔥 x2</span>
                )}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={toggleFullScreen}
              aria-label={isFullscreen ? 'Sair do ecrã inteiro' : 'Ecrã inteiro'}
              title={isFullscreen ? 'Sair do ecrã inteiro' : 'Ecrã inteiro'}
              className="w-11 h-11 bg-slate-800/70 hover:bg-slate-700 rounded-xl flex items-center justify-center text-slate-300 active:scale-95 transition-transform"
            >
              {isFullscreen ? <Minimize className="w-5 h-5" /> : <Maximize className="w-5 h-5" />}
            </button>
            <button
              onClick={onClose}
              aria-label="Fechar jogo"
              className="w-11 h-11 bg-slate-800/70 hover:bg-red-600 hover:text-white rounded-xl flex items-center justify-center text-slate-300 active:scale-95 transition-transform"
            >
              <X className="w-6 h-6" />
            </button>
          </div>
        </div>

        {/* Pontuação */}
        <div className="shrink-0 flex items-center justify-center gap-2 px-3 pt-2">
            {isPlaying && (
              <button
                onClick={() => (pausedRef.current ? resumeGame() : pauseGame())}
                aria-label={isPaused ? 'Continuar jogo' : 'Pausar jogo'}
                className="w-11 h-11 bg-slate-800/70 hover:bg-slate-700 rounded-xl flex items-center justify-center text-slate-200 active:scale-95 transition-transform"
              >
                {isPaused ? <Play className="w-5 h-5 fill-current" /> : <Pause className="w-5 h-5 fill-current" />}
              </button>
            )}
          <div className="flex items-baseline gap-2 bg-slate-900 border border-slate-800 rounded-2xl px-4 py-1.5">
            <span className="text-[12px] font-black text-slate-400 uppercase tracking-widest">Pontos</span>
            <span
              key={score}
              className={`text-2xl font-black tabular-nums leading-none inline-block ${isCaliente ? 'text-red-400' : 'text-white'}`}
              style={{ animation: score > 0 ? 'kdScorePop 280ms ease-out' : undefined }}
            >
              {score}
            </span>
          </div>
          <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-2xl px-4 py-2">
            <span className="text-[12px] font-black text-slate-400 uppercase tracking-widest">Estado</span>
            {isPaused ? (
              <span className="text-[13px] font-black text-yellow-400">EM PAUSA</span>
            ) : isCaliente ? (
              <span className="text-[13px] font-black text-orange-400 animate-pulse">A ARDER!</span>
            ) : (
              <span className="text-[13px] font-black text-emerald-400">{isPlaying ? 'A JOGAR' : isGameOver ? 'FIM' : 'PRONTO'}</span>
            )}
          </div>
        </div>

        {/* Tabuleiro */}
        <div ref={boardAreaRef} className={`flex-1 min-h-0 w-full flex flex-col items-center justify-center gap-3 ${isTouchLayout ? 'px-1 py-1' : 'px-6 py-2'}`}>
          <div
            className={`relative touch-none rounded-2xl transition-shadow duration-300 ${isCaliente ? 'shadow-[0_0_0_3px_#7f1d1d,0_0_36px_rgba(220,38,38,0.45)]' : 'shadow-[0_0_0_3px_#1e293b,0_0_30px_rgba(220,38,38,0.18)]'}`}
            style={{ width: boardPx.w, height: boardPx.h, touchAction: 'none' }}
          >
            <canvas
              ref={canvasRef}
              width={grid.cols * CELL}
              height={grid.rows * CELL}
              className="w-full h-full bg-slate-950 rounded-2xl block"
              aria-label="Tabuleiro do jogo"
            />

            {!isPlaying && !isGameOver && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/85 backdrop-blur-sm rounded-2xl z-10 p-3 text-center overflow-hidden">
                <div className="text-4xl mb-1" aria-hidden="true">🍕</div>
                <h3 className="text-xl font-black text-white uppercase italic tracking-tight mb-2">Pizza Snake</h3>
                <div className="grid grid-cols-2 gap-1.5 w-full max-w-[320px] mb-3">
                  <div className="flex items-center gap-2 bg-slate-900/90 px-2 py-1.5 rounded-xl border border-slate-800 text-left">
                    <Pizza className="w-5 h-5 shrink-0 text-orange-400" aria-hidden="true" />
                    <span className="text-[12px] font-bold text-slate-300 leading-tight">Pizza +10</span>
                  </div>
                  <div className="flex items-center gap-2 bg-slate-900/90 px-2 py-1.5 rounded-xl border border-slate-800 text-left">
                    <Flame className="w-5 h-5 shrink-0 text-orange-500" aria-hidden="true" />
                    <span className="text-[12px] font-bold text-slate-300 leading-tight">Malagueta: rápido e pontos x2</span>
                  </div>
                  <div className="flex items-center gap-2 bg-slate-900/90 px-2 py-1.5 rounded-xl border border-slate-800 text-left">
                    <Beer className="w-5 h-5 shrink-0 text-blue-400" aria-hidden="true" />
                    <span className="text-[12px] font-bold text-slate-300 leading-tight">Bebida: abranda +5</span>
                  </div>
                  <div className="flex items-center gap-2 bg-slate-900/90 px-2 py-1.5 rounded-xl border border-yellow-500/30 text-left">
                    <Star className="w-5 h-5 shrink-0 text-yellow-400 fill-yellow-400" aria-hidden="true" />
                    <span className="text-[12px] font-bold text-yellow-300 leading-tight">Estrela dourada +100</span>
                  </div>
                </div>
                <button
                  onClick={startGame}
                  className="bg-red-600 hover:bg-red-500 text-white font-black px-8 min-h-[52px] rounded-2xl shadow-xl shadow-red-900/40 flex items-center gap-3 uppercase tracking-[0.15em] text-sm active:scale-95 transition-transform"
                >
                  <Play className="w-5 h-5 fill-current" /> Jogar agora
                </button>
                <p className="mt-2 text-[12px] font-bold text-slate-400 flex items-center gap-1">
                  <Trophy className="w-3.5 h-3.5 text-yellow-400" /> O teu recorde: {highScore}
                </p>
              </div>
            )}

            {isPlaying && isPaused && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/80 backdrop-blur-sm rounded-2xl z-20 p-4 text-center">
                <Pause className="w-10 h-10 text-yellow-400 mb-2" />
                <h3 className="text-2xl font-black text-white uppercase italic tracking-tight mb-4">Em pausa</h3>
                <button
                  onClick={resumeGame}
                  className="bg-red-600 hover:bg-red-500 text-white font-black px-8 min-h-[52px] rounded-2xl shadow-xl shadow-red-900/40 flex items-center gap-3 uppercase tracking-[0.15em] text-sm active:scale-95 transition-transform"
                >
                  <Play className="w-5 h-5 fill-current" /> Continuar
                </button>
                <p className="mt-3 text-[12px] font-bold text-slate-400">Toca no tabuleiro para continuar</p>
              </div>
            )}

            {isGameOver && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/90 backdrop-blur-sm rounded-2xl z-20 p-3 text-center overflow-hidden">
                {isNewRecord && (
                  <div className="flex items-center gap-1.5 text-[13px] font-black text-yellow-300 uppercase tracking-widest mb-1 animate-bounce">
                    <Trophy className="w-4 h-4" /> Novo recorde! 🎉
                  </div>
                )}
                <h3 className="text-5xl font-black text-red-500 mb-3 uppercase tracking-tighter italic">Cabo!</h3>
                <div className={`bg-slate-900 px-8 py-3 rounded-2xl mb-2 border ${isNewRecord ? 'border-yellow-400/60 shadow-[0_0_24px_rgba(250,204,21,0.25)]' : 'border-slate-800'}`}>
                  <p className="text-slate-400 text-[12px] font-black uppercase tracking-[0.25em]">Pontuação final</p>
                  <p className="text-5xl font-black text-white leading-none tabular-nums mt-1">{score}</p>
                </div>
                <p className="text-[13px] font-bold text-yellow-400 flex items-center gap-1 mb-4">
                  <Trophy className="w-4 h-4" /> Recorde: {highScore}
                </p>
                {score > 0 && (
                  <div className="w-full max-w-[320px] mb-3">
                    {submitState === 'saved' ? (
                      <p className="min-h-[44px] flex items-center justify-center gap-2 text-[13px] font-black text-emerald-400" role="status">
                        <Trophy className="w-4 h-4" /> Guardado no pódio!
                      </p>
                    ) : (
                      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); submitScore(); }}>
                        <input
                          type="text"
                          value={playerName}
                          onChange={(e) => { setPlayerName(e.target.value.slice(0, 30)); if (submitState === 'error') setSubmitState('idle'); }}
                          maxLength={30}
                          placeholder="O teu nome"
                          aria-label="O teu nome para o pódio"
                          autoComplete="nickname"
                          className="flex-1 min-w-0 min-h-[44px] bg-slate-900 border border-slate-700 rounded-xl px-3 text-[14px] text-white placeholder:text-slate-500 focus:outline-none focus:border-yellow-500/60"
                        />
                        <button
                          type="submit"
                          disabled={submitState === 'saving'}
                          className="shrink-0 min-h-[44px] px-3 bg-yellow-500 hover:bg-yellow-400 disabled:opacity-60 text-slate-950 font-black rounded-xl text-[12px] uppercase tracking-wider active:scale-95 transition-transform"
                        >
                          {submitState === 'saving' ? 'A guardar…' : 'Entrar no pódio'}
                        </button>
                      </form>
                    )}
                    {submitState === 'error' && (
                      <p className="mt-1.5 text-[12px] font-bold text-red-300" role="alert">
                        {playerName.trim().length < 1 ? 'Escreve o teu nome para entrar no pódio.' : 'Não foi possível guardar agora. Tenta outra vez.'}
                      </p>
                    )}
                  </div>
                )}
                <div className="flex gap-3">
                  <button
                    onClick={startGame}
                    className="bg-red-600 hover:bg-red-500 text-white font-black px-5 min-h-[52px] rounded-2xl shadow-xl shadow-red-900/40 flex items-center gap-2 uppercase tracking-wider text-[13px] active:scale-95 transition-transform"
                  >
                    <RotateCcw className="w-4 h-4" /> Recomeçar
                  </button>
                  <button
                    onClick={onClose}
                    className="bg-slate-800 text-white border border-slate-700 font-black px-5 min-h-[52px] rounded-2xl uppercase tracking-wider text-[13px] hover:bg-slate-700 active:scale-95 transition-transform"
                  >
                    Sair
                  </button>
                </div>
              </div>
            )}
          </div>

        {/* Controlos: setas no ecrã só no computador; no telemóvel joga-se deslizando o dedo */}
        {!isTouchLayout && (
          <div ref={controlsRef} className="shrink-0 flex flex-col items-center px-3 min-h-[124px] justify-center">
            {isPlaying ? (
              <div className="grid grid-cols-3 gap-1.5" aria-label="Controlos de direção">
                <span />
                <button className={dpadBtn} aria-label="Cima" onPointerDown={pressDir(0, -1)}><ChevronUp className="w-7 h-7" /></button>
                <span />
                <button className={dpadBtn} aria-label="Esquerda" onPointerDown={pressDir(-1, 0)}><ChevronLeft className="w-7 h-7" /></button>
                <button className={dpadBtn} aria-label="Baixo" onPointerDown={pressDir(0, 1)}><ChevronDown className="w-7 h-7" /></button>
                <button className={dpadBtn} aria-label="Direita" onPointerDown={pressDir(1, 0)}><ChevronRight className="w-7 h-7" /></button>
              </div>
            ) : (
              <p className="text-[12px] font-bold text-slate-400 uppercase tracking-widest text-center py-2">
                Usa as setas do teclado ou os botões para jogar
              </p>
            )}
          </div>
        )}

        </div>
        {isTouchLayout && !isPlaying && (
          <p className="shrink-0 text-[12px] font-bold text-slate-400 uppercase tracking-widest text-center py-2">
            Desliza o dedo no ecrã para jogar
          </p>
        )}
        {/* Pódio discreto no fundo, 7 s ao entrar no jogo */}
        {podiumVisible && podiumLoaded && !isGameOver && (
          <div
            className="pointer-events-none absolute left-0 right-0 z-30 flex justify-center px-3 transition-opacity duration-500"
            style={{
              bottom: isTouchLayout ? 'calc(10px + env(safe-area-inset-bottom))' : '10px',
              opacity: podiumFading ? 0 : 1,
            }}
            aria-live="polite"
            data-testid="game-podium"
          >
            <div className="max-w-full flex items-center gap-2.5 px-4 py-1.5 min-h-[36px] rounded-full bg-slate-950/85 backdrop-blur-md border border-yellow-500/25 shadow-lg text-[12px] font-bold text-slate-300">
              {podium && podium.length > 0 ? (
                <>
                  <span className="flex items-center gap-1 min-w-0">
                    <span aria-hidden="true">🏆</span>
                    <span className="text-yellow-400/90 font-black">1.º</span>
                    <span className="truncate max-w-[110px] text-slate-100">{podium[0].player_name}</span>
                    <span className="text-slate-400 whitespace-nowrap">{podium[0].score}</span>
                  </span>
                  {podium[1] && (
                    <span className="flex items-center gap-1 min-w-0 text-slate-400 border-l border-slate-700 pl-2.5">
                      <span className="font-black text-slate-300">2.º</span>
                      <span className="truncate max-w-[70px]">{podium[1].player_name}</span>
                      <span className="whitespace-nowrap">{podium[1].score}</span>
                    </span>
                  )}
                  {podium[2] && (
                    <span className="hidden min-[360px]:flex items-center gap-1 min-w-0 text-slate-400 border-l border-slate-700 pl-2.5">
                      <span className="font-black text-slate-300">3.º</span>
                      <span className="truncate max-w-[70px]">{podium[2].player_name}</span>
                      <span className="whitespace-nowrap">{podium[2].score}</span>
                    </span>
                  )}
                </>
              ) : (
                <span className="flex items-center gap-1.5 text-slate-400">
                  <span aria-hidden="true">🏆</span> Sê o 1.º no pódio!
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      <style>{`@keyframes kdScorePop { 0% { transform: scale(1); } 40% { transform: scale(1.35); } 100% { transform: scale(1); } }`}</style>
    </div>
  );
};

export default GameModal;
