
import React, { useState, useMemo } from 'react';
import { CartItem, DeliveryZone, User, Extra, Product } from '../types';
import { EXTRAS } from '../constants';
import { computeTotals, DEFAULT_MIN_ORDER_CVE, normalizeCvPhone, sizeLabel, PICKUP_ZONE } from '../utils/cart';
import { X, Trash2, Plus, Minus, Printer, MessageCircle, CheckCircle2, ShoppingBag, PlusCircle, ChevronUp, Package, Info, AlertCircle, Zap, MapPin, Banknote, CreditCard, Search, User as UserIcon, Clock, Ticket } from 'lucide-react';

type PaymentMethod = 'DINHEIRO' | 'CARTAO' | 'USDT' | 'VINTI4';

interface Props {
  cart: CartItem[];
  products: Product[];
  zone: DeliveryZone | null;
  notes: string;
  onNotesChange: (notes: string) => void;
  onClose: () => void;
  onUpdateQty: (uid: string, delta: number) => void;
  onRemove: (uid: string) => void;
  onToggleExtra: (uid: string, extra: Extra) => void;
  onToggleBox: (uid: string) => void;
  clearCart: () => void;
  user: User | null;
  onOrderComplete?: (total: number, paymentMethod: PaymentMethod, guestData?: { name: string, phone: string }) => void;
  boxPrice?: number;
  minOrder?: number;
  acceptingOrders?: boolean;
  onAddProduct?: (product: Product, size: string) => void;
  /** Zonas de entrega disponíveis (para escolher a zona dentro do carrinho). */
  zones?: DeliveryZone[];
  onSelectZone?: (zone: DeliveryZone) => void;
  /** Avisos da revalidação do carrinho (App). */
  notices?: string[];
  onDismissNotices?: () => void;
  /** Relê o cardápio/definições e revalida o carrinho antes de enviar. */
  onBeforeSend?: () => Promise<{ ok: boolean; total: number; messages: string[] }>;
  /** Cupão de desconto aplicado (pré-visualização; o servidor valida ao gravar). */
  appliedCoupon?: { code: string; discount: number } | null;
  onApplyCoupon?: (code: string, subtotal: number) => Promise<{ ok: boolean; discount?: number; reason?: string; min?: number }>;
  onRemoveCoupon?: () => void;
}

const CartSheet: React.FC<Props> = ({ cart, products, zone, notes, onNotesChange, onClose, onUpdateQty, onRemove, onToggleExtra, onToggleBox, clearCart, user, onOrderComplete, boxPrice = 100, minOrder = DEFAULT_MIN_ORDER_CVE, acceptingOrders = true, onAddProduct, notices = [], onDismissNotices, onBeforeSend, zones = [], onSelectZone, appliedCoupon = null, onApplyCoupon, onRemoveCoupon }) => {
  const [expandedExtras, setExpandedExtras] = useState<Set<string>>(new Set());
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('DINHEIRO');
  // Dados de contacto ficam guardados no aparelho para o próximo pedido (o carrinho desmonta ao fechar).
  const readContact = (key: string) => { try { return localStorage.getItem(key) || ''; } catch { return ''; } };
  const [guestName, setGuestNameState] = useState(() => readContact('kd_checkout_name'));
  const [guestPhone, setGuestPhoneState] = useState(() => readContact('kd_checkout_phone'));
  const saveContact = (key: string, v: string) => { try { localStorage.setItem(key, v); } catch { /* sem armazenamento */ } };
  const setGuestName = (v: string) => { setGuestNameState(v); saveContact('kd_checkout_name', v); };
  const setGuestPhone = (v: string) => { setGuestPhoneState(v); saveContact('kd_checkout_phone', v); };
  const [showGuestError, setShowGuestError] = useState(false);
  const [showZoneError, setShowZoneError] = useState(false);
  const [zoneSearch, setZoneSearch] = useState('');
  // Cliente com sessão Google não tem telefone na conta: pede-se o WhatsApp aqui.
  const needsPhone = !user || !normalizeCvPhone(user.phone);
  const contactName = (user?.name || guestName).trim();
  const contactPhoneRaw = !needsPhone ? (user?.phone || '') : guestPhone;
  const contactPhone = normalizeCvPhone(contactPhoneRaw);
  const nameOk = !!user || guestName.trim().length >= 2;
  const phoneOk = !!contactPhone;
  const zoneOk = !!zone;
  // Retirada na loja vs. entrega — para mostrar o tempo estimado certo.
  const isPickupZone = !!zone && (zone.id === PICKUP_ZONE.id || zone.name === PICKUP_ZONE.name);
  const PICKUP_ETA = '20–30 min';
  const DELIVERY_ETA = '30–45 min';
  // Usa o tempo específico da zona quando existe; senão, uma estimativa geral.
  const deliveryEtaText = zone && zone.time && zone.time.trim() ? zone.time.trim() : DELIVERY_ETA;
  const [vinti4Loading, setVinti4Loading] = useState(false);
  const [checking, setChecking] = useState(false);
  const sendingRef = React.useRef(false);
  // Cupão de desconto
  const [couponInput, setCouponInput] = useState('');
  const [couponMsg, setCouponMsg] = useState<string | null>(null);
  const [couponLoading, setCouponLoading] = useState(false);

  const hasPizza = cart.some(i => i.needsBox);
  const hasDrink = cart.some(i => !i.needsBox);

  const upsellItems = useMemo(() => {
    const cartIds = new Set(cart.map(i => i.id));
    // If cart has pizza but no drinks, suggest drinks
    if (hasPizza && !hasDrink) {
      return products.filter(p => p.category === 'BEBIDAS' && p.isActive && !cartIds.has(p.id)).slice(0, 3);
    }
    // If cart has drinks but no pizza, suggest pizzas
    if (hasDrink && !hasPizza) {
      return products.filter(p => p.category === 'PIZZAS' && p.isActive && !cartIds.has(p.id)).slice(0, 3);
    }
    return [];
  }, [cart, products, hasPizza, hasDrink]);

  const toggleExtrasVisibility = (uid: string) => {
    setExpandedExtras(prev => {
      const next = new Set(prev);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  };

  const { subtotal, boxesPrice, boxCount, deliveryPrice, total: displayedTotal } = computeTotals(cart, boxPrice, zone);
  const total = displayedTotal;
  const itemCount = cart.reduce((s, i) => s + i.quantity, 0);

  // Desconto do cupão (pré-visualização; o servidor é a autoridade). Nunca passa o subtotal.
  const discount = appliedCoupon ? Math.min(appliedCoupon.discount, subtotal) : 0;
  const totalWithDiscount = Math.max(0, total - discount);
  // O pedido mínimo é sobre o total antes do desconto (igual à verificação no servidor/App).
  const isBelowMin = total < minOrder;

  const handleApplyCoupon = async () => {
    if (!onApplyCoupon) return;
    const code = couponInput.trim();
    if (!code) { setCouponMsg('Escreve um código.'); return; }
    setCouponLoading(true);
    setCouponMsg(null);
    const r = await onApplyCoupon(code, subtotal);
    setCouponLoading(false);
    if (r.ok) {
      setCouponMsg(null);
      setCouponInput('');
    } else if (r.reason === 'MINIMO') {
      setCouponMsg(`Este cupão precisa de um subtotal de ${r.min}$.`);
    } else {
      setCouponMsg('Código inválido ou expirado.');
    }
  };

  const handlePrint = () => {
    const printArea = document.getElementById('print-area');
    if (!printArea) return;

    // Todo dado vindo do cliente ou do cardápio passa por escape antes de entrar no HTML do recibo.
    const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, c => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>
    )[c]);

    const date = new Date().toLocaleDateString('pt-PT');
    const time = new Date().toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });

    const itemsHtml = cart.map(item => {
      const qty = item.quantity;
      const subs = [
        ...item.extras.map(e => `+ ${esc(e.name)} ${e.price * qty}$`),
        ...(item.needsBox ? [`+ Caixa ${boxPrice * qty}$`] : []),
      ];
      return `
      <div style="margin-bottom: 6px; border-bottom: 1px dotted #000; padding-bottom: 3px;">
        <div style="display: flex; justify-content: space-between; font-size: 13px; font-weight: bold;">
          <span>${esc(qty)}x ${esc(item.name)} (${esc(item.size)})</span>
          <span>${item.price * qty}$</span>
        </div>
        ${subs.length > 0 ? `<div style="font-size: 11px; margin-left: 10px;">${subs.join('<br>')}</div>` : ''}
      </div>`;
    }).join('');

    printArea.innerHTML = `
      <div style="font-family: 'Courier New', Courier, monospace; color: black; line-height: 1.2; width: 100%; max-width: 80mm;">
        <div style="text-align: center; border-bottom: 2px solid black; padding-bottom: 10px; margin-bottom: 10px;">
          <h2 style="margin: 0; font-size: 18px;">KANTINHO DELÍCIA</h2>
          <p style="font-size: 11px; margin: 3px 0;">RECIBO DE CONFERÊNCIA</p>
          <p style="font-size: 10px; margin: 0;">${date} | ${time}</p>
        </div>
        
        <div style="font-size: 12px; margin-bottom: 10px;">
          <b>CLIENTE:</b> ${esc(user?.name || guestName || 'CONVIDADO')}<br>
          <b>ZONA:</b> ${esc(zone?.name || 'RETIRADA')}<br>
          <b>TEL:</b> ${esc(user?.phone || guestPhone || '')}
        </div>

        <div style="border-bottom: 1px dashed black; padding-bottom: 10px; margin-bottom: 10px;">
          <div style="font-weight: bold; font-size: 12px; margin-bottom: 5px;">RESUMO DO PEDIDO:</div>
          ${itemsHtml}
        </div>

        ${notes ? `
        <div style="font-size: 11px; border: 1px solid black; padding: 5px; margin-bottom: 10px;">
          <b>OBSERVAÇÕES:</b><br>${esc(notes)}
        </div>` : ''}

        <div style="font-size: 13px;">
          <div style="display: flex; justify-content: space-between;"><span>SUBTOTAL:</span> <span>${subtotal}$</span></div>
          ${boxesPrice > 0 ? `<div style="display: flex; justify-content: space-between;"><span>EMBALAGENS:</span> <span>${boxesPrice}$</span></div>` : ''}
          <div style="display: flex; justify-content: space-between;"><span>ENTREGA:</span> <span>${deliveryPrice}$</span></div>
          ${discount > 0 ? `<div style="display: flex; justify-content: space-between;"><span>DESCONTO${appliedCoupon ? ` (${esc(appliedCoupon.code)})` : ''}:</span> <span>-${discount}$</span></div>` : ''}

          <div style="display: flex; justify-content: space-between; font-size: 18px; font-weight: bold; border-top: 2px solid black; padding-top: 5px; margin-top: 8px;">
            <span>TOTAL:</span>
            <span>${totalWithDiscount}$</span>
          </div>
        </div>

        <div style="text-align: center; margin-top: 20px; font-size: 11px; border-top: 1px solid #000; padding-top: 10px;">
          OBRIGADO PELA PREFERÊNCIA!<br>
          Siga-nos: @kantinhodelicia
        </div>
      </div>
    `;

    setTimeout(() => {
      window.print();
    }, 250);
  };

  const handleWhatsApp = (totalOverride?: number) => {
    const total = typeof totalOverride === 'number' ? totalOverride : displayedTotal;
    if (isBelowMin) return;

    const paymentLabels: Record<PaymentMethod, string> = {
      'DINHEIRO': '💵 Dinheiro',
      'CARTAO': '💳 Cartão',
      'VINTI4': '💳 Vinti4',
      'USDT': '₿ USDT (Crypto)'
    };

    let msg = `*🍔 NOVO PEDIDO - KANTINHO DELÍCIA*\n`;
    msg += `--------------------------------\n`;
    msg += `👤 *Cliente:* ${contactName || 'Convidado'}\n`;
    msg += `📞 *WhatsApp:* ${contactPhone || contactPhoneRaw || ''}\n`;
    msg += `📍 *Zona:* ${zone ? zone.name : 'Retirada no Balcão'}\n`;
    msg += `💳 *Pagamento:* ${paymentLabels[paymentMethod]}\n`;
    msg += `--------------------------------\n\n`;
    
    cart.forEach(item => {
      msg += `✅ *${item.quantity}x ${item.name}*${item.size && item.size !== 'UN' ? ` (${sizeLabel(item.size)})` : ''} — ${item.price * item.quantity}$\n`;
      item.extras.forEach(e => {
        msg += `  └ _+ ${e.name}: ${e.price * item.quantity}$_\n`;
      });
      if (item.needsBox) {
        msg += `  └ _+ Caixa: ${boxPrice * item.quantity}$_\n`;
      }
      const itemTotal = (item.price + item.extras.reduce((s,e) => s+e.price, 0) + (item.needsBox ? boxPrice : 0)) * item.quantity;
      msg += `  💰 Total: ${itemTotal}$\n\n`;
    });

    if (notes.trim()) {
      msg += `--------------------------------\n`;
      msg += `📝 *Observações:* ${notes}\n`;
    }

    msg += `--------------------------------\n`;
    if (boxesPrice > 0) msg += `📦 *Caixas:* ${boxesPrice}$\n`;
    if (zone) msg += `🚚 *Entrega:* ${deliveryPrice}$\n`;
    if (discount > 0) msg += `🎟️ *Desconto${appliedCoupon ? ` (${appliedCoupon.code})` : ''}:* -${discount}$\n`;
    msg += `\n🔥 *TOTAL A PAGAR: ${total}$*\n`;
    msg += `--------------------------------`;

    const url = `https://wa.me/2385999204?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank');
    
    if (onOrderComplete) {
      onOrderComplete(total, paymentMethod, { name: contactName, phone: contactPhone || contactPhoneRaw.trim() });
    }
  };

  const handleVinti4 = async (totalOverride?: number) => {
    const total = typeof totalOverride === 'number' ? totalOverride : displayedTotal;
    if (!nameOk || !phoneOk) {
      setShowGuestError(true);
      return;
    }
    setVinti4Loading(true);
    try {
      const res = await fetch('/api/sisp-payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: total,
          description: `Pedido Kantinho Delícia — ${cart.map(i => i.name).join(', ')}`.slice(0, 100),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.paymentUrl) {
        alert(data.error || 'Erro ao iniciar pagamento. Tenta outro método.');
        return;
      }
      if (onOrderComplete) {
        onOrderComplete(total, 'VINTI4', { name: contactName, phone: contactPhone || contactPhoneRaw.trim() });
      }
      window.location.href = data.paymentUrl;
    } catch {
      alert('Pagamento indisponível. Tenta outro método.');
    } finally {
      setVinti4Loading(false);
    }
  };

  const handleFinalOrder = async () => {
    if (sendingRef.current) return; // evita duplo envio
    if (!nameOk || !phoneOk) {
      setShowGuestError(true);
      return;
    }
    if (!zoneOk) {
      setShowZoneError(true);
      return;
    }
    if (cart.length === 0 || !acceptingOrders) return;
    sendingRef.current = true;
    setChecking(true);
    try {
      let checkedTotal: number | undefined;
      if (onBeforeSend) {
        const check = await onBeforeSend();
        // Algo mudou (preços, itens, loja fechada, mínimo): mostra o aviso e espera nova confirmação.
        if (!check.ok) return;
        checkedTotal = check.total;
      } else if (isBelowMin) {
        return;
      }
      if (paymentMethod === 'VINTI4') {
        await handleVinti4(checkedTotal);
        return;
      }
      handleWhatsApp(checkedTotal);
    } finally {
      setChecking(false);
      sendingRef.current = false;
    }
  };

  // Título de secção reutilizável.
  const SectionTitle: React.FC<{ icon?: React.ReactNode; children: React.ReactNode }> = ({ icon, children }) => (
    <p className="text-[11px] font-black text-slate-400 uppercase tracking-[0.2em] mb-3 flex items-center gap-2">
      {icon}{children}
    </p>
  );

  return (
    <div className="fixed inset-0 z-[100] flex justify-end no-print">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose}></div>

      <div className="relative w-full max-w-lg glass h-full flex flex-col border-l border-white/10 shadow-2xl animate-in slide-in-from-right duration-500">

        {/* ===== CABEÇALHO FIXO ===== */}
        <header className="shrink-0 flex items-center justify-between px-5 py-4 border-b border-white/10 bg-white/5 backdrop-blur-xl">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-brand flex items-center justify-center shadow-lg shadow-orange-900/30">
              <ShoppingBag className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-xl font-black text-white tracking-tight leading-none">Carrinho</h2>
              <p className="text-slate-400 text-xs font-bold mt-1">{itemCount} {itemCount === 1 ? 'item' : 'itens'}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {cart.length > 0 && (
              <button
                onClick={clearCart}
                className="min-h-[40px] px-3 rounded-xl bg-slate-800/60 text-slate-400 hover:text-red-400 text-[10px] font-black uppercase tracking-widest flex items-center gap-1.5 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" /> Limpar
              </button>
            )}
            <button onClick={onClose} aria-label="Fechar carrinho" className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl hover:bg-slate-800 text-slate-300 transition-colors">
              <X className="w-6 h-6" />
            </button>
          </div>
        </header>

        {/* ===== CORPO ROLÁVEL ===== */}
        <div className="flex-1 overflow-y-auto overscroll-contain">
          {cart.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-slate-500 text-center px-8 py-16">
              {notices.length > 0 && (
                <div role="alert" className="w-full bg-red-600/10 border border-red-500/30 p-4 rounded-3xl text-left space-y-1 mb-8">
                  <p className="text-xs font-black text-red-400 uppercase tracking-widest">O carrinho foi revisto</p>
                  {notices.map((n, i) => (
                    <p key={i} className="text-sm font-medium text-slate-200 leading-snug">{n}</p>
                  ))}
                  {onDismissNotices && (
                    <button onClick={onDismissNotices} className="min-h-[44px] text-xs font-black uppercase tracking-widest text-slate-300 hover:text-white">Fechar aviso</button>
                  )}
                </div>
              )}
              <div className="w-24 h-24 bg-slate-900/40 rounded-full flex items-center justify-center mb-6 border border-slate-800">
                <ShoppingBag className="w-10 h-10 opacity-20" />
              </div>
              <p className="font-black text-xl text-slate-100 mb-2 uppercase tracking-tighter">Carrinho vazio</p>
              <p className="text-sm text-slate-400 mb-7">Escolha os seus sabores favoritos para começar.</p>
              <button onClick={onClose} className="btn-brand min-h-[48px] px-6 rounded-2xl text-white text-sm font-black uppercase tracking-widest shadow-lg shadow-orange-900/30 active:scale-95 transition-all">
                Ver cardápio
              </button>
            </div>
          ) : (
            <div className="p-5 space-y-6">
              {/* Avisos */}
              {notices.length > 0 && (
                <div role="alert" className="bg-red-600/10 border border-red-500/30 p-4 rounded-3xl flex items-start gap-3">
                  <AlertCircle className="w-6 h-6 text-red-400 flex-shrink-0" />
                  <div className="flex-1 min-w-0 space-y-1">
                    <p className="text-xs font-black text-red-400 uppercase tracking-widest">O carrinho foi revisto</p>
                    {notices.map((n, i) => (
                      <p key={i} className="text-sm font-medium text-slate-200 leading-snug">{n}</p>
                    ))}
                  </div>
                  {onDismissNotices && (
                    <button onClick={onDismissNotices} aria-label="Fechar aviso" className="min-w-[44px] min-h-[44px] -mr-2 -mt-2 flex items-center justify-center text-slate-400 hover:text-white">
                      <X className="w-5 h-5" />
                    </button>
                  )}
                </div>
              )}

              {!acceptingOrders && (
                <div role="status" className="bg-amber-500/10 border border-amber-500/30 p-4 rounded-3xl flex items-center gap-3">
                  <AlertCircle className="w-6 h-6 text-amber-500 flex-shrink-0" />
                  <p className="text-sm font-bold text-amber-400 leading-snug">De momento não estamos a receber pedidos. Pode manter o carrinho e tentar mais tarde.</p>
                </div>
              )}

              {/* ===== ITENS ===== */}
              <section>
                <SectionTitle icon={<ShoppingBag className="w-3.5 h-3.5 text-orange-400" />}>Itens do pedido</SectionTitle>
                <div className="space-y-4">
                  {cart.map((item) => {
                    const itemExtrasTotal = item.extras.reduce((sum, e) => sum + e.price, 0);
                    const boxUnit = item.needsBox ? boxPrice : 0;
                    const unitPrice = item.price + itemExtrasTotal + boxUnit;
                    const isExpanded = expandedExtras.has(item.uniqueId);
                    const canCustomize = item.size !== 'UN'; // pizzas/calzones: têm caixa e extras; bebidas não

                    return (
                      <div key={item.uniqueId} className="glass border border-white/5 rounded-[28px] p-5 hover:bg-white/5 transition-all duration-500">
                        <div className="flex justify-between items-start mb-3">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="font-black text-base text-slate-100 leading-tight">{item.name}</h3>
                              <span className="bg-orange-500/10 text-orange-400 text-[9px] font-black px-2 py-0.5 rounded-lg border border-orange-500/20 uppercase">{sizeLabel(item.size)}</span>
                            </div>
                          </div>
                          <button
                            onClick={() => onRemove(item.uniqueId)}
                            aria-label={`Remover ${item.name}`}
                            className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-600 hover:text-red-500 hover:bg-red-500/10 rounded-2xl transition-all"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        {/* Caixa (opcional) + botão de extras — só pizzas/calzones */}
                        {canCustomize && (
                          <div className="flex flex-wrap items-center gap-2 mb-3">
                            <button
                              onClick={() => onToggleBox(item.uniqueId)}
                              aria-pressed={item.needsBox}
                              className={`flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider px-3 py-2 rounded-xl border transition-all ${item.needsBox ? 'bg-orange-500/15 border-orange-500/40 text-orange-300' : 'bg-slate-800/40 border-slate-700 text-slate-500'}`}
                            >
                              <Package className="w-3.5 h-3.5" /> Caixa +{boxPrice}$ {item.needsBox && <CheckCircle2 className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              onClick={() => toggleExtrasVisibility(item.uniqueId)}
                              className={`flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider px-3 py-2 rounded-xl border transition-all ${isExpanded ? 'bg-blue-600/15 border-blue-500/40 text-blue-300' : 'bg-slate-800/40 border-slate-700 text-slate-400'}`}
                            >
                              {isExpanded ? <ChevronUp className="w-3 h-3" /> : <PlusCircle className="w-3.5 h-3.5" />}
                              Extras{item.extras.length > 0 ? ` (${item.extras.length})` : ''}
                            </button>
                          </div>
                        )}

                        {/* Catálogo de extras para escolher */}
                        {isExpanded && canCustomize && (
                          <div className="mb-3 space-y-1.5 p-3 bg-black/20 rounded-2xl border border-white/5 animate-in slide-in-from-top-1">
                            <p className="text-[9px] font-black text-slate-500 uppercase tracking-widest mb-1">Escolhe os extras</p>
                            {EXTRAS.map((ex) => {
                              const on = item.extras.some(e => e.name === ex.name);
                              return (
                                <button
                                  key={ex.name}
                                  onClick={() => onToggleExtra(item.uniqueId, ex)}
                                  className={`w-full flex justify-between items-center text-[11px] font-bold px-3 py-2 rounded-xl border transition-all ${on ? 'bg-green-600/15 border-green-500/40 text-green-300' : 'bg-slate-900/40 border-slate-800 text-slate-400 hover:border-slate-600'}`}
                                >
                                  <span className="flex items-center gap-1.5">{on ? <CheckCircle2 className="w-3.5 h-3.5" /> : <PlusCircle className="w-3.5 h-3.5" />} {ex.name}</span>
                                  <span>+{ex.price}$</span>
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {/* Resumo do item: base, caixa e extras em linhas separadas */}
                        <div className="mb-3 space-y-0.5 text-[11px] text-slate-400 font-medium">
                          <div className="flex justify-between"><span>{item.name} ({sizeLabel(item.size)})</span><span>{item.price}$</span></div>
                          {item.needsBox && <div className="flex justify-between"><span>+ Caixa</span><span>{boxPrice}$</span></div>}
                          {item.extras.map((extra, idx) => (
                            <div key={idx} className="flex justify-between"><span>+ {extra.name}</span><span>{extra.price}$</span></div>
                          ))}
                        </div>

                        <div className="flex items-center justify-between">
                          <div className="flex items-center bg-slate-950/40 rounded-2xl p-1 border border-slate-800/50">
                            <button onClick={() => onUpdateQty(item.uniqueId, -1)} aria-label="Diminuir quantidade" className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400 hover:text-white rounded-xl transition-colors"><Minus className="w-3.5 h-3.5" /></button>
                            <span className="w-9 text-center font-black text-slate-100">{item.quantity}</span>
                            <button onClick={() => onUpdateQty(item.uniqueId, 1)} aria-label="Aumentar quantidade" className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400 hover:text-white rounded-xl transition-colors"><Plus className="w-3.5 h-3.5" /></button>
                          </div>
                          <div className="text-right">
                            <span className="font-black text-lg text-slate-100">{(unitPrice * item.quantity)}<span className="text-red-600">$</span></span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Upsell Inteligente */}
              {upsellItems.length > 0 && onAddProduct && (
                <section>
                  <SectionTitle icon={<Zap className="w-3.5 h-3.5 text-yellow-500" />}>
                    {hasPizza && !hasDrink ? 'Adicionar bebida?' : 'Que tal uma pizza?'}
                  </SectionTitle>
                  <div className="space-y-3">
                    {upsellItems.map(item => {
                      // Pizza sugerida entra no tamanho Média (o tamanho por omissão do menu) quando existe;
                      // antes entrava sempre no primeiro tamanho da lista (Familiar, o mais caro).
                      const defaultSize = item.category === 'PIZZAS'
                        ? (['MEDIO', 'FAMILIAR', 'PEQ'].find(s => typeof item.prices?.[s] === 'number' && item.prices[s] > 0) || Object.keys(item.prices)[0])
                        : (Object.keys(item.prices).includes('UN') ? 'UN' : Object.keys(item.prices)[0]);
                      const price = item.prices[defaultSize];
                      return (
                        <div key={item.id} className="flex items-center gap-4 p-3.5 bg-slate-900/30 border border-yellow-500/10 rounded-[20px] hover:border-yellow-500/30 transition-all animate-in fade-in duration-300">
                          <div className="w-11 h-11 bg-slate-800 rounded-2xl flex items-center justify-center text-xl flex-shrink-0">
                            {item.category === 'BEBIDAS' ? '🥤' : '🍕'}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-black text-white truncate">{item.name}</p>
                            <p className="text-xs text-yellow-500 font-bold mt-0.5">{item.category === 'PIZZAS' ? `${sizeLabel(defaultSize)} · ` : ''}{price}$</p>
                          </div>
                          <button
                            onClick={() => onAddProduct(item, defaultSize)}
                            aria-label={`Adicionar ${item.name}`} className="min-w-[44px] min-h-[44px] flex items-center justify-center p-2.5 bg-yellow-500/10 hover:bg-yellow-500 text-yellow-500 hover:text-black rounded-xl transition-all border border-yellow-500/20 hover:border-yellow-500 active:scale-95 flex-shrink-0"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* ===== ENTREGA ===== */}
              {onSelectZone && (
                <section>
                  <SectionTitle icon={<MapPin className="w-3.5 h-3.5 text-orange-400" />}>Entrega ou retirada</SectionTitle>
                  <div className={`space-y-2.5 p-4 rounded-3xl border transition-colors ${showZoneError && !zoneOk ? 'bg-red-600/10 border-red-500/50' : 'bg-slate-950/40 border-slate-800'}`}>
                    {/* Retirada na loja (fixo) */}
                    {(() => {
                      const pSel = zone?.id === PICKUP_ZONE.id || (!!zone && zone.name === PICKUP_ZONE.name);
                      return (
                        <button
                          type="button"
                          role="radio"
                          aria-checked={pSel}
                          onClick={() => { onSelectZone(PICKUP_ZONE); setShowZoneError(false); }}
                          className={`w-full min-h-[48px] px-4 py-2.5 rounded-2xl border flex items-center justify-between transition-all active:scale-[0.98] ${
                            pSel ? 'bg-brand border-transparent text-white shadow-lg shadow-orange-900/30' : 'bg-slate-800/50 border-slate-700 text-slate-200 hover:border-slate-600'
                          }`}
                        >
                          <span className="flex flex-col items-start">
                            <span className="text-sm font-black flex items-center gap-2"><Package className="w-4 h-4" /> Retirada na loja</span>
                            <span className={`text-[11px] font-bold flex items-center gap-1 mt-0.5 ml-6 ${pSel ? 'text-white/80' : 'text-slate-400'}`}><Clock className="w-3 h-3" /> Pronto em ~{PICKUP_ETA}</span>
                          </span>
                          <span className={`text-xs font-bold ${pSel ? 'text-white/80' : 'text-slate-400'}`}>Grátis</span>
                        </button>
                      );
                    })()}

                    {/* Zona de entrega: resumo + pesquisa + lista */}
                    <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1 pt-1">Ou escolha a sua zona de entrega</p>

                    {zone && zone.id !== PICKUP_ZONE.id && (
                      <div className="flex items-center justify-between gap-2 bg-orange-500/10 border border-orange-500/30 rounded-2xl px-4 py-2.5">
                        <span className="flex flex-col min-w-0">
                          <span className="text-sm font-black text-white flex items-center gap-2 min-w-0">
                            <MapPin className="w-4 h-4 text-orange-400 flex-shrink-0" />
                            <span className="truncate">{zone.name}</span>
                          </span>
                          <span className="text-[11px] font-bold text-orange-300/80 flex items-center gap-1 mt-0.5 ml-6">
                            <Clock className="w-3 h-3" /> {deliveryEtaText}
                          </span>
                        </span>
                        <span className="text-xs font-black text-orange-400 flex-shrink-0">{zone.price > 0 ? `+${zone.price}$` : 'Grátis'}</span>
                      </div>
                    )}

                    <div className="relative">
                      <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="search"
                        value={zoneSearch}
                        onChange={(e) => setZoneSearch(e.target.value)}
                        placeholder="Procurar a sua zona..."
                        aria-label="Procurar zona de entrega"
                        className="w-full bg-slate-900/70 border border-slate-700 rounded-2xl min-h-[44px] pl-9 pr-3 text-sm text-white font-medium placeholder:text-slate-500 focus:outline-none focus:border-orange-500/50 transition-all [&::-webkit-search-cancel-button]:hidden"
                      />
                    </div>

                    <div role="radiogroup" aria-label="Zona de entrega" className="max-h-44 overflow-y-auto pr-1 space-y-1.5 scrollbar-hide">
                      {(() => {
                        const norm = (s: string) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
                        const q = norm(zoneSearch);
                        const list = zones.filter(z => z.id !== PICKUP_ZONE.id).filter(z => !q || norm(z.name).includes(q));
                        if (list.length === 0) {
                          return <p className="text-xs text-slate-500 font-medium px-2 py-4 text-center">Nenhuma zona encontrada. Tente outro nome.</p>;
                        }
                        return list.map(z => {
                          const sel = zone?.id === z.id || (!!zone && zone.name === z.name);
                          return (
                            <button
                              key={z.id}
                              type="button"
                              role="radio"
                              aria-checked={sel}
                              onClick={() => { onSelectZone(z); setShowZoneError(false); }}
                              className={`w-full min-h-[44px] px-4 py-2 rounded-xl border flex items-center justify-between gap-2 text-left transition-all active:scale-[0.98] ${
                                sel ? 'bg-brand border-transparent text-white' : 'bg-slate-800/40 border-slate-700/70 text-slate-200 hover:border-slate-600'
                              }`}
                            >
                              <span className="text-sm font-bold leading-tight truncate">{z.name}</span>
                              <span className={`text-xs font-black flex-shrink-0 ${sel ? 'text-white/90' : 'text-orange-400'}`}>{z.price > 0 ? `+${z.price}$` : 'Grátis'}</span>
                            </button>
                          );
                        });
                      })()}
                    </div>

                    {showZoneError && !zoneOk && (
                      <p role="alert" className="text-xs font-bold text-red-400 ml-1">
                        Escolha a zona de entrega ou a retirada na loja.
                      </p>
                    )}
                  </div>
                </section>
              )}

              {/* ===== CONTACTO ===== */}
              <section>
                <SectionTitle icon={<UserIcon className="w-3.5 h-3.5 text-orange-400" />}>{user ? 'Contacto para o pedido' : 'Dados para entrega'}</SectionTitle>
                <div className="space-y-3 p-4 bg-slate-950/40 border border-slate-800 rounded-3xl">
                  {user && (
                    <p className="text-xs font-bold text-slate-300 ml-1 truncate">Cliente: {user.name}</p>
                  )}
                  <div className={`grid ${user ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'} gap-3`}>
                    {!user && (
                      <input
                        type="text"
                        placeholder="Seu nome"
                        aria-label="Seu nome"
                        autoComplete="name"
                        value={guestName}
                        onChange={(e) => setGuestName(e.target.value)}
                        className={`min-h-[48px] bg-slate-900 border ${showGuestError && !nameOk ? 'border-red-600' : 'border-slate-800'} rounded-2xl px-4 py-3 text-sm text-white outline-none focus:border-orange-500 transition-colors`}
                      />
                    )}
                    {needsPhone && (
                      <input
                        type="tel"
                        inputMode="tel"
                        placeholder="WhatsApp (7 dígitos)"
                        aria-label="Número de WhatsApp"
                        autoComplete="tel"
                        value={guestPhone}
                        onChange={(e) => setGuestPhone(e.target.value)}
                        className={`min-h-[48px] bg-slate-900 border ${showGuestError && !phoneOk ? 'border-red-600' : 'border-slate-800'} rounded-2xl px-4 py-3 text-sm text-white outline-none focus:border-orange-500 transition-colors`}
                      />
                    )}
                  </div>
                  {showGuestError && (!nameOk || !phoneOk) && (
                    <p role="alert" className="text-xs font-bold text-red-400 ml-1">
                      {!nameOk
                        ? '* Escreva o seu nome (pelo menos 2 letras).'
                        : !contactPhoneRaw.trim()
                          ? '* Escreva o seu número de WhatsApp para a pizzaria poder contactar-lhe.'
                          : '* O número de WhatsApp deve ter 7 dígitos (ex.: 991 23 45).'}
                    </p>
                  )}
                </div>
              </section>

              {/* ===== PAGAMENTO ===== */}
              <section>
                <SectionTitle icon={<CreditCard className="w-3.5 h-3.5 text-orange-400" />}>Forma de pagamento</SectionTitle>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    onClick={() => setPaymentMethod('DINHEIRO')}
                    className={`p-4 rounded-2xl flex flex-col items-center gap-2 transition-all border ${
                      paymentMethod === 'DINHEIRO'
                        ? 'bg-green-600/20 border-green-500 text-green-400'
                        : 'bg-slate-800/50 border-slate-700 text-slate-400 hover:border-slate-600'
                    }`}
                  >
                    <Banknote className="w-6 h-6" />
                    <span className="text-[10px] font-black uppercase tracking-wider">Dinheiro</span>
                  </button>
                  <button
                    onClick={() => setPaymentMethod('CARTAO')}
                    className={`p-4 rounded-2xl flex flex-col items-center gap-2 transition-all border ${
                      paymentMethod === 'CARTAO'
                        ? 'bg-blue-600/20 border-blue-500 text-blue-400'
                        : 'bg-slate-800/50 border-slate-700 text-slate-400 hover:border-slate-600'
                    }`}
                  >
                    <CreditCard className="w-6 h-6" />
                    <span className="text-[10px] font-black uppercase tracking-wider">Cartão</span>
                  </button>
                  <button
                    onClick={() => setPaymentMethod('VINTI4')}
                    className={`p-4 rounded-2xl flex flex-col items-center gap-2 transition-all border col-span-2 ${
                      paymentMethod === 'VINTI4'
                        ? 'bg-red-600/20 border-red-500 text-red-400'
                        : 'bg-slate-800/50 border-slate-700 text-slate-400 hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <CreditCard className="w-5 h-5" />
                      <span className="text-[11px] font-black uppercase tracking-wider">vinti4 · Pagamento Online</span>
                    </div>
                    <span className="text-[9px] opacity-60 uppercase tracking-widest">SISP EasyLink</span>
                  </button>
                </div>
              </section>

              {/* ===== CÓDIGO DE DESCONTO ===== */}
              {onApplyCoupon && (
                <section>
                  <SectionTitle icon={<Ticket className="w-3.5 h-3.5 text-orange-400" />}>Código de desconto</SectionTitle>
                  {appliedCoupon ? (
                    <div className="flex items-center justify-between gap-2 bg-green-600/10 border border-green-500/30 rounded-2xl px-4 py-3">
                      <span className="flex items-center gap-2 min-w-0">
                        <CheckCircle2 className="w-5 h-5 text-green-400 flex-shrink-0" />
                        <span className="min-w-0">
                          <span className="block text-sm font-black text-green-300 truncate">{appliedCoupon.code}</span>
                          <span className="block text-[11px] font-bold text-green-400/80">−{discount}$ de desconto</span>
                        </span>
                      </span>
                      {onRemoveCoupon && (
                        <button
                          onClick={() => { onRemoveCoupon(); setCouponMsg(null); }}
                          aria-label="Remover cupão"
                          className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400 hover:text-red-400 rounded-xl transition-colors"
                        >
                          <X className="w-5 h-5" />
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={couponInput}
                          onChange={(e) => { setCouponInput(e.target.value.toUpperCase()); setCouponMsg(null); }}
                          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleApplyCoupon(); } }}
                          placeholder="Ex.: PROMO10"
                          aria-label="Código de desconto"
                          className="flex-1 min-h-[48px] bg-slate-900 border border-slate-800 rounded-2xl px-4 text-sm text-white uppercase outline-none focus:border-orange-500 transition-colors placeholder:text-slate-600 placeholder:normal-case"
                        />
                        <button
                          onClick={handleApplyCoupon}
                          disabled={couponLoading}
                          className="shrink-0 min-h-[48px] px-5 rounded-2xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-black uppercase tracking-widest transition-all disabled:opacity-60"
                        >
                          {couponLoading ? '...' : 'Aplicar'}
                        </button>
                      </div>
                      {couponMsg && <p className="text-xs font-bold text-amber-400 ml-1">{couponMsg}</p>}
                    </div>
                  )}
                </section>
              )}

              {/* ===== NOTAS ===== */}
              <section>
                <SectionTitle icon={<Info className="w-3.5 h-3.5 text-orange-400" />}>Instruções especiais</SectionTitle>
                <textarea
                  value={notes}
                  onChange={(e) => onNotesChange(e.target.value)}
                  placeholder="Ex: Tirar cebola, trocar ingrediente, ponto da massa..."
                  className="w-full bg-slate-900/50 border border-slate-800 rounded-3xl p-4 text-slate-300 text-sm h-24 resize-none outline-none focus:border-orange-500 transition-colors placeholder:text-slate-600 font-medium"
                />
              </section>
            </div>
          )}
        </div>

        {/* ===== RODAPÉ FIXO (resumo + ação) ===== */}
        {cart.length > 0 && (
          <footer className="shrink-0 border-t border-white/10 bg-slate-950/80 backdrop-blur-xl px-5 py-4 space-y-3">
            <div className="space-y-1.5">
              <div className="flex justify-between text-slate-500 text-[10px] font-black uppercase tracking-widest">
                <span>Subtotal</span>
                <span>{subtotal}$</span>
              </div>
              {boxesPrice > 0 && (
                <div className="flex justify-between text-slate-500 text-[10px] font-black uppercase tracking-widest">
                  <span>Caixas ({boxCount} × {boxPrice}$)</span>
                  <span>{boxesPrice}$</span>
                </div>
              )}
              <div className="flex justify-between text-slate-500 text-[10px] font-black uppercase tracking-widest">
                <span>Taxa de entrega</span>
                <span>{zone ? `${deliveryPrice}$` : '--'}</span>
              </div>
              {zone && (
                <div className="flex justify-between text-slate-500 text-[10px] font-black uppercase tracking-widest">
                  <span className="flex items-center gap-1"><Clock className="w-3 h-3" /> {isPickupZone ? 'Pronto em' : 'Entrega estimada'}</span>
                  <span className="text-orange-400">{isPickupZone ? `~${PICKUP_ETA}` : `~${deliveryEtaText}`}</span>
                </div>
              )}
              {discount > 0 && (
                <div className="flex justify-between text-green-400 text-[10px] font-black uppercase tracking-widest">
                  <span className="flex items-center gap-1"><Ticket className="w-3 h-3" /> Desconto {appliedCoupon ? `(${appliedCoupon.code})` : ''}</span>
                  <span>−{discount}$</span>
                </div>
              )}
              <div className="flex justify-between items-end pt-2.5 mt-1 border-t border-white/10">
                <span className="text-[11px] font-black uppercase tracking-widest text-slate-400">Total</span>
                <span className="text-3xl font-black text-white tracking-tighter">{totalWithDiscount}<span className="text-red-600">$</span></span>
              </div>
            </div>

            {isBelowMin && (
              <p className="text-[11px] font-black text-amber-400 uppercase tracking-wider text-center leading-relaxed">
                Pedido mínimo {minOrder}$ · faltam {minOrder - total}$
              </p>
            )}
            {!isBelowMin && showZoneError && !zoneOk && (
              <p className="text-[11px] font-bold text-red-400 text-center">Escolha a zona de entrega acima ↑</p>
            )}
            {!isBelowMin && !showZoneError && showGuestError && (!nameOk || !phoneOk) && (
              <p className="text-[11px] font-bold text-red-400 text-center">Preencha o contacto acima ↑</p>
            )}

            <div className="flex gap-2">
              <button
                onClick={handlePrint}
                aria-label="Imprimir cupão"
                title="Imprimir cupão"
                className="shrink-0 min-w-[56px] min-h-[56px] flex items-center justify-center bg-slate-800 hover:bg-slate-700 rounded-2xl text-slate-400 hover:text-white transition-all"
              >
                <Printer className="w-5 h-5" />
              </button>
              <button
                onClick={handleFinalOrder}
                disabled={cart.length === 0 || isBelowMin || vinti4Loading || checking || !acceptingOrders}
                className={`flex-1 text-white font-black py-4 rounded-2xl flex items-center justify-center gap-2.5 transition-all active:scale-[0.98] shadow-xl disabled:opacity-50 ${
                  paymentMethod === 'VINTI4'
                    ? 'bg-red-600 hover:bg-red-500 shadow-red-900/20'
                    : 'bg-green-600 hover:bg-green-500 shadow-green-900/20'
                }`}
              >
                {checking && !vinti4Loading ? (
                  <>
                    <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    A VERIFICAR...
                  </>
                ) : vinti4Loading ? (
                  <>
                    <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    A PROCESSAR...
                  </>
                ) : !acceptingOrders ? (
                  <><AlertCircle className="w-5 h-5" /> Não estamos a receber pedidos</>
                ) : paymentMethod === 'VINTI4' ? (
                  <><CreditCard className="w-5 h-5" /> {isBelowMin ? 'VALOR MÍNIMO NÃO ATINGIDO' : 'PAGAR COM VINTI4'}</>
                ) : (
                  <><MessageCircle className="w-5 h-5" /> {isBelowMin ? 'VALOR MÍNIMO NÃO ATINGIDO' : 'ENVIAR PEDIDO AGORA'}</>
                )}
              </button>
            </div>
          </footer>
        )}
      </div>
    </div>
  );
};

export default CartSheet;
