
import React, { useState, useRef, useEffect } from 'react';
import { X, Maximize, Volume2, VolumeX, Send, Users, Activity, Radio, ChefHat, Loader2, Sparkles } from 'lucide-react';
import Hls from 'hls.js';

interface Props {
  streamUrl: string;
  scheduledStartTime?: string;
  onClose: () => void;
}

interface ChatMessage {
  role: 'user' | 'chef';
  text: string;
  timestamp: string;
}

interface FloatingReaction {
  id: number;
  emoji: string;
  left: number;
}

const REACTION_EMOJIS = ['🍕', '❤️', '🔥', '😋', '👏', '🎉'];
const QUICK_QUESTIONS = ['Qual a pizza mais pedida?', 'Têm promoção hoje?', 'Quanto tempo de entrega?'];

const LiveModal: React.FC<Props> = ({ streamUrl, scheduledStartTime, onClose }) => {
  const playlistUrls = React.useMemo(() => {
    try {
      if (streamUrl.trim().startsWith('[')) {
        return JSON.parse(streamUrl) as string[];
      }
    } catch {}
    return [streamUrl];
  }, [streamUrl]);

  const [playlistIndex, setPlaylistIndex] = useState(0);

  // Derive the active URL reliably
  const currentActiveUrl = playlistUrls[playlistIndex] || '';

  const [loadError, setLoadError] = useState(!currentActiveUrl);
  const [isVideoReady, setIsVideoReady] = useState(false);

  useEffect(() => {
    setPlaylistIndex(0);
    setLoadError(!playlistUrls[0]);
    setIsVideoReady(false);
  }, [streamUrl]);

  useEffect(() => {
     // Quando muda ativamente de episódio, força o reset do erro
     if (currentActiveUrl) {
         setLoadError(false);
     }
  }, [currentActiveUrl]);
  const [isBuffering, setIsBuffering] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    { role: 'chef', text: 'Bem-vindo ao Kantinho Live! O que vamos preparar hoje?', timestamp: 'Agora' }
  ]);
  const [inputText, setInputText] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);
  const [viewers, setViewers] = useState(Math.floor(Math.random() * 40) + 12);

  // Audio states
  const [volume, setVolume] = useState(0.8);
  const [isMuted, setIsMuted] = useState(true);

  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const isYouTube = React.useMemo(() => {
    return currentActiveUrl.includes('youtube.com') || currentActiveUrl.includes('youtu.be');
  }, [currentActiveUrl]);

  useEffect(() => {
    let hls: Hls | null = null;
    const video = videoRef.current;

    if (!isYouTube && video && currentActiveUrl) {
      setLoadError(false);
      const isHlsUrl = currentActiveUrl.toLowerCase().includes('.m3u8') || currentActiveUrl.toLowerCase().includes('.m3u');

      if (Hls.isSupported() && isHlsUrl) {
        hls = new Hls({ startLevel: -1 });
        hls.loadSource(currentActiveUrl);
        hls.attachMedia(video);
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          setIsVideoReady(true);
          setIsBuffering(false);
          video.play().catch(() => {});
        });
        hls.on(Hls.Events.ERROR, (e, data) => {
          if (data.fatal) {
            console.error('HLS error:', data);
            setLoadError(true);
          }
        });
      } else {
        video.src = currentActiveUrl;
        video.load();
        video.onloadeddata = () => setIsVideoReady(true);
      }
    }

    return () => {
      if (hls) {
        hls.destroy();
      }
    };
  }, [currentActiveUrl, isYouTube]);

  const getYouTubeEmbedUrl = (url: string) => {
    let videoId = '';

    if (url.includes('youtu.be/')) {
      videoId = url.split('youtu.be/')[1].split('?')[0];
    } else if (url.includes('youtube.com/watch')) {
      const match = url.match(/[?&]v=([^&]+)/);
      if (match) videoId = match[1];
    } else if (url.includes('youtube.com/embed/')) {
      videoId = url.split('embed/')[1].split('?')[0];
    }

    // Se for uma lista de reprodução, deve avançar pelos capítulos em vez de repetir o 1º
    const listMatch = url.match(/[?&]list=([^&]+)/);
    if (listMatch) {
      const listId = listMatch[1];
      const explicitVideo = videoId ? `/${videoId}` : '/videoseries'; // Correção: Playlists sem vídeo inicial precisam de /videoseries
      return `https://www.youtube.com/embed${explicitVideo}?list=${listId}&autoplay=1&mute=${isMuted ? 1 : 0}&controls=0&modestbranding=1`;
    }

    // Apenas 1 vídeo, então faz loop infinito para a Live nunca cair
    return `https://www.youtube.com/embed/${videoId}?autoplay=1&mute=${isMuted ? 1 : 0}&controls=0&modestbranding=1&loop=1&playlist=${videoId}`;
  };

  // Sincronia de Master Clock (Otimizada)
  useEffect(() => {
    if (!scheduledStartTime || !isVideoReady || !videoRef.current) return;

    const syncWithClock = () => {
      const video = videoRef.current;
      if (!video || !video.duration || video.duration === Infinity || isBuffering) return;

      const startTime = new Date(scheduledStartTime).getTime();
      const now = Date.now();
      const elapsed = (now - startTime) / 1000;

      if (elapsed > 0) {
        const targetTime = elapsed % video.duration;
        // Tolerância aumentada para 3s para evitar stuttering (travamentos de seek)
        if (Math.abs(video.currentTime - targetTime) > 3.0) {
          video.currentTime = targetTime;
          if (video.paused) video.play().catch(() => {});
        }
      }
    };

    const interval = setInterval(syncWithClock, 5000);
    return () => clearInterval(interval);
  }, [scheduledStartTime, isVideoReady, isBuffering]);

  // Pequena variação do nº de espectadores para dar sensação de "ao vivo".
  useEffect(() => {
    const t = setInterval(() => {
      setViewers(v => Math.max(8, v + (Math.floor(Math.random() * 5) - 2)));
    }, 7000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.volume = volume;
      videoRef.current.muted = isMuted;
    }
  }, [volume, isMuted]);

  const handleCanPlay = () => {
    if (videoRef.current && scheduledStartTime) {
      const startTime = new Date(scheduledStartTime).getTime();
      const elapsed = (Date.now() - startTime) / 1000;
      if (elapsed > 0 && videoRef.current.duration) {
         videoRef.current.currentTime = elapsed % videoRef.current.duration;
      }
    }
    setIsVideoReady(true);
    setIsBuffering(false);
    videoRef.current?.play().catch(() => {});
  };

  const sendMessage = async (raw: string) => {
    const userMsg = raw.trim();
    if (!userMsg || isTyping) return;

    setInputText('');
    setMessages(prev => [...prev, {
      role: 'user',
      text: userMsg,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    }]);

    setIsTyping(true);

    try {
      // A chave do Gemini fica no servidor (api/gemini.js).
      const res = await fetch('/api/gemini', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: userMsg })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro no chef');

      setMessages(prev => [...prev, {
        role: 'chef',
        text: data.text || "Mamma mia!",
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      }]);
    } catch (error) {
      console.error("Gemini Error:", error);
    } finally {
      setIsTyping(false);
    }
  };

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    sendMessage(inputText);
  };

  const triggerReaction = (emoji: string) => {
    const id = Date.now() + Math.random();
    setReactions(prev => [...prev, { id, emoji, left: Math.random() * 80 + 10 }]);
    setTimeout(() => {
      setReactions(prev => prev.filter(r => r.id !== id));
    }, 3000);
  };

  const toggleFullScreen = () => {
    if (containerRef.current) {
      const elem = containerRef.current;
      if (elem.requestFullscreen) elem.requestFullscreen();
      else if ((elem as any).webkitRequestFullscreen) (elem as any).webkitRequestFullscreen();
    }
  };

  return (
    <div className="fixed inset-0 z-[600] flex items-center justify-center p-0 sm:p-4 md:p-8">
      <div className="absolute inset-0 bg-black/95 backdrop-blur-2xl" onClick={onClose}></div>

      <div className="relative w-full max-w-7xl h-full sm:h-[88vh] bg-slate-950 border border-white/10 sm:rounded-[36px] overflow-hidden shadow-[0_0_120px_-20px_rgba(249,115,22,0.35)] flex flex-col lg:flex-row animate-in zoom-in duration-500">

        {/* ===== ÁREA DE VÍDEO ===== */}
        <div ref={containerRef} className="flex-1 min-h-0 bg-black relative flex items-center justify-center overflow-hidden">

          {/* Overlay para ativar som */}
          {isMuted && isVideoReady && (
            <div className="absolute inset-0 z-[55] flex items-center justify-center pointer-events-none">
               <button
                 onClick={() => setIsMuted(false)}
                 className="pointer-events-auto group btn-brand px-7 py-4 rounded-[28px] shadow-2xl shadow-orange-900/40 animate-bounce hover:scale-105 transition-all flex items-center gap-3"
               >
                  <Volume2 className="w-7 h-7 text-white" />
                  <span className="text-xs font-black text-white uppercase tracking-widest">Ativar som da Live</span>
               </button>
            </div>
          )}

          {/* Buffering */}
          {isBuffering && (
            <div className="absolute inset-0 z-[54] flex items-center justify-center bg-black/40 backdrop-blur-sm">
               <Loader2 className="w-12 h-12 text-orange-500 animate-spin" />
            </div>
          )}

          {/* Overlays superiores/inferiores */}
          <div className="absolute inset-0 z-20 pointer-events-none p-5 md:p-6 flex flex-col justify-between">
            <div className="flex justify-between items-start gap-3">
              <div className="flex gap-2.5">
                <div className="bg-red-600 px-4 py-1.5 rounded-full flex items-center gap-2 shadow-lg shadow-red-900/40">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white/70"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-white"></span>
                  </span>
                  <span className="text-[10px] font-black text-white uppercase tracking-widest">Ao Vivo</span>
                </div>
                <div className="bg-black/50 backdrop-blur-md px-3.5 py-1.5 rounded-full flex items-center gap-1.5 border border-white/10">
                  <Users className="w-3 h-3 text-orange-400" />
                  <span className="text-[10px] font-black text-white tabular-nums">{viewers}</span>
                </div>
              </div>

              <div className="text-right opacity-90">
                <h1 className="text-xl md:text-2xl font-bold font-crimson text-white leading-none drop-shadow-lg">
                  KANTINHO <span className="text-brand">DELÍCIA</span>
                </h1>
              </div>
            </div>

            <div className="flex justify-between items-end">
              <div className="bg-black/30 backdrop-blur-md px-4 py-3 rounded-2xl border border-white/10">
                <p className="text-[9px] font-black text-orange-400 uppercase tracking-widest flex items-center gap-1.5">
                    <Activity className="w-3 h-3 animate-pulse" /> Sinal estável
                </p>
                <h4 className="text-base md:text-lg font-black text-white italic tracking-tighter uppercase leading-tight">Cozinha <span className="text-brand">ao vivo</span></h4>
              </div>
            </div>
          </div>

          {/* Reações a flutuar */}
          <div className="absolute inset-0 z-30 pointer-events-none overflow-hidden">
            {reactions.map(r => (
              <div key={r.id} className="absolute bottom-24 text-4xl" style={{ left: `${r.left}%`, animation: 'float-up 3s ease-out forwards' }}>
                {r.emoji}
              </div>
            ))}
          </div>

          {/* Player */}
          {!loadError ? (
            isYouTube ? (
              <div className="w-full h-full relative overflow-hidden flex items-center justify-center">
                 <iframe
                   src={getYouTubeEmbedUrl(streamUrl)}
                   title="YouTube"
                   allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                   className="absolute w-[150%] h-[150%] object-cover pointer-events-none scale-110"
                   style={{ border: 'none' }}
                   onLoad={() => setIsVideoReady(true)}
                 />
              </div>
            ) : (
              <video
                ref={videoRef}
                autoPlay
                muted={isMuted}
                loop={playlistUrls.length === 1}
                playsInline
                preload="auto"
                className="w-full h-full object-cover"
                onCanPlay={handleCanPlay}
                onWaiting={() => setIsBuffering(true)}
                onPlaying={() => setIsBuffering(false)}
                onEnded={() => {
                   if (playlistUrls.length > 1) {
                      setPlaylistIndex(prev => (prev + 1) % playlistUrls.length);
                      setIsVideoReady(false);
                      setLoadError(false);
                   }
                }}
                onError={() => {
                   if (!currentActiveUrl.toLowerCase().includes('.m3u8') && !currentActiveUrl.toLowerCase().includes('.m3u')) {
                       setLoadError(true);
                   }
                }}
              />
            )
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-12 text-center bg-gradient-to-b from-slate-900 to-slate-950">
                <div className="w-20 h-20 rounded-full bg-slate-900/60 border border-slate-800 flex items-center justify-center mb-5">
                  <Radio className="w-10 h-10 text-slate-700" />
                </div>
                <h3 className="text-2xl font-black text-white mb-1 uppercase tracking-tighter">Sem sinal de momento</h3>
                <p className="text-sm text-slate-500 font-medium">A transmissão volta já. Fica por aqui!</p>
            </div>
          )}

          {/* Controlos flutuantes (som + reações) */}
          <div className="absolute bottom-5 right-5 z-40 flex flex-col items-center gap-3 pointer-events-auto">
            <div className="flex flex-col items-center gap-3 bg-white/10 backdrop-blur-xl border border-white/10 rounded-full p-2 py-4">
               <div className="h-24 w-10 relative flex items-center justify-center">
                  <input
                    type="range" min="0" max="1" step="0.01" value={volume}
                    onChange={e => setVolume(parseFloat(e.target.value))}
                    aria-label="Volume"
                    className="absolute -rotate-90 w-20 appearance-none bg-slate-700 h-1.5 rounded-full accent-orange-500"
                  />
               </div>
               <button onClick={() => setIsMuted(!isMuted)} aria-label={isMuted ? 'Ativar som' : 'Silenciar'} className="text-white hover:text-orange-400 transition-colors">
                  {isMuted || volume === 0 ? <VolumeX /> : <Volume2 />}
               </button>
            </div>
            <div className="flex flex-col gap-2">
              {REACTION_EMOJIS.slice(0, 3).map(e => (
                <button key={e} onClick={() => triggerReaction(e)} aria-label={`Reagir com ${e}`} className="w-11 h-11 bg-white/10 backdrop-blur-xl border border-white/10 rounded-full text-lg hover:scale-110 hover:bg-white/20 transition-all active:scale-95">{e}</button>
              ))}
            </div>
          </div>
        </div>

        {/* ===== CHAT / COZINHA DIGITAL ===== */}
        <div className="w-full lg:w-[380px] shrink-0 border-t lg:border-t-0 lg:border-l border-white/10 bg-slate-900/40 backdrop-blur-3xl flex flex-col min-h-0 flex-1 lg:flex-none">
          <div className="p-5 border-b border-white/10 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-brand flex items-center justify-center shadow-lg shadow-orange-900/30">
                <ChefHat className="w-5 h-5 text-white" />
              </div>
              <div>
                <h4 className="text-sm font-black text-white uppercase tracking-tight leading-none">Cozinha Digital</h4>
                <p className="text-[10px] font-bold text-orange-400 mt-1 flex items-center gap-1"><Sparkles className="w-3 h-3" /> Pergunte ao chef</p>
              </div>
            </div>
            <div className="flex gap-1">
                <button onClick={toggleFullScreen} aria-label="Ecrã cheio" className="p-2.5 text-slate-500 hover:text-white rounded-xl hover:bg-white/5 transition-colors"><Maximize className="w-5 h-5" /></button>
                <button onClick={onClose} aria-label="Fechar" className="p-2.5 text-slate-500 hover:text-red-500 rounded-xl hover:bg-white/5 transition-colors"><X className="w-6 h-6" /></button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-4 min-h-0">
            {messages.map((m, i) => (
              <div key={i} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'} animate-in fade-in slide-in-from-bottom-1`}>
                <div className={`max-w-[85%] px-4 py-3 rounded-3xl text-sm leading-snug ${m.role === 'user' ? 'bg-brand text-white rounded-tr-md font-medium' : 'bg-slate-800/80 text-slate-200 rounded-tl-md border border-white/5'}`}>
                  {m.text}
                </div>
                <span className="text-[9px] font-black text-slate-600 uppercase mt-1 px-1">{m.timestamp}</span>
              </div>
            ))}

            {isTyping && (
              <div className="flex flex-col items-start animate-in fade-in slide-in-from-bottom-2">
                <div className="p-4 rounded-3xl bg-slate-800/80 rounded-tl-md border border-white/5 flex gap-1.5 w-16 justify-center">
                   <div className="w-2 h-2 bg-orange-400 rounded-full animate-bounce"></div>
                   <div className="w-2 h-2 bg-orange-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></div>
                   <div className="w-2 h-2 bg-orange-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }}></div>
                </div>
                <span className="text-[9px] font-black text-slate-600 uppercase mt-1 px-1">Chef está a escrever...</span>
              </div>
            )}

            <div ref={chatEndRef} />
          </div>

          {/* Sugestões rápidas */}
          {messages.length <= 2 && !isTyping && (
            <div className="px-5 pb-1 flex flex-wrap gap-2">
              {QUICK_QUESTIONS.map(q => (
                <button
                  key={q}
                  onClick={() => sendMessage(q)}
                  className="text-[11px] font-bold text-slate-300 bg-slate-800/60 border border-slate-700 hover:border-orange-500/50 hover:text-white rounded-full px-3 py-1.5 transition-all active:scale-95"
                >
                  {q}
                </button>
              ))}
            </div>
          )}

          <div className="p-5 border-t border-white/10 bg-black/20">
            <form onSubmit={handleSendMessage} className="relative">
              <input
                type="text" value={inputText} onChange={e => setInputText(e.target.value)}
                placeholder="Pergunte algo ao chef..."
                aria-label="Mensagem para o chef"
                className="w-full bg-slate-950 border border-slate-800 rounded-2xl py-4 pl-5 pr-14 text-sm text-white focus:outline-none focus:border-orange-500 transition-colors placeholder:text-slate-600"
              />
              <button type="submit" disabled={isTyping || !inputText.trim()} aria-label="Enviar" className="absolute right-2 top-1/2 -translate-y-1/2 w-10 h-10 btn-brand text-white rounded-xl flex items-center justify-center disabled:opacity-40 transition-all active:scale-95">
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      </div>

      <style>{`
        @keyframes float-up {
          0% { transform: translateY(0); opacity: 0; }
          20% { opacity: 1; }
          100% { transform: translateY(-300px) rotate(20deg); opacity: 0; }
        }
      `}</style>
    </div>
  );
};

export default LiveModal;
