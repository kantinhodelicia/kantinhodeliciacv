import React, { useEffect, useMemo, useState } from 'react';
import { Receipt, Search, Phone, MessageCircle, AlertCircle, ArrowRight, MapPin, Package, Clock, X } from 'lucide-react';
import { SaleRecord, OrderStatus } from '../types';

interface Props {
  sales: SaleRecord[];
  onChangeStatus: (sale: SaleRecord, status: OrderStatus) => Promise<void> | void;
}

const ACTIVE: OrderStatus[] = ['RECEBIDO', 'PREPARO', 'PRONTO', 'ENTREGUE'];
const DONE: OrderStatus[] = ['CONCLUIDO', 'CANCELADO'];
const FLOW: OrderStatus[] = ['RECEBIDO', 'PREPARO', 'PRONTO', 'ENTREGUE', 'CONCLUIDO'];

const STYLE: Record<OrderStatus, { label: string; bar: string; chip: string; btn: string }> = {
  RECEBIDO: { label: 'Recebido', bar: 'bg-amber-400', chip: 'bg-amber-400/10 text-amber-400 border-amber-400/30', btn: 'bg-amber-500 hover:bg-amber-400 text-black' },
  PREPARO: { label: 'Em preparo', bar: 'bg-orange-500', chip: 'bg-orange-500/10 text-orange-400 border-orange-500/30', btn: 'bg-orange-600 hover:bg-orange-500 text-white' },
  PRONTO: { label: 'Pronto', bar: 'bg-sky-400', chip: 'bg-sky-400/10 text-sky-400 border-sky-400/30', btn: 'bg-sky-600 hover:bg-sky-500 text-white' },
  ENTREGUE: { label: 'Entregue', bar: 'bg-emerald-400', chip: 'bg-emerald-400/10 text-emerald-400 border-emerald-400/30', btn: 'bg-emerald-600 hover:bg-emerald-500 text-white' },
  CONCLUIDO: { label: 'Concluído', bar: 'bg-emerald-600', chip: 'bg-emerald-600/10 text-emerald-400 border-emerald-600/30', btn: 'bg-emerald-600 hover:bg-emerald-500 text-white' },
  CANCELADO: { label: 'Cancelado', bar: 'bg-slate-600', chip: 'bg-slate-700/30 text-slate-400 border-slate-600/40', btn: 'bg-slate-700 text-white' },
};

const money = (n: number) => `${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}$`;

const ago = (ts: number, now: number) => {
  const m = Math.max(0, Math.floor((now - ts) / 60000));
  if (m < 1) return 'agora mesmo';
  if (m < 60) return `há ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `há ${h} h ${m % 60 ? `${m % 60} min` : ''}`.trim();
  return new Date(ts).toLocaleDateString('pt-PT', { day: '2-digit', month: '2-digit' });
};

const digits = (s?: string) => (s || '').replace(/\D/g, '');

// Retirada local salta o passo "Entregue".
const nextStatus = (s: SaleRecord): OrderStatus | null => {
  const pickup = !s.zoneName || /retirada/i.test(s.zoneName);
  const flow = pickup ? FLOW.filter(x => x !== 'ENTREGUE') : FLOW;
  const i = flow.indexOf(s.status);
  if (i === -1 || i === flow.length - 1) return null;
  return flow[i + 1];
};

const AdminOrders: React.FC<Props> = ({ sales, onChangeStatus }) => {
  const [tab, setTab] = useState<'ATIVOS' | 'HISTORICO'>('ATIVOS');
  const [statusFilter, setStatusFilter] = useState<OrderStatus | 'TODOS'>('TODOS');
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    sales.forEach(s => { c[s.status] = (c[s.status] || 0) + 1; });
    return c;
  }, [sales]);

  const activeCount = ACTIVE.reduce((a, s) => a + (counts[s] || 0), 0);
  const doneCount = DONE.reduce((a, s) => a + (counts[s] || 0), 0);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    const set = tab === 'ATIVOS' ? ACTIVE : DONE;
    return sales
      .filter(s => set.includes(s.status))
      .filter(s => tab !== 'ATIVOS' || statusFilter === 'TODOS' || s.status === statusFilter)
      .filter(s => !q || s.customerName.toLowerCase().includes(q) || digits(s.customerPhone).includes(digits(q) || '\u0000') || s.id.toLowerCase().includes(q))
      // Cozinha: o mais antigo primeiro. Histórico: o mais recente primeiro.
      .sort((a, b) => tab === 'ATIVOS' ? a.timestamp - b.timestamp : b.timestamp - a.timestamp);
  }, [sales, tab, statusFilter, query]);

  const run = async (sale: SaleRecord, status: OrderStatus) => {
    setBusyId(sale.id);
    try { await onChangeStatus(sale, status); } finally { setBusyId(null); }
  };

  return (
    <div className="space-y-6 md:space-y-8 animate-in fade-in duration-500 w-full">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-5">
        <div>
          <h2 className="text-4xl md:text-5xl font-black uppercase tracking-tighter italic">Gestão de <span className="text-red-600">Pedidos</span></h2>
          <p className="text-slate-500 text-xs md:text-sm mt-2 font-medium">Os mais antigos aparecem primeiro. Use o botão grande para avançar cada pedido.</p>
        </div>
        <div className="flex bg-slate-900 border border-slate-800 rounded-2xl p-1.5 w-full md:w-auto">
          {([['ATIVOS', 'Em andamento', activeCount], ['HISTORICO', 'Finalizados', doneCount]] as const).map(([id, label, n]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`flex-1 md:flex-none whitespace-nowrap px-5 md:px-7 py-3 rounded-xl font-black text-[10px] uppercase tracking-widest transition-all flex items-center justify-center gap-2 ${tab === id ? 'bg-red-600 text-white shadow-lg' : 'text-slate-500 hover:text-white'}`}
            >
              {label}
              <span className={`px-1.5 py-0.5 rounded-md text-[9px] ${tab === id ? 'bg-white text-red-600' : 'bg-slate-800 text-slate-400'}`}>{n}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col md:flex-row gap-3 md:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-600" />
          <input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Procurar por nome, telefone ou nº do pedido"
            className="w-full bg-slate-900 border border-slate-800 rounded-2xl py-4 pl-11 pr-10 text-xs text-white outline-none focus:border-red-600 placeholder:text-slate-600"
          />
          {query && (
            <button onClick={() => setQuery('')} className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-white"><X className="w-4 h-4" /></button>
          )}
        </div>
        {tab === 'ATIVOS' && (
          <div className="flex gap-2 overflow-x-auto scrollbar-hide">
            {(['TODOS', ...ACTIVE] as const).map(s => (
              <button
                key={s}
                onClick={() => setStatusFilter(s)}
                className={`whitespace-nowrap px-4 py-3 rounded-xl border text-[10px] font-black uppercase tracking-widest transition-all ${statusFilter === s ? 'bg-white text-gray-900 border-white' : 'bg-slate-900 border-slate-800 text-slate-500 hover:text-white'}`}
              >
                {s === 'TODOS' ? 'Todos' : STYLE[s].label}{s !== 'TODOS' && counts[s] ? ` · ${counts[s]}` : ''}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-5">
        {list.map(sale => {
          const st = STYLE[sale.status];
          const next = nextStatus(sale);
          const waitMin = Math.floor((now - sale.timestamp) / 60000);
          const late = sale.status === 'RECEBIDO' && waitMin >= 15;
          const isActive = ACTIVE.includes(sale.status);
          const phone = digits(sale.customerPhone);
          const pickup = !sale.zoneName || /retirada/i.test(sale.zoneName);
          const busy = busyId === sale.id;
          return (
            <div key={sale.id} className={`relative bg-slate-900/60 border rounded-[28px] overflow-hidden flex flex-col transition-colors ${late ? 'border-red-500/50' : 'border-slate-800 hover:border-slate-600'}`}>
              <div className={`h-1.5 w-full ${st.bar}`} />
              <div className="p-6 md:p-7 flex flex-col flex-1">
                <div className="flex justify-between items-start gap-3 mb-4">
                  <div className="min-w-0">
                    <span className={`inline-block px-2.5 py-1 rounded-lg border text-[9px] font-black uppercase tracking-widest mb-3 ${st.chip}`}>{st.label}</span>
                    <h3 className="text-xl font-black text-white leading-tight truncate">{sale.customerName}</h3>
                    <p className={`text-[11px] font-bold mt-1.5 flex items-center gap-1.5 ${late ? 'text-red-400' : 'text-slate-500'}`}>
                      <Clock className="w-3 h-3" /> {ago(sale.timestamp, now)}
                      {late && <span className="uppercase tracking-widest text-[9px]"> · a esperar</span>}
                    </p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="text-2xl font-black text-emerald-500">{money(sale.total)}</p>
                    <p className="text-[9px] font-black text-slate-500 uppercase tracking-widest">{sale.paymentMethod || 'DINHEIRO'}</p>
                  </div>
                </div>

                <div className="bg-slate-950/70 rounded-2xl p-4 mb-4 border border-slate-800/50 space-y-3">
                  {sale.items && sale.items.length > 0 ? (
                    <ul className="space-y-1.5">
                      {sale.items.map((it, i) => (
                        <li key={i} className="text-xs text-slate-200 font-medium leading-snug flex gap-2">
                          <span className="font-black text-white flex-shrink-0">{it.quantity}×</span>
                          <span>
                            {it.isHalfAndHalf && it.leftHalf && it.rightHalf ? `½ ${it.leftHalf.name} + ½ ${it.rightHalf.name}` : it.name}
                            {it.size && it.size !== 'UN' && <span className="text-slate-500"> · {it.size}</span>}
                            {it.extras && it.extras.length > 0 && <span className="block text-[10px] text-slate-500">+ {it.extras.map(e => e.name).join(', ')}</span>}
                            {it.needsBox && <span className="ml-1.5 text-[9px] text-slate-500 uppercase">caixa</span>}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-slate-300 font-medium leading-relaxed">{sale.itemsDetail || 'Sem detalhe dos itens'}</p>
                  )}
                  {sale.notes && (
                    <div className="pt-3 border-t border-slate-800/50">
                      <p className="text-[10px] font-black text-yellow-500 uppercase tracking-widest mb-1 flex items-center gap-1.5"><AlertCircle className="w-3 h-3" /> Observação</p>
                      <p className="text-xs text-yellow-500/90 italic">"{sale.notes}"</p>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 mb-5">
                  <span className="text-[10px] font-black text-slate-300 uppercase tracking-widest bg-slate-800/60 px-3 py-1.5 rounded-lg flex items-center gap-1.5">
                    {pickup ? <Package className="w-3 h-3" /> : <MapPin className="w-3 h-3" />}
                    {pickup ? 'Retirada' : sale.zoneName}
                  </span>
                  {phone && (
                    <>
                      <a href={`tel:+${phone}`} className="text-[10px] font-black text-slate-300 uppercase tracking-widest bg-slate-800/60 hover:bg-slate-700 px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors"><Phone className="w-3 h-3" /> {sale.customerPhone}</a>
                      <a href={`https://wa.me/${phone.length <= 7 ? '238' + phone : phone}`} target="_blank" rel="noreferrer" className="text-[10px] font-black text-emerald-400 uppercase tracking-widest bg-emerald-500/10 hover:bg-emerald-500/20 px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors"><MessageCircle className="w-3 h-3" /> WhatsApp</a>
                    </>
                  )}
                </div>

                <div className="mt-auto space-y-3">
                  {isActive && next && (
                    <button
                      disabled={busy}
                      onClick={() => run(sale, next)}
                      className={`w-full py-4 rounded-2xl font-black text-[11px] uppercase tracking-widest flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-50 ${STYLE[next].btn}`}
                    >
                      {busy ? 'A atualizar...' : <>Marcar como {STYLE[next].label.toLowerCase()} <ArrowRight className="w-4 h-4" /></>}
                    </button>
                  )}
                  <div className="flex gap-2">
                    <select
                      value={sale.status}
                      disabled={busy}
                      onChange={e => run(sale, e.target.value as OrderStatus)}
                      className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-[10px] font-black uppercase tracking-widest text-slate-400 outline-none focus:border-red-600"
                      aria-label="Alterar estado"
                    >
                      {FLOW.map(s => <option key={s} value={s}>{STYLE[s].label}</option>)}
                      <option value="CANCELADO">Cancelado</option>
                    </select>
                    {sale.status !== 'CANCELADO' && (
                      <button
                        disabled={busy}
                        onClick={() => { if (window.confirm(`Cancelar o pedido de ${sale.customerName}?`)) run(sale, 'CANCELADO'); }}
                        className="px-4 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest text-red-500 bg-red-900/10 hover:bg-red-600 hover:text-white border border-red-900/30 transition-all disabled:opacity-50"
                      >
                        Cancelar
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}

        {list.length === 0 && (
          <div className="col-span-full py-20 flex flex-col items-center justify-center border-2 border-dashed border-slate-800 rounded-[32px] text-center px-6">
            <Receipt className="w-14 h-14 text-slate-700 mb-5" />
            <p className="text-slate-500 font-black text-sm uppercase tracking-widest">{query ? 'Nenhum pedido encontrado' : 'A fila está vazia'}</p>
            <p className="text-[11px] text-slate-600 mt-2 font-bold">
              {query ? 'Tente outro nome, telefone ou número.' : tab === 'ATIVOS' ? 'Quando entrar um pedido novo, aparece aqui.' : 'Ainda não há pedidos finalizados.'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminOrders;
