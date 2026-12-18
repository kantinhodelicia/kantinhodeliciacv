import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Receipt, Search, Phone, MessageCircle, AlertCircle, ArrowRight, MapPin, Package, Clock, X, Bell, Download, Printer, RefreshCw, AlertTriangle } from 'lucide-react';
import { SaleRecord, OrderStatus, CartItem } from '../types';

interface Props {
  sales: SaleRecord[];
  onChangeStatus: (sale: SaleRecord, status: OrderStatus) => Promise<void> | void;
  /** Alerta sonoro/vibração quando chega pedido novo (default true). */
  soundEnabled?: boolean;
  /** A carregar pedidos do servidor. */
  loading?: boolean;
  /** Mensagem de erro ao carregar pedidos (null/undefined = sem erro). */
  loadError?: string | null;
  /** Opcional: "Tentar de novo" no banner de erro. */
  onRetry?: () => void;
}

type DateFilter = 'HOJE' | '7D' | '30D' | 'TUDO';

const ACTIVE: OrderStatus[] = ['RECEBIDO', 'PREPARO', 'PRONTO', 'ENTREGUE'];
const DONE: OrderStatus[] = ['CONCLUIDO', 'CANCELADO'];
const FLOW: OrderStatus[] = ['RECEBIDO', 'PREPARO', 'PRONTO', 'ENTREGUE', 'CONCLUIDO'];

const STYLE: Record<OrderStatus, { label: string; bar: string; chip: string; btn: string }> = {
  RECEBIDO: { label: 'Recebido', bar: 'bg-amber-400', chip: 'bg-amber-400/10 text-amber-300 border-amber-400/30', btn: 'bg-amber-500 hover:bg-amber-400 text-black' },
  PREPARO: { label: 'Em preparo', bar: 'bg-orange-500', chip: 'bg-orange-500/10 text-orange-300 border-orange-500/30', btn: 'bg-orange-700 hover:bg-orange-600 text-white' },
  PRONTO: { label: 'Pronto', bar: 'bg-sky-400', chip: 'bg-sky-400/10 text-sky-300 border-sky-400/30', btn: 'bg-sky-700 hover:bg-sky-600 text-white' },
  ENTREGUE: { label: 'Entregue', bar: 'bg-emerald-400', chip: 'bg-emerald-400/10 text-emerald-300 border-emerald-400/30', btn: 'bg-emerald-700 hover:bg-emerald-600 text-white' },
  CONCLUIDO: { label: 'Concluído', bar: 'bg-emerald-600', chip: 'bg-emerald-600/10 text-emerald-300 border-emerald-600/30', btn: 'bg-emerald-700 hover:bg-emerald-600 text-white' },
  CANCELADO: { label: 'Cancelado', bar: 'bg-slate-500', chip: 'bg-slate-700/30 text-slate-300 border-slate-500/40', btn: 'bg-slate-700 text-white' },
};

const DATE_FILTERS: [DateFilter, string][] = [['HOJE', 'Hoje'], ['7D', '7 dias'], ['30D', '30 dias'], ['TUDO', 'Tudo']];

const money = (n: number) => `${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}$`;

const ago = (ts: number, now: number) => {
  const m = Math.max(0, Math.floor((now - ts) / 60000));
  if (m < 1) return 'agora mesmo';
  if (m < 60) return `há ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `há ${h} h ${m % 60 ? `${m % 60} min` : ''}`.trim();
  return new Date(ts).toLocaleDateString('pt-PT', { day: '2-digit', month: '2-digit' });
};

const digits = (s?: string) => (s || '').replace(/\D/g, '');
// Números CV com 7 dígitos ganham o indicativo 238.
const intlPhone = (s?: string) => { const d = digits(s); return d.length <= 7 ? (d ? '238' + d : '') : d; };
const shortId = (id: string) => id.replace(/^sale-/, '').slice(-6).toUpperCase();
const isPickup = (s: SaleRecord) => !s.zoneName || /retirada/i.test(s.zoneName);

// Retirada local salta o passo "Entregue".
const nextStatus = (s: SaleRecord): OrderStatus | null => {
  const flow = isPickup(s) ? FLOW.filter(x => x !== 'ENTREGUE') : FLOW;
  const i = flow.indexOf(s.status);
  if (i === -1 || i === flow.length - 1) return null;
  return flow[i + 1];
};

const itemLabel = (it: CartItem) =>
  it.isHalfAndHalf && it.leftHalf && it.rightHalf ? `½ ${it.leftHalf.name} + ½ ${it.rightHalf.name}` : it.name;

const itemsText = (s: SaleRecord) =>
  s.items && s.items.length > 0
    ? s.items.map(it => `${it.quantity}x ${itemLabel(it)}${it.size && it.size !== 'UN' ? ` (${it.size})` : ''}${it.extras?.length ? ` + ${it.extras.map(e => e.name).join(', ')}` : ''}${it.needsBox ? ' [caixa]' : ''}`).join(' | ')
    : s.itemsDetail || '';

const waMessage = (s: SaleRecord) => {
  const nome = s.customerName?.split(' ')[0] || '';
  const nr = shortId(s.id);
  const pre = `Olá${nome ? ' ' + nome : ''}! `;
  switch (s.status) {
    case 'RECEBIDO': return `${pre}Recebemos o seu pedido nº ${nr} no Kantinho Delícia. Já estamos a tratar dele.`;
    case 'PREPARO': return `${pre}O seu pedido nº ${nr} está a ser preparado.`;
    case 'PRONTO': return isPickup(s)
      ? `${pre}O seu pedido nº ${nr} está pronto! Pode passar para levantar.`
      : `${pre}O seu pedido nº ${nr} está pronto e vai sair para entrega.`;
    case 'ENTREGUE': return `${pre}O seu pedido nº ${nr} foi entregue. Bom apetite!`;
    case 'CONCLUIDO': return `${pre}Obrigado pela preferência! O seu pedido nº ${nr} foi concluído. Volte sempre ao Kantinho Delícia.`;
    case 'CANCELADO': return `${pre}Lamentamos, mas o seu pedido nº ${nr} foi cancelado. Se quiser, fale connosco para refazermos.`;
    default: return pre;
  }
};

const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const csvCell = (v: unknown) => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // evita injeção de fórmulas no Excel
  return `"${s.replace(/"/g, '""')}"`;
};

const fmtDateTime = (ts: number) =>
  new Date(ts).toLocaleString('pt-PT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

// ---- Alerta sonoro (Web Audio, sem ficheiros) ----
let audioCtx: AudioContext | null = null;
const getCtx = () => {
  if (audioCtx) return audioCtx;
  const C = (window as any).AudioContext || (window as any).webkitAudioContext;
  if (!C) return null;
  audioCtx = new C();
  return audioCtx;
};

const playBeep = () => {
  try {
    const ctx = getCtx();
    if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const t0 = ctx.currentTime + 0.02;
    [880, 1175, 880, 1175].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      const s = t0 + i * 0.22;
      g.gain.setValueAtTime(0.0001, s);
      g.gain.exponentialRampToValueAtTime(0.35, s + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, s + 0.18);
      o.connect(g).connect(ctx.destination);
      o.start(s);
      o.stop(s + 0.2);
    });
  } catch { /* som é opcional */ }
};

const AdminOrders: React.FC<Props> = ({ sales, onChangeStatus, soundEnabled = true, loading = false, loadError = null, onRetry }) => {
  const [tab, setTab] = useState<'ATIVOS' | 'HISTORICO'>('ATIVOS');
  const [statusFilter, setStatusFilter] = useState<OrderStatus | 'TODOS'>('TODOS');
  const [dateFilter, setDateFilter] = useState<DateFilter>('7D');
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const [cancelTarget, setCancelTarget] = useState<SaleRecord | null>(null);
  const [newCount, setNewCount] = useState(0);
  type Paper = '58' | '80' | 'A5' | 'A4' | 'CUSTOM';
  const [paper, setPaperState] = useState<Paper>(() => (localStorage.getItem('kd_paper') as Paper) || '58');
  const [customMm, setCustomMmState] = useState<number>(() => Number(localStorage.getItem('kd_paper_mm')) || 72);
  const setPaper = (v: Paper) => { setPaperState(v); localStorage.setItem('kd_paper', v); };
  const setCustomMm = (n: number) => { const v = Math.min(210, Math.max(40, Math.round(n) || 58)); setCustomMmState(v); localStorage.setItem('kd_paper_mm', String(v)); };
  const [notice, setNotice] = useState<string | null>(null);

  const seenRef = useRef<Set<string> | null>(null);
  const soundRef = useRef(soundEnabled);
  soundRef.current = soundEnabled;

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  // Desbloqueia o áudio no primeiro toque (política dos browsers).
  useEffect(() => {
    const unlock = () => { const c = getCtx(); if (c && c.state === 'suspended') c.resume().catch(() => {}); };
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);

  // Deteta ids novos em `sales`.
  useEffect(() => {
    if (loading && sales.length === 0) return;
    const ids = new Set(sales.map(s => s.id));
    if (seenRef.current === null) { seenRef.current = ids; return; }
    const seen = seenRef.current;
    const fresh = sales.filter(s => !seen.has(s.id) && s.status === 'RECEBIDO' && Date.now() - s.timestamp < 15 * 60000);
    seenRef.current = ids;
    if (fresh.length > 0) {
      setNewCount(c => c + fresh.length);
      if (soundRef.current) {
        playBeep();
        try { navigator.vibrate?.([200, 100, 200]); } catch { /* ignore */ }
      }
    }
  }, [sales, loading]);

  useEffect(() => {
    const clear = () => setNewCount(0);
    window.addEventListener('focus', clear);
    return () => window.removeEventListener('focus', clear);
  }, []);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    sales.forEach(s => { c[s.status] = (c[s.status] || 0) + 1; });
    return c;
  }, [sales]);

  const activeCount = ACTIVE.reduce((a, s) => a + (counts[s] || 0), 0);
  const doneCount = DONE.reduce((a, s) => a + (counts[s] || 0), 0);
  const receivedCount = counts.RECEBIDO || 0;

  // Título da aba: contador de pedidos por atender + pisca quando chega novo.
  useEffect(() => {
    const base = document.title.replace(/^\(\d+\)\s(?:NOVO PEDIDO!\s)?/, '');
    if (receivedCount === 0 && newCount === 0) { document.title = base; return; }
    const normal = `(${receivedCount}) ${base}`;
    if (newCount === 0) { document.title = normal; return () => { document.title = base; }; }
    let on = true;
    document.title = `(${receivedCount}) NOVO PEDIDO! ${base}`;
    const t = setInterval(() => {
      on = !on;
      document.title = on ? `(${receivedCount}) NOVO PEDIDO! ${base}` : normal;
    }, 1000);
    return () => { clearInterval(t); document.title = base; };
  }, [receivedCount, newCount]);

  useEffect(() => () => { document.title = document.title.replace(/^\(\d+\)\s(?:NOVO PEDIDO!\s)?/, ''); }, []);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    const set = tab === 'ATIVOS' ? ACTIVE : DONE;
    let since = 0;
    if (tab === 'HISTORICO' && dateFilter !== 'TUDO') {
      const d = new Date(now);
      d.setHours(0, 0, 0, 0);
      if (dateFilter === '7D') d.setDate(d.getDate() - 6);
      if (dateFilter === '30D') d.setDate(d.getDate() - 29);
      since = d.getTime();
    }
    return sales
      .filter(s => set.includes(s.status))
      .filter(s => tab !== 'ATIVOS' || statusFilter === 'TODOS' || s.status === statusFilter)
      .filter(s => tab !== 'HISTORICO' || s.timestamp >= since)
      .filter(s => !q || s.customerName.toLowerCase().includes(q) || digits(s.customerPhone).includes(digits(q) || '\u0000') || s.id.toLowerCase().includes(q) || shortId(s.id).toLowerCase().includes(q))
      // Cozinha: o mais antigo primeiro. Histórico: o mais recente primeiro.
      .sort((a, b) => tab === 'ATIVOS' ? a.timestamp - b.timestamp : b.timestamp - a.timestamp);
  }, [sales, tab, statusFilter, dateFilter, query, now]);

  const run = async (sale: SaleRecord, status: OrderStatus) => {
    setBusyId(sale.id);
    try { await onChangeStatus(sale, status); } finally { setBusyId(null); }
  };

  const confirmCancel = async () => {
    const target = cancelTarget;
    if (!target) return;
    setCancelTarget(null);
    await run(target, 'CANCELADO');
  };

  const flash = (msg: string) => { setNotice(msg); setTimeout(() => setNotice(null), 5000); };

  const exportCsv = () => {
    if (list.length === 0) return;
    const head = ['Nº', 'Data', 'Cliente', 'Telefone', 'Estado', 'Destino', 'Pagamento', 'Itens', 'Observações', 'Total'];
    const rows = list.map(s => [shortId(s.id), fmtDateTime(s.timestamp), s.customerName, s.customerPhone || '', STYLE[s.status].label, isPickup(s) ? 'Retirada' : s.zoneName, s.paymentMethod || 'DINHEIRO', itemsText(s), s.notes || '', Math.round(s.total)]);
    const csv = '﻿' + [head, ...rows].map(r => r.map(csvCell).join(';')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `pedidos-${dateFilter.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const printTicket = (s: SaleRecord) => {
    const w = window.open('', '_blank', 'width=420,height=640');
    if (!w) { flash('O browser bloqueou a janela de impressão. Permita pop-ups para este site.'); return; }
    const items = s.items && s.items.length > 0
      ? s.items.map(it => `<div class="it"><b>${it.quantity}x</b> ${esc(itemLabel(it))}${it.size && it.size !== 'UN' ? ` (${esc(it.size)})` : ''}${it.extras?.length ? `<div class="sub">+ ${esc(it.extras.map(e => e.name).join(', '))}</div>` : ''}${it.needsBox ? '<div class="sub">com caixa</div>' : ''}</div>`).join('')
      : `<div class="it">${esc(s.itemsDetail || 'Sem detalhe dos itens')}</div>`;
    const dest = isPickup(s) ? 'RETIRADA' : `ENTREGA: ${s.zoneName}`;
    const isSheet = paper === 'A4' || paper === 'A5';
    const rollMm = paper === '58' ? 58 : paper === '80' ? 80 : customMm;
    const pageRule = isSheet ? `size:${paper};margin:12mm` : `size:${rollMm}mm auto;margin:2mm`;
    const bodyWidth = isSheet ? (paper === 'A4' ? '120mm' : '100mm') : `${rollMm - 4}mm`;
    const fontPx = isSheet ? 14 : rollMm <= 60 ? 11 : 13;
    w.document.write(`<!doctype html><html lang="pt"><head><meta charset="utf-8"><title>Fatura ${esc(shortId(s.id))}</title><style>
@page{${pageRule}}
*{box-sizing:border-box}
body{font-family:'Courier New',monospace;font-size:${fontPx}px;color:#000;margin:0 auto;width:${bodyWidth};padding:2mm 0}
h1{font-size:1.25em;text-align:center;margin:0 0 4px}
.c{text-align:center}.hr{border-top:1px dashed #000;margin:6px 0}
.it{margin:3px 0;word-break:break-word}.sub{font-size:.9em;padding-left:10px}
.row{display:flex;justify-content:space-between;gap:6px}.tot{font-size:1.3em;font-weight:bold}
.obs{border:1px solid #000;padding:3px;margin-top:4px;word-break:break-word}
.b{word-break:break-word}
@media print{.noprint{display:none}}
</style></head><body>
<h1>KANTINHO DELÍCIA</h1>
<div class="c"><b>FATURA SIMPLES</b></div>
<div class="c">Pedido nº <b>${esc(shortId(s.id))}</b></div>
<div class="c">${esc(fmtDateTime(s.timestamp))}</div>
<div class="hr"></div>
<div class="b"><b>${esc(s.customerName)}</b></div>
${digits(s.customerPhone) ? `<div>${esc(s.customerPhone || '')}</div>` : ''}
<div class="b">${esc(dest)}</div>
<div class="hr"></div>
${items}
${s.notes ? `<div class="obs"><b>OBS:</b> ${esc(s.notes)}</div>` : ''}
<div class="hr"></div>
<div class="row tot"><span>TOTAL</span><span>${esc(money(s.total))}</span></div>
<div class="row"><span>Pagamento</span><span>${esc(s.paymentMethod || 'DINHEIRO')}</span></div>
<div class="hr"></div>
<div class="c">Obrigado pela preferência!</div>
<div class="c" style="font-size:.8em;margin-top:4px">Documento sem valor fiscal</div>
<script>window.onload=function(){setTimeout(function(){window.focus();window.print();},150)}<\/script>
</body></html>`);
    w.document.close();
  };

  const tapBtn = 'min-h-[44px]';
  const showError = !!loadError;
  const showSkeleton = loading && sales.length === 0 && !showError;

  return (
    <div className="space-y-6 md:space-y-8 animate-in fade-in duration-500 w-full">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-5">
        <div className="min-w-0">
          <h2 className="text-3xl md:text-5xl font-black uppercase tracking-tighter italic">Gestão de <span className="text-red-600">Pedidos</span></h2>
          <p className="text-slate-400 text-xs md:text-sm mt-2 font-medium">Os mais antigos aparecem primeiro. Use o botão grande para avançar cada pedido.</p>
        </div>
        <div className="flex bg-slate-900 border border-slate-800 rounded-2xl p-1.5 w-full md:w-auto">
          {([['ATIVOS', 'Em andamento', activeCount], ['HISTORICO', 'Finalizados', doneCount]] as const).map(([id, label, n]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`${tapBtn} flex-1 md:flex-none whitespace-nowrap px-5 md:px-7 py-3 rounded-xl font-black text-[11px] uppercase tracking-widest transition-all flex items-center justify-center gap-2 ${tab === id ? 'bg-red-600 text-white shadow-lg' : 'text-slate-400 hover:text-white'}`}
            >
              {label}
              <span className={`px-1.5 py-0.5 rounded-md text-[11px] ${tab === id ? 'bg-white text-red-600' : 'bg-slate-800 text-slate-300'}`}>{n}</span>
            </button>
          ))}
        </div>
      </div>

      {newCount > 0 && (
        <button
          onClick={() => setNewCount(0)}
          className={`${tapBtn} w-full flex items-center justify-between gap-3 bg-amber-500 text-black rounded-2xl px-5 py-3 font-black text-xs uppercase tracking-widest animate-pulse`}
          role="status"
        >
          <span className="flex items-center gap-2"><Bell className="w-4 h-4" /> {newCount === 1 ? 'Chegou 1 pedido novo' : `Chegaram ${newCount} pedidos novos`}</span>
          <span className="flex items-center gap-1 text-[11px]">Dispensar <X className="w-4 h-4" /></span>
        </button>
      )}

      {showError && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 bg-red-950/40 border border-red-500/40 rounded-2xl px-5 py-4" role="alert">
          <AlertTriangle className="w-5 h-5 text-red-400 flex-shrink-0" />
          <p className="flex-1 text-sm text-red-200 font-medium break-words">Não foi possível carregar os pedidos. {loadError}{sales.length > 0 ? ' A lista abaixo pode estar desatualizada.' : ''}</p>
          {onRetry && (
            <button onClick={onRetry} className={`${tapBtn} px-5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-black text-xs uppercase tracking-widest flex items-center justify-center gap-2`}>
              <RefreshCw className="w-4 h-4" /> Tentar de novo
            </button>
          )}
        </div>
      )}

      {notice && <div className="bg-slate-800 border border-slate-600 rounded-2xl px-5 py-3 text-sm text-slate-100 break-words" role="status">{notice}</div>}

      <div className="flex flex-col md:flex-row gap-3 md:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Procurar por nome, telefone ou nº do pedido"
            className="w-full min-h-[48px] bg-slate-900 border border-slate-800 rounded-2xl py-4 pl-11 pr-14 text-base md:text-xs text-white outline-none focus:border-red-600 placeholder:text-slate-400"
          />
          {query && (
            <button onClick={() => setQuery('')} aria-label="Limpar pesquisa" className="absolute right-1 top-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center text-slate-400 hover:text-white"><X className="w-5 h-5" /></button>
          )}
        </div>
        {tab === 'ATIVOS' && (
          <div className="flex gap-2 overflow-x-auto scrollbar-hide">
            {(['TODOS', ...ACTIVE] as const).map(s => (
              <button
                key={s}
                onClick={() => setStatusFilter(s)}
                className={`${tapBtn} whitespace-nowrap px-4 py-3 rounded-xl border text-[11px] font-black uppercase tracking-widest transition-all ${statusFilter === s ? 'bg-white text-gray-900 border-white' : 'bg-slate-900 border-slate-800 text-slate-300 hover:text-white'}`}
              >
                {s === 'TODOS' ? 'Todos' : STYLE[s].label}{s !== 'TODOS' && counts[s] ? ` · ${counts[s]}` : ''}
              </button>
            ))}
          </div>
        )}
      </div>

      {tab === 'HISTORICO' && (
        <div className="flex flex-col md:flex-row gap-3 md:items-center md:justify-between">
          <div className="flex gap-2 overflow-x-auto scrollbar-hide">
            {DATE_FILTERS.map(([id, label]) => (
              <button
                key={id}
                onClick={() => setDateFilter(id)}
                className={`${tapBtn} whitespace-nowrap px-4 py-3 rounded-xl border text-[11px] font-black uppercase tracking-widest transition-all ${dateFilter === id ? 'bg-white text-gray-900 border-white' : 'bg-slate-900 border-slate-800 text-slate-300 hover:text-white'}`}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            onClick={exportCsv}
            disabled={list.length === 0}
            className={`${tapBtn} px-5 rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-100 text-[11px] font-black uppercase tracking-widest flex items-center justify-center gap-2 disabled:opacity-40`}
          >
            <Download className="w-4 h-4" /> Exportar CSV ({list.length})
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 font-bold uppercase tracking-widest">
        <Printer className="w-4 h-4" /> Papel da fatura:
        {([['58','58 mm'],['80','80 mm'],['A5','A5'],['A4','A4'],['CUSTOM','Outro']] as const).map(([id, label]) => (
          <button key={id} onClick={() => setPaper(id)} className={`${tapBtn} px-4 rounded-xl border ${paper === id ? 'bg-white text-gray-900 border-white' : 'bg-slate-900 border-slate-800 text-slate-300'}`}>{label}</button>
        ))}
        {paper === 'CUSTOM' && (
          <label className="flex items-center gap-2 normal-case tracking-normal">
            <input type="number" inputMode="numeric" min={40} max={210} value={customMm} onChange={(e) => setCustomMm(Number(e.target.value))} className="w-20 min-h-[44px] bg-slate-900 border border-slate-800 rounded-xl px-3 text-base text-white outline-none focus:border-red-600" aria-label="Largura do papel em milímetros" />
            mm
          </label>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-5">
        {showSkeleton && [0, 1, 2].map(i => (
          <div key={i} className="bg-slate-900/60 border border-slate-800 rounded-[28px] p-7 space-y-4 animate-pulse" aria-hidden="true">
            <div className="h-5 w-24 rounded-lg bg-slate-800" />
            <div className="h-6 w-2/3 rounded-lg bg-slate-800" />
            <div className="h-24 rounded-2xl bg-slate-800/70" />
            <div className="h-14 rounded-2xl bg-slate-800" />
          </div>
        ))}

        {!showSkeleton && list.map(sale => {
          const st = STYLE[sale.status];
          const next = nextStatus(sale);
          const waitMin = Math.floor((now - sale.timestamp) / 60000);
          const late = sale.status === 'RECEBIDO' && waitMin >= 15;
          const isActive = ACTIVE.includes(sale.status);
          const phone = intlPhone(sale.customerPhone);
          const pickup = isPickup(sale);
          const busy = busyId === sale.id;
          return (
            <div key={sale.id} className={`relative bg-slate-900/60 border rounded-[28px] overflow-hidden flex flex-col transition-colors ${late ? 'border-red-500/50' : 'border-slate-800 hover:border-slate-600'}`}>
              <div className={`h-1.5 w-full ${st.bar}`} />
              <div className="p-5 md:p-7 flex flex-col flex-1">
                <div className="flex justify-between items-start gap-3 mb-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-3">
                      <span className={`inline-block px-2.5 py-1 rounded-lg border text-[11px] font-black uppercase tracking-widest ${st.chip}`}>{st.label}</span>
                      <span className="text-[11px] font-black text-slate-400 tracking-widest">#{shortId(sale.id)}</span>
                    </div>
                    <h3 className="text-xl font-black text-white leading-tight break-words">{sale.customerName}</h3>
                    <p className={`text-xs font-bold mt-1.5 flex flex-wrap items-center gap-1.5 ${late ? 'text-red-300' : 'text-slate-400'}`}>
                      <Clock className="w-3.5 h-3.5" /> {ago(sale.timestamp, now)}
                      {late && <span className="uppercase tracking-widest text-[11px]"> · a esperar</span>}
                    </p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="text-2xl font-black text-emerald-400">{money(sale.total)}</p>
                    <p className="text-[11px] font-black text-slate-400 uppercase tracking-widest">{sale.paymentMethod || 'DINHEIRO'}</p>
                  </div>
                </div>

                <div className="bg-slate-950/70 rounded-2xl p-4 mb-4 border border-slate-800/50 space-y-3">
                  {sale.items && sale.items.length > 0 ? (
                    <ul className="space-y-1.5">
                      {sale.items.map((it, i) => (
                        <li key={i} className="text-sm text-slate-100 font-medium leading-snug flex gap-2">
                          <span className="font-black text-white flex-shrink-0">{it.quantity}×</span>
                          <span className="min-w-0 break-words">
                            {itemLabel(it)}
                            {it.size && it.size !== 'UN' && <span className="text-slate-400"> · {it.size}</span>}
                            {it.extras && it.extras.length > 0 && <span className="block text-xs text-slate-400">+ {it.extras.map(e => e.name).join(', ')}</span>}
                            {it.needsBox && <span className="ml-1.5 text-[11px] text-slate-400 uppercase">caixa</span>}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-slate-200 font-medium leading-relaxed break-words">{sale.itemsDetail || 'Sem detalhe dos itens'}</p>
                  )}
                  {sale.notes && (
                    <div className="pt-3 border-t border-slate-800/50">
                      <p className="text-[11px] font-black text-yellow-400 uppercase tracking-widest mb-1 flex items-center gap-1.5"><AlertCircle className="w-3.5 h-3.5" /> Observação</p>
                      <p className="text-sm text-yellow-300 italic break-words whitespace-pre-wrap">"{sale.notes}"</p>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 mb-4">
                  <span className="min-h-[44px] max-w-full text-[11px] font-black text-slate-200 uppercase tracking-widest bg-slate-800/60 px-3 py-2 rounded-lg flex items-center gap-1.5 break-words">
                    {pickup ? <Package className="w-3.5 h-3.5 flex-shrink-0" /> : <MapPin className="w-3.5 h-3.5 flex-shrink-0" />}
                    <span className="min-w-0 break-words">{pickup ? 'Retirada' : sale.zoneName}</span>
                  </span>
                  {phone && (
                    <>
                      <a href={`tel:+${phone}`} className="min-h-[44px] max-w-full text-[11px] font-black text-slate-200 uppercase tracking-widest bg-slate-800/60 hover:bg-slate-700 px-4 py-2 rounded-lg flex items-center gap-1.5 transition-colors"><Phone className="w-3.5 h-3.5 flex-shrink-0" /> <span className="break-all">{sale.customerPhone}</span></a>
                      <a
                        href={`https://wa.me/${phone}?text=${encodeURIComponent(waMessage(sale))}`}
                        target="_blank"
                        rel="noreferrer"
                        title={waMessage(sale)}
                        className="min-h-[44px] text-[11px] font-black text-emerald-300 uppercase tracking-widest bg-emerald-500/10 hover:bg-emerald-500/20 px-4 py-2 rounded-lg flex items-center gap-1.5 transition-colors"
                      ><MessageCircle className="w-3.5 h-3.5" /> WhatsApp</a>
                    </>
                  )}
                  <button onClick={() => printTicket(sale)} className="min-h-[44px] text-[11px] font-black text-slate-200 uppercase tracking-widest bg-slate-800/60 hover:bg-slate-700 px-4 py-2 rounded-lg flex items-center gap-1.5 transition-colors" aria-label={`Imprimir fatura ${shortId(sale.id)}`}>
                    <Printer className="w-3.5 h-3.5" /> Fatura
                  </button>
                </div>

                <div className="mt-auto space-y-3">
                  {isActive && next && (
                    <button
                      disabled={busy}
                      onClick={() => run(sale, next)}
                      className={`w-full min-h-[56px] py-4 rounded-2xl font-black text-xs uppercase tracking-widest flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-50 ${STYLE[next].btn}`}
                    >
                      {busy ? 'A atualizar...' : <>Marcar como {STYLE[next].label.toLowerCase()} <ArrowRight className="w-4 h-4" /></>}
                    </button>
                  )}
                  <select
                    value={sale.status}
                    disabled={busy}
                    onChange={e => {
                      const v = e.target.value as OrderStatus;
                      if (v === 'CANCELADO') setCancelTarget(sale); else run(sale, v);
                    }}
                    className="w-full min-h-[48px] bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-base md:text-xs font-black uppercase tracking-widest text-slate-200 outline-none focus:border-red-600"
                    aria-label="Alterar estado"
                  >
                    {FLOW.map(s => <option key={s} value={s}>{STYLE[s].label}</option>)}
                    <option value="CANCELADO">Cancelado</option>
                  </select>
                  {sale.status !== 'CANCELADO' && (
                    <div className="pt-3 mt-1 border-t border-slate-800/80 flex justify-end">
                      <button
                        disabled={busy}
                        onClick={() => setCancelTarget(sale)}
                        className="min-h-[44px] px-5 rounded-xl text-[11px] font-black uppercase tracking-widest text-red-300 bg-red-900/10 hover:bg-red-600 hover:text-white border border-red-900/40 transition-all disabled:opacity-50"
                      >
                        Cancelar pedido
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {!showSkeleton && list.length === 0 && (
          <div className="col-span-full py-20 flex flex-col items-center justify-center border-2 border-dashed border-slate-800 rounded-[32px] text-center px-6">
            {showError ? <AlertTriangle className="w-14 h-14 text-red-400/70 mb-5" /> : <Receipt className="w-14 h-14 text-slate-500 mb-5" />}
            <p className="text-slate-300 font-black text-sm uppercase tracking-widest">
              {showError ? 'Pedidos indisponíveis' : query ? 'Nenhum pedido encontrado' : tab === 'ATIVOS' ? 'A fila está vazia' : 'Sem pedidos neste período'}
            </p>
            <p className="text-xs text-slate-400 mt-2 font-bold break-words">
              {showError
                ? 'Não foi possível confirmar se há pedidos. Use "Tentar de novo".'
                : query ? 'Tente outro nome, telefone ou número.'
                : tab === 'ATIVOS' ? 'Quando entrar um pedido novo, aparece aqui.'
                : dateFilter === 'TUDO' ? 'Ainda não há pedidos finalizados.' : 'Experimente um período maior (7 dias, 30 dias ou Tudo).'}
            </p>
          </div>
        )}
      </div>

      {cancelTarget && (
        <div className="fixed inset-0 z-[700] bg-black/80 flex items-end sm:items-center justify-center p-4" role="alertdialog" aria-modal="true" aria-labelledby="cancel-title" onClick={() => setCancelTarget(null)}>
          <div className="w-full max-w-md bg-slate-900 border border-red-500/40 rounded-3xl p-6 space-y-5" onClick={e => e.stopPropagation()}>
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-6 h-6 text-red-400 flex-shrink-0 mt-0.5" />
              <div className="min-w-0">
                <h3 id="cancel-title" className="text-lg font-black text-white">Cancelar este pedido?</h3>
                <p className="text-sm text-slate-300 mt-1 break-words">
                  Pedido <b>#{shortId(cancelTarget.id)}</b> de <b>{cancelTarget.customerName}</b> ({money(cancelTarget.total)}), atualmente "{STYLE[cancelTarget.status].label}".
                </p>
                {(cancelTarget.status === 'ENTREGUE' || cancelTarget.status === 'CONCLUIDO') && (
                  <p className="text-sm text-amber-300 mt-2 font-bold">Atenção: este pedido já foi entregue/concluído.</p>
                )}
                <p className="text-sm text-slate-400 mt-2">Avise o cliente por WhatsApp se necessário.</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button onClick={() => setCancelTarget(null)} className="min-h-[52px] rounded-2xl bg-slate-800 hover:bg-slate-700 text-white font-black text-xs uppercase tracking-widest">Voltar</button>
              <button onClick={confirmCancel} className="min-h-[52px] rounded-2xl bg-red-600 hover:bg-red-500 text-white font-black text-xs uppercase tracking-widest">Sim, cancelar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminOrders;
