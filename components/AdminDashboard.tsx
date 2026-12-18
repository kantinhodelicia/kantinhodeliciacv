import React, { useMemo, useState } from 'react';
import { AlertTriangle, RefreshCw, TrendingUp, Receipt, Wallet, Flame, ArrowUpRight, ArrowDownRight, Minus, Trophy, Clock, Printer, Banknote } from 'lucide-react';
import { SaleRecord, OrderStatus } from '../types';

interface Props {
  sales: SaleRecord[];
  onGoToOrders: () => void;
  /** Nome a mostrar no talão de fecho de caixa (opcional). */
  storeName?: string;
  /** Mensagem (já em português) quando os pedidos não carregaram. */
  loadError?: string | null;
  /** Hora da última leitura bem-sucedida dos pedidos. */
  loadedAt?: number | null;
  onRetry?: () => void;
}

type Period = 'HOJE' | '7D' | '30D';

const PERIODS: { id: Period; label: string; days: number }[] = [
  { id: 'HOJE', label: 'Hoje', days: 1 },
  { id: '7D', label: '7 dias', days: 7 },
  { id: '30D', label: '30 dias', days: 30 },
];

const STATUS_STYLE: Record<OrderStatus, { label: string; dot: string; text: string }> = {
  RECEBIDO: { label: 'Recebido', dot: 'bg-amber-400', text: 'text-amber-400' },
  PREPARO: { label: 'Em preparo', dot: 'bg-orange-500', text: 'text-orange-400' },
  PRONTO: { label: 'Pronto', dot: 'bg-sky-400', text: 'text-sky-400' },
  ENTREGUE: { label: 'Entregue', dot: 'bg-emerald-400', text: 'text-emerald-400' },
  CONCLUIDO: { label: 'Concluído', dot: 'bg-emerald-500', text: 'text-emerald-400' },
  CANCELADO: { label: 'Cancelado', dot: 'bg-slate-500', text: 'text-slate-400' },
};

const PAYMENT_LABEL: Record<string, string> = {
  DINHEIRO: 'Dinheiro',
  CARTAO: 'Cartão',
  VINTI4: 'Vinti4',
  USDT: 'USDT',
};

// Faturado = pedidos já concluídos/entregues. Em curso = ainda por concluir (não cancelados).
const BILLED: OrderStatus[] = ['CONCLUIDO', 'ENTREGUE'];
const isBilled = (s: SaleRecord) => BILLED.includes(s.status);

// Cabo Verde: UTC-1 fixo, sem horário de verão. Todos os cálculos de dia/hora usam este fuso,
// independentemente do fuso do aparelho de quem abre o painel.
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const CV_OFFSET = -1 * HOUR;
const cvLocal = (t: number) => t + CV_OFFSET; // "relógio de parede" de CV lido como UTC
const startOfDay = (t: number) => Math.floor(cvLocal(t) / DAY) * DAY - CV_OFFSET;
const hourOf = (t: number) => Math.floor((((cvLocal(t) % DAY) + DAY) % DAY) / HOUR);
const fmtCV = (t: number, opts: Intl.DateTimeFormatOptions) =>
  new Date(t).toLocaleString('pt-PT', { ...opts, timeZone: 'Atlantic/Cape_Verde' });

const money = (n: number) => `${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}$`;
const qtyFmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace('.', ','));
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

const Delta: React.FC<{ current: number; previous: number }> = ({ current, previous }) => {
  if (previous === 0 && current === 0) return <span className="text-xs font-bold text-slate-400 flex items-center gap-1"><Minus className="w-3 h-3" /> sem dados antes</span>;
  if (previous === 0) return <span className="text-xs font-bold text-emerald-400 flex items-center gap-1"><ArrowUpRight className="w-3 h-3" /> novo período</span>;
  const pct = Math.round(((current - previous) / previous) * 100);
  if (pct === 0) return <span className="text-xs font-bold text-slate-400 flex items-center gap-1"><Minus className="w-3 h-3" /> igual ao anterior</span>;
  const up = pct > 0;
  return (
    <span className={`text-xs font-bold flex items-center gap-1 ${up ? 'text-emerald-400' : 'text-red-400'}`}>
      {up ? <ArrowUpRight className="w-3 h-3 flex-shrink-0" /> : <ArrowDownRight className="w-3 h-3 flex-shrink-0" />}
      <span>{up ? '+' : ''}{pct}%<span className="hidden md:inline"> vs. período anterior</span><span className="md:hidden"> vs. anterior</span></span>
    </span>
  );
};

interface Bar { label: string; title: string; billed: number; pending: number; value: number; highlight: boolean; showLabel: boolean }

const AdminDashboard: React.FC<Props> = ({ sales, onGoToOrders, storeName, loadError = null, loadedAt = null, onRetry }) => {
  const [period, setPeriod] = useState<Period>('7D');
  const [selectedBar, setSelectedBar] = useState<number | null>(null);

  const data = useMemo(() => {
    const days = PERIODS.find(p => p.id === period)!.days;
    const today0 = startOfDay(Date.now());
    const from = today0 - (days - 1) * DAY;
    const prevFrom = from - days * DAY;

    const valid = sales.filter(s => s.status !== 'CANCELADO');
    const inRange = (s: SaleRecord, a: number, b: number) => s.timestamp >= a && s.timestamp < b;
    const current = valid.filter(s => inRange(s, from, today0 + DAY));
    const previous = valid.filter(s => inRange(s, prevFrom, from));

    const sum = (list: SaleRecord[]) => list.reduce((a, s) => a + (s.total || 0), 0);
    const curBilled = current.filter(isBilled);
    const prevBilled = previous.filter(isBilled);
    const billed = sum(curBilled);
    const pending = sum(current.filter(s => !isBilled(s)));
    const prevBilledRev = sum(prevBilled);
    const ticket = curBilled.length ? billed / curBilled.length : 0;
    const prevTicket = prevBilled.length ? prevBilledRev / prevBilled.length : 0;

    // Barras: por hora (24 h) no "Hoje", por dia nos restantes períodos
    const bars: Bar[] = [];
    const mk = (list: SaleRecord[]) => {
      const b = sum(list.filter(isBilled));
      const p = sum(list.filter(s => !isBilled(s)));
      return { billed: b, pending: p, value: b + p };
    };
    if (days === 1) {
      for (let h = 0; h < 24; h++) {
        const v = mk(current.filter(s => hourOf(s.timestamp) === h));
        const hh = String(h).padStart(2, '0');
        bars.push({ ...v, label: hh, title: `${hh}h–${String((h + 1) % 24).padStart(2, '0')}h`, highlight: h === hourOf(Date.now()), showLabel: h % 3 === 0 });
      }
    } else {
      for (let i = 0; i < days; i++) {
        const d0 = from + i * DAY;
        const v = mk(current.filter(s => inRange(s, d0, d0 + DAY)));
        const dayNum = fmtCV(d0 + HOUR, { day: '2-digit' }).replace(/^0/, '');
        bars.push({
          ...v,
          label: days === 7 ? fmtCV(d0 + HOUR, { weekday: 'short' }).replace('.', '').slice(0, 3) : dayNum,
          title: fmtCV(d0 + HOUR, { weekday: 'short', day: '2-digit', month: '2-digit' }),
          highlight: d0 === today0,
          showLabel: days === 7 || i === 0 || i === days - 1 || (i + 1) % 5 === 0,
        });
      }
    }
    const maxBar = Math.max(1, ...bars.map(b => b.value));

    // Produtos mais vendidos: agrupados por produto; tamanhos e meio-a-meio detalhados à parte
    const byProduct = new Map<string, { qty: number; revenue: number; parts: Map<string, number> }>();
    const add = (name: string, qty: number, revenue: number, partLabel: string) => {
      const cur = byProduct.get(name) || { qty: 0, revenue: 0, parts: new Map<string, number>() };
      cur.qty += qty;
      cur.revenue += revenue;
      cur.parts.set(partLabel, (cur.parts.get(partLabel) || 0) + qty);
      byProduct.set(name, cur);
    };
    current.forEach(s => {
      (s.items || []).forEach(it => {
        const q = it.quantity || 1;
        const total = (it.price || 0) * q;
        const size = it.size ? String(it.size) : '';
        if (it.isHalfAndHalf && (it.leftHalf || it.rightHalf)) {
          const halves = [it.leftHalf, it.rightHalf].filter(Boolean) as { name: string }[];
          halves.forEach(h => add(h.name, q / halves.length, total / halves.length, `½ meio-a-meio${size ? ' ' + size : ''}`));
        } else {
          add(it.name, q, total, size || 'único');
        }
      });
    });
    const top = [...byProduct.entries()].sort((a, b) => b[1].qty - a[1].qty).slice(0, 5)
      .map(([name, v]) => ({
        name, qty: v.qty, revenue: v.revenue,
        detail: [...v.parts.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ×${qtyFmt(n)}`).join(' · '),
      }));
    const topMax = Math.max(1, ...top.map(t => t.qty));

    // Estado dos pedidos no período (todos, incluindo cancelados)
    const inPeriodAll = sales.filter(s => inRange(s, from, today0 + DAY));
    const statusCount = (Object.keys(STATUS_STYLE) as OrderStatus[]).map(st => ({
      st, n: inPeriodAll.filter(s => s.status === st).length,
    })).filter(x => x.n > 0);

    const queue = sales.filter(s => s.status === 'RECEBIDO' || s.status === 'PREPARO').length;
    const recent = [...sales].sort((a, b) => b.timestamp - a.timestamp).slice(0, 5);

    // Fecho de caixa de hoje
    const todayAll = sales.filter(s => inRange(s, today0, today0 + DAY));
    const todayValid = todayAll.filter(s => s.status !== 'CANCELADO');
    const payMap = new Map<string, { n: number; total: number }>();
    todayValid.forEach(s => {
      const k = s.paymentMethod || 'OUTRO';
      const c = payMap.get(k) || { n: 0, total: 0 };
      c.n += 1; c.total += s.total || 0;
      payMap.set(k, c);
    });
    const byPayment = [...payMap.entries()].sort((a, b) => b[1].total - a[1].total);
    const cash = {
      date: fmtCV(Date.now(), { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' }),
      orders: todayValid.length,
      cancelled: todayAll.length - todayValid.length,
      total: sum(todayValid),
      billed: sum(todayValid.filter(isBilled)),
      pending: sum(todayValid.filter(s => !isBilled(s))),
      byPayment,
    };

    return { days, bars, maxBar, billed, pending, orders: current.length, prevOrders: previous.length, prevBilledRev, ticket, prevTicket, top, topMax, statusCount, queue, recent, totalAll: inPeriodAll.length, cash };
  }, [sales, period]);

  const periodLabel = period === 'HOJE' ? 'hoje' : period === '7D' ? 'nos últimos 7 dias' : 'nos últimos 30 dias';
  const sel = selectedBar !== null ? data.bars[selectedBar] : undefined;

  const printCash = () => {
    const c = data.cash;
    const rows = c.byPayment.map(([k, v]) =>
      `<tr><td>${esc(PAYMENT_LABEL[k] || 'Outro / não indicado')}</td><td class="r">${v.n}</td><td class="r">${money(v.total)}</td></tr>`).join('')
      || '<tr><td colspan="3">Sem vendas hoje</td></tr>';
    const html = `<!doctype html><html lang="pt"><head><meta charset="utf-8"><title>Fecho de caixa</title>
<style>
  body{font-family:Arial,Helvetica,sans-serif;max-width:80mm;margin:0 auto;padding:8px;color:#000;font-size:13px}
  h1{font-size:16px;margin:0 0 2px;text-align:center}
  p{margin:2px 0}.c{text-align:center}
  table{width:100%;border-collapse:collapse;margin:8px 0}
  td,th{padding:3px 0;border-bottom:1px dashed #999;text-align:left}
  .r{text-align:right}.t td{font-weight:bold;border-bottom:none;border-top:2px solid #000}
  @media print{@page{margin:4mm}}
</style></head><body>
<h1>${esc(storeName || 'Kantinho Delícia')}</h1>
<p class="c"><b>Fecho de caixa</b></p>
<p class="c">${esc(c.date)}</p>
<table><thead><tr><th>Pagamento</th><th class="r">Pedidos</th><th class="r">Total</th></tr></thead><tbody>${rows}
<tr class="t"><td>Total</td><td class="r">${c.orders}</td><td class="r">${money(c.total)}</td></tr></tbody></table>
<p>Faturado (concluídos/entregues): ${money(c.billed)}</p>
<p>Em curso (por concluir): ${money(c.pending)}</p>
<p>Cancelados: ${c.cancelled}</p>
<p class="c" style="margin-top:8px;font-size:11px">Impresso em ${esc(fmtCV(Date.now(), { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }))} (hora de Cabo Verde)</p>
<script>window.onload=function(){window.print()}</script>
</body></html>`;
    const w = window.open('', '_blank', 'width=400,height=600');
    if (!w) { alert('Permita pop-ups para imprimir o fecho de caixa.'); return; }
    w.document.open(); w.document.write(html); w.document.close();
  };

  return (
    <div className="space-y-6 md:space-y-10 animate-in fade-in">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4 md:gap-5">
        <div>
          <h2 className="text-2xl md:text-5xl font-black uppercase tracking-tighter italic">Visão <span className="text-red-600">Geral</span></h2>
          <p className="text-slate-400 text-xs md:text-sm mt-2 font-medium">Resumo das vendas {periodLabel} (hora de Cabo Verde). Cancelados não entram nos valores.</p>
        </div>
        <div className="flex bg-gray-900 border border-gray-800 rounded-2xl p-1.5 w-full md:w-auto" role="tablist" aria-label="Período">
          {PERIODS.map(p => (
            <button
              key={p.id}
              role="tab"
              aria-selected={period === p.id}
              onClick={() => { setPeriod(p.id); setSelectedBar(null); }}
              className={`flex-1 md:flex-none min-h-[44px] px-5 rounded-xl text-xs font-black uppercase tracking-widest transition-all ${period === p.id ? 'bg-red-600 text-white shadow-lg' : 'text-gray-400 hover:text-white'}`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {loadError ? (
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 bg-red-950/40 border border-red-500/40 rounded-2xl px-5 py-4" role="alert">
          <AlertTriangle className="w-5 h-5 text-red-400 flex-shrink-0" />
          <p className="flex-1 text-sm text-red-200 font-medium break-words">
            Não foi possível carregar os pedidos. {loadError}{sales.length > 0 ? ' Os números abaixo podem estar desatualizados.' : ' Os números abaixo podem aparecer a zero.'}
          </p>
          {onRetry && (
            <button onClick={onRetry} className="min-h-[44px] px-5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-black text-xs uppercase tracking-widest flex items-center justify-center gap-2">
              <RefreshCw className="w-4 h-4" /> Tentar de novo
            </button>
          )}
        </div>
      ) : loadedAt ? (
        <p className="text-xs font-bold text-slate-400 -mt-2 md:-mt-6" role="status">
          Pedidos atualizados às {fmtCV(loadedAt, { hour: '2-digit', minute: '2-digit' })} · atualiza sozinho a cada 15 s
        </p>
      ) : null}
      {/* KPIs */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 md:gap-6">
        <div className="bg-gray-900 border border-gray-800 p-4 md:p-8 rounded-[24px] md:rounded-[36px] min-w-0">
          <div className="flex items-center gap-2 text-gray-400 mb-2 md:mb-3"><Wallet className="w-4 h-4 flex-shrink-0" /><p className="text-[11px] font-black uppercase tracking-wider md:tracking-widest">Faturado</p></div>
          <h3 className="text-2xl md:text-4xl font-black text-white break-words">{money(data.billed)}</h3>
          <p className="mt-1 text-xs font-bold text-amber-400">+ {money(data.pending)} em curso</p>
          <div className="mt-2"><Delta current={data.billed} previous={data.prevBilledRev} /></div>
        </div>
        <div className="bg-gray-900 border border-gray-800 p-4 md:p-8 rounded-[24px] md:rounded-[36px] min-w-0">
          <div className="flex items-center gap-2 text-gray-400 mb-2 md:mb-3"><Receipt className="w-4 h-4 flex-shrink-0" /><p className="text-[11px] font-black uppercase tracking-wider md:tracking-widest">Pedidos</p></div>
          <h3 className="text-2xl md:text-4xl font-black text-white">{data.orders}</h3>
          <p className="mt-1 text-xs font-bold text-slate-400">sem cancelados</p>
          <div className="mt-2"><Delta current={data.orders} previous={data.prevOrders} /></div>
        </div>
        <div className="bg-gray-900 border border-gray-800 p-4 md:p-8 rounded-[24px] md:rounded-[36px] min-w-0">
          <div className="flex items-center gap-2 text-gray-400 mb-2 md:mb-3"><TrendingUp className="w-4 h-4 flex-shrink-0" /><p className="text-[11px] font-black uppercase tracking-wider md:tracking-widest">Ticket médio</p></div>
          <h3 className="text-2xl md:text-4xl font-black text-white break-words">{money(data.ticket)}</h3>
          <p className="mt-1 text-xs font-bold text-slate-400">dos concluídos</p>
          <div className="mt-2"><Delta current={data.ticket} previous={data.prevTicket} /></div>
        </div>
        <button
          onClick={onGoToOrders}
          className={`text-left p-4 md:p-8 rounded-[24px] md:rounded-[36px] border transition-all min-w-0 min-h-[44px] ${data.queue > 0 ? 'bg-red-600/10 border-red-500/40 hover:bg-red-600/20' : 'bg-gray-900 border-gray-800 hover:border-gray-700'}`}
        >
          <div className={`flex items-center gap-2 mb-2 md:mb-3 ${data.queue > 0 ? 'text-red-400' : 'text-gray-400'}`}><Flame className="w-4 h-4 flex-shrink-0" /><p className="text-[11px] font-black uppercase tracking-wider md:tracking-widest">Na fila</p></div>
          <h3 className="text-2xl md:text-4xl font-black text-white">{data.queue}</h3>
          <p className="mt-1 text-xs font-bold text-slate-400">{data.queue > 0 ? 'Toque para atender →' : 'Nenhum à espera'}</p>
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 md:gap-8">
        {/* Gráfico */}
        <div className="xl:col-span-2 bg-gray-900 border border-gray-800 p-4 md:p-8 rounded-[24px] md:rounded-[36px]">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 mb-4">
            <p className="text-[11px] font-black text-gray-400 uppercase tracking-widest">
              {data.days === 1 ? 'Faturamento por hora (00h–24h)' : 'Faturamento por dia'}
            </p>
            <p className="text-xs font-bold text-slate-300 min-h-[1rem]" aria-live="polite">
              {sel ? <>{sel.title}: <span className="text-white">{money(sel.value)}</span>{sel.pending > 0 ? <span className="text-amber-400"> ({money(sel.pending)} em curso)</span> : null}</> : <span className="text-slate-400">Toque numa barra para ver o valor</span>}
            </p>
          </div>
          {data.billed + data.pending === 0 ? (
            <div className="h-44 flex flex-col items-center justify-center text-center border-2 border-dashed border-gray-800 rounded-3xl">
              <p className="text-slate-400 text-xs font-black uppercase tracking-widest">Sem vendas neste período</p>
            </div>
          ) : (
            <>
              <div className="h-44 flex items-end gap-px md:gap-1.5">
                {data.bars.map((b, i) => {
                  const h = (v: number) => (v / data.maxBar) * 100;
                  const isSel = selectedBar === i;
                  return (
                    <button
                      type="button"
                      key={i}
                      onClick={() => setSelectedBar(isSel ? null : i)}
                      aria-label={`${b.title}: ${money(b.value)}`}
                      aria-pressed={isSel}
                      className="flex-1 min-w-0 h-full flex flex-col justify-end items-center gap-2 group relative focus:outline-none"
                    >
                      <div className="absolute -top-1 opacity-0 group-hover:opacity-100 transition-opacity bg-white text-gray-900 text-[10px] font-black px-2 py-1 rounded-lg whitespace-nowrap z-10 pointer-events-none hidden md:block">
                        {b.title}: {money(b.value)}
                      </div>
                      <div className="w-full flex flex-col justify-end" style={{ height: 'calc(100% - 1.25rem)' }}>
                        <div
                          className={`w-full rounded-t-md overflow-hidden flex flex-col justify-end transition-all ${isSel ? 'ring-2 ring-white' : ''}`}
                          style={{ height: `${Math.max(b.value > 0 ? 3 : 0, h(b.value))}%` }}
                        >
                          {b.pending > 0 && <div className="w-full bg-amber-500/70" style={{ flex: b.pending }} />}
                          {b.billed > 0 && <div className={`w-full ${b.highlight || isSel ? 'bg-red-500' : 'bg-red-600/70 group-hover:bg-red-500'}`} style={{ flex: b.billed }} />}
                        </div>
                      </div>
                      <span className={`h-3 text-[10px] leading-3 font-bold uppercase whitespace-nowrap ${b.highlight ? 'text-white' : 'text-slate-400'} ${b.showLabel ? '' : 'invisible'}`}>{b.label}</span>
                    </button>
                  );
                })}
              </div>
              <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-xs font-bold text-slate-400">
                <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-red-600/70" /> Faturado: <span className="text-white">{money(data.billed)}</span></span>
                <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-amber-500/70" /> Em curso: <span className="text-white">{money(data.pending)}</span></span>
                <span>Total: <span className="text-white">{money(data.billed + data.pending)}</span></span>
              </div>
            </>
          )}
        </div>

        {/* Estado dos pedidos */}
        <div className="bg-gray-900 border border-gray-800 p-4 md:p-8 rounded-[24px] md:rounded-[36px]">
          <p className="text-[11px] font-black text-gray-400 uppercase tracking-widest mb-5">Pedidos por estado</p>
          {data.statusCount.length === 0 ? (
            <p className="text-slate-400 text-xs font-bold">Sem pedidos neste período.</p>
          ) : (
            <div className="space-y-4">
              {data.statusCount.map(({ st, n }) => (
                <div key={st}>
                  <div className="flex justify-between text-xs font-bold mb-1.5">
                    <span className={STATUS_STYLE[st].text}>{STATUS_STYLE[st].label}</span>
                    <span className="text-white">{n}</span>
                  </div>
                  <div className="h-1.5 bg-gray-800 rounded-full overflow-hidden">
                    <div className={`h-full rounded-full ${STATUS_STYLE[st].dot}`} style={{ width: `${(n / data.totalAll) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Fecho de caixa de hoje */}
      <div className="bg-gray-900 border border-gray-800 p-4 md:p-8 rounded-[24px] md:rounded-[36px]">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div className="flex items-center gap-2 text-gray-400">
            <Banknote className="w-4 h-4 flex-shrink-0" />
            <div>
              <p className="text-[11px] font-black uppercase tracking-widest">Fecho de caixa de hoje</p>
              <p className="text-xs font-bold text-slate-400 capitalize">{data.cash.date}</p>
            </div>
          </div>
          <button
            onClick={printCash}
            className="min-h-[44px] px-5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-widest flex items-center gap-2 transition-colors"
          >
            <Printer className="w-4 h-4" /> Imprimir
          </button>
        </div>
        <div className="grid grid-cols-3 gap-3 mb-5">
          <div className="bg-gray-950/60 rounded-2xl p-3">
            <p className="text-[11px] font-bold text-slate-400">Pedidos</p>
            <p className="text-xl md:text-2xl font-black text-white">{data.cash.orders}</p>
          </div>
          <div className="bg-gray-950/60 rounded-2xl p-3">
            <p className="text-[11px] font-bold text-slate-400">Cancelados</p>
            <p className="text-xl md:text-2xl font-black text-white">{data.cash.cancelled}</p>
          </div>
          <div className="bg-gray-950/60 rounded-2xl p-3 min-w-0">
            <p className="text-[11px] font-bold text-slate-400">Total</p>
            <p className="text-xl md:text-2xl font-black text-white break-words">{money(data.cash.total)}</p>
          </div>
        </div>
        {data.cash.byPayment.length === 0 ? (
          <p className="text-slate-400 text-xs font-bold">Ainda sem vendas hoje.</p>
        ) : (
          <div className="divide-y divide-gray-800">
            {data.cash.byPayment.map(([k, v]) => (
              <div key={k} className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-xs font-black text-white">{PAYMENT_LABEL[k] || 'Outro / não indicado'}</span>
                <span className="text-xs font-bold text-slate-400">{v.n} {v.n === 1 ? 'pedido' : 'pedidos'} · <span className="text-white text-sm font-black">{money(v.total)}</span></span>
              </div>
            ))}
          </div>
        )}
        <p className="mt-4 text-xs font-bold text-slate-400">
          Faturado: <span className="text-white">{money(data.cash.billed)}</span> · Em curso: <span className="text-amber-400">{money(data.cash.pending)}</span>
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 md:gap-8">
        {/* Mais vendidos */}
        <div className="bg-gray-900 border border-gray-800 p-4 md:p-8 rounded-[24px] md:rounded-[36px]">
          <div className="flex items-center gap-2 text-gray-400 mb-5"><Trophy className="w-4 h-4" /><p className="text-[11px] font-black uppercase tracking-widest">Mais vendidos</p></div>
          {data.top.length === 0 ? (
            <p className="text-slate-400 text-xs font-bold">Ainda sem produtos vendidos neste período.</p>
          ) : (
            <div className="space-y-4">
              {data.top.map((t, i) => (
                <div key={t.name}>
                  <div className="flex justify-between items-baseline gap-3 mb-1">
                    <span className="text-xs font-black text-white break-words min-w-0"><span className="text-slate-400 mr-2">{i + 1}</span>{t.name}</span>
                    <span className="text-xs font-bold text-slate-300 flex-shrink-0">{qtyFmt(t.qty)}× · {money(t.revenue)}</span>
                  </div>
                  <p className="text-[11px] font-bold text-slate-400 mb-1.5 break-words">{t.detail}</p>
                  <div className="h-1.5 bg-gray-800 rounded-full overflow-hidden">
                    <div className="h-full rounded-full bg-red-600" style={{ width: `${(t.qty / data.topMax) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Últimos pedidos */}
        <div className="bg-gray-900 border border-gray-800 p-4 md:p-8 rounded-[24px] md:rounded-[36px]">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2 text-gray-400"><Clock className="w-4 h-4" /><p className="text-[11px] font-black uppercase tracking-widest">Últimos pedidos</p></div>
            <button onClick={onGoToOrders} className="min-h-[44px] min-w-[44px] px-3 -mr-3 text-xs font-black text-red-400 uppercase tracking-widest hover:underline">Ver todos</button>
          </div>
          {data.recent.length === 0 ? (
            <p className="text-slate-400 text-xs font-bold">{loadError ? 'Não foi possível confirmar se há pedidos.' : 'Ainda não há pedidos.'}</p>
          ) : (
            <div className="divide-y divide-gray-800">
              {data.recent.map(s => (
                <div key={s.id} className="py-3 flex items-center gap-4">
                  <span className={`w-2 h-2 rounded-full flex-shrink-0 ${STATUS_STYLE[s.status]?.dot || 'bg-slate-500'}`} />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-black text-white break-words line-clamp-2">{s.customerName}</p>
                    <p className="text-[11px] font-bold text-slate-400 truncate">
                      {fmtCV(s.timestamp, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                      {' · '}{STATUS_STYLE[s.status]?.label || s.status}
                    </p>
                  </div>
                  <span className="text-sm font-black text-white flex-shrink-0">{money(s.total)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default AdminDashboard;
