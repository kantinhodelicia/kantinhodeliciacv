
import React, { useState, useEffect, useRef } from 'react';
import { User } from '../types';
import { User as UserIcon, LogOut, Award, ShieldAlert, Tv, ShoppingBag, ChevronDown, UserCircle } from 'lucide-react';
import { BrandLogo } from './Auth/Login';

interface Props {
  user: User | null;
  cartCount: number;
  onLogin: () => void;
  onLogout: () => void;
  onOpenProfile: () => void;
  onOpenAdmin: () => void;
  onOpenLive: () => void;
  onOpenCart: () => void;
  backgroundUrl?: string;
  hasLive?: boolean;
}

const Header: React.FC<Props> = ({ user, cartCount, onLogin, onLogout, onOpenProfile, onOpenAdmin, onOpenLive, onOpenCart, backgroundUrl, hasLive }) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  useEffect(() => { if (!user) setMenuOpen(false); }, [user]);

  const pick = (fn: () => void) => () => { setMenuOpen(false); fn(); };

  return (
    <header className="relative py-16 px-4 overflow-hidden min-h-[400px] flex items-center justify-center">
      {/* ... existing dynamic background and overlays ... */}
      <div 
        className="absolute inset-0 z-[-2] transition-all duration-1000 ease-in-out scale-105"
        style={{
          backgroundImage: backgroundUrl ? `url(${backgroundUrl})` : 'none',
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
      />
      
      <div className="absolute inset-0 bg-slate-950/60 backdrop-blur-[2px] z-[-1]"></div>
      <div className="absolute inset-0 bg-gradient-to-b from-transparent via-slate-950/40 to-slate-950 z-[-1]"></div>
      
      {!backgroundUrl && (
        <>
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[620px] h-[620px] bg-orange-600/12 blur-[110px] -z-10 rounded-full animate-pulse"></div>
          <div className="absolute top-24 left-1/3 w-[340px] h-[340px] bg-amber-500/10 blur-[90px] -z-10 rounded-full"></div>
          <div className="absolute bottom-0 right-1/4 w-[300px] h-[300px] bg-red-600/10 blur-[90px] -z-10 rounded-full"></div>
        </>
      )}
      
      {/* Canto superior direito: perfil + carrinho */}
      <div className="absolute top-4 right-4 z-30 flex items-center gap-2" ref={menuRef}>
        <button
          onClick={onOpenCart}
          className="relative min-w-[44px] min-h-[44px] flex items-center justify-center glass border border-white/10 rounded-full text-slate-200 hover:text-white transition-all"
          aria-label="Abrir carrinho"
        >
          <ShoppingBag className="w-5 h-5" />
          {cartCount > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 bg-red-600 text-white text-[10px] font-black flex items-center justify-center rounded-full border-2 border-slate-900">
              {cartCount}
            </span>
          )}
        </button>

        {user ? (
          <div className="relative">
            <button
              onClick={() => setMenuOpen(o => !o)}
              className="min-h-[44px] flex items-center gap-2 pl-1.5 pr-3 glass border border-white/10 rounded-full hover:bg-white/5 transition-all"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label="Menu do perfil"
            >
              <span className="w-9 h-9 rounded-full bg-gradient-to-br from-red-600 to-red-800 flex items-center justify-center relative">
                <UserIcon className="w-4 h-4 text-white" />
                {user.points > 0 && (
                  <span className="absolute -bottom-0.5 -right-0.5 bg-yellow-500 p-0.5 rounded-full ring-2 ring-slate-900">
                    <Award className="w-2 h-2 text-slate-900" />
                  </span>
                )}
              </span>
              <span className="hidden sm:block text-xs font-black text-slate-100 max-w-[110px] truncate">{user.name.split(' ')[0]}</span>
              <ChevronDown className={`w-4 h-4 text-slate-300 transition-transform ${menuOpen ? 'rotate-180' : ''}`} />
            </button>

            {menuOpen && (
              <div role="menu" className="absolute right-0 mt-2 w-64 bg-slate-950/95 backdrop-blur-xl border border-slate-800 rounded-3xl shadow-2xl p-2 animate-in fade-in zoom-in duration-150 origin-top-right">
                <div className="px-4 py-3 border-b border-slate-800 mb-1">
                  <p className="text-sm font-black text-white truncate">{user.name}</p>
                  <p className="text-[11px] font-bold text-yellow-500 mt-0.5">{user.points} pontos</p>
                </div>
                <button role="menuitem" onClick={pick(onOpenProfile)} className="w-full min-h-[44px] flex items-center gap-3 px-4 rounded-2xl text-sm font-bold text-slate-100 hover:bg-white/5 transition-colors">
                  <UserCircle className="w-4 h-4 text-slate-300" /> Meu perfil
                </button>
                {user.isAdmin && (
                  <button role="menuitem" onClick={pick(onOpenAdmin)} className="w-full min-h-[44px] flex items-center gap-3 px-4 rounded-2xl text-sm font-bold text-red-400 hover:bg-red-500/10 transition-colors">
                    <ShieldAlert className="w-4 h-4" /> Painel administrador
                  </button>
                )}
                <div className="h-px bg-slate-800 my-1"></div>
                <button role="menuitem" onClick={pick(onLogout)} className="w-full min-h-[44px] flex items-center gap-3 px-4 rounded-2xl text-sm font-bold text-slate-300 hover:text-red-400 hover:bg-red-500/10 transition-colors">
                  <LogOut className="w-4 h-4" /> Sair
                </button>
              </div>
            )}
          </div>
        ) : (
          <button
            onClick={onLogin}
            className="min-h-[44px] flex items-center gap-2 px-4 glass border border-white/10 rounded-full hover:bg-white/5 transition-all"
          >
            <UserIcon className="w-4 h-4 text-white" />
            <span className="text-[11px] font-black text-white uppercase tracking-widest">Entrar</span>
          </button>
        )}
      </div>

      <div className="max-w-4xl mx-auto flex flex-col items-center relative">
        {hasLive && (
          <button 
            onClick={onOpenLive}
            className="mb-8 flex items-center gap-3 bg-red-600/20 border border-red-500/30 px-5 py-2.5 rounded-2xl shadow-[0_0_15px_rgba(220,38,38,0.2)] hover:scale-105 transition-all"
          >
            <div className="relative">
              <Tv className="w-5 h-5 text-red-500" />
              <span className="absolute -top-1 -right-1 w-2 h-2 bg-red-500 rounded-full animate-ping"></span>
            </div>
            <span className="text-[10px] font-black text-red-500 uppercase tracking-widest">Kantinho Live On</span>
          </button>
        )}

        <div className="mb-6 flex flex-col items-center animate-in fade-in slide-in-from-bottom-4 duration-700">
           <div className="relative mb-4 inline-grid place-items-center">
             <div className="absolute inset-0 -m-4 rounded-[36px] bg-gradient-to-br from-amber-500/40 to-red-600/40 blur-2xl animate-pulse" />
             <BrandLogo className="relative w-16 h-16 md:w-20 md:h-20 drop-shadow-[0_12px_24px_rgba(0,0,0,0.55)]" />
           </div>
           <h1 className="text-6xl md:text-8xl font-bold font-crimson tracking-tight text-white mb-2 text-center drop-shadow-[0_10px_10px_rgba(0,0,0,0.5)]">
            KANTINHO <span className="bg-gradient-to-r from-amber-400 via-orange-500 to-red-600 bg-clip-text text-transparent">DELÍCIA</span>
          </h1>
          <div className="flex items-center justify-center gap-4">
            <div className="h-px w-8 bg-gradient-to-r from-transparent to-amber-500/60"></div>
            <p className="text-slate-200 font-black tracking-[0.3em] text-[10px] uppercase drop-shadow-md">Artesanal & Premium</p>
            <div className="h-px w-8 bg-gradient-to-l from-transparent to-amber-500/60"></div>
          </div>
        </div>
        
      </div>
    </header>
  );
};

export default Header;
