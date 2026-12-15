import React, { useMemo, useState } from 'react';
import { TrendingUp, Receipt, Wallet, Flame, ArrowUpRight, ArrowDownRight, Minus, Trophy, Clock } from 'lucide-react';
import { SaleRecord, OrderStatus } from '../types';

interface Props {
  sales: SaleRecord[];
  onGoToOrders: () => void;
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
  CANCELADO: { label: 'Cancelado', dot: 'bg-slate-600', text: 'text-slate-500' },
};

const DAY = 24 * 60 * 60 * 1000;
const money = (n: number) => `${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}$`;
const startOfDay = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };

const Delta: React.FC<{ current: number; previous: number }> = ({ current, previous }) => {
  if (previous === 0 && current === 0) return <span className="text-[10px] font-bold text-slate-600 flex items-center gap-1"><Minus className="w-3 h-3" /> sem dados antes</span>;
  if (previous === 0) return <span className="text-[10px] font-bold text-emerald-400 flex items-center gap-1"><ArrowUpRight className="w-3 h-3" /> novo período</span>;
  const pct = Math.round(((current - previous) / previous) * 100);
  if (pct === 0) return <span className="text-[10px] font-bold text-slate-500 flex items-center gap-1"><Minus className="w-3 h-3" /> igual ao anterior</span>;
  const up = pct > 0;
  return (
    <span className={`text-[10px] font-bold flex items-center gap-1 ${up ? 'text-emerald-400' : 'text-red-400'}`}>
      {up ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
      {up ? '+' : ''}{pct}% vs. período anterior
    </span>
  );
};

const AdminDashboard: React.FC<Props> = ({ sales, onGoToOrders }) => {
  const [period, setPeriod] = useState<Period>('7D');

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
    const revenue = sum(current);
    const prevRevenue = sum(previous);
    const ticket = current.length ? revenue / current.length : 0;
    const prevTicket = previous.length ? prevRevenue / previous.length : 0;

    // Barras por dia (no período de 1 dia mostramos por faixa horária)
    let bars: { label: string; value: number; highlight: boolean }[] = [];
    if (days === 1) {
      const slots = [
        { label: 'Manhã', a: 5, b: 12 }, { label: 'Almoço', a: 12, b: 15 },
        { label: 'Tarde', a: 15, b: 19 }, { label: 'Noite', a: 19, b: 24 },
      ];
      bars = slots.map(sl => ({
        label: sl.label,
        value: current.filter(s => { const h = new Date(s.timestamp).getHours(); return h >= sl.a && h < sl.b; }).reduce((a, s) => a + s.total, 0),
        highlight: false,
      }));
    } else {
      for (let i = 0; i < days; i++) {
        const d0 = from + i * DAY;
        const d = new Date(d0);
        const value = current.filter(s => inRange(s, d0, d0 + DAY)).reduce((a, s) => a + s.total, 0);
        bars.push({
          label: days === 7 ? d.toLocaleDateString('pt-PT', { weekday: 'long' }).slice(0, 3) : String(d.getDate()),
          value,
          highlight: d0 === today0,
        });
      }
    }
    const maxBar = Math.max(1, ...bars.map(b => b.value));

    // Produtos mais vendidos
    const byProduct = new Map<string, { qty: number; revenue: number }>();
    current.forEach(s => {
      (s.items || []).forEach(it => {
        const key = it.name;
        const cur = byProduct.get(key) || { qty: 0, revenue: 0 };
        cur.qty += it.quantity || 1;
        cur.revenue += (it.price || 0) * (it.quantity || 1);
        byProduct.set(key, cur);
      });
    });
    const top = [...byProduct.entries()].sort((a, b) => b[1].qty - a[1].qty).slice(0, 5);
    const topMax = Math.max(1, ...top.map(t => t[1].qty));

    // Estado dos pedidos no período (todos, incluindo cancelados)
    const inPeriodAll = sales.filter(s => inRange(s, from, today0 + DAY));
    const statusCount = (Object.keys(STATUS_STYLE) as OrderStatus[]).map(st => ({
      st, n: inPeriodAll.filter(s => s.status === st).length,
    })).filter(x => x.n > 0);

    const queue = sales.filter(s => s.status === 'RECEBIDO' || s.status === 'PREPARO').length;
    const recent = [...sales].sort((a, b) => b.timestamp - a.timestamp).slice(0, 5);

    return { days, bars, maxBar, revenue, prevRevenue, orders: current.length, prevOrders: previous.length, ticket, prevTicket, top, topMax, statusCount, queue, recent, totalAll: inPeriodAll.length };
  }, [sales, period]);

  const periodLabel = period === 'HOJE' ? 'hoje' : period === '7D' ? 'nos últimos 7 dias' : 'nos últimos 30 dias';

  return (
    <div className="space-y-8 md:space-y-10 animate-in fade-in">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-5">
        <div>
          <h2 className="text-4xl md:text-5xl font-black uppercase tracking-tighter italic">Visão <span className="text-red-600">Geral</span></h2>
          <p className="text-slate-500 text-xs md:text-sm mt-2 font-medium">Resumo das vendas {periodLabel}. Pedidos cancelados não entram nos valores.</p>
        </div>
        <div className="flex bg-gray-900 border border-gray-800 rounded-2xl p-1.5 w-full md:w-auto">
          {PERIODS.map(p => (
            <button
              key={p.id}
              onClick={() => setPeriod(p.id)}
              className={`flex-1 md:flex-none px-5 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${period === p.id ? 'bg-red-600 text-white shadow-lg' : 'text-gray-500 hover:text-white'}`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4 md:gap-6">
        <div className="bg-gray-900 border border-gray-800 p-6 md:p-8 rounded-[28px] md:rounded-[36px]">
          <div className="flex items-center gap-2 text-gray-500 mb-3"><Wallet className="w-4 h-4" /><p className="text-[10px] font-black uppercase tracking-widest">Faturamento</p></div>
          <h3 className="text-2xl sm:text-3xl md:text-4xl font-black text-white">{money(data.revenue)}</h3>
          <div className="mt-3"><Delta current={data.revenue} previous={data.prevRevenue} /></div>
        </div>
        <div className="bg-gray-900 border border-gray-800 p-6 md:p-8 rounded-[28px] md:rounded-[36px]">
          <div className="flex items-center gap-2 text-gray-500 mb-3"><Receipt className="w-4 h-4" /><p className="text-[10px] font-black uppercase tracking-widest">Pedidos</p></div>
          <h3 className="text-2xl sm:text-3xl md:text-4xl font-black text-white">{data.orders}</h3>
          <div className="mt-3"><Delta current={data.orders} previous={data.prevOrders} /></div>
        </div>
        <div className="bg-gray-900 border border-gray-800 p-6 md:p-8 rounded-[28px] md:rounded-[36px]">
          <div className="flex items-center gap-2 text-gray-500 mb-3"><TrendingUp className="w-4 h-4" /><p className="text-[10px] font-black uppercase tracking-widest">Ticket médio</p></div>
          <h3 className="text-2xl sm:text-3xl md:text-4xl font-black text-white">{money(data.ticket)}</h3>
          <div className="mt-3"><Delta current={data.ticket} previous={data.prevTicket} /></div>
        </div>
        <button
          onClick={onGoToOrders}
          className={`text-left p-6 md:p-8 rounded-[28px] md:rounded-[36px] border transition-all ${data.queue > 0 ? 'bg-red-600/10 border-red-500/30 hover:bg-red-600/20' : 'bg-gray-900 border-gray-800 hover:border-gray-700'}`}
        >
          <div className={`flex items-center gap-2 mb-3 ${data.queue > 0 ? 'text-red-400' : 'text-gray-500'}`}><Flame className="w-4 h-4" /><p className="text-[10px] font-black uppercase tracking-widest">Na fila agora</p></div>
          <h3 className="text-2xl sm:text-3xl md:text-4xl font-black text-white">{data.queue}</h3>
          <p className="mt-3 text-[10px] font-bold text-slate-500">{data.queue > 0 ? 'Toque para atender →' : 'Nenhum pedido à espera'}</p>
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 md:gap-8">
        {/* Gráfico */}
        <div className="xl:col-span-2 bg-gray-900 border border-gray-800 p-6 md:p-8 rounded-[28px] md:rounded-[36px]">
          <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest mb-6">
            {data.days === 1 ? 'Faturamento por período do dia' : 'Faturamento por dia'}
          </p>
          {data.revenue === 0 ? (
            <div className="h-44 flex flex-col items-center justify-center text-center border-2 border-dashed border-gray-800 rounded-3xl">
              <p className="text-slate-500 text-xs font-black uppercase tracking-widest">Sem vendas neste período</p>
            </div>
          ) : (
            <div className="h-44 flex items-end gap-1.5 md:gap-2">
              {data.bars.map((b, i) => (
                <div key={i} className="flex-1 min-w-0 h-full flex flex-col justify-end items-center gap-2 group relative">
                  <div className="absolute -top-1 opacity-0 group-hover:opacity-100 transition-opacity bg-white text-gray-900 text-[9px] font-black px-2 py-1 rounded-lg whitespace-nowrap z-10 pointer-events-none">
                    {money(b.value)}
                  </div>
                  <div
                    className={`w-full rounded-t-lg transition-all ${b.highlight ? 'bg-red-500' : 'bg-red-600/50 group-hover:bg-red-500'}`}
                    style={{ height: `${Math.max(b.value > 0 ? 4 : 0, (b.value / data.maxBar) * 100)}%` }}
                  />
                  <span className={`text-[8px] md:text-[9px] font-bold uppercase ${b.highlight ? 'text-white' : 'text-slate-600'} ${data.days === 30 ? 'hidden md:block' : ''}`}>{b.label}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Estado dos pedidos */}
        <div className="bg-gray-900 border border-gray-800 p-6 md:p-8 rounded-[28px] md:rounded-[36px]">
          <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest mb-6">Pedidos por estado</p>
          {data.statusCount.length === 0 ? (
            <p className="text-slate-600 text-xs font-bold">Sem pedidos neste período.</p>
          ) : (
            <div className="space-y-4">
              {data.statusCount.map(({ st, n }) => (
                <div key={st}>
                  <div className="flex justify-between text-[11px] font-bold mb-1.5">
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

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 md:gap-8">
        {/* Mais vendidos */}
        <div className="bg-gray-900 border border-gray-800 p-6 md:p-8 rounded-[28px] md:rounded-[36px]">
          <div className="flex items-center gap-2 text-gray-500 mb-6"><Trophy className="w-4 h-4" /><p className="text-[10px] font-black uppercase tracking-widest">Mais vendidos</p></div>
          {data.top.length === 0 ? (
            <p className="text-slate-600 text-xs font-bold">Ainda sem produtos vendidos neste período.</p>
          ) : (
            <div className="space-y-4">
              {data.top.map(([name, v], i) => (
                <div key={name}>
                  <div className="flex justify-between items-baseline gap-3 mb-1.5">
                    <span className="text-xs font-black text-white truncate"><span className="text-slate-600 mr-2">{i + 1}</span>{name}</span>
                    <span className="text-[11px] font-bold text-slate-400 flex-shrink-0">{v.qty}× · {money(v.revenue)}</span>
                  </div>
                  <div className="h-1.5 bg-gray-800 rounded-full overflow-hidden">
                    <div className="h-full rounded-full bg-red-600" style={{ width: `${(v.qty / data.topMax) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Últimos pedidos */}
        <div className="bg-gray-900 border border-gray-800 p-6 md:p-8 rounded-[28px] md:rounded-[36px]">
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-2 text-gray-500"><Clock className="w-4 h-4" /><p className="text-[10px] font-black uppercase tracking-widest">Últimos pedidos</p></div>
            <button onClick={onGoToOrders} className="text-[10px] font-black text-red-500 uppercase tracking-widest hover:underline">Ver todos</button>
          </div>
          {data.recent.length === 0 ? (
            <p className="text-slate-600 text-xs font-bold">Ainda não há pedidos.</p>
          ) : (
            <div className="divide-y divide-gray-800">
              {data.recent.map(s => (
                <div key={s.id} className="py-3 flex items-center gap-4">
                  <span className={`w-2 h-2 rounded-full flex-shrink-0 ${STATUS_STYLE[s.status]?.dot || 'bg-slate-600'}`} />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-black text-white truncate">{s.customerName}</p>
                    <p className="text-[10px] font-bold text-slate-500 truncate">
                      {new Date(s.timestamp).toLocaleString('pt-PT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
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
