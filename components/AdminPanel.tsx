
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Product, SaleRecord, DeliveryZone, OrderStatus } from '../types';
import { 
  X, TrendingUp, Package, Search, Activity, 
  Receipt, Pizza, Tv, LogOut, ShieldAlert, Volume2, 
  Bell, BellDot, DollarSign, CheckCircle2, VolumeX,
  BarChart3, LineChart, PieChart as PieIcon, Layers, Info,
  Plus, Edit2, Trash2, Eye, EyeOff, Image as ImageIcon,
  Save, AlertCircle, Sparkles, Clock, Globe, Settings2,
  MonitorPlay, Camera, Palette, Radio, Sliders, Layout,
  Smartphone, ShieldX, HardDrive, History, Video,
  Gamepad2, Wrench, CreditCard
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import AdminDashboard from './AdminDashboard';
import AdminOrders from './AdminOrders';

export interface IPTVChannel {
  name: string;
  logo: string;
  group: string;
  url: string;
}

interface Props {
  products: Product[];
  categories: string[];
  zones: DeliveryZone[];
  sales: SaleRecord[];
  headerBg?: string;
  streamUrl?: string;
  scheduledStartTime?: string;
  boxPrice?: number;
  minOrder?: number;
  onUpdateProducts: (p: Product[]) => void;
  onUpdateCategories: (c: string[]) => void;
  onUpdateZones: (z: DeliveryZone[]) => void;
  onUpdateSales: (s: SaleRecord[]) => void;
  onUpdateHeaderBg: (url: string) => void;
  onUpdateStreamUrl: (url: string) => void;
  onUpdateScheduledStartTime: (time: string) => void;
  onUpdateBoxPrice: (price: number) => void;
  onUpdateMinOrder: (min: number) => void;
  onClose: () => void;
  // Opcionais: App pode passar estado de carregamento/erro dos pedidos.
  ordersLoading?: boolean;
  ordersError?: string | null;
  onReloadOrders?: () => void;
  // Nomes usados pelo App.tsx ao passar as props extra.
  onRefreshOrders?: () => void | Promise<unknown>;
  ordersExpired?: boolean;
  ordersLoadedAt?: number | null;
  acceptingOrders?: boolean;
  onUpdateAcceptingOrders?: (v: boolean) => void;
  initialView?: AdminView;
}

type AdminView = 'DASHBOARD' | 'PEDIDOS' | 'CARDÁPIO' | 'STUDIO' | 'OPERACOES';

// Traduz erros crus do Supabase/RPC para português.
const translateError = (raw?: string | null): string => {
  const m = (raw || '').toString();
  const u = m.toUpperCase();
  if (u.includes('PRODUCT_IN_USE')) return 'Este produto já tem pedidos. Desative-o em vez de apagar.';
  if (u.includes('PERMISSION DENIED') || u.includes('ROW-LEVEL SECURITY')) return 'Sem permissão para esta ação.';
  if (u.includes('FORBIDDEN')) return 'Sem permissão para esta ação. Só o administrador principal pode fazê-la.';
  if (u.includes('NOT_FOUND')) return 'Registo não encontrado. Recarregue a página e tente de novo.';
  if (u.includes('RATE LIMIT')) return 'Demasiados pedidos seguidos. Aguarde alguns minutos.';
  if (u.includes('SAME_PASSWORD') || u.includes('DIFFERENT FROM THE OLD')) return 'O novo código tem de ser diferente do atual.';
  if (u.includes('REAUTH')) return 'Por segurança, saia e entre de novo antes de mudar o código.';
  if (u.includes('WEAK_PASSWORD') || u.includes('AT LEAST')) return 'Código demasiado fraco. Use pelo menos 6 caracteres.';
  if (u.includes('JWT') || u.includes('NOT AUTHENTICATED') || u.includes('UNAUTHORIZED')) return 'A sessão de admin expirou. Saia e entre de novo.';
  if (u.includes('DUPLICATE KEY') || u.includes('UNIQUE') || u.includes('SLUG_EXISTS') || u.includes('ALREADY EXISTS')) return 'Já existe um produto com este nome.';
  if (u.includes('UNAUTHENTICATED') || u.includes('NOT AUTHENTICATED')) return 'A sessão de admin expirou. Saia e entre de novo.';
  if (u.includes('INVALID_PRICE')) return 'Há um preço inválido. Use números inteiros maiores que 0.';
  if (u.includes('INVALID') && u.includes('SIZE')) return 'Tamanho inválido para esta categoria.';
  if (u.includes('CHECK CONSTRAINT') || u.includes('VIOLATES')) return 'Algum valor não é aceite pelo servidor. Verifique os preços e o nome.';
  if (u.includes('PAYLOAD TOO LARGE') || u.includes('EXCEEDED THE MAXIMUM')) return 'A foto é demasiado grande. Escolha uma imagem mais pequena.';
  if (u.includes('LOAD FAILED') || u.includes('TIMEOUT') || u.includes('FETCH')) return 'Sem ligação ao servidor. Verifique a internet.';
  if (u.includes('INVALID INPUT SYNTAX FOR TYPE INTEGER')) return 'Os preços têm de ser números inteiros.';
  if (u.includes('FAILED TO FETCH') || u.includes('NETWORK')) return 'Sem ligação ao servidor. Verifique a internet.';
  // Nunca mostrar códigos crus do servidor (ex.: "SOME_ERROR_CODE").
  if (!m || /^[A-Z0-9_:.\s-]+$/.test(m.trim())) return 'O servidor recusou a operação. Tente novamente ou recarregue a página.';
  return 'Ocorreu um erro: ' + m;
};

const isPositiveInt = (n: number) => Number.isInteger(n) && n > 0;

const STATUS_LABEL_PT: Record<OrderStatus, string> = {
  RECEBIDO: 'Recebido', PREPARO: 'Em preparo', PRONTO: 'Pronto',
  ENTREGUE: 'Entregue', CONCLUIDO: 'Concluído', CANCELADO: 'Cancelado',
};

// Mensagem de erro ao carregar pedidos, em português e sem repetir o prefixo (o App já envia "Não foi possível carregar os pedidos: ...").
const ordersErrorPt = (raw: string, expired?: boolean): string => {
  if (expired || /sess[aã]o expirada|jwt|expired/i.test(raw)) return 'A sessão de admin expirou. Saia e entre de novo no painel.';
  const detail = raw.replace(/^Não foi possível carregar os pedidos:?\s*/i, '').trim();
  if (!detail) return 'Verifique a ligação à internet e tente de novo.';
  // Já está em português (mensagem do próprio App): mostrar tal como está.
  if (/[áàâãéêíóôõúç]/i.test(detail)) return detail;
  return translateError(detail);
};

const AdminPanel: React.FC<Props> = ({ 
  products, categories, zones, sales, headerBg, streamUrl, scheduledStartTime, boxPrice = 100, minOrder = 500,
  onUpdateProducts, onUpdateCategories, onUpdateZones, onUpdateSales, 
  onUpdateHeaderBg, onUpdateStreamUrl, onUpdateScheduledStartTime, onUpdateBoxPrice, onUpdateMinOrder, onClose,
  ordersLoading, ordersError, onReloadOrders, onRefreshOrders, ordersExpired, ordersLoadedAt,
  acceptingOrders: acceptingOrdersProp, onUpdateAcceptingOrders, initialView
}) => {
  const reloadOrders = onReloadOrders ?? onRefreshOrders;
  const ordersErrorMsg = ordersError ? ordersErrorPt(ordersError, ordersExpired) : null;
  const [activeView, setActiveView] = useState<AdminView>(initialView ?? 'DASHBOARD');
  const [adminToast, setAdminToast] = useState<{ message: string, type: 'success' | 'error' | 'info' | 'alert' } | null>(null);
  const [isSoundEnabled, setIsSoundEnabled] = useState(true);
  
  // States Temporários
  const [tempHeaderBg, setTempHeaderBg] = useState(headerBg || '');
  const [tempStreamUrl, setTempStreamUrl] = useState(streamUrl || '');
  const [tempStartTime, setTempStartTime] = useState(scheduledStartTime || '');
  const [tempBoxPrice, setTempBoxPrice] = useState(boxPrice);
  const [tempMinOrder, setTempMinOrder] = useState(minOrder);

  // States para Menu
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [isAddingProduct, setIsAddingProduct] = useState(false);
  const [formCategory, setFormCategory] = useState<string>('PIZZAS');
  const [menuQuery, setMenuQuery] = useState('');
  const [menuFilter, setMenuFilter] = useState<'TODOS' | 'ATIVOS' | 'OFF'>('TODOS');

  const [iptvChannels, setIptvChannels] = useState<IPTVChannel[]>(() => {
    const saved = localStorage.getItem('kd_iptv_playlist');
    return saved ? JSON.parse(saved) : [];
  });
  
  useEffect(() => {
    localStorage.setItem('kd_iptv_playlist', JSON.stringify(iptvChannels));
  }, [iptvChannels]);

  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showAdminToast = (message: string, type: 'success' | 'error' | 'info' | 'alert' = 'info') => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setAdminToast({ message, type });
    toastTimer.current = setTimeout(() => setAdminToast(null), type === 'error' ? 8000 : 4000);
  };
  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  // Último `sales` conhecido: evita sobrescrever atualizações concorrentes (onUpdateSales só aceita array).
  const salesRef = useRef<SaleRecord[]>(sales);
  salesRef.current = sales;

  // Receber pedidos: gravado no servidor (restaurant_settings.accepting_orders).
  const [acceptingOrders, setAcceptingOrders] = useState<boolean>(acceptingOrdersProp ?? true);
  const [savingAccepting, setSavingAccepting] = useState(false);
  useEffect(() => { if (acceptingOrdersProp !== undefined) setAcceptingOrders(acceptingOrdersProp); }, [acceptingOrdersProp]);
  // Se a prop não vier, ler do servidor ao montar.
  useEffect(() => {
    if (acceptingOrdersProp !== undefined) return;
    let cancelled = false;
    supabase.from('restaurant_settings').select('accepting_orders').eq('id', 1).single().then(({ data }) => {
      if (!cancelled && data && typeof (data as any).accepting_orders === 'boolean') setAcceptingOrders((data as any).accepting_orders);
    });
    return () => { cancelled = true; };
  }, []);

  // admin_update_settings exige todos os campos: lê as definições atuais e reenvia, mudando só os extras.
  const saveSettings = async (extra: { box_fee_cve?: number; min_order_cve?: number; accepting_orders?: boolean; fiscal_name?: string; nif?: string; fiscal_address?: string; fiscal_phone?: string; stream_url?: string; header_bg?: string; scheduled_start_time?: string }): Promise<string | null> => {
    const { data: s, error: readError } = await supabase.from('restaurant_settings').select('*').eq('id', 1).single();
    if (readError || !s) return `Não foi possível ler as definições: ${readError ? translateError(readError.message) : 'sem dados'}`;
    const { error } = await supabase.rpc('admin_update_settings', {
      p_payload: {
        name: s.name, tagline: s.tagline, about: s.about, address: s.address,
        phone_play: s.phone_play, phone_swag: s.phone_swag, phone_fixo: s.phone_fixo,
        instagram: s.instagram_handle, facebook: s.facebook_handle, tiktok: s.tiktok_handle,
        box_fee_cve: s.box_fee_cve ?? boxPrice,
        delivery_notes: s.delivery_notes,
        loyalty_configured: s.loyalty_configured,
        loyalty_points_per_100_cve: s.loyalty_points_per_100_cve,
        loyalty_cve_per_point: s.loyalty_cve_per_point,
        loyalty_min_redeem_points: s.loyalty_min_redeem_points,
        min_order_cve: s.min_order_cve,
        accepting_orders: s.accepting_orders,
        ...extra
      }
    });
    return error ? translateError(error.message) : null;
  };

  // Dados fiscais (fatura) — guardados no servidor.
  const [fiscal, setFiscal] = useState({ fiscal_name: '', nif: '', fiscal_address: '', fiscal_phone: '' });
  const [fiscalLoaded, setFiscalLoaded] = useState(false);
  const [savingFiscal, setSavingFiscal] = useState(false);
  useEffect(() => {
    let cancelled = false;
    supabase.from('restaurant_settings').select('fiscal_name,nif,fiscal_address,fiscal_phone').eq('id', 1).single().then(({ data }) => {
      if (cancelled || !data) return;
      setFiscal({
        fiscal_name: (data as any).fiscal_name || '',
        nif: (data as any).nif || '',
        fiscal_address: (data as any).fiscal_address || '',
        fiscal_phone: (data as any).fiscal_phone || '',
      });
      setFiscalLoaded(true);
    });
    return () => { cancelled = true; };
  }, []);
  const handleSaveFiscal = async () => {
    if (savingFiscal) return;
    setSavingFiscal(true);
    const err = await saveSettings({
      fiscal_name: fiscal.fiscal_name.trim(),
      nif: fiscal.nif.trim(),
      fiscal_address: fiscal.fiscal_address.trim(),
      fiscal_phone: fiscal.fiscal_phone.trim(),
    });
    setSavingFiscal(false);
    showAdminToast(err ? `Não foi possível guardar: ${err}` : 'Dados fiscais guardados', err ? 'error' : 'success');
  };

  const setAccepting = async (next: boolean) => {
    if (savingAccepting) return;
    setSavingAccepting(true);
    const err = await saveSettings({ accepting_orders: next });
    setSavingAccepting(false);
    if (err) {
      showAdminToast(`Não foi possível alterar: ${err}`, 'error');
      return;
    }
    setAcceptingOrders(next);
    onUpdateAcceptingOrders?.(next);
    showAdminToast(next ? 'Loja aberta: os clientes já podem pedir' : 'Loja fechada: os clientes não conseguem pedir', next ? 'success' : 'alert');
  };
  const toggleAcceptingOrders = () => setAccepting(!acceptingOrders);

  // Formulário de produto
  const [productDirty, setProductDirty] = useState(false);
  const [savingProduct, setSavingProduct] = useState(false);
  const savingRef = useRef(false);
  useEffect(() => { if (isAddingProduct) { setProductDirty(false); setSavingProduct(false); savingRef.current = false; } }, [isAddingProduct]);
  // Foto do produto
  const [photoUrl, setPhotoUrl] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [showUrlInput, setShowUrlInput] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (isAddingProduct) { setPhotoUrl(editingProduct?.image || ''); setUploadingPhoto(false); setShowUrlInput(false); }
  }, [isAddingProduct, editingProduct]);

  const resizeToJpeg = (file: File): Promise<Blob> => new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, 900 / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) { reject(new Error('canvas')); return; }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      canvas.toBlob(b => b ? resolve(b) : reject(new Error('canvas')), 'image/jpeg', 0.82);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('imagem')); };
    img.src = url;
  });

  const handlePhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) { showAdminToast('Escolha um ficheiro de imagem.', 'error'); return; }
    setUploadingPhoto(true);
    try {
      const blob = await resizeToJpeg(file);
      const path = `products/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
      const { error } = await supabase.storage.from('product-images').upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false });
      if (error) { showAdminToast(`Não foi possível enviar a foto: ${translateError(error.message)}`, 'error'); return; }
      const { data } = supabase.storage.from('product-images').getPublicUrl(path);
      setPhotoUrl(data.publicUrl);
      setProductDirty(true);
      showAdminToast('Foto enviada. Guarde o produto para aplicar.', 'success');
    } catch (err: any) {
      showAdminToast(err?.message === 'imagem' ? 'Não foi possível ler esta imagem. Tente outra foto.' : `Não foi possível preparar a foto: ${translateError(err?.message)}`, 'error');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const requestCloseProduct = () => {
    if (savingRef.current) return;
    if (productDirty && !window.confirm('Descartar as alterações deste produto?')) return;
    setIsAddingProduct(false);
  };

  const [savingStudio, setSavingStudio] = useState(false);
  const handleSaveStudio = async () => {
    if (savingStudio) return;
    setSavingStudio(true);
    const err = await saveSettings({
      stream_url: tempStreamUrl.trim(),
      header_bg: tempHeaderBg.trim(),
      scheduled_start_time: tempStartTime || '',
    });
    setSavingStudio(false);
    if (err) {
      showAdminToast(`Não foi possível guardar: ${err}`, 'error');
      return;
    }
    onUpdateHeaderBg(tempHeaderBg);
    onUpdateStreamUrl(tempStreamUrl);
    onUpdateScheduledStartTime(tempStartTime);
    showAdminToast('Studio guardado no servidor — os clientes já veem a Live.', 'success');
  };

  const [newAccessCode, setNewAccessCode] = useState('');
  const [confirmAccessCode, setConfirmAccessCode] = useState('');
  const handleSaveAccessCode = async () => {
    if (newAccessCode.length < 6) {
      showAdminToast('O código precisa de pelo menos 6 caracteres.', 'error');
      return;
    }
    if (newAccessCode !== confirmAccessCode) {
      showAdminToast('Os dois códigos não coincidem.', 'error');
      return;
    }
    const { error } = await supabase.auth.updateUser({ password: newAccessCode });
    if (error) {
      showAdminToast(`Não foi possível guardar o código: ${translateError(error.message)}`, 'error');
      return;
    }
    setNewAccessCode('');
    setConfirmAccessCode('');
    showAdminToast('Código de acesso guardado', 'success');
  };

  const opsDirty = tempBoxPrice !== boxPrice || tempMinOrder !== minOrder;

  const opsInvalid = !Number.isInteger(tempBoxPrice) || tempBoxPrice < 0 || !Number.isInteger(tempMinOrder) || tempMinOrder < 0;

  const handleSaveOperations = async () => {
    if (opsInvalid) {
      showAdminToast('Os valores têm de ser números inteiros iguais ou superiores a 0.', 'error');
      return;
    }
    const err = await saveSettings({ box_fee_cve: Math.round(tempBoxPrice), min_order_cve: Math.round(tempMinOrder) });
    if (err) {
      showAdminToast(`Não foi possível guardar: ${err}`, 'error');
      return;
    }
    onUpdateBoxPrice(tempBoxPrice);
    onUpdateMinOrder(tempMinOrder);
    showAdminToast("Taxa da caixa e pedido mínimo guardados no servidor.", "success");
  };

  const handleOrderStatus = async (sale: SaleRecord, status: OrderStatus) => {
    if (sale.status === status) return;
    const { data: changed, error } = await supabase.from('web_orders').update({ status }).eq('id', sale.id).select('id');
    if (error || !changed || changed.length === 0) {
      console.error('Falha ao atualizar status', error);
      showAdminToast(error ? `Erro ao atualizar: ${translateError(error.message)}` : 'Este pedido não existe no servidor (só neste aparelho) ou a sua sessão de admin expirou', 'error');
      return;
    }
    // Usa o último estado conhecido (não o `sales` capturado antes do await) para não perder atualizações concorrentes.
    const nextSales = salesRef.current.map(s => s.id === sale.id ? { ...s, status } : s);
    salesRef.current = nextSales;
    onUpdateSales(nextSales);
    showAdminToast(status === 'CANCELADO' ? `Pedido #${sale.id.replace(/^sale-/, '').slice(-6).toUpperCase()} cancelado` : `Pedido #${sale.id.replace(/^sale-/, '').slice(-6).toUpperCase()} marcado como ${(STATUS_LABEL_PT[status] || status).toLowerCase()}`, status === 'CANCELADO' ? 'alert' : 'success');
  };

  const goToView = (view: AdminView) => {
    if (view === activeView) return;
    if (activeView === 'OPERACOES' && opsDirty) {
      if (!window.confirm('Tem alterações por guardar em Operações. Sair mesmo assim?')) return;
      setTempBoxPrice(boxPrice);
      setTempMinOrder(minOrder);
    }
    setActiveView(view);
  };
  const handleClosePanel = () => {
    if (opsDirty && !window.confirm('Tem alterações por guardar em Operações. Sair mesmo assim?')) return;
    onClose();
  };

  useEffect(() => {
    if (!opsDirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [opsDirty]);

  const handleSubmitProduct = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (savingRef.current) return; // guarda contra duplo clique
    const formData = new FormData(e.currentTarget);
    const name = String(formData.get('name') || '').trim().replace(/\s+/g, ' ');
    const description = String(formData.get('description') || '').trim();
    if (uploadingPhoto) { showAdminToast('Aguarde o envio da foto terminar.', 'alert'); return; }
    const image = photoUrl.trim();
    const category = formCategory;
    const isDrink = category === 'BEBIDAS';

    if (!name) {
      showAdminToast('Indique o nome do produto.', 'error');
      return;
    }
    if (name.length < 2) {
      showAdminToast('O nome do produto é demasiado curto.', 'error');
      return;
    }
    if (name.length > 80) {
      showAdminToast('O nome do produto é demasiado longo (máximo 80 caracteres).', 'error');
      return;
    }
    const duplicate = products.find(p => p.id !== editingProduct?.id && p.name.trim().toUpperCase() === name.toUpperCase());
    if (duplicate) {
      showAdminToast('Já existe um produto chamado "' + duplicate.name + '". Use outro nome.', 'error');
      return;
    }

    const sizeKeys = isDrink ? ['UN'] : ['FAMILIAR', 'MEDIO', 'PEQ'];
    const prices: Record<string, number> = {};
    for (const k of sizeKeys) {
      const raw = String(formData.get(`price_${k}`) ?? '').trim();
      if (raw === '') continue;
      const v = Number(raw);
      if (!/^\d+$/.test(raw) || !isPositiveInt(v)) {
        showAdminToast(`Preço ${k === 'UN' ? 'único' : k} inválido: use um número inteiro maior que 0.`, 'error');
        return;
      }
      prices[k] = v;
    }
    if (Object.keys(prices).length === 0) {
      showAdminToast('Adicione pelo menos um preço!', 'alert');
      return;
    }

    const isDbProduct = !!editingProduct && /^[0-9]+$/.test(String(editingProduct.id));
    if (isDbProduct && isDrink) {
      const ok = window.confirm('Mudar este produto para BEBIDAS fica só neste navegador: na base de dados continua como pizza ativa e volta a aparecer como pizza ao recarregar.\n\nContinuar mesmo assim?');
      if (!ok) return;
    }

    savingRef.current = true;
    setSavingProduct(true);
    try {
      const newProduct: Product = {
        id: editingProduct ? editingProduct.id : `prod-${Date.now()}`,
        name: name.toUpperCase(),
        description,
        category,
        prices,
        image,
        isActive: editingProduct ? editingProduct.isActive : true
      };

      // Pizzas/calzones vivem no Supabase (admin_upsert_product); bebidas ficam só neste navegador.
      if (!isDrink) {
        const sizeCode: Record<string, string> = { FAMILIAR: 'familiar', MEDIO: 'medio', PEQ: 'pequeno' };
        let slug = name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
        if (!slug) slug = `prod-${Date.now()}`;
        let categorySlug = 'pizzas';
        let ingredients: string[] = [];
        const sizes: any[] = Object.entries(prices).map(([k, v]) => ({
          code: sizeCode[k], price_cve: v, price_to_confirm: false, is_available: true
        }));

        if (isDbProduct) {
          const { data: current, error: readError } = await supabase
            .from('products')
            .select('slug, categories(slug), product_sizes(size_code, price_cve, price_to_confirm), product_ingredients(ingredients(name))')
            .eq('id', Number(editingProduct!.id))
            .single();
          if (readError || !current) {
            showAdminToast(`Não foi possível ler o produto: ${readError ? translateError(readError.message) : 'não encontrado'}`, 'error');
            return;
          }
          slug = (current as any).slug;
          categorySlug = (current as any).categories?.slug || 'pizzas';
          ingredients = ((current as any).product_ingredients || []).map((x: any) => x.ingredients?.name).filter(Boolean);
          // Tamanhos retirados no formulário ficam indisponíveis (mantendo o preço guardado).
          for (const s of ((current as any).product_sizes || [])) {
            if (!sizes.some(x => x.code === s.size_code)) {
              sizes.push({ code: s.size_code, price_cve: s.price_to_confirm ? null : s.price_cve, price_to_confirm: !!s.price_to_confirm, is_available: false });
            }
          }
        }

        const { data: saved, error: saveError } = await supabase.rpc('admin_upsert_product', {
          p_payload: {
            id: isDbProduct ? Number(editingProduct!.id) : null,
            slug,
            category_slug: categorySlug,
            name,
            description,
            is_active: newProduct.isActive,
            image_url: image,
            sort_order: isDbProduct ? undefined : products.filter(p => p.category !== 'BEBIDAS').length + 1,
            sizes,
            ingredients
          }
        });
        if (saveError) {
          showAdminToast(`Não foi possível guardar: ${translateError(saveError.message)}`, 'error');
          return;
        }
        if (!isDbProduct && saved && (saved as any).id) newProduct.id = String((saved as any).id);
        showAdminToast(editingProduct ? 'Produto atualizado!' : 'Produto criado!', 'success');
      } else {
        showAdminToast('Bebida guardada só neste navegador (ainda sem base de dados)', 'info');
      }

      if (editingProduct) {
        onUpdateProducts(products.map(p => p.id === editingProduct.id ? newProduct : p));
      } else {
        onUpdateProducts([...products, newProduct]);
      }

      setIsAddingProduct(false);
      setEditingProduct(null);
    } finally {
      savingRef.current = false;
      setSavingProduct(false);
    }
  };

  const visibleProducts = useMemo(() => {
    const cat = selectedCategory || categories[0];
    const q = menuQuery.trim().toLowerCase();
    return products
      .filter(p => p.category === cat)
      .filter(p => menuFilter === 'TODOS' || (menuFilter === 'ATIVOS' ? p.isActive : !p.isActive))
      .filter(p => !q || p.name.toLowerCase().includes(q) || (p.description || '').toLowerCase().includes(q));
  }, [products, categories, selectedCategory, menuQuery, menuFilter]);

  const stats = useMemo(() => {
    const total = sales.reduce((acc, s) => acc + s.total, 0);
    const pending = sales.filter(s => ['RECEBIDO', 'PREPARO'].includes(s.status)).length;
    return { total, pending };
  }, [sales]);

  return (
    <div className="fixed inset-0 z-[500] flex flex-col md:flex-row bg-gray-950 text-white overflow-hidden font-sans">
      
      {/* Mobile Top Header */}
      <div className="md:hidden w-full bg-gray-900 border-b border-gray-800 flex items-center justify-between p-5 z-20">
         <div className="flex items-center gap-3">
           <div className="w-8 h-8 bg-red-600 rounded-lg flex items-center justify-center shadow-lg shadow-red-950/50">
             <ShieldAlert className="w-4 h-4 text-white" />
           </div>
           <h2 className="text-sm font-black italic tracking-tighter">KANTINHO <span className="text-red-600 text-[9px] not-italic font-bold">PRO</span></h2>
         </div>
         <button onClick={handleClosePanel} aria-label="Sair do painel" className="min-w-[44px] min-h-[44px] flex items-center justify-center bg-slate-800 hover:bg-red-600 rounded-xl transition-all">
           <LogOut className="w-4 h-4 text-slate-300" />
         </button>
      </div>

      {/* Desktop Sidebar */}
      <aside className="hidden w-72 bg-gray-900 border-r border-gray-800 md:flex flex-col z-20">
        <div className="p-10 border-b border-gray-800 flex items-center gap-4">
          <div className="w-10 h-10 bg-red-600 rounded-xl flex items-center justify-center shadow-lg shadow-red-950/50">
            <ShieldAlert className="w-6 h-6 text-white" />
          </div>
          <h2 className="text-xl font-black italic tracking-tighter">KANTINHO <span className="text-red-600 text-xs not-italic font-bold">PRO</span></h2>
        </div>
        
        <nav className="flex-1 p-6 space-y-2">
          {[
            { id: 'DASHBOARD', label: 'Dashboard', icon: <TrendingUp className="w-5" /> },
            { id: 'PEDIDOS', label: 'Pedidos', icon: <Receipt className="w-5" />, badge: stats.pending },
            { id: 'CARDÁPIO', label: 'Cardápio', icon: <Pizza className="w-5" /> },
            { id: 'STUDIO', label: 'Studio (Live)', icon: <Video className="w-5" /> },
            { id: 'OPERACOES', label: 'Operações', icon: <Settings2 className="w-5" /> },
          ].map(item => (
            <button 
              key={item.id} 
              onClick={() => goToView(item.id as AdminView)}
              className={`w-full px-6 py-5 rounded-[24px] flex items-center justify-between font-bold text-xs uppercase tracking-widest transition-all ${
                activeView === item.id ? 'bg-red-600 text-white shadow-xl' : 'text-gray-500 hover:bg-gray-800'
              }`}
            >
              <div className="flex items-center gap-4">{item.icon} {item.label}</div>
              {item.badge ? <span className="px-2 py-0.5 rounded-lg text-[9px] bg-white text-red-600">{item.badge}</span> : null}
            </button>
          ))}
        </nav>

        <div className="p-8 border-t border-gray-800">
          <button onClick={handleClosePanel} className="w-full py-5 bg-slate-800/50 hover:bg-red-600 rounded-2xl flex items-center justify-center gap-3 font-black text-[10px] uppercase transition-all">
            <LogOut className="w-4 h-4" /> Finalizar Sessão
          </button>
        </div>
      </aside>

      {/* Mobile Bottom Navigation */}
      <nav aria-label="Navegação do painel" className="md:hidden fixed bottom-0 left-0 right-0 bg-gray-900/95 backdrop-blur-xl border-t border-gray-800 flex items-stretch justify-around pt-2 px-1 z-[600]" style={{ paddingBottom: 'calc(0.5rem + env(safe-area-inset-bottom))' }}>
        {[
          { id: 'DASHBOARD', label: 'Início', icon: <TrendingUp className="w-6 h-6" /> },
          { id: 'PEDIDOS', label: 'Pedidos', icon: <Receipt className="w-6 h-6" />, badge: stats.pending },
          { id: 'CARDÁPIO', label: 'Cardápio', icon: <Pizza className="w-6 h-6" /> },
          { id: 'STUDIO', label: 'Studio', icon: <Video className="w-6 h-6" /> },
          { id: 'OPERACOES', label: 'Operações', icon: <Settings2 className="w-6 h-6" /> },
        ].map(item => (
          <button
            key={item.id}
            onClick={() => goToView(item.id as AdminView)}
            aria-label={item.badge ? `${item.label}, ${item.badge} em aberto` : item.label}
            aria-current={activeView === item.id ? 'page' : undefined}
            className={`relative flex-1 min-h-[52px] flex flex-col items-center justify-center gap-0.5 rounded-2xl transition-all ${
              activeView === item.id ? 'bg-red-600 text-white shadow-lg shadow-red-900/50' : 'text-slate-400'
            }`}
          >
            {item.icon}
            <span className="text-[10px] font-bold leading-none">{item.label}</span>
            {item.badge ? <span className="absolute top-0.5 right-2 min-w-[20px] h-5 px-1 rounded-full bg-emerald-500 border-2 border-gray-900 flex items-center justify-center text-[11px] font-black text-white">{item.badge > 99 ? '99+' : item.badge}</span> : null}
          </button>
        ))}
      </nav>

      <main className="flex-1 overflow-y-auto bg-gray-950 p-6 pb-[calc(8rem+env(safe-area-inset-bottom))] md:p-12 scrollbar-hide">
        {!acceptingOrders && (
          <div role="alert" className="mb-6 md:mb-8 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-red-600 text-white rounded-2xl px-5 py-4 shadow-xl shadow-red-950/40">
            <div className="flex items-center gap-3">
              <AlertCircle className="w-6 h-6 flex-shrink-0" />
              <p className="text-sm font-black uppercase tracking-wide">Loja fechada — clientes não conseguem pedir</p>
            </div>
            <button
              type="button"
              onClick={() => setAccepting(true)}
              disabled={savingAccepting}
              className="min-h-[44px] px-6 rounded-xl bg-white text-red-700 text-xs font-black uppercase tracking-widest hover:bg-red-50 disabled:opacity-60 transition-all"
            >
              {savingAccepting ? 'A reabrir…' : 'Reabrir'}
            </button>
          </div>
        )}

        {/* VIEW: STUDIO (FOCADA EM LIVE E BRANDING) */}
        {activeView === 'STUDIO' && (
          <div className="space-y-8 md:space-y-12 animate-in fade-in duration-700">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-6">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-2xl bg-brand hidden sm:flex items-center justify-center shadow-lg shadow-orange-900/30 flex-shrink-0">
                  <MonitorPlay className="w-7 h-7 text-white" />
                </div>
                <div>
                  <h2 className="text-4xl md:text-5xl font-black uppercase tracking-tighter italic">Film <span className="text-brand">Studio</span></h2>
                  <p className="text-slate-400 text-xs md:text-sm mt-2 font-medium">Controle de cena e transmissão ao vivo para os clientes.</p>
                </div>
              </div>
              <button
                onClick={handleSaveStudio}
                disabled={savingStudio}
                className="w-full md:w-auto btn-brand text-white px-8 md:px-10 py-4 md:py-5 rounded-[20px] md:rounded-[24px] font-black text-[11px] uppercase tracking-widest flex justify-center items-center gap-3 shadow-2xl shadow-orange-900/30 active:scale-[0.98] transition-all disabled:opacity-60"
              >
                <MonitorPlay className="w-4 h-4" /> {savingStudio ? 'A guardar…' : 'Atualizar Live'}
              </button>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 md:gap-10">
               {/* Scene Branding */}
               <div className="xl:col-span-2 bg-slate-900/40 border border-slate-800 rounded-[32px] md:rounded-[48px] p-6 md:p-10 space-y-8">
                  <div className="flex items-center gap-4 mb-2">
                    <Palette className="w-6 h-6 text-orange-400" />
                    <h3 className="text-2xl font-black uppercase tracking-tight text-white italic">Cenário <span className="text-brand">Site</span></h3>
                  </div>

                  <div className="space-y-6">
                     <div 
                        className="aspect-[21/9] rounded-[40px] overflow-hidden border-4 border-slate-800 relative shadow-2xl group"
                        style={{ backgroundImage: `url(${tempHeaderBg})`, backgroundSize: 'cover', backgroundPosition: 'center' }}
                      >
                        <div className="absolute inset-0 bg-black/40 flex flex-col items-center justify-center p-8 text-center backdrop-blur-[1px]">
                           <h4 className="text-4xl font-bold font-crimson text-white mb-2 italic drop-shadow-lg">Kantinho Delícia</h4>
                           <div className="px-4 py-1.5 bg-brand text-[10px] font-black uppercase tracking-widest rounded-full">Preview Ativo</div>
                        </div>
                     </div>

                     <div className="space-y-3">
                        <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-2">URL da Imagem de Fundo</label>
                        <div className="flex gap-4">
                           <input 
                              type="text" 
                              value={tempHeaderBg}
                              onChange={(e) => setTempHeaderBg(e.target.value)}
                              className="flex-1 w-full bg-slate-950 border border-slate-800 rounded-2xl p-4 md:p-5 text-xs text-slate-400 outline-none focus:border-orange-500"
                              placeholder="URL da imagem principal..."
                           />
                        </div>
                     </div>

                     <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4">
                        {[
                          { n: 'Tradicional', u: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&q=80&w=1200' },
                          { n: 'Ingredientes', u: 'https://images.unsplash.com/photo-1571407970349-bc81e7e96d47?auto=format&fit=crop&q=80&w=1200' },
                          { n: 'Nata', u: 'https://images.unsplash.com/photo-1541745537411-b8046dc6d66c?auto=format&fit=crop&q=80&w=1200' },
                          { n: 'Premium', u: 'https://images.unsplash.com/photo-1604382354936-07c5d9983bd3?auto=format&fit=crop&q=80&w=1200' }
                        ].map(s => {
                          const active = tempHeaderBg === s.u;
                          return (
                          <button
                            key={s.n}
                            onClick={() => setTempHeaderBg(s.u)}
                            style={{ backgroundImage: `url(${s.u})`, backgroundSize: 'cover', backgroundPosition: 'center' }}
                            className={`relative h-20 rounded-2xl border overflow-hidden transition-all active:scale-95 ${active ? 'border-orange-500 ring-2 ring-orange-500/40' : 'border-slate-800 hover:border-slate-600'}`}
                          >
                             <div className={`absolute inset-0 flex items-end p-2.5 transition-colors ${active ? 'bg-black/30' : 'bg-black/55 hover:bg-black/40'}`}>
                                <span className={`text-[9px] font-black uppercase tracking-wider ${active ? 'text-white' : 'text-slate-200'}`}>{s.n}</span>
                             </div>
                             {active && <div className="absolute top-2 right-2 w-5 h-5 rounded-full bg-brand flex items-center justify-center"><CheckCircle2 className="w-3.5 h-3.5 text-white" /></div>}
                          </button>
                          );
                        })}
                     </div>
                  </div>
               </div>

               {/* Live Broadcast Monitor */}
               <div className="bg-slate-900/40 border border-slate-800 rounded-[32px] md:rounded-[48px] p-6 md:p-10 space-y-6 md:space-y-8 flex flex-col">
                  <div className="flex items-center gap-4 mb-2">
                    <Radio className="w-6 h-6 text-orange-400" />
                    <h3 className="text-2xl font-black uppercase tracking-tight text-white italic">Live <span className="text-brand">Direct</span></h3>
                  </div>

                  <div className="space-y-6 flex-1">
                     <div className="space-y-2">
                        <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Stream URL (YouTube / Cole Lista IPTV / .mp4)</label>
                        <div className="relative">
                           <Globe className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                           <input 
                              type="text" 
                              value={tempStreamUrl}
                              onChange={(e) => setTempStreamUrl(e.target.value)}
                              onPaste={(e) => {
                                 const pastedText = e.clipboardData.getData('text');
                                 if (pastedText.includes('#EXTM3U')) {
                                    e.preventDefault();
                                    try {
                                      const lines = pastedText.split(/\r?\n/);
                                      const channels: IPTVChannel[] = [];
                                      let currentChannel: Partial<IPTVChannel> = {};
                                      
                                      lines.forEach(line => {
                                         const l = line.trim();
                                         if (l.startsWith('#EXTINF:')) {
                                            const nameMatch = l.match(/tvg-name="([^"]+)"/);
                                            const logoMatch = l.match(/tvg-logo="([^"]+)"/);
                                            const groupMatch = l.match(/group-title="([^"]+)"/);
                                            const fallbackName = l.split(',').pop();
                                            
                                            currentChannel = {
                                               name: nameMatch ? nameMatch[1] : (fallbackName || 'Canal Desconhecido'),
                                               logo: logoMatch ? logoMatch[1] : '',
                                               group: groupMatch ? groupMatch[1] : 'Outros',
                                            };
                                         } else if (l.startsWith('http')) {
                                            if (currentChannel.name || lines.length <= 3) {
                                               channels.push({
                                                  name: currentChannel.name || l.split('/').pop() || 'Stream',
                                                  logo: currentChannel.logo || '',
                                                  group: currentChannel.group || 'Outros',
                                                  url: l
                                               });
                                               currentChannel = {};
                                            }
                                         }
                                      });
                                      
                                      if (channels.length > 0) {
                                         setIptvChannels(channels);
                                         
                                         if (channels.length <= 100 && window.confirm("Deseja transmitir todos estes vídeos em sequência como uma Maratona (Auto-Avançar)?\n\nOK = Maratona Sequencial (Ex: Episódio 1 ao último)\nCancelar = Substituir apenas a grelha de canais abaixo")) {
                                            const urls = channels.map(c => c.url).reverse(); // M3U geralmente põe os EPS mais novos no topo
                                            setTempStreamUrl(JSON.stringify(urls));
                                            showAdminToast(`${channels.length} episódios configurados para Maratona Seqüencial!`, "success");
                                         } else {
                                            setTempStreamUrl(channels[0].url);
                                            showAdminToast(`${channels.length} canais carregados da lista!`, "success");
                                         }
                                      } else {
                                         setTempStreamUrl(pastedText);
                                         showAdminToast("Nenhum link encontrado na lista.", "error");
                                      }
                                    } catch(err) {
                                       setTempStreamUrl(pastedText);
                                    }
                                 }
                              }}
                              className="w-full bg-slate-950 border border-slate-800 rounded-2xl py-5 pl-12 pr-6 text-xs text-white outline-none focus:border-orange-500"
                              placeholder="Cole o arquivo #EXTM3U ou link direto aqui..."
                           />
                        </div>
                     </div>

                     {iptvChannels.length > 0 && (
                        <div className="space-y-3 animate-in fade-in">
                           <div className="flex justify-between items-center px-2 pt-2">
                              <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Lista Reconhecida ({iptvChannels.length} canais)</label>
                              <button onClick={() => setIptvChannels([])} className="text-[9px] font-black text-red-500 uppercase hover:underline">Apagar</button>
                           </div>
                           <div className="max-h-60 overflow-y-auto bg-slate-950 border border-slate-800 rounded-3xl p-3 scrollbar-hide space-y-2 relative">
                              {iptvChannels.map((ch, idx) => (
                                <button 
                                  key={idx}
                                  onClick={() => setTempStreamUrl(ch.url)}
                                  className={`w-full flex items-center gap-4 p-3 rounded-2xl transition-all text-left group ${tempStreamUrl === ch.url ? 'bg-brand border border-transparent shadow-lg' : 'hover:bg-slate-900 border border-transparent'}`}
                                >
                                  {ch.logo ? (
                                    <img src={ch.logo} className="w-10 h-10 rounded-xl object-contain bg-black/50 p-1 flex-shrink-0" alt={ch.name}/>
                                  ) : (
                                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 transition-colors ${tempStreamUrl === ch.url ? 'bg-black/20 text-white' : 'bg-slate-800 text-slate-400 group-hover:bg-slate-700'}`}>
                                       <Tv className="w-4 h-4" />
                                    </div>
                                  )}
                                  <div className="flex-1 min-w-0 pr-2">
                                     <p className={`text-xs font-black truncate transition-colors ${tempStreamUrl === ch.url ? 'text-white' : 'text-slate-300'}`}>{ch.name}</p>
                                     <p className={`text-[9px] font-bold uppercase tracking-widest mt-1 truncate transition-colors ${tempStreamUrl === ch.url ? 'text-white/70' : 'text-slate-400'}`}>{ch.group}</p>
                                  </div>
                                </button>
                              ))}
                           </div>
                        </div>
                     )}

                     <div className="space-y-2">
                        <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Master Clock (Sync)</label>
                        <div className="relative">
                           <Clock className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                           <input 
                              type="datetime-local"
                              value={tempStartTime}
                              onChange={(e) => setTempStartTime(e.target.value)}
                              className="w-full bg-slate-950 border border-slate-800 rounded-2xl py-5 pl-12 pr-6 text-xs text-white outline-none focus:border-orange-500"
                           />
                        </div>
                     </div>

                     <div className={`p-8 rounded-[32px] border text-center transition-all ${tempStreamUrl ? 'bg-orange-500/10 border-orange-500/30' : 'bg-slate-950/40 border-slate-800'}`}>
                        {tempStreamUrl.includes('youtube.com') || tempStreamUrl.includes('youtu.be') ? (
                          <MonitorPlay className={`w-12 h-12 mx-auto mb-4 ${tempStreamUrl ? 'text-orange-400 animate-pulse' : 'text-slate-800'}`} />
                        ) : (
                          <Radio className={`w-12 h-12 mx-auto mb-4 ${tempStreamUrl ? 'text-orange-400 animate-pulse' : 'text-slate-800'}`} />
                        )}
                        <h4 className="text-sm font-black uppercase text-white">
                           {tempStreamUrl 
                             ? (tempStreamUrl.includes('youtube') || tempStreamUrl.includes('youtu.be') ? 'Transmissão do YouTube' : 'Playout de Mídia Ativo')
                             : 'Sinal Desconectado'}
                        </h4>
                        <p className="text-[10px] font-bold text-slate-400 mt-1 uppercase tracking-widest">{tempStreamUrl ? 'Canais ativos' : 'Aguardando configuração'}</p>
                     </div>
                  </div>
               </div>
            </div>
          </div>
        )}

        {/* VIEW: OPERAÇÕES (VENDA E SISTEMA) */}
        {activeView === 'OPERACOES' && (
          <div className="space-y-8 md:space-y-12 animate-in fade-in duration-700">
             <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-6">
                <div>
                  <h2 className="text-4xl md:text-5xl font-black uppercase tracking-tighter italic">Definições <span className="text-red-600">Sistema</span></h2>
                  <p className="text-slate-400 text-xs md:text-sm mt-2 font-medium">Controle de taxas, pagamentos e parâmetros operacionais.</p>
                </div>
                <div className="w-full md:w-auto flex flex-col items-stretch md:items-end gap-2">
                  <button
                    onClick={handleSaveOperations}
                    disabled={!opsDirty || opsInvalid}
                    className="w-full md:w-auto bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed text-white px-8 md:px-10 py-4 md:py-5 rounded-[20px] md:rounded-[24px] font-black text-[11px] uppercase tracking-widest flex justify-center items-center gap-3 shadow-2xl transition-all"
                  >
                    <Save className="w-4 h-4" /> {opsDirty ? 'Guardar alterações' : 'Tudo guardado'}
                  </button>
                  {opsDirty && <span className="text-[10px] font-black uppercase tracking-widest text-amber-400 text-center md:text-right">Alterações por guardar</span>}
                </div>
             </div>

             <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 md:gap-10">
                {/* Venda e Taxas */}
                <div className="bg-slate-900/40 border border-slate-800 rounded-[32px] md:rounded-[48px] p-6 md:p-10 space-y-6 md:space-y-10">
                   <div className="flex items-center gap-4">
                      <DollarSign className="w-6 h-6 text-emerald-500" />
                      <h3 className="text-2xl font-black uppercase tracking-tight text-white italic">Parâmetros <span className="text-emerald-500">Financeiros</span></h3>
                   </div>

                   <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-8">
                      <div className="bg-slate-950 border border-slate-800 rounded-[32px] p-8 space-y-4">
                         <div className="flex items-center justify-between">
                            <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Preço Caixa</label>
                            <Package className="w-4 h-4 text-slate-700" />
                         </div>
                         <div className="flex items-center gap-2">
                            <input 
                               type="number"
                               inputMode="numeric"
                               min={0}
                               step={1}
                               aria-label="Preço da caixa"
                               value={tempBoxPrice}
                               onChange={(e) => setTempBoxPrice(e.target.value === '' ? 0 : Number(e.target.value))}
                               className="w-full bg-slate-900 border border-slate-800 rounded-2xl p-4 text-2xl font-black text-white outline-none focus:border-emerald-600"
                            />
                            <span className="text-emerald-500 font-black text-2xl">$</span>
                         </div>
                         <p className="text-[10px] font-bold text-slate-400 leading-relaxed">Somada a cada pizza do pedido. <span className="text-emerald-500">Guardado no servidor</span>, vale para todos os clientes.</p>
                      </div>

                      <div className="bg-slate-950 border border-slate-800 rounded-[32px] p-8 space-y-4">
                         <div className="flex items-center justify-between">
                            <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Pedido Mínimo</label>
                            <AlertCircle className="w-4 h-4 text-slate-700" />
                         </div>
                         <div className="flex items-center gap-2">
                            <input 
                               type="number"
                               inputMode="numeric"
                               min={0}
                               step={1}
                               aria-label="Pedido mínimo"
                               value={tempMinOrder}
                               onChange={(e) => setTempMinOrder(e.target.value === '' ? 0 : Number(e.target.value))}
                               className="w-full bg-slate-900 border border-slate-800 rounded-2xl p-4 text-2xl font-black text-white outline-none focus:border-emerald-600"
                            />
                            <span className="text-emerald-500 font-black text-2xl">$</span>
                         </div>
                         <p className="text-[10px] font-bold text-slate-400 leading-relaxed">Impede finalizar abaixo deste valor. <span className="text-amber-400">Guardado no servidor</span>, vale para todos os clientes.</p>
                      </div>
                   </div>

                   <div className="bg-slate-950/50 border border-slate-800 rounded-[32px] p-6 md:p-8 flex items-center justify-between">
                      <div className="flex items-center gap-4 md:gap-5">
                         <CreditCard className="w-6 h-6 md:w-8 md:h-8 text-blue-500 flex-shrink-0" />
                         <div>
                            <p className="text-xs font-black text-white uppercase tracking-widest">Pagamentos USDT (Crypto)</p>
                            <p className="text-[9px] font-bold text-slate-400">Aceitar stablecoins no checkout digital</p>
                         </div>
                      </div>
                      <span className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 text-[9px] font-black uppercase tracking-widest text-slate-400 whitespace-nowrap">Em breve</span>
                   </div>
                </div>

                {/* Dados Fiscais (fatura) */}
                <div className="bg-slate-900/40 border border-slate-800 rounded-[32px] md:rounded-[48px] p-6 md:p-10 space-y-6">
                   <div className="flex items-center gap-4">
                      <Receipt className="w-6 h-6 text-amber-500" />
                      <h3 className="text-2xl font-black uppercase tracking-tight text-white italic">Dados <span className="text-amber-500">Fiscais</span></h3>
                   </div>
                   <p className="text-[11px] font-bold text-slate-400 leading-relaxed">Aparecem na fatura. O <span className="text-amber-400">NIF é obrigatório</span> para emitir faturas. IVA 15% já incluído nos preços.</p>
                   {fiscalLoaded && !fiscal.nif.trim() && (
                     <div className="flex items-center gap-2 bg-amber-500/10 border border-amber-500/30 rounded-2xl px-4 py-3 text-amber-300 text-[11px] font-black uppercase tracking-widest"><AlertCircle className="w-4 h-4 flex-shrink-0" /> Sem NIF não é possível emitir faturas</div>
                   )}
                   <div className="grid grid-cols-1 gap-4">
                      <label className="block space-y-1.5">
                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Nome fiscal</span>
                        <input value={fiscal.fiscal_name} onChange={e => setFiscal(f => ({ ...f, fiscal_name: e.target.value }))} placeholder="Pizzaria Kantinho Delícia" className="w-full bg-slate-950 border border-slate-800 rounded-2xl p-4 text-sm font-bold text-white outline-none focus:border-amber-600" />
                      </label>
                      <label className="block space-y-1.5">
                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">NIF</span>
                        <input value={fiscal.nif} onChange={e => setFiscal(f => ({ ...f, nif: e.target.value }))} inputMode="numeric" placeholder="Ex.: 251234567" className="w-full bg-slate-950 border border-slate-800 rounded-2xl p-4 text-sm font-bold text-white outline-none focus:border-amber-600" />
                      </label>
                      <label className="block space-y-1.5">
                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Morada</span>
                        <input value={fiscal.fiscal_address} onChange={e => setFiscal(f => ({ ...f, fiscal_address: e.target.value }))} placeholder="Palmarejo, Praia" className="w-full bg-slate-950 border border-slate-800 rounded-2xl p-4 text-sm font-bold text-white outline-none focus:border-amber-600" />
                      </label>
                      <label className="block space-y-1.5">
                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Telefone</span>
                        <input value={fiscal.fiscal_phone} onChange={e => setFiscal(f => ({ ...f, fiscal_phone: e.target.value }))} inputMode="tel" placeholder="9352262" className="w-full bg-slate-950 border border-slate-800 rounded-2xl p-4 text-sm font-bold text-white outline-none focus:border-amber-600" />
                      </label>
                   </div>
                   <button onClick={handleSaveFiscal} disabled={savingFiscal} className="w-full bg-amber-600 hover:bg-amber-500 disabled:bg-slate-800 disabled:text-slate-500 text-black px-8 py-4 rounded-[20px] font-black text-[11px] uppercase tracking-widest flex justify-center items-center gap-3 transition-all">
                      <Save className="w-4 h-4" /> {savingFiscal ? 'A guardar…' : 'Guardar dados fiscais'}
                   </button>
                </div>

                {/* Sistema e Status */}
                <div className="bg-slate-900/40 border border-slate-800 rounded-[32px] md:rounded-[48px] p-6 md:p-10 space-y-6 md:space-y-10">
                   <div className="flex items-center gap-4">
                      <Wrench className="w-6 h-6 text-red-500" />
                      <h3 className="text-2xl font-black uppercase tracking-tight text-white italic">Config <span className="text-red-600">Global</span></h3>
                   </div>

                   <div className="space-y-4">
                      <div className="flex items-center justify-between gap-3 p-6 bg-slate-950/40 rounded-[32px] border border-slate-800">
                        <div className="flex items-center gap-4">
                           <ShieldX className="w-6 h-6 text-slate-400 flex-shrink-0" />
                           <div>
                              <p className="text-xs font-black text-white uppercase tracking-widest">Receber pedidos</p>
                              <p className="text-[11px] font-bold text-slate-400">{acceptingOrders ? 'Ligado' : 'Pausado — clientes não conseguem pedir'} · <span className="text-emerald-500">guardado no servidor</span>{savingAccepting ? ' · a guardar…' : ''}</p>
                           </div>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={acceptingOrders}
                          aria-label="Receber pedidos"
                          onClick={toggleAcceptingOrders}
                          disabled={savingAccepting}
                          className="relative flex-shrink-0 min-w-[56px] min-h-[44px] flex items-center justify-center"
                        >
                          <span className={`block w-14 h-7 rounded-full relative transition-all ${acceptingOrders ? 'bg-emerald-600' : 'bg-slate-700'}`}>
                            <span className={`absolute top-1 w-5 h-5 bg-white rounded-full transition-all ${acceptingOrders ? 'right-1' : 'left-1'}`}></span>
                          </span>
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-3 p-6 bg-slate-950/40 rounded-[32px] border border-slate-800">
                        <div className="flex items-center gap-4">
                           <Volume2 className="w-6 h-6 text-slate-400" />
                           <div>
                              <p className="text-xs font-black text-white uppercase tracking-widest">Notificações Sonoras</p>
                              <p className="text-[9px] font-bold text-slate-400">Alertar equipe sobre novos pedidos</p>
                           </div>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={isSoundEnabled}
                          aria-label="Notificações sonoras"
                          onClick={() => setIsSoundEnabled(!isSoundEnabled)}
                          className="relative flex-shrink-0 min-w-[56px] min-h-[44px] flex items-center justify-center"
                        >
                          <span className={`block w-14 h-7 rounded-full relative transition-all ${isSoundEnabled ? 'bg-red-600 shadow-[0_0_15px_rgba(220,38,38,0.3)]' : 'bg-slate-700'}`}>
                            <span className={`absolute top-1 w-5 h-5 bg-white rounded-full transition-all ${isSoundEnabled ? 'right-1' : 'left-1'}`}></span>
                          </span>
                        </button>
                      </div>
                   </div>

                   <div className="p-6 bg-slate-950/40 rounded-[32px] border border-slate-800 space-y-4">
                      <div>
                         <p className="text-xs font-black text-white uppercase tracking-widest">Código de acesso</p>
                         <p className="text-[10px] font-bold text-slate-400 mt-1 leading-relaxed">Define o código para entrar no painel sem receber email. Mínimo 6 caracteres.</p>
                      </div>
                      <input
                         type="password"
                         value={newAccessCode}
                         onChange={(e) => setNewAccessCode(e.target.value)}
                         placeholder="Novo código"
                         autoComplete="new-password"
                         className="w-full bg-slate-900 border border-slate-800 rounded-2xl p-4 text-sm font-bold text-white outline-none focus:border-emerald-600"
                      />
                      <input
                         type="password"
                         value={confirmAccessCode}
                         onChange={(e) => setConfirmAccessCode(e.target.value)}
                         placeholder="Repita o novo código"
                         autoComplete="new-password"
                         aria-label="Confirmar novo código"
                         className="w-full bg-slate-900 border border-slate-800 rounded-2xl p-4 text-base md:text-sm font-bold text-white outline-none focus:border-emerald-600"
                      />
                      {confirmAccessCode && newAccessCode !== confirmAccessCode && (
                        <p className="text-[11px] font-bold text-amber-400">Os códigos não coincidem.</p>
                      )}
                      <button
                         onClick={handleSaveAccessCode}
                         disabled={newAccessCode.length < 6 || newAccessCode !== confirmAccessCode}
                         className="w-full py-3 rounded-2xl bg-slate-800 hover:bg-emerald-600 disabled:opacity-40 disabled:hover:bg-slate-800 text-white text-[10px] font-black uppercase tracking-widest transition-all"
                      >
                         Guardar código
                      </button>
                   </div>

                   <div className="flex-1 flex flex-col items-center justify-center border-2 border-dashed border-slate-800 rounded-[40px] p-10 text-center">
                      <Sparkles className="w-12 h-12 text-yellow-500/20 mb-4" />
                      <p className="text-slate-400 text-[10px] font-black uppercase tracking-[0.3em]">Onde fica guardado</p>
                      <p className="text-[10px] text-slate-400 font-bold mt-3 max-w-[260px] leading-relaxed">Taxa da caixa, pedido mínimo, receber pedidos, fotos e disponibilidade dos produtos: servidor (todos os clientes). Som: só neste navegador.</p>
                   </div>
                </div>
             </div>

             {opsDirty && (
               <div className="fixed left-0 right-0 z-[550] px-4 md:left-72 md:bottom-6 md:px-12" style={{ bottom: 'calc(5.5rem + env(safe-area-inset-bottom))' }}>
                 <div className="max-w-2xl mx-auto md:mr-0 bg-gray-900 border border-amber-400/40 rounded-2xl p-3 flex items-center gap-3 shadow-2xl">
                   <span className="flex-1 text-[11px] font-black uppercase tracking-widest text-amber-400">{opsInvalid ? 'Valores inválidos (inteiros ≥ 0)' : 'Alterações por guardar'}</span>
                   <button
                     onClick={handleSaveOperations}
                     disabled={opsInvalid}
                     className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-400 text-white text-[11px] font-black uppercase tracking-widest flex items-center gap-2"
                   >
                     <Save className="w-4 h-4" /> Guardar
                   </button>
                 </div>
               </div>
             )}
          </div>
        )}

        {activeView === 'CARDÁPIO' && (
          <div className="space-y-6 md:space-y-8 animate-in fade-in duration-500 w-full overflow-hidden">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-6">
              <div className="w-full">
                <h2 className="text-4xl md:text-5xl font-black uppercase tracking-tighter italic whitespace-normal">Cardápio <span className="text-red-600">Digital</span></h2>
                <p className="text-slate-400 text-xs md:text-sm mt-2 font-medium break-words">Gerencie pizzas, bebidas e disponibilidade em tempo real.</p>
              </div>
              <button 
                onClick={() => {
                  setEditingProduct(null);
                  setFormCategory(categories[0] || 'PIZZAS');
                  setIsAddingProduct(true);
                }}
                className="w-full md:w-auto bg-red-600 hover:bg-red-500 text-white px-8 py-4 md:py-5 rounded-[20px] md:rounded-[24px] font-black text-[11px] uppercase tracking-widest flex justify-center items-center gap-3 shadow-2xl transition-all"
              >
                <Plus className="w-4 h-4" /> Novo Produto
              </button>
            </div>

            {/* Resumo + pesquisa + filtro */}
            <div className="flex flex-col md:flex-row gap-3 md:items-center">
              <div className="relative flex-1">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  value={menuQuery}
                  onChange={e => setMenuQuery(e.target.value)}
                  placeholder="Procurar produto por nome ou ingrediente"
                  className="w-full bg-slate-900 border border-slate-800 rounded-2xl py-4 pl-11 pr-10 text-xs text-white outline-none focus:border-red-600 placeholder:text-slate-600"
                />
                {menuQuery && (
                  <button onClick={() => setMenuQuery('')} className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
                )}
              </div>
              <div className="flex gap-2 overflow-x-auto scrollbar-hide">
                {([['TODOS', 'Todos'], ['ATIVOS', 'Disponíveis'], ['OFF', 'Indisponíveis']] as const).map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() => setMenuFilter(id)}
                    className={`whitespace-nowrap px-4 py-3 rounded-xl border text-[10px] font-black uppercase tracking-widest transition-all ${menuFilter === id ? 'bg-white text-gray-900 border-white' : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'}`}
                  >
                    {label}{id === 'OFF' && products.some(p => !p.isActive) ? ` · ${products.filter(p => !p.isActive).length}` : ''}
                  </button>
                ))}
              </div>
            </div>

            {/* Abas de Categorias */}
            <div className="flex gap-3 overflow-x-auto pb-2 scrollbar-hide flex-nowrap -mx-6 px-6 md:mx-0 md:px-0">
               {categories.map(cat => (
                 <button
                   key={cat}
                   onClick={() => setSelectedCategory(cat)}
                   className={`whitespace-nowrap px-6 py-3 rounded-full font-black text-[10px] uppercase tracking-widest transition-all ${
                     (selectedCategory === cat || (!selectedCategory && cat === categories[0]))
                        ? 'bg-red-600 text-white shadow-[0_0_20px_rgba(220,38,38,0.4)]'
                        : 'bg-slate-900 border border-slate-800 text-slate-400 hover:text-white'
                   }`}
                 >
                   {cat} <span className="opacity-60">· {products.filter(p => p.category === cat).length}</span>
                 </button>
               ))}
            </div>

            {/* Grade de Produtos */}
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
               {visibleProducts.length === 0 && (
                 <div className="col-span-full py-16 flex flex-col items-center justify-center border-2 border-dashed border-slate-800 rounded-[32px] text-center px-6">
                   <Pizza className="w-12 h-12 text-slate-700 mb-4" />
                   <p className="text-slate-400 font-black text-sm uppercase tracking-widest">Nenhum produto encontrado</p>
                   <p className="text-[11px] text-slate-400 mt-2 font-bold">Mude a categoria, o filtro ou a pesquisa.</p>
                 </div>
               )}
               {visibleProducts.map(product => (
                 <div key={product.id} className={`bg-slate-900/60 backdrop-blur-xl border rounded-[28px] p-5 md:p-6 transition-all ${product.isActive ? 'border-slate-800 hover:border-slate-600' : 'border-red-500/30'}`}>
                    <div className={`flex gap-4 items-start mb-4 ${product.isActive ? '' : 'opacity-60'}`}>
                       {product.image ? <img src={product.image} alt={product.name} className="w-16 h-16 rounded-2xl object-cover border border-slate-800 flex-shrink-0" /> : <div className="w-16 h-16 rounded-2xl bg-slate-800 flex items-center justify-center flex-shrink-0"><Pizza className="w-6 h-6 text-slate-400" /></div>}
                       <div className="flex-1 min-w-0">
                          <h3 className="text-lg font-black text-white leading-tight line-clamp-2 break-words">{product.name}</h3>
                          <span className={`inline-block mt-2 px-2.5 py-1 rounded-lg border text-[9px] font-black uppercase tracking-widest ${product.isActive ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30' : 'bg-red-500/10 text-red-400 border-red-500/30'}`}>
                            {product.isActive ? 'Disponível' : 'Indisponível'}
                          </span>
                       </div>
                       <div className="flex-shrink-0">
                          <button
                            aria-label={product.isActive ? 'Marcar como indisponível' : 'Marcar como disponível'}
                            onClick={async () => {
                              const nextActive = !product.isActive;
                              if (/^[0-9]+$/.test(String(product.id))) {
                                const { error } = await supabase.rpc('admin_set_availability', { p_payload: { product_id: Number(product.id), is_active: nextActive } });
                                if (error) {
                                  showAdminToast(`Não foi possível atualizar: ${translateError(error.message)}`, 'error');
                                  return;
                                }
                              }
                              onUpdateProducts(products.map(p => p.id === product.id ? { ...p, isActive: nextActive } : p));
                              showAdminToast(nextActive ? 'Produto ativado' : 'Produto indisponível', nextActive ? 'success' : 'alert');
                            }}
                            role="switch"
                            aria-checked={product.isActive}
                            className="min-w-[56px] min-h-[44px] flex-shrink-0 flex items-center justify-center"
                          >
                            <span className={`block w-12 h-6 rounded-full relative transition-all ${product.isActive ? 'bg-emerald-500 shadow-[0_0_15px_rgba(16,185,129,0.4)]' : 'bg-slate-700'}`}>
                              <span className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all ${product.isActive ? 'right-1' : 'left-1'}`}></span>
                            </span>
                          </button>
                       </div>
                    </div>
                    <p className="text-xs text-slate-400 mb-4 line-clamp-2 min-h-[2rem] leading-relaxed">{product.description}</p>

                    <div className="flex flex-wrap gap-2 mb-5 min-h-[30px]">
                      {Object.keys(product.prices).length === 0 && <span className="text-[10px] font-bold text-amber-500">Sem preço definido</span>}
                      {Object.entries(product.prices).map(([size, price]) => (
                        <div key={size} className="bg-slate-950 px-3 py-1.5 rounded-xl border border-slate-800 flex items-center">
                           <span className="text-[9px] font-black text-slate-400 uppercase mr-2">{size === 'UN' ? 'Único' : size}</span>
                           <span className="text-xs font-bold text-white">{price}$</span>
                        </div>
                      ))}
                    </div>

                    <div className="flex gap-3">
                       <button 
                         onClick={() => { 
                           setEditingProduct(product); 
                           setFormCategory(product.category);
                           setIsAddingProduct(true); 
                         }}
                         className="flex-1 py-3 bg-slate-950 border border-slate-800 hover:border-slate-600 rounded-2xl text-[10px] font-black uppercase tracking-widest text-white transition-all flex items-center justify-center gap-2"
                       >
                         <Edit2 className="w-3 h-3" /> Editar
                       </button>
                       <button 
                         onClick={async () => {
                           if(window.confirm("Deseja realmente excluir este produto permanentemente?")) {
                             if (/^[0-9]+$/.test(String(product.id))) {
                               const { error } = await supabase.rpc('admin_delete_product', { p_product_id: Number(product.id) });
                               if (error) {
                                 showAdminToast(`Não foi possível apagar: ${translateError(error.message)}`, 'error');
                                 return;
                               }
                             }
                             onUpdateProducts(products.filter(p => p.id !== product.id));
                             showAdminToast("Produto apagado", "info");
                           }
                         }}
                         aria-label={`Apagar ${product.name}`}
                         className="min-w-[44px] min-h-[44px] px-4 py-3 bg-red-900/10 hover:bg-red-600 rounded-2xl text-red-500 hover:text-white transition-all flex items-center justify-center border border-red-500/20"
                       >
                         <Trash2 className="w-4 h-4" />
                       </button>
                    </div>
                 </div>
               ))}
            </div>
          </div>
        )}

        {activeView === 'PEDIDOS' && (
           <AdminOrders
             sales={sales}
             onChangeStatus={handleOrderStatus}
             soundEnabled={isSoundEnabled} loading={ordersLoading} loadError={ordersErrorMsg} onRetry={reloadOrders ? () => { void reloadOrders(); } : undefined}
           />
        )}

        {activeView === 'DASHBOARD' && (
           <AdminDashboard sales={sales} onGoToOrders={() => setActiveView('PEDIDOS')} loadError={ordersErrorMsg} loadedAt={ordersLoadedAt ?? null} onRetry={reloadOrders ? () => { void reloadOrders(); } : undefined} />
        )}

      </main>

      {isAddingProduct && (
        <div className="fixed inset-0 z-[700] flex items-center justify-center p-3 md:p-6">
          <div
            className="absolute inset-0 bg-black/90 backdrop-blur-md animate-in fade-in duration-300"
            onClick={() => {
              if (savingProduct) return;
              if (productDirty) { showAdminToast('Tem alterações por guardar. Use Cancelar para descartar.', 'info'); return; }
              setIsAddingProduct(false);
            }}
          ></div>
          <div role="dialog" aria-modal="true" aria-label={editingProduct ? 'Editar produto' : 'Novo produto'} className="relative w-full max-w-2xl bg-slate-950 border border-slate-800 rounded-[28px] md:rounded-[48px] shadow-3xl max-h-[92dvh] max-h-[92vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-300">
            <div className="flex items-center justify-between gap-3 px-5 pt-5 pb-3 md:px-10 md:pt-10 md:pb-4">
              <h3 className="text-2xl md:text-3xl font-black text-white uppercase tracking-tighter italic">
                {editingProduct ? 'Editar ' : 'Novo '}<span className="text-red-600">Produto</span>
              </h3>
              <button type="button" onClick={requestCloseProduct} aria-label="Fechar" className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-slate-900 text-slate-300 hover:bg-slate-800">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitProduct} onChange={() => setProductDirty(true)} className="flex flex-col min-h-0 flex-1">
              <div className="flex-1 overflow-y-auto scrollbar-hide px-5 md:px-10 pb-4 space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-3">
                  <label className="text-[11px] font-black text-slate-400 uppercase tracking-widest ml-1">Nome do Produto</label>
                  <input name="name" defaultValue={editingProduct?.name} required className="w-full bg-slate-900 border border-slate-800 rounded-2xl p-4 md:p-5 text-base md:text-sm font-bold text-white focus:border-red-600 outline-none transition-all placeholder:text-slate-600 hover:border-slate-700" placeholder="Ex: Pizza Margherita" />
                </div>
                <div className="space-y-3">
                  <label className="text-[11px] font-black text-slate-400 uppercase tracking-widest ml-1">Categoria</label>
                  <select 
                     value={formCategory} 
                     onChange={(e) => setFormCategory(e.target.value)}
                     className="w-full bg-slate-900 border border-slate-800 rounded-2xl p-4 md:p-5 text-base md:text-sm font-bold text-white focus:border-red-600 outline-none appearance-none hover:border-slate-700 transition-all cursor-pointer"
                  >
                    {categories.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                  {editingProduct && /^[0-9]+$/.test(String(editingProduct.id)) && formCategory === 'BEBIDAS' && (
                    <p className="text-[11px] font-bold text-amber-400">Atenção: bebidas ficam só neste navegador. Este produto continua ativo na base de dados.</p>
                  )}
                </div>
              </div>

              <div className="space-y-3">
                <label className="text-[11px] font-black text-slate-400 uppercase tracking-widest ml-1">Descrição Comercial</label>
                <textarea name="description" defaultValue={editingProduct?.description} required rows={3} className="w-full bg-slate-900 border border-slate-800 rounded-[24px] p-4 md:p-5 text-base md:text-sm font-medium text-slate-300 focus:border-red-600 outline-none resize-none hover:border-slate-700 transition-all placeholder:text-slate-600" placeholder="Ingredientes detalhados separados por vírgula..." />
              </div>

              <div className="space-y-3">
                <label className="text-[11px] font-black text-slate-400 uppercase tracking-widest ml-1">Foto do produto (Opcional)</label>
                <div className="flex gap-4 items-center">
                  {photoUrl
                    ? <img src={photoUrl} alt="Pré-visualização" className="w-24 h-24 rounded-2xl object-cover border border-slate-800 flex-shrink-0" />
                    : <div className="w-24 h-24 rounded-2xl bg-slate-900 border border-dashed border-slate-700 flex items-center justify-center flex-shrink-0"><ImageIcon className="w-7 h-7 text-slate-600" /></div>}
                  <div className="flex flex-col gap-2 min-w-0">
                    <input ref={fileInputRef} type="file" accept="image/*" onChange={handlePhotoSelected} className="hidden" />
                    <button type="button" disabled={uploadingPhoto} onClick={() => fileInputRef.current?.click()} className="min-h-[44px] px-5 rounded-2xl bg-slate-800 hover:bg-red-600 disabled:opacity-60 text-white text-[11px] font-black uppercase tracking-widest flex items-center justify-center gap-2 transition-all">
                      <Camera className="w-4 h-4" /> {uploadingPhoto ? 'A enviar…' : photoUrl ? 'Trocar foto' : 'Carregar foto'}
                    </button>
                    {photoUrl && !uploadingPhoto && (
                      <button type="button" onClick={() => { setPhotoUrl(''); setProductDirty(true); }} className="min-h-[44px] px-5 rounded-2xl bg-slate-900 border border-slate-800 hover:border-red-600 text-slate-300 text-[11px] font-black uppercase tracking-widest flex items-center justify-center gap-2 transition-all">
                        <Trash2 className="w-4 h-4" /> Remover foto
                      </button>
                    )}
                  </div>
                </div>
                <button type="button" onClick={() => setShowUrlInput(v => !v)} className="text-[11px] font-bold text-slate-500 hover:text-slate-300 underline ml-1">
                  {showUrlInput ? 'esconder endereço de imagem' : 'colar endereço de imagem'}
                </button>
                {showUrlInput && (
                  <input value={photoUrl} onChange={(e) => { setPhotoUrl(e.target.value); setProductDirty(true); }} aria-label="Endereço da imagem" className="w-full bg-slate-900 border border-slate-800 rounded-2xl p-4 text-base md:text-sm font-medium text-white focus:border-red-600 outline-none hover:border-slate-700 transition-all placeholder:text-slate-600" placeholder="https://..." />
                )}
              </div>

              <div className="bg-slate-900/50 border border-slate-800 rounded-[28px] p-5 md:p-8">
                <div className="flex items-center gap-3 mb-5">
                  <DollarSign className="w-5 h-5 text-emerald-500" />
                  <label className="text-[11px] font-black text-slate-400 uppercase tracking-widest">Tabela de Preços</label>
                </div>
                
                {formCategory === 'BEBIDAS' ? (
                  <div className="flex items-center gap-4">
                    <span className="text-xs font-black text-white uppercase tracking-widest w-16">ÚNICO</span>
                    <input key="price_UN" name="price_UN" type="number" inputMode="numeric" min={1} step={1} defaultValue={editingProduct?.prices['UN']} className="flex-1 min-w-0 bg-slate-950 border border-slate-800 rounded-2xl p-4 text-base font-black text-white focus:border-emerald-500 outline-none transition-all placeholder:text-slate-600" placeholder="Ex: 150" />
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-6">
                    {['FAMILIAR', 'MEDIO', 'PEQ'].map((size) => (
                      <div key={size} className="space-y-2">
                        <span className="text-[11px] font-black text-slate-400 uppercase tracking-widest block ml-1">{size}</span>
                        <input name={`price_${size}`} type="number" inputMode="numeric" min={1} step={1} defaultValue={editingProduct?.prices[size]} className="w-full bg-slate-950 border border-slate-800 rounded-2xl p-4 text-base font-black text-white focus:border-emerald-500 outline-none transition-all placeholder:text-slate-600" placeholder="Ex: 1500" />
                      </div>
                    ))}
                  </div>
                )}
                <p className="text-[11px] font-bold text-slate-400 mt-5 italic">* Números inteiros maiores que 0. Deixe em branco caso o tamanho não esteja disponível.</p>
              </div>
              </div>

              <div className="sticky bottom-0 flex gap-3 px-5 md:px-10 py-4 bg-slate-950/95 backdrop-blur border-t border-slate-800">
                <button type="button" onClick={requestCloseProduct} disabled={savingProduct} className="min-h-[48px] px-5 rounded-[20px] font-black text-[11px] uppercase tracking-widest text-slate-300 border border-slate-800 hover:bg-slate-800 hover:text-white disabled:opacity-50 transition-all">Cancelar</button>
                <button type="submit" disabled={savingProduct} className="flex-1 min-h-[48px] py-3 bg-red-600 hover:bg-red-500 disabled:opacity-60 disabled:cursor-wait rounded-[20px] font-black text-[11px] uppercase tracking-widest text-white shadow-2xl shadow-red-900/40 active:scale-[0.98] transition-all flex items-center justify-center gap-3">
                  {savingProduct ? (
                    <><span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" /> A guardar…</>
                  ) : (
                    <><Save className="w-4 h-4" /> {editingProduct ? 'Guardar' : 'Criar produto'}</>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {adminToast && (
        <div role={adminToast.type === 'error' || adminToast.type === 'alert' ? 'alert' : 'status'} className={`fixed bottom-24 md:bottom-12 left-1/2 -translate-x-1/2 z-[1000] w-[calc(100%-2rem)] md:w-auto max-w-xl justify-center text-center px-6 md:px-12 py-4 md:py-5 rounded-[28px] shadow-3xl font-bold text-sm animate-in slide-in-from-bottom-10 flex items-center gap-4 ${
          adminToast.type === 'alert' ? 'bg-red-600 text-white' : adminToast.type === 'error' ? 'bg-red-700 text-white' : adminToast.type === 'info' ? 'bg-slate-700 text-white' : 'bg-emerald-600 text-white'
        }`} style={{ bottom: 'calc(6rem + env(safe-area-inset-bottom))' }}>
          {adminToast.type === 'alert' ? <Bell className="w-5 h-5 fill-current flex-shrink-0" /> : adminToast.type === 'error' ? <AlertCircle className="w-5 h-5 flex-shrink-0" /> : <CheckCircle2 className="w-5 h-5 flex-shrink-0" />}
          <span className="break-words min-w-0">{adminToast.message}</span>
        </div>
      )}
    </div>
  );
};

export default AdminPanel;
