
import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  X, ShieldAlert, LogOut, Receipt, ShoppingBag, Clock,
  BadgeCheck, Sparkles, ChevronRight
} from 'lucide-react';
import { MyOrder } from '../types';

interface Props {
  user: any;
  onClose: () => void;
  onOpenAdmin: () => void;
  onLogout: () => void;
}

type TabType = 'RESUMO' | 'PEDIDOS';

const AVATAR_GRADIENTS = [
  'from-red-500 to-orange-600',
  'from-orange-500 to-amber-600',
  'from-rose-500 to-red-700',
  'from-amber-500 to-red-600',
  'from-red-600 to-rose-700',
  'from-orange-600 to-red-700',
  'from-rose-600 to-pink-700',
  'from-red-500 to-red-800',
];

function getInitials(name: string): string {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'C';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function hashIndex(str: string, mod: number): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
  return h % mod;
}

const STATUS_STYLES: Record<string, string> = {
  'RECEBIDO': 'text-slate-200 bg-slate-800 border-slate-700',
  'PREPARO': 'text-amber-300 bg-amber-400/10 border-amber-500/30',
  'PRONTO': 'text-orange-300 bg-orange-400/10 border-orange-500/30',
  'ENTREGUE': 'text-sky-300 bg-sky-400/10 border-sky-500/30',
  'CONCLUIDO': 'text-emerald-300 bg-emerald-400/10 border-emerald-500/30',
  'CANCELADO': 'text-red-300 bg-red-400/10 border-red-500/30',
};

const STATUS_LABEL: Record<string, string> = {
  'RECEBIDO': 'Recebido',
  'PREPARO': 'Em preparo',
  'PRONTO': 'Pronto',
  'ENTREGUE': 'Entregue',
  'CONCLUIDO': 'Concluído',
  'CANCELADO': 'Cancelado',
};

const ProfileModal: React.FC<Props> = ({ user, onClose, onOpenAdmin, onLogout }) => {
  const [activeTab, setActiveTab] = useState<TabType>('RESUMO');
  const [closing, setClosing] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [imgError, setImgError] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  const myOrders: MyOrder[] = useMemo(() => {
    try {
      const raw = localStorage.getItem('kd_my_orders');
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }, []);

  const handleClose = () => {
    setClosing(true);
    setTimeout(onClose, 180);
  };

  // Fechar com Esc, bloquear scroll do fundo e devolver o foco ao sair.
  useEffect(() => {
    const prevFocus = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialogRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') handleClose(); };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      prevFocus?.focus?.();
    };
  }, []);

  const initials = getInitials(user.name);
  const gradient = AVATAR_GRADIENTS[hashIndex(user.name || 'C', AVATAR_GRADIENTS.length)];
  const hasPhoto = Boolean(user.photoURL) && !imgError;

  const memberSince = useMemo(() => {
    if (!user.memberSince) return '';
    const d = new Date(user.memberSince);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' });
  }, [user.memberSince]);

  const totalOrders = myOrders.length;
  const isNewClient = totalOrders === 0;

  return (
    <div
      className={`fixed inset-0 z-[120] flex items-end sm:items-center justify-center sm:p-4 ${closing ? 'motion-safe:animate-out motion-safe:fade-out motion-safe:duration-150' : 'motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200'}`}
    >
      <div className="absolute inset-0 bg-black/80 backdrop-blur-sm" onClick={handleClose}></div>

      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-name"
        tabIndex={-1}
        className={`relative w-full sm:max-w-md bg-slate-950 border border-slate-800 rounded-t-3xl sm:rounded-3xl shadow-2xl outline-none flex flex-col max-h-[92dvh] sm:max-h-[88vh] overflow-hidden pb-safe ${closing ? 'motion-safe:animate-out motion-safe:slide-out-to-bottom-4 sm:motion-safe:zoom-out-95 motion-safe:duration-150' : 'motion-safe:animate-in motion-safe:slide-in-from-bottom-4 sm:motion-safe:zoom-in-95 motion-safe:duration-200'}`}
      >
        {/* Grabber (telemóvel) */}
        <div className="sm:hidden pt-3 pb-1 flex justify-center shrink-0">
          <div className="w-10 h-1.5 rounded-full bg-slate-700"></div>
        </div>

        {/* Cabeçalho fixo */}
        <div className="shrink-0 px-5 pt-3 sm:pt-6 pb-4 border-b border-slate-800/80 relative">
          <button
            onClick={handleClose}
            aria-label="Fechar"
            className="absolute top-3 right-4 w-11 h-11 flex items-center justify-center rounded-full text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-4 pr-10">
            {/* Avatar */}
            {hasPhoto ? (
              <img
                src={user.photoURL}
                alt=""
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="w-16 h-16 rounded-2xl object-cover ring-2 ring-slate-800 shrink-0"
              />
            ) : (
              <div className={`w-16 h-16 rounded-2xl bg-gradient-to-br ${gradient} flex items-center justify-center ring-2 ring-slate-800 shrink-0`}>
                <span className="text-xl font-crimson font-bold text-white">{initials}</span>
              </div>
            )}

            <div className="min-w-0">
              <h2 id="profile-name" className="text-2xl font-crimson font-bold text-white leading-tight truncate">
                {user.name}
              </h2>
              {user.email ? (
                <p className="text-sm text-slate-400 truncate flex items-center gap-1.5 mt-0.5">
                  <BadgeCheck className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span className="truncate">{user.email}</span>
                </p>
              ) : user.phone ? (
                <p className="text-sm text-slate-400 truncate mt-0.5">{user.phone}</p>
              ) : null}
              {memberSince && (
                <p className="text-xs text-slate-500 mt-1 capitalize">Cliente desde {memberSince}</p>
              )}
            </div>
          </div>
        </div>

        {/* Separadores fixos */}
        <div className="shrink-0 flex gap-1 p-2 border-b border-slate-800/80" role="tablist">
          {(['RESUMO', 'PEDIDOS'] as TabType[]).map(tab => (
            <button
              key={tab}
              role="tab"
              aria-selected={activeTab === tab}
              onClick={() => setActiveTab(tab)}
              className={`flex-1 min-h-[44px] rounded-xl text-sm font-bold transition-colors ${
                activeTab === tab ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab === 'RESUMO' ? 'Resumo' : 'Pedidos'}
            </button>
          ))}
        </div>

        {/* Corpo com scroll */}
        <div className="flex-1 overflow-y-auto p-5 min-h-0">
          {activeTab === 'RESUMO' && (
            <div className="space-y-4 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200">
              {isNewClient ? (
                <div className="bg-gradient-to-br from-red-600/15 to-orange-600/10 border border-red-500/20 rounded-2xl p-6 text-center">
                  <div className="w-12 h-12 mx-auto mb-3 rounded-2xl bg-red-600/20 flex items-center justify-center">
                    <Sparkles className="w-6 h-6 text-red-400" />
                  </div>
                  <p className="text-base font-bold text-white">Bem-vindo ao Kantinho Delícia!</p>
                  <p className="text-sm text-slate-400 mt-1 mb-4">Ainda não fez nenhum pedido. Veja o menu e faça o primeiro.</p>
                  <button
                    onClick={handleClose}
                    className="min-h-[44px] w-full flex items-center justify-center gap-2 bg-red-600 hover:bg-red-500 text-white font-bold rounded-xl transition-colors"
                  >
                    <ShoppingBag className="w-4 h-4" /> Fazer o 1.º pedido
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <div className="bg-slate-900/50 border border-slate-800 rounded-2xl p-4">
                    <Receipt className="w-5 h-5 text-red-400 mb-2" />
                    <p className="text-xs font-bold text-slate-400">Total de pedidos</p>
                    <p className="text-2xl font-bold text-white">{totalOrders}</p>
                  </div>
                  <div className="bg-slate-900/50 border border-slate-800 rounded-2xl p-4">
                    <Clock className="w-5 h-5 text-slate-300 mb-2" />
                    <p className="text-xs font-bold text-slate-400">Cliente desde</p>
                    <p className="text-sm font-bold text-white capitalize mt-1">{memberSince || '—'}</p>
                  </div>
                </div>
              )}

              {/* Programa de pontos — honesto: ainda não está configurado */}
              <div className="bg-slate-900/40 border border-slate-800 rounded-2xl p-5">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-white">Programa de pontos</p>
                    <p className="text-xs text-slate-400 mt-0.5">Em breve vai poder juntar pontos e trocar por vantagens.</p>
                  </div>
                  <span className="shrink-0 text-[11px] font-bold text-amber-300 bg-amber-400/10 border border-amber-500/30 px-2.5 py-1 rounded-lg">
                    Em breve
                  </span>
                </div>
              </div>

              {!isNewClient && (
                <button
                  onClick={() => setActiveTab('PEDIDOS')}
                  className="w-full min-h-[44px] flex items-center justify-between px-4 bg-slate-900/40 border border-slate-800 rounded-2xl text-sm font-bold text-slate-200 hover:bg-slate-800/50 transition-colors"
                >
                  <span>Ver os meus pedidos</span>
                  <ChevronRight className="w-4 h-4 text-slate-400" />
                </button>
              )}
            </div>
          )}

          {activeTab === 'PEDIDOS' && (
            <div className="space-y-3 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200">
              {myOrders.length === 0 ? (
                <div className="text-center py-12 bg-slate-900/30 rounded-2xl border border-slate-800">
                  <Receipt className="w-12 h-12 mx-auto mb-4 text-slate-600" />
                  <p className="text-sm font-bold text-slate-200">Ainda sem pedidos</p>
                  <p className="text-xs text-slate-400 mt-1 mb-4">Os pedidos feitos neste aparelho aparecem aqui.</p>
                  <button
                    onClick={handleClose}
                    className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 bg-red-600 hover:bg-red-500 text-white font-bold rounded-xl transition-colors"
                  >
                    <ShoppingBag className="w-4 h-4" /> Ver menu
                  </button>
                </div>
              ) : (
                <>
                  {myOrders.map(order => (
                    <div key={order.id} className="bg-slate-900/40 border border-slate-800 rounded-2xl p-4">
                      <div className="flex justify-between items-start gap-3 mb-2">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-400 flex items-center gap-1.5">
                            <Clock className="w-3 h-3" />
                            {new Date(order.timestamp).toLocaleDateString('pt-PT')}
                          </p>
                          <span className={`inline-flex items-center gap-1.5 mt-2 px-2.5 py-1 rounded-lg text-[11px] font-bold border ${STATUS_STYLES[order.status] || STATUS_STYLES['RECEBIDO']}`}>
                            <span className="w-1.5 h-1.5 rounded-full bg-current"></span>
                            {STATUS_LABEL[order.status] || order.status}
                          </span>
                        </div>
                        <p className="shrink-0 text-sm font-bold text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1 rounded-lg">
                          {order.total} CVE
                        </p>
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed bg-slate-950/50 p-3 rounded-xl border border-slate-800/60">
                        {order.itemsDetail}
                      </p>
                      {order.zoneName && (
                        <p className="text-[11px] text-slate-500 mt-2">{order.zoneName} · {order.paymentMethod || 'Dinheiro'}</p>
                      )}
                    </div>
                  ))}
                  <p className="text-[11px] text-slate-500 text-center pt-1">
                    Mostramos apenas os pedidos feitos neste aparelho.
                  </p>
                </>
              )}
            </div>
          )}
        </div>

        {/* Rodapé de conta fixo */}
        <div className="shrink-0 border-t border-slate-800/80 p-3 space-y-2">
          {user.isAdmin && (
            <button
              onClick={() => { handleClose(); setTimeout(onOpenAdmin, 190); }}
              className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl text-sm font-bold text-red-400 bg-red-600/10 hover:bg-red-600/20 border border-red-500/20 transition-colors"
            >
              <ShieldAlert className="w-4 h-4" /> Painel administrador
            </button>
          )}
          <button
            onClick={() => { if (confirmLogout) onLogout(); else setConfirmLogout(true); }}
            onBlur={() => setConfirmLogout(false)}
            className={`w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl text-sm font-bold transition-colors ${
              confirmLogout
                ? 'bg-red-600 text-white'
                : 'text-slate-300 hover:text-red-400 hover:bg-red-500/10'
            }`}
          >
            <LogOut className="w-4 h-4" /> {confirmLogout ? 'Confirmar saída?' : 'Sair'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ProfileModal;
