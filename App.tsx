
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { PizzaSize, CartItem, Product, DeliveryZone, User, Extra, SaleRecord, OrderStatus, MyOrder } from './types';
import { PIZZAS as DEFAULT_PIZZAS, DRINKS as DEFAULT_DRINKS, ZONES as DEFAULT_ZONES } from './constants';
import { useAuth } from './contexts/AuthContext';
import Header from './components/Header';
import MenuList from './components/MenuList';
import CartSheet from './components/CartSheet';
import ZonePicker from './components/ZonePicker';
import GameModal from './components/GameModal';
import GamePodiumBanner from './components/GamePodiumBanner';
import ChristmasEffects, { ChristmasGreeting } from './components/ChristmasEffects';
import Onboarding from './components/Onboarding';
import ProfileModal from './components/ProfileModal';
import AdminPanel from './components/AdminPanel';
import AdminLogin from './components/AdminLogin';
import LiveModal from './components/LiveModal';
import AuthWrapper from './components/Auth/AuthWrapper';
import OrderSuccessModal from './components/OrderSuccessModal';
import { Download, ShoppingBag, Gamepad2, Sparkles, Award, Lock, ShieldAlert, X, Tv, MapPin, Pizza, Coffee, RotateCcw } from 'lucide-react';
import { supabase } from './lib/supabase';
import { revalidateCart, computeTotals, resolveSize, isValidPrice, sizeLabel, DEFAULT_MIN_ORDER_CVE } from './utils/cart';

// Nível de fidelidade a partir dos pontos acumulados (#15).
const loyaltyLevel = (points: number): 'BRONZE' | 'PRATA' | 'OURO' | 'DIAMANTE' =>
  points >= 4000 ? 'DIAMANTE' : points >= 1500 ? 'OURO' : points >= 500 ? 'PRATA' : 'BRONZE';
// Pontos necessários para o próximo nível (null quando já está no máximo).
const nextLevelAt = (points: number): number | null =>
  points < 500 ? 500 : points < 1500 ? 1500 : points < 4000 ? 4000 : null;

const App: React.FC = () => {
  const { user: authUser, firebaseUser, loading: authLoading, signOut } = useAuth();
  const [user, setUser] = useState<User | null>(authUser);

  // Keep local user state in sync with AuthContext (Google login, OTP, email auth, etc.)
  useEffect(() => {
    setUser(authUser);
  }, [authUser]);

  const [headerBg, setHeaderBg] = useState<string>(() => {
    return localStorage.getItem('kd_header_bg') || 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&q=80&w=1200';
  });

  const [streamUrl, setStreamUrl] = useState<string>(() => {
    return localStorage.getItem('kd_stream_url') || '';
  });

  const [scheduledStartTime, setScheduledStartTime] = useState<string>(() => {
    return localStorage.getItem('kd_scheduled_start') || '';
  });

  // Novos estados operacionais do Studio
  const [boxPrice, setBoxPrice] = useState<number>(() => {
    const saved = localStorage.getItem('kd_box_price');
    return saved ? parseInt(saved) : 100;
  });

  // Pedido mínimo e estado da loja vêm do servidor (restaurant_settings), não do localStorage.
  const [minOrder, setMinOrder] = useState<number>(500);
  const [acceptingOrders, setAcceptingOrders] = useState<boolean>(true);

  const [products, setProductsState] = useState<Product[]>(() => {
    const saved = localStorage.getItem('kd_products_data');
    const defaults = [
      ...DEFAULT_PIZZAS.map(p => ({ ...p, isActive: true, category: 'PIZZAS' })),
      ...DEFAULT_DRINKS.map(d => ({ ...d, isActive: true, category: 'BEBIDAS' }))
    ];

    if (saved) {
      let savedProducts: Product[] = [];
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) savedProducts = parsed;
      } catch {
        savedProducts = [];
      }
      // Merge: Update existing products with new data from constants, but keep isActive state from saved
      // and add any brand new products.
      return defaults.map(d => {
        const s = savedProducts.find(item => item.id === d.id);
        if (s) {
          return { ...d, isActive: s.isActive ?? true };
        }
        // Pizza por omissão que não está na última lista guardada: provavelmente foi
        // desativada/apagada no servidor. Fica escondida até o servidor confirmar (evita o "flash").
        return d.category === 'PIZZAS' ? { ...d, isActive: false } : d;
      });
    }
    return defaults;
  });

  // setProducts mantém productsRef sincronizado (usado na revalidação do carrinho).
  const setProducts = useCallback((action: Product[] | ((prev: Product[]) => Product[])) => {
    if (typeof action === 'function') {
      setProductsState(prev => {
        const next = (action as (prev: Product[]) => Product[])(prev);
        productsRef.current = next;
        return next;
      });
    } else {
      productsRef.current = action;
      setProductsState(action);
    }
  }, []);
  useEffect(() => { productsRef.current = products; }, [products]);

  const [categories, setCategories] = useState<string[]>(() => {
    const saved = localStorage.getItem('kd_categories_data');
    return saved ? JSON.parse(saved) : ['PIZZAS', 'BEBIDAS'];
  });

  const [zones, setZones] = useState<DeliveryZone[]>(() => {
    const saved = localStorage.getItem('kd_zones_data');
    return saved ? JSON.parse(saved) : DEFAULT_ZONES;
  });

  // Pedidos carregados do servidor (só staff). Dados de clientes: NUNCA persistir em localStorage.
  const [sales, setSales] = useState<SaleRecord[]>([]);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [ordersExpired, setOrdersExpired] = useState(false);
  const [ordersLoadedAt, setOrdersLoadedAt] = useState<number | null>(null);
  const ordersInFlight = React.useRef(false);

  // Remove resíduos de versões antigas que guardavam dados de clientes neste aparelho.
  useEffect(() => { localStorage.removeItem('kd_sales_history'); }, []);

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem('kd_cart');
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const cartRef = React.useRef<CartItem[]>(cart);
  // Avisos da revalidação do carrinho (itens retirados / preços atualizados).
  useEffect(() => { cartRef.current = cart; }, [cart]);
  const [cartNotices, setCartNotices] = useState<string[]>([]);

  // Último pedido guardado neste aparelho (para "Repetir último pedido"). Só no dispositivo do cliente.
  const [lastOrderItems, setLastOrderItems] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem('kd_last_cart');
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  // Pedidos deste aparelho (para "Repetir" e para o estado ao vivo). Só no dispositivo do cliente.
  const [myOrders, setMyOrders] = useState<MyOrder[]>(() => {
    try {
      const saved = localStorage.getItem('kd_my_orders');
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  const [orderNotes, setOrderNotes] = useState<string>(() => {
    return localStorage.getItem('kd_notes') || '';
  });

  const [activeTab, setActiveTab] = useState<string>('PIZZAS');
  const [selectedSize, setSelectedSize] = useState<PizzaSize>('MEDIO');
  const [selectedZone, setSelectedZone] = useState<DeliveryZone | null>(null);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isGameOpen, setIsGameOpen] = useState(false);
  const [isLiveOpen, setIsLiveOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isAdminOpen, setIsAdminOpen] = useState(false);
  const [isAdminLoginOpen, setIsAdminLoginOpen] = useState(false);

  const [halfMode, setHalfMode] = useState<boolean>(false);
  const [halfSelection, setHalfSelection] = useState<{ left?: Product; right?: Product }>({});
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'info' | 'error' } | null>(null);

  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [showInstallPrompt, setShowInstallPrompt] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [successOrder, setSuccessOrder] = useState<{ earnedPoints: number, totalPoints: number, newLevel: string, isLevelUp: boolean } | null>(null);

  // Carrega pedidos do servidor (apenas staff vê linhas, por RLS). Devolve { ok, expired, error }.
  // Em caso de erro/sessão expirada limpa a lista (não mantém dados antigos como se fossem do servidor).
  // Lista vazia do servidor é um resultado válido. Pagina em blocos de 1000 (máx. 10 000 pedidos).
  const loadOrders = useCallback(async (): Promise<{ ok: boolean; expired: boolean; error?: string }> => {
    if (ordersInFlight.current) return { ok: true, expired: false };
    ordersInFlight.current = true;
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData?.session) {
        setSales([]);
        setOrdersExpired(true);
        setOrdersError('Sessão expirada. Entre novamente no painel.');
        return { ok: false, expired: true, error: 'Sessão expirada' };
      }

      const PAGE = 1000;
      const MAX_PAGES = 10;
      let rows: any[] = [];
      for (let page = 0; page < MAX_PAGES; page++) {
        const { data, error } = await supabase
          .from('web_orders')
          .select('*')
          .order('created_at', { ascending: false })
          .range(page * PAGE, page * PAGE + PAGE - 1);
        if (error) {
          const expired = error.code === 'PGRST301' || /jwt|expired|permission|not authorized/i.test(error.message || '');
          setSales([]);
          setOrdersExpired(expired);
          setOrdersError(expired ? 'Sessão expirada. Entre novamente no painel.' : `Não foi possível carregar os pedidos: ${error.message}`);
          return { ok: false, expired, error: error.message };
        }
        rows = rows.concat(data || []);
        if (!data || data.length < PAGE) break;
      }

      const formattedOrders: SaleRecord[] = rows.map(o => {
        const serverTs = o.created_at ? Date.parse(o.created_at) : NaN;
        return {
          id: o.id,
          // Preferir o relógio do servidor (created_at) ao do cliente.
          timestamp: Number.isFinite(serverTs) ? serverTs : o.timestamp,
          total: o.total,
          itemsCount: o.items ? o.items.length : 0,
          itemsDetail: o.items_detail,
          items: o.items as CartItem[],
          customerName: o.customer_name,
          customerPhone: o.customer_phone,
          zoneName: o.zone_name,
          status: o.status as OrderStatus,
          paymentMethod: o.payment_method as any,
          notes: o.notes
        };
      });
      setSales(formattedOrders);
      setOrdersError(null);
      setOrdersExpired(false);
      setOrdersLoadedAt(Date.now());
      return { ok: true, expired: false };
    } catch (e: any) {
      setSales([]);
      setOrdersError(`Não foi possível carregar os pedidos: ${e?.message || 'erro de rede'}`);
      return { ok: false, expired: false, error: e?.message };
    } finally {
      ordersInFlight.current = false;
    }
  }, []);

  // Produtos: após login staff o RLS devolve também os inativos (para o admin poder reativar).
  const productsRef = React.useRef<Product[]>(products);
  // Só revalidar o carrinho depois de o servidor confirmar a lista de produtos.
  const [productsSynced, setProductsSynced] = useState(false);
  // Devolve a lista nova de produtos (ou null se falhou), para revalidar o carrinho antes de enviar.
  const loadProducts = useCallback(async (): Promise<Product[] | null> => {
    const { data: prods, error } = await supabase
      .from('products')
      .select('id,name,description,image_url,is_active,sort_order,categories(name,sort_order,is_active),product_sizes(size_code,price_cve,is_available)')
      .order('sort_order');
    if (error || !prods || prods.length === 0) return null;
    const sizeKey: Record<string, string> = { pequeno: 'PEQ', medio: 'MEDIO', familiar: 'FAMILIAR', un: 'UN' };
    // Normaliza o nome da categoria da base para o token das abas (ex.: "Bebidas" -> "BEBIDAS").
    const catToken = (s: string) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();
    const prev = productsRef.current;
    const catOrder = new Map<string, number>();
    const fromDb = prods.map((p: any) => {
      const prices: Record<string, number> = {};
      (p.product_sizes || []).forEach((sz: any) => {
        if (sz.is_available && sz.price_cve != null && sizeKey[sz.size_code]) prices[sizeKey[sz.size_code]] = sz.price_cve;
      });
      const local = prev.find(x => x.id === String(p.id));
      const catObj = Array.isArray(p.categories) ? p.categories[0] : p.categories;
      const category = catObj?.name ? catToken(catObj.name) : (local?.category || 'PIZZAS');
      if (catObj?.name && catObj.is_active !== false) catOrder.set(category, catObj.sort_order ?? 99);
      return {
        id: String(p.id),
        name: String(p.name).toUpperCase(),
        description: p.description || local?.description || '',
        category,
        // Se a base tem tamanhos mas nenhum disponível/com preço, o produto fica sem preços (indisponível).
        prices: Object.keys(prices).length > 0 ? prices : ((p.product_sizes || []).length > 0 ? {} : (local?.prices || {})),
        image: p.image_url || local?.image,
        isActive: p.is_active
      } as Product;
    });
    // A base é a fonte da verdade: substitui a lista toda (evita bebidas/calzones duplicados).
    const next: Product[] = fromDb;
    setProducts(next);
    productsRef.current = next;
    // Abas a partir das categorias presentes na base (ordem do servidor); Pizzas fica sempre primeiro.
    const orderedCats = Array.from(catOrder.entries())
      .sort((a, b) => (a[0] === 'PIZZAS' ? -1 : b[0] === 'PIZZAS' ? 1 : a[1] - b[1]))
      .map(e => e[0]);
    if (orderedCats.length) setCategories(orderedCats);
    setProductsSynced(true);
    return next;
  }, []);

  // Lê pedido mínimo e estado da loja; repete a cada 60 s com a página visível e ao voltar à aba.
  const loadStoreSettings = useCallback(async () => {
    try {
      const { data: settings } = await supabase.from('restaurant_settings').select('*').maybeSingle();
      if (!settings) return;
      if ((settings as any).box_fee_cve != null) setBoxPrice((settings as any).box_fee_cve);
      const serverMin = (settings as any).min_order_cve;
      if (typeof serverMin === 'number' && serverMin >= 0) setMinOrder(serverMin);
      if (typeof (settings as any).accepting_orders === 'boolean') setAcceptingOrders((settings as any).accepting_orders);
      // Studio/Live: fonte da verdade é o servidor (o admin grava lá). stream/hora podem ser limpos (null => vazio);
      // o fundo do site só é substituído quando há valor (para nunca ficar sem imagem).
      const sx = settings as any;
      if (typeof sx.header_bg === 'string' && sx.header_bg.trim()) setHeaderBg(sx.header_bg);
      setStreamUrl(typeof sx.stream_url === 'string' ? sx.stream_url : '');
      setScheduledStartTime(typeof sx.scheduled_start_time === 'string' ? sx.scheduled_start_time : '');
    } catch (err) {
      console.error('Erro ao ler definições da loja', err);
    }
  }, []);

  useEffect(() => {
    const tick = () => { if (document.visibilityState === 'visible') loadStoreSettings(); };
    const id = window.setInterval(tick, 60000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [loadStoreSettings]);

  useEffect(() => {
    async function fetchSupabaseData() {
      try {
        await loadStoreSettings();

        const { data: zoneRows } = await supabase
          .from('delivery_zones')
          .select('id,name,fee_cve,conditions')
          .eq('is_active', true)
          .not('fee_cve', 'is', null);
        if (zoneRows && zoneRows.length > 0) {
          setZones(zoneRows.map(z => ({ id: String(z.id), name: z.name, price: z.fee_cve as number, time: z.conditions || '' })));
        }

        await loadProducts();
      } catch (err) {
        console.error("Error fetching from Supabase:", err);
      }
    }
    fetchSupabaseData();
  }, []);

  // Se a sessão staff do Supabase já existir (ou for restaurada) ao abrir a página,
  // volta a ler os produtos com essa sessão para o admin ver também os inativos.
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (session && (event === 'INITIAL_SESSION' || event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED')) {
        setTimeout(() => {
          supabase.rpc('current_access').then(({ data: access }) => {
            if (access?.is_staff) loadProducts().catch(err => console.error('Erro ao recarregar produtos', err));
          });
        }, 0);
      }
    });
    return () => subscription.unsubscribe();
  }, [loadProducts]);

  useEffect(() => {
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setShowInstallPrompt(true);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    return () => window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
  }, []);

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setShowInstallPrompt(false);
    }
    setDeferredPrompt(null);
  };

  // Sync auth user (Firebase Google / Supabase Email OTP) with local state & close modal
  useEffect(() => {
    if (authUser) {
      setUser(authUser);
      localStorage.setItem('kd_user', JSON.stringify(authUser));
      setIsAuthModalOpen(false);
    }
  }, [authUser]);

  // Handle unauthorized profile access
  useEffect(() => {
    if (isProfileOpen && !user) {
      setIsProfileOpen(false);
      setIsAuthModalOpen(true);
    }
  }, [isProfileOpen, user]);

  useEffect(() => {
    if (user) localStorage.setItem('kd_user', JSON.stringify(user));
  }, [user]);

  useEffect(() => {
    localStorage.setItem('kd_header_bg', headerBg);
  }, [headerBg]);

  useEffect(() => {
    localStorage.setItem('kd_stream_url', streamUrl);
    localStorage.setItem('kd_scheduled_start', scheduledStartTime);
  }, [streamUrl, scheduledStartTime]);

  useEffect(() => {
    localStorage.setItem('kd_box_price', boxPrice.toString());
    localStorage.removeItem('kd_min_order');
  }, [boxPrice]);

  useEffect(() => {
    localStorage.setItem('kd_products_data', JSON.stringify(products));
  }, [products]);

  useEffect(() => {
    localStorage.setItem('kd_categories_data', JSON.stringify(categories));
  }, [categories]);

  useEffect(() => {
    localStorage.setItem('kd_zones_data', JSON.stringify(zones));
  }, [zones]);

  useEffect(() => {
    localStorage.setItem('kd_cart', JSON.stringify(cart));
  }, [cart]);

  useEffect(() => {
    localStorage.setItem('kd_notes', orderNotes);
  }, [orderNotes]);

  // Revalida o carrinho sempre que a lista de produtos muda (carregamento do servidor, edição no admin).
  useEffect(() => {
    if (!productsSynced || products.length === 0) return;
    // Sem efeitos secundários dentro do updater (o StrictMode executa-o duas vezes).
    const res = revalidateCart(cartRef.current, products);
    if (!res.changed) return;
    cartRef.current = res.cart;
    setCart(res.cart);
    if (res.messages.length > 0) {
      setCartNotices(n => {
        const merged = [...n];
        res.messages.forEach(m => { if (!merged.includes(m)) merged.push(m); });
        return merged;
      });
    }
  }, [products, productsSynced]);

  const showToast = useCallback((message: string, type: 'success' | 'info' | 'error' = 'info') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3000);
  }, []);

  // O acesso admin usa sessão Supabase (código por email) + papel staff/superadmin em user_roles.
  // A proteção real dos dados está nas regras de RLS (is_staff()).
  const handleAdminAccess = useCallback(async () => {
    // Em modo kiosk (PC de impressão), o acesso faz-se só com o código do admin
    // (sessão Supabase + is_staff); não se exige login Google. A proteção real
    // dos dados continua a ser o RLS is_staff().
    const kioskMode = new URLSearchParams(window.location.search).get('kiosk') === '1';
    if (!authUser?.isAdmin && !kioskMode) {
      showToast('Acesso restrito a administradores', 'error');
      return;
    }
    const { data: access } = await supabase.rpc('current_access');
    if (access?.is_staff) {
      await loadOrders();
      // Agora com sessão staff: recarrega produtos incluindo inativos para o admin poder reativar.
      loadProducts().catch(err => console.error('Erro ao recarregar produtos', err));
      setIsProfileOpen(false);
      setIsAdminOpen(true);
    } else if (access?.user_id) {
      showToast('Esta conta não tem permissão de administrador', 'error');
    } else {
      setIsAdminLoginOpen(true);
    }
  }, [authUser?.isAdmin, loadOrders, loadProducts, showToast]);

  // Polling de pedidos a cada 15 s enquanto o painel admin está aberto (para ao fechar) + refresh ao voltar ao separador.
  useEffect(() => {
    if (!isAdminOpen) return;
    const id = window.setInterval(() => { loadOrders(); }, 15000);
    const onVisible = () => { if (document.visibilityState === 'visible') loadOrders(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [isAdminOpen, loadOrders]);

  // Tempo real: um gatilho na base de dados emite um "ping" por broadcast quando entra um
  // pedido novo (canal público, sem dados sensíveis — só avisa que chegou). Ao receber, o
  // cliente recarrega a lista com loadOrders (autenticado, protegido por RLS). O broadcast
  // chega por WebSocket, instantâneo e sem sofrer o estrangulamento de temporizadores em
  // segundo plano/minimizado — ao contrário da sondagem de 15 s, que fica só como reforço.
  // Mantém-se também o postgres_changes como caminho secundário.
  useEffect(() => {
    if (!isAdminOpen) return;
    const channel = supabase
      .channel('web_orders_ping')
      .on('broadcast', { event: 'new_order' }, () => { loadOrders(); })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'web_orders' }, () => { loadOrders(); })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [isAdminOpen, loadOrders]);

  // Modo kiosk (?kiosk=1): assim que houver sessão de admin, abre o painel direto em
  // Pedidos com a auto-impressão ligada. Serve para o arranque automático do PC.
  const isKiosk = new URLSearchParams(window.location.search).get('kiosk') === '1';
  const kioskTriedRef = React.useRef(false);
  useEffect(() => {
    if (!isKiosk || kioskTriedRef.current) return;
    kioskTriedRef.current = true;
    try { localStorage.setItem('kd_autoprint', '1'); } catch { /* ignore */ }
    // Garante que a sessão Supabase do admin já foi restaurada do armazenamento
    // antes de decidir: se houver sessão staff abre o painel direto; senão abre
    // o pedido de código de acesso. Não depende de login Google.
    (async () => {
      try { await supabase.auth.getSession(); } catch { /* ignore */ }
      handleAdminAccess();
    })();
  }, [isKiosk, handleAdminAccess]);

  // Ao fechar o painel, limpa dados de clientes da memória.
  const handleCloseAdmin = useCallback(() => {
    setIsAdminOpen(false);
    setSales([]);
    setOrdersError(null);
    setOrdersExpired(false);
    setOrdersLoadedAt(null);
  }, []);


  // Alternativa ao código: se o email trouxer um link, o login completa-se ao voltar ao site.
  const adminAccessRef = React.useRef(handleAdminAccess);
  adminAccessRef.current = handleAdminAccess;
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session && localStorage.getItem('kd_admin_pending')) {
        localStorage.removeItem('kd_admin_pending');
        setIsAdminLoginOpen(false);
        setTimeout(() => adminAccessRef.current(), 0);
      }
    });
    return () => subscription.unsubscribe();
  }, []);

  const addToCart = useCallback((product: Product, size: string) => {
    if (product.isActive === false) {
      showToast('Sabor temporariamente indisponível', 'error');
      return;
    }

    const price = product.prices[size];
    if (!isValidPrice(price)) {
      showToast('Este produto não está disponível neste tamanho', 'error');
      return;
    }
    const uniqueId = `${product.id}-${size}-${Date.now()}`;
    const newItem: CartItem = {
      id: product.id,
      uniqueId,
      name: product.name,
      price,
      size,
      quantity: 1,
      extras: [],
      needsBox: product.category === 'PIZZAS'
    };

    setCart(prev => [...prev, newItem]);
    showToast(`${product.name} no carrinho!`, 'success');
  }, [showToast]);

  // Repete o último pedido: reconstrói o carrinho a partir da cópia guardada, revalida
  // com o cardápio atual (preços/indisponíveis) e abre o carrinho.
  const handleReorder = useCallback(() => {
    if (!lastOrderItems || lastOrderItems.length === 0) return;
    const res = revalidateCart(lastOrderItems, productsRef.current);
    const rebuilt = res.cart.map(it => ({
      ...it,
      uniqueId: `${it.id}-${it.size}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    }));
    if (rebuilt.length === 0) {
      showToast('Os itens do último pedido já não estão disponíveis.', 'error');
      return;
    }
    setCart(rebuilt);
    if (res.messages.length > 0) setCartNotices(res.messages);
    setIsCartOpen(true);
    showToast('Último pedido no carrinho!', 'success');
  }, [lastOrderItems, showToast]);

  // ----- #6 Estado do pedido ao vivo (cliente) -----
  // Lê o estado dos pedidos recentes deste aparelho via RPC pública (devolve só o estado,
  // e apenas com o id do pedido + telefone a bater). Não expõe dados de outros clientes.
  const TERMINAL_STATUS = ['ENTREGUE', 'CONCLUIDO', 'CANCELADO'];
  const refreshOrderStatuses = useCallback(async () => {
    let list: MyOrder[] = [];
    try {
      const raw = localStorage.getItem('kd_my_orders');
      const parsed = raw ? JSON.parse(raw) : [];
      list = Array.isArray(parsed) ? parsed : [];
    } catch { return; }
    const cutoff = Date.now() - 12 * 60 * 60 * 1000;
    const toCheck = list.filter(o => o.id && o.phone && !TERMINAL_STATUS.includes(o.status) && (o.timestamp || 0) >= cutoff);
    if (toCheck.length === 0) return;
    const results = await Promise.all(toCheck.map(async o => {
      try {
        const { data, error } = await supabase.rpc('get_web_order_status', { p_id: o.id, p_phone: o.phone });
        return error ? null : { id: o.id, status: (data as string) || null };
      } catch { return null; }
    }));
    let changed = false;
    const next = list.map(o => {
      const r = results.find(x => x && x.id === o.id);
      if (r && r.status && r.status !== o.status) { changed = true; return { ...o, status: r.status as OrderStatus }; }
      return o;
    });
    if (changed) {
      try { localStorage.setItem('kd_my_orders', JSON.stringify(next)); } catch { /* ignore */ }
      setMyOrders(next);
    }
  }, []);

  const hasActiveOrder = useMemo(
    () => myOrders.some(o => !TERMINAL_STATUS.includes(o.status)),
    [myOrders]
  );

  // Pedido ativo mais recente (últimas 12 h) para o aviso na página inicial.
  const activeOrder = useMemo(() => {
    const cutoff = Date.now() - 12 * 60 * 60 * 1000;
    return myOrders
      .filter(o => ['RECEBIDO', 'PREPARO', 'PRONTO'].includes(o.status) && (o.timestamp || 0) >= cutoff)
      .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))[0] || null;
  }, [myOrders]);

  // Atualiza ao abrir e, enquanto houver pedido ativo, a cada 30 s e ao voltar ao separador.
  useEffect(() => { refreshOrderStatuses(); }, [refreshOrderStatuses]);
  useEffect(() => {
    if (!hasActiveOrder) return;
    const id = window.setInterval(refreshOrderStatuses, 30000);
    const onVis = () => { if (document.visibilityState === 'visible') refreshOrderStatuses(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', onVis); };
  }, [hasActiveOrder, refreshOrderStatuses]);

  // ----- #16 Avaliações -----
  // Resumo (média + nº) por produto, para as estrelas no cardápio.
  const [ratings, setRatings] = useState<Record<string, { avg: number; count: number }>>({});
  const loadRatings = useCallback(async () => {
    try {
      const { data, error } = await supabase.from('product_rating_summary').select('*');
      if (error || !data) return;
      const map: Record<string, { avg: number; count: number }> = {};
      data.forEach((r: any) => {
        map[String(r.product_id)] = { avg: Number(r.avg_rating) || 0, count: Number(r.review_count) || 0 };
      });
      setRatings(map);
    } catch { /* avaliações são opcionais */ }
  }, []);
  useEffect(() => { loadRatings(); }, [loadRatings]);

  // Envia uma avaliação (validada no servidor) e recarrega o resumo. Devolve mensagem de erro ou null.
  const submitReview = useCallback(async (productId: string, rating: number, comment: string, name: string): Promise<string | null> => {
    try {
      const { error } = await supabase.rpc('add_product_review', {
        p_product_id: String(productId), p_rating: rating, p_comment: comment || null, p_name: name || null,
      });
      if (error) return error.message || 'Erro ao enviar avaliação';
      await loadRatings();
      return null;
    } catch (e: any) {
      return e?.message || 'Erro de rede';
    }
  }, [loadRatings]);

  // Lista as avaliações de um produto (mais recentes primeiro).
  const fetchReviews = useCallback(async (productId: string) => {
    try {
      const { data, error } = await supabase
        .from('product_reviews')
        .select('rating,comment,author_name,created_at')
        .eq('product_id', String(productId))
        .order('created_at', { ascending: false })
        .limit(20);
      if (error || !data) return [];
      return data as any[];
    } catch { return []; }
  }, []);

  // ----- #14 Código de desconto (cupão) -----
  // O servidor valida e aplica o desconto ao gravar o pedido; aqui é só a pré-visualização.
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discount: number } | null>(null);
  const applyCoupon = useCallback(async (code: string, subtotal: number): Promise<{ ok: boolean; discount?: number; reason?: string; min?: number }> => {
    try {
      const { data, error } = await supabase.rpc('preview_coupon', { p_code: code, p_subtotal: subtotal });
      if (error || !data) return { ok: false, reason: 'ERRO' };
      const r = data as any;
      if (r.valid) {
        const discount = Number(r.discount) || 0;
        setAppliedCoupon({ code: r.code, discount });
        return { ok: true, discount };
      }
      setAppliedCoupon(null);
      return { ok: false, reason: r.reason || 'INVALIDO', min: r.min };
    } catch {
      return { ok: false, reason: 'ERRO' };
    }
  }, []);
  const removeCoupon = useCallback(() => setAppliedCoupon(null), []);

  // ----- #15 Cartão de pontos (fidelidade) -----
  const [loyalty, setLoyalty] = useState<{ points: number; ordersCount: number } | null>(() => {
    try {
      const raw = localStorage.getItem('kd_loyalty');
      if (raw) { const p = JSON.parse(raw); if (p && typeof p.points === 'number') return { points: p.points, ordersCount: p.ordersCount || 0 }; }
    } catch { /* opcional */ }
    return null;
  });
  const loadLoyalty = useCallback(async (phone?: string) => {
    let ph = (phone || '').trim();
    if (!ph) { try { ph = localStorage.getItem('kd_checkout_phone') || ''; } catch { ph = ''; } }
    if (!ph) return;
    try {
      const { data, error } = await supabase.rpc('get_loyalty', { p_phone: ph });
      if (error || !data) return;
      const next = { points: Number((data as any).points) || 0, ordersCount: Number((data as any).orders_count) || 0 };
      setLoyalty(next);
      try { localStorage.setItem('kd_loyalty', JSON.stringify(next)); } catch { /* opcional */ }
    } catch { /* fidelidade é opcional */ }
  }, []);
  useEffect(() => { loadLoyalty(); }, [loadLoyalty]);

  /**
   * Antes de enviar: relê produtos e definições do servidor, revalida o carrinho
   * (itens indisponíveis saem, preços mudados são atualizados), recalcula o total
   * (subtotal + caixas + entrega) e verifica loja fechada e pedido mínimo.
   * Devolve ok=false quando o pedido NÃO deve ser enviado (o cliente vê o motivo e confirma de novo).
   */
  const prepareCheckout = useCallback(async (): Promise<{ ok: boolean; total: number; messages: string[] }> => {
    let latestProducts = productsRef.current;
    let freshSettings: any = null;
    try {
      const fresh = await loadProducts();
      if (fresh && fresh.length > 0) latestProducts = fresh;
    } catch (e) {
      console.warn('Não foi possível atualizar o cardápio antes de enviar', e);
    }
    try {
      const { data } = await supabase.from('restaurant_settings').select('*').maybeSingle();
      if (data) {
        freshSettings = data;
        if ((data as any).box_fee_cve != null) setBoxPrice((data as any).box_fee_cve);
        const serverMin = (data as any).min_order_cve;
        if (typeof serverMin === 'number' && serverMin >= 0) setMinOrder(serverMin);
        if (typeof (data as any).accepting_orders === 'boolean') setAcceptingOrders((data as any).accepting_orders);
      }
    } catch (e) {
      console.warn('Não foi possível atualizar as definições da loja antes de enviar', e);
    }

    const fee = freshSettings?.box_fee_cve != null ? Number(freshSettings.box_fee_cve) : boxPrice;
    const min = typeof freshSettings?.min_order_cve === 'number' ? freshSettings.min_order_cve : minOrder;
    const accepting = typeof freshSettings?.accepting_orders === 'boolean' ? freshSettings.accepting_orders : acceptingOrders;

    const res = revalidateCart(cart, latestProducts);
    const totals = computeTotals(res.cart, fee, selectedZone);

    if (res.changed) {
      setCart(res.cart);
      const msgs = res.messages.length > 0 ? res.messages : ['O carrinho foi atualizado com o cardápio atual.'];
      setCartNotices(msgs);
      return { ok: false, total: totals.total, messages: msgs };
    }

    if (!accepting) {
      const msgs = ['De momento não estamos a receber pedidos. O carrinho foi mantido.'];
      setCartNotices(msgs);
      return { ok: false, total: totals.total, messages: msgs };
    }

    if (res.cart.length === 0) {
      const msgs = ['O carrinho está vazio.'];
      setCartNotices(msgs);
      return { ok: false, total: 0, messages: msgs };
    }

    if (totals.total < min) {
      const msgs = [`Pedido mínimo: ${min}$. Faltam ${min - totals.total}$ para completar (o total inclui caixas e entrega).`];
      setCartNotices(msgs);
      return { ok: false, total: totals.total, messages: msgs };
    }

    // Revalida o cupão com o subtotal atual: ou atualiza o desconto, ou avisa que deixou de valer.
    if (appliedCoupon) {
      try {
        const { data } = await supabase.rpc('preview_coupon', { p_code: appliedCoupon.code, p_subtotal: totals.subtotal });
        const r = data as any;
        if (r && r.valid) {
          const discount = Math.min(Number(r.discount) || 0, totals.subtotal);
          setAppliedCoupon({ code: r.code, discount });
          return { ok: true, total: Math.max(0, totals.total - discount), messages: [] };
        }
        setAppliedCoupon(null);
        const msgs = ['O cupão deixou de ser válido. Foi removido — reveja o total e envie de novo.'];
        setCartNotices(msgs);
        return { ok: false, total: totals.total, messages: msgs };
      } catch {
        // Sem ligação para validar o cupão: segue sem desconto para não bloquear o pedido.
        setAppliedCoupon(null);
      }
    }

    return { ok: true, total: totals.total, messages: [] };
  }, [cart, boxPrice, minOrder, acceptingOrders, selectedZone, loadProducts, appliedCoupon]);

  const finalizeOrder = useCallback(async (orderTotal: number, paymentMethod: 'DINHEIRO' | 'CARTAO' | 'USDT' | 'VINTI4' = 'DINHEIRO', guestData?: { name: string, phone: string }) => {
    if (!user && !guestData) return;
    // Última verificação no momento de gravar (a loja pode ter sido fechada entretanto).
    if (!acceptingOrders) {
      showToast('De momento não estamos a receber pedidos. O carrinho foi mantido.', 'error');
      return;
    }

    // O carrinho envia o nome e o WhatsApp confirmados pelo cliente (a conta Google não tem telefone).
    const finalName = (guestData?.name || '').trim() || user?.name || 'Cliente';
    const finalPhone = (guestData?.phone || user?.phone || '').trim() || 'Sem telefone';

    const itemsDetail = cart.map(i => `${i.quantity}x ${i.name}`).join(', ');
    const newId = crypto.randomUUID();
    const timestamp = Date.now();
    // O servidor (RPC) recalcula o total a partir dos preços da base e devolve o id/total oficiais.
    let serverId = newId;
    let serverTotal = Math.round(orderTotal);
    let serverTs = timestamp;
    let serverEarned = 0;
    let serverTotalPoints = loyalty?.points || 0;

    try {
      const { data: rpcData, error: orderError } = await supabase.rpc('create_web_order', {
        payload: {
          customer_name: finalName,
          customer_phone: finalPhone,
          customer_email: firebaseUser?.email || null,
          firebase_uid: firebaseUser?.uid || null,
          items: cart,
          zone_name: selectedZone?.name || 'Retirada',
          payment_method: paymentMethod,
          notes: orderNotes,
          coupon_code: appliedCoupon?.code || null,
        },
      });
      if (orderError) {
        if (/LOJA_FECHADA/i.test(orderError.message || '')) {
          setAcceptingOrders(false);
          showToast('De momento não estamos a receber pedidos. O carrinho foi mantido.', 'error');
          return;
        }
        if (/CUPOM_INVALIDO/i.test(orderError.message || '')) {
          setAppliedCoupon(null);
          showToast('O cupão deixou de ser válido. Foi removido — tente enviar de novo.', 'error');
          return;
        }
        console.error('Erro ao salvar pedido no Supabase', orderError);
        showToast('O pedido NÃO chegou ao servidor. O carrinho foi mantido, tente novamente.', 'error');
        return;
      }
      serverId = (rpcData && (rpcData as any).id) || newId;
      serverTotal = rpcData && typeof (rpcData as any).total === 'number' ? (rpcData as any).total : Math.round(orderTotal);
      serverTs = (rpcData && (rpcData as any).timestamp) || timestamp;
      serverEarned = rpcData && typeof (rpcData as any).earned_points === 'number' ? (rpcData as any).earned_points : 0;
      serverTotalPoints = rpcData && typeof (rpcData as any).total_points === 'number' ? (rpcData as any).total_points : serverTotalPoints;
    } catch (e) {
      console.error('Erro ao salvar pedido no Supabase', e);
      showToast('Sem ligação ao servidor. O carrinho foi mantido, tente novamente.', 'error');
      return;
    }

    // Só chega aqui se o servidor aceitou o pedido.
    // Guarda uma cópia leve no próprio aparelho, para o cliente ver os seus pedidos no perfil
    // (o servidor só deixa a equipa ler a tabela web_orders).
    try {
      const myOrder = {
        id: serverId,
        timestamp: serverTs,
        total: serverTotal,
        itemsDetail,
        status: 'RECEBIDO' as const,
        paymentMethod,
        zoneName: selectedZone?.name || 'Retirada',
        phone: finalPhone,
      };
      const raw = localStorage.getItem('kd_my_orders');
      const prev = raw ? JSON.parse(raw) : [];
      const list = Array.isArray(prev) ? prev : [];
      const nextList = [myOrder, ...list].slice(0, 50);
      localStorage.setItem('kd_my_orders', JSON.stringify(nextList));
      setMyOrders(nextList);
    } catch (e) {
      console.warn('Não foi possível guardar o pedido localmente', e);
    }

    // Guarda o carrinho completo (itens, tamanhos, extras) para "Repetir último pedido".
    try {
      localStorage.setItem('kd_last_cart', JSON.stringify(cart));
      setLastOrderItems(cart);
    } catch (e) {
      console.warn('Não foi possível guardar o último pedido localmente', e);
    }

    // Atualiza o cartão de pontos (#15) com o saldo oficial devolvido pelo servidor.
    const prevPoints = loyalty?.points || 0;
    const newLevel = loyaltyLevel(serverTotalPoints);
    const isLevelUp = serverTotalPoints > prevPoints && loyaltyLevel(prevPoints) !== newLevel;
    const nextLoyalty = { points: serverTotalPoints, ordersCount: (loyalty?.ordersCount || 0) + 1 };
    setLoyalty(nextLoyalty);
    try { localStorage.setItem('kd_loyalty', JSON.stringify(nextLoyalty)); } catch { /* opcional */ }

    setCart([]);
    setOrderNotes('');
    setAppliedCoupon(null);
    localStorage.removeItem('kd_notes');
    setIsCartOpen(false);
    showToast('Pedido enviado com sucesso!', 'success');
    // Ecrã de confirmação (só aparece depois de o servidor aceitar o pedido).
    setSuccessOrder({ earnedPoints: serverEarned, totalPoints: serverTotalPoints, newLevel, isLevelUp });
  }, [user, firebaseUser, cart, selectedZone, orderNotes, showToast, acceptingOrders, appliedCoupon, loyalty]);

  const handleLogout = useCallback(() => {
    setUser(null);
    localStorage.removeItem('kd_user');
    setSales([]);
    setIsAdminOpen(false);
    setIsProfileOpen(false);
    signOut();
  }, [signOut]);

  const halfPrice = useMemo(() => {
    const priceLeft = halfSelection.left?.prices[selectedSize] || 0;
    const priceRight = halfSelection.right?.prices[selectedSize] || 0;
    return Math.max(priceLeft, priceRight);
  }, [halfSelection, selectedSize]);

  const addHalfAndHalf = useCallback(() => {
    if (!halfSelection.left || !halfSelection.right) {
      showToast('Selecione os dois lados primeiro', 'error');
      return;
    }

    if (halfSelection.left.isActive === false || halfSelection.right.isActive === false) {
      showToast('Um dos sabores escolhidos está indisponível', 'error');
      return;
    }
    if (!isValidPrice(halfSelection.left.prices[selectedSize]) || !isValidPrice(halfSelection.right.prices[selectedSize])) {
      showToast(`Um dos sabores não está disponível no tamanho ` + sizeLabel(selectedSize), 'error');
      return;
    }
    if (!isValidPrice(halfPrice)) {
      showToast('Não foi possível calcular o preço desta combinação', 'error');
      return;
    }

    const newItem: CartItem = {
      id: `half-${Date.now()}`,
      uniqueId: `half-${Date.now()}`,
      name: `Meio ${halfSelection.left.name} / Meio ${halfSelection.right.name}`,
      price: halfPrice,
      size: selectedSize,
      quantity: 1,
      isHalfAndHalf: true,
      leftHalf: halfSelection.left,
      rightHalf: halfSelection.right,
      extras: [],
      needsBox: true
    };

    setCart(prev => [...prev, newItem]);
    setHalfMode(false);
    setHalfSelection({});
    showToast('Customizada adicionada!', 'success');
  }, [halfSelection, selectedSize, halfPrice, showToast]);

  const updateQuantity = (uniqueId: string, delta: number) => {
    setCart(prev => prev.map(item => {
      if (item.uniqueId === uniqueId) {
        return { ...item, quantity: Math.max(1, item.quantity + delta) };
      }
      return item;
    }));
  };

  const removeItem = (uniqueId: string) => {
    setCart(prev => prev.filter(item => item.uniqueId !== uniqueId));
    showToast('Item removido', 'info');
  };

  // Liga/desliga a caixa (embalagem) de um item do carrinho.
  const toggleBox = (uniqueId: string) => {
    setCart(prev => prev.map(item =>
      item.uniqueId === uniqueId ? { ...item, needsBox: !item.needsBox } : item
    ));
  };

  // Adiciona ou remove um extra (por nome) de um item do carrinho.
  const toggleExtra = (uniqueId: string, extra: Extra) => {
    setCart(prev => prev.map(item => {
      if (item.uniqueId !== uniqueId) return item;
      const has = item.extras.some(e => e.name === extra.name);
      const extras = has
        ? item.extras.filter(e => e.name !== extra.name)
        : [...item.extras, extra];
      return { ...item, extras };
    }));
  };

  // Aceita lista ou updater funcional (evita stale closure em atualizações concorrentes).
  const handleUpdateSales = (updated: SaleRecord[] | ((prev: SaleRecord[]) => SaleRecord[])) => {
    setSales(updated);
  };

  // Props opcionais extra para o AdminPanel (spread para não falhar enquanto o AdminPanel não as declarar).
  const adminExtraProps = {
    ordersError,
    ordersExpired,
    ordersLoadedAt,
    onRefreshOrders: loadOrders,
    acceptingOrders,
    onUpdateAcceptingOrders: setAcceptingOrders,
  };

  const currentCategoryProducts = useMemo(() => {
    return products.filter(p => (activeTab === 'PIZZAS' ? p.category === 'PIZZAS' : p.category === activeTab) && p.isActive);
  }, [products, activeTab]);

  // Show loading while checking auth
  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center">
        <div className="text-center">
          <div className="inline-block bg-gradient-to-br from-red-600 to-orange-600 p-8 rounded-[40px] mb-6 shadow-2xl shadow-red-900/40 animate-pulse">
            <div className="text-6xl font-black text-white">🍕</div>
          </div>
          <p className="text-slate-400 text-sm font-black uppercase tracking-widest">Carregando...</p>
        </div>
      </div>
    );
  }

  // User is now optional for the main app
  // const showAuth = !user && ... (we'll handle it via isAuthModalOpen)

  const sizes: PizzaSize[] = ['FAMILIAR', 'MEDIO', 'PEQ'];

  return (
    <div className="min-h-screen bg-slate-950 pb-28">
      <ChristmasEffects paused={isGameOpen || isAdminOpen || isAdminLoginOpen} />
      <Header
        user={user}
        cartCount={cart.length}
        onLogin={() => setIsAuthModalOpen(true)}
        onLogout={handleLogout}
        onOpenProfile={() => setIsProfileOpen(true)}
        onOpenAdmin={handleAdminAccess}
        backgroundUrl={headerBg}
        hasLive={!!streamUrl}
        onOpenLive={() => setIsLiveOpen(true)}
        onOpenCart={() => setIsCartOpen(true)}
      />

      <ChristmasGreeting />

      {!acceptingOrders && (
        <div role="status" className="bg-amber-500 text-black text-center text-xs font-black uppercase tracking-widest px-4 py-3">
          De momento não estamos a receber pedidos
        </div>
      )}

      <main className="max-w-4xl mx-auto px-4 mt-10">

        {/* #6 Estado do pedido ao vivo — aviso do pedido ativo mais recente */}
        {activeOrder && (() => {
          const map: Record<string, { label: string; emoji: string; ring: string; text: string }> = {
            RECEBIDO: { label: 'Pedido recebido', emoji: '🧾', ring: 'bg-slate-700', text: 'text-slate-200' },
            PREPARO: { label: 'A preparar', emoji: '🔥', ring: 'bg-amber-500', text: 'text-amber-300' },
            PRONTO: { label: 'Pronto!', emoji: '✅', ring: 'bg-emerald-500', text: 'text-emerald-300' },
          };
          const s = map[activeOrder.status] || map.RECEBIDO;
          return (
            <button
              onClick={() => { refreshOrderStatuses(); setIsProfileOpen(true); }}
              aria-label={`Estado do pedido: ${s.label}. Toque para acompanhar.`}
              className="w-full mb-8 group flex items-center gap-4 py-4 px-5 rounded-[28px] glass border border-white/10 hover:border-white/20 text-left active:scale-[0.98] transition-all shadow-xl animate-in fade-in slide-in-from-top-2 duration-500"
            >
              <span className={`flex-shrink-0 w-12 h-12 rounded-2xl ${s.ring} flex items-center justify-center text-xl shadow-lg`}>
                {s.emoji}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[10px] font-black uppercase tracking-[0.2em] text-slate-400">O teu pedido</span>
                <span className={`block text-sm font-black uppercase tracking-wide ${s.text}`}>{s.label}</span>
                <span className="block text-xs text-slate-500 font-medium truncate mt-0.5">{activeOrder.itemsDetail}</span>
              </span>
              <span className="flex-shrink-0 flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-slate-500">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" /> Ao vivo
              </span>
            </button>
          );
        })()}

        {/* Repetir último pedido — só aparece se houver pedido guardado e o carrinho estiver vazio */}
        {lastOrderItems.length > 0 && cart.length === 0 && (
          <button
            onClick={handleReorder}
            aria-label="Repetir o último pedido"
            className="w-full mb-8 group flex items-center gap-4 py-4 px-5 rounded-[28px] glass border border-white/10 hover:border-orange-500/40 text-left active:scale-[0.98] transition-all shadow-xl animate-in fade-in slide-in-from-top-2 duration-500"
          >
            <span className="flex-shrink-0 w-12 h-12 rounded-2xl bg-brand-h flex items-center justify-center text-white shadow-lg shadow-orange-900/40">
              <RotateCcw className="w-5 h-5 group-hover:-rotate-45 transition-transform duration-500" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-black uppercase tracking-[0.2em] text-white">Repetir último pedido</span>
              <span className="block text-xs text-slate-400 font-medium truncate mt-0.5">
                {lastOrderItems.map(i => `${i.quantity}x ${i.name}`).join(', ')}
              </span>
            </span>
          </button>
        )}

        {/* Cartão de pontos (#15) — visível a quem já acumulou pontos (login ou convidado) */}
        {loyalty && loyalty.points > 0 && (() => {
          const lvl = loyaltyLevel(loyalty.points);
          const next = nextLevelAt(loyalty.points);
          const pct = next ? Math.min(100, Math.round((loyalty.points / next) * 100)) : 100;
          return (
            <div className="w-full mb-8 p-5 rounded-[28px] glass border border-yellow-500/20 shadow-xl animate-in fade-in slide-in-from-top-2 duration-500">
              <div className="flex items-center gap-4">
                <span className="flex-shrink-0 w-12 h-12 rounded-2xl bg-gradient-to-br from-yellow-500 to-orange-600 flex items-center justify-center text-white shadow-lg shadow-orange-900/40">
                  <Award className="w-6 h-6" />
                </span>
                <div className="min-w-0 flex-1">
                  <span className="block text-[10px] font-black uppercase tracking-[0.2em] text-slate-400">Cartão de pontos · {lvl}</span>
                  <span className="block text-2xl font-black text-white leading-tight">{loyalty.points} <span className="text-sm text-yellow-500">pts</span></span>
                </div>
              </div>
              {next && (
                <div className="mt-3">
                  <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                    <div className="h-full bg-gradient-to-r from-yellow-500 to-orange-500 transition-all" style={{ width: `${pct}%` }} />
                  </div>
                  <p className="text-[11px] font-bold text-slate-400 mt-1.5">Faltam {next - loyalty.points} pts para o próximo nível.</p>
                </div>
              )}
            </div>
          );
        })()}

        {/* Navegação de Categorias Premium */}
        <div className="flex bg-slate-900/40 backdrop-blur-2xl p-2 rounded-[32px] border border-white/5 mb-12 overflow-x-auto scrollbar-hide snap-x shadow-2xl">
          {([...categories, 'ZONES']).map(tab => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`flex-1 min-w-[150px] snap-center flex items-center justify-center gap-3 py-4.5 px-6 rounded-[26px] font-black text-[10px] uppercase tracking-[0.25em] transition-all duration-700 relative overflow-hidden group ${activeTab === tab ? 'text-white' : 'text-slate-500 hover:text-slate-200'}`}
            >
              {activeTab === tab && (
                <div className="absolute inset-0 bg-brand-h animate-in fade-in zoom-in duration-500 shadow-lg shadow-orange-900/40" />
              )}
              <span className="relative z-10 flex items-center gap-3">
                {tab === 'PIZZAS' ? <Pizza className="w-4 h-4" /> : tab === 'BEBIDAS' ? <Coffee className="w-4 h-4" /> : tab === 'ZONES' ? <MapPin className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
                {tab === 'PIZZAS' ? 'Pizzas' : tab === 'BEBIDAS' ? 'Bebidas' : tab === 'ZONES' ? 'Entregas' : tab}
              </span>
            </button>
          ))}
        </div>

        {activeTab === 'PIZZAS' && (
          <div className="relative bg-slate-900/30 backdrop-blur-xl p-1.5 rounded-[36px] border border-white/5 mb-14 overflow-hidden shadow-xl">
            {/* Sliding Indicator */}
            <div 
              className="absolute top-1.5 bottom-1.5 rounded-[30px] bg-brand shadow-2xl shadow-orange-900/50 transition-all duration-700 ease-[cubic-bezier(0.34,1.56,0.64,1)]"
              style={{
                width: `calc((100% - 12px) / 3)`,
                left: `calc(6px + ((${sizes.indexOf(selectedSize)}) * (100% - 12px) / 3))`
              }}
            />
            
            <div className="relative flex">
              {sizes.map((size) => {
                const labels: Record<string, { short: string; long: string }> = {
                  PEQ: { short: 'P', long: 'Pequena' },
                  MEDIO: { short: 'M', long: 'Média' },
                  FAMILIAR: { short: 'F', long: 'Familiar' }
                };
                const isSelected = selectedSize === size;
                
                return (
                  <button
                    key={size}
                    onClick={() => setSelectedSize(size)}
                    className="flex-1 py-5 flex flex-col items-center justify-center gap-1 transition-all duration-500 relative z-10 group"
                  >
                    <span className={`text-sm font-black transition-all duration-500 ${isSelected ? 'text-white scale-110' : 'text-slate-400 group-hover:text-slate-200'}`}>
                      {labels[size]?.short || size}
                    </span>
                    <span className={`text-[8px] font-black uppercase tracking-[0.3em] transition-all duration-500 ${isSelected ? 'text-white/80' : 'text-slate-600 group-hover:text-slate-400'}`}>
                      {labels[size]?.long || ''}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {activeTab === 'PIZZAS' && (
          <div className="mb-10">
            <button
              onClick={() => { 
                const newMode = !halfMode;
                setHalfMode(newMode);
                setHalfSelection({});
              }}
              className={`w-full py-6 rounded-[32px] border-2 border-dashed font-black uppercase tracking-[0.3em] text-[10px] transition-all ${halfMode ? 'border-red-500/50 text-red-500 bg-red-500/5' : 'border-slate-800 text-slate-500 hover:border-slate-600 hover:bg-slate-900/40'}`}
            >
              {halfMode ? 'Sair da Customização' : 'Criar Pizza Meio a Meio'}
            </button>

            {halfMode && (
              <div className="mt-6 p-8 bg-slate-900/40 border border-slate-800 rounded-[40px] animate-in zoom-in duration-300 backdrop-blur-sm">
                <div className="grid grid-cols-2 gap-6 text-center mb-8">
                  <div className={`p-6 rounded-[32px] border-2 transition-all ${halfSelection.left ? 'border-green-500/40 bg-green-500/10' : 'border-slate-800 bg-black/20'}`}>
                    <p className="text-[10px] text-slate-500 uppercase font-black tracking-widest mb-2">Lado Esquerdo</p>
                    <p className="font-black text-sm text-white truncate">{halfSelection.left?.name || 'Aguardando...'}</p>
                  </div>
                  <div className={`p-6 rounded-[32px] border-2 transition-all ${halfSelection.right ? 'border-blue-500/40 bg-blue-500/10' : 'border-slate-800 bg-black/20'}`}>
                    <p className="text-[10px] text-slate-500 uppercase font-black tracking-widest mb-2">Lado Direito</p>
                    <p className="font-black text-sm text-white truncate">{halfSelection.right?.name || 'Aguardando...'}</p>
                  </div>
                </div>
                {halfSelection.left && halfSelection.right && (
                  <button onClick={addHalfAndHalf} className="w-full bg-white text-black font-black py-5 rounded-[24px] shadow-2xl hover:bg-slate-200 transition-all uppercase tracking-widest text-xs">
                    FINALIZAR COMBINAÇÃO - {halfPrice}$
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {activeTab === 'ZONES' ? (
          <ZonePicker zones={zones} selected={selectedZone} onSelect={setSelectedZone} />
        ) : (
          <MenuList
            products={currentCategoryProducts}
            selectedSize={selectedSize}
            halfMode={activeTab === 'PIZZAS' && halfMode}
            halfSelection={halfSelection}
            ratings={ratings}
            onSubmitReview={submitReview}
            fetchReviews={fetchReviews}
            onSelect={(p, size) => {
              if (halfMode) {
                if (!halfSelection.left) setHalfSelection(prev => ({ ...prev, left: p }));
                else if (!halfSelection.right) setHalfSelection(prev => ({ ...prev, right: p }));
              } else {
                addToCart(p, size);
              }
            }}
          />
        )}
      </main>

      {/* Carrinho flutuante compacto */}
      <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50">
        <div className="flex items-center gap-2 bg-slate-950/70 backdrop-blur-2xl border border-white/10 rounded-full p-2 shadow-2xl shadow-black/40">
          <button onClick={() => setIsGameOpen(true)} aria-label="Abrir jogo" className="p-3 rounded-full text-slate-400 hover:text-white hover:bg-white/5 transition-all active:scale-95">
            <Gamepad2 className="w-5 h-5" />
          </button>
          <button onClick={() => setIsCartOpen(true)} className="bg-red-600 hover:bg-red-500 pl-4 pr-3 py-3 rounded-full flex items-center gap-2 shadow-lg shadow-red-900/40 group active:scale-95 transition-all">
            <ShoppingBag className="w-5 h-5 group-hover:rotate-12 transition-transform" />
            <span className="font-black uppercase tracking-widest text-[11px]">Carrinho</span>
            {cart.length > 0 && (
              <span className="bg-white text-red-600 rounded-full text-[11px] font-black min-w-[20px] h-5 px-1.5 flex items-center justify-center">{cart.length}</span>
            )}
          </button>
          <button onClick={() => { refreshOrderStatuses(); setIsProfileOpen(true); }} aria-label="Abrir perfil" className="p-3 rounded-full text-slate-400 hover:text-white hover:bg-white/5 transition-all active:scale-95">
            <Award className="w-5 h-5" />
          </button>
        </div>
      </div>


      {isCartOpen && (
        <CartSheet
          cart={cart}
          products={products}
          zone={selectedZone}
          zones={zones}
          onSelectZone={setSelectedZone}
          notes={orderNotes}
          onNotesChange={setOrderNotes}
          onClose={() => setIsCartOpen(false)}
          onUpdateQty={updateQuantity}
          onRemove={removeItem}
          onToggleExtra={toggleExtra}
          onToggleBox={toggleBox}
          clearCart={() => setCart([])}
          user={user}
          onOrderComplete={finalizeOrder}
          boxPrice={boxPrice}
          minOrder={minOrder}
          acceptingOrders={acceptingOrders}
          onAddProduct={addToCart}
          notices={cartNotices}
          onDismissNotices={() => setCartNotices([])}
          onBeforeSend={prepareCheckout}
          appliedCoupon={appliedCoupon}
          onApplyCoupon={applyCoupon}
          onRemoveCoupon={removeCoupon}
        />
      )}

      {successOrder && (
        <OrderSuccessModal
          earnedPoints={successOrder.earnedPoints}
          totalPoints={successOrder.totalPoints}
          newLevel={successOrder.newLevel}
          isLevelUp={successOrder.isLevelUp}
          onClose={() => setSuccessOrder(null)}
        />
      )}

      {isGameOpen && <GameModal onClose={() => setIsGameOpen(false)} />}
      {isLiveOpen && <LiveModal streamUrl={streamUrl} scheduledStartTime={scheduledStartTime} onClose={() => setIsLiveOpen(false)} />}
      {isAuthModalOpen && (
        <div className="fixed inset-0 z-[500] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/80 backdrop-blur-md" onClick={() => setIsAuthModalOpen(false)}></div>
          <div className="relative w-full max-w-md animate-in zoom-in duration-300">
            <button 
              onClick={() => setIsAuthModalOpen(false)}
              className="absolute -top-12 right-0 p-3 text-white/50 hover:text-white transition-colors"
            >
              <X className="w-8 h-8" />
            </button>
            <AuthWrapper />
          </div>
        </div>
      )}
      {isProfileOpen && user && <ProfileModal user={user} onClose={() => setIsProfileOpen(false)} onOpenAdmin={handleAdminAccess} onLogout={handleLogout} />}
      {isAdminLoginOpen && <AdminLogin onClose={() => setIsAdminLoginOpen(false)} onSuccess={() => { setIsAdminLoginOpen(false); handleAdminAccess(); }} />}
      {isAdminOpen && (
        <AdminPanel
          products={products}
          categories={categories}
          zones={zones}
          sales={sales}
          headerBg={headerBg}
          streamUrl={streamUrl}
          scheduledStartTime={scheduledStartTime}
          boxPrice={boxPrice}
          minOrder={minOrder}
          onUpdateProducts={setProducts}
          onUpdateCategories={setCategories}
          onUpdateZones={setZones}
          onUpdateSales={handleUpdateSales}
          onUpdateHeaderBg={setHeaderBg}
          onUpdateStreamUrl={setStreamUrl}
          onUpdateScheduledStartTime={setScheduledStartTime}
          onUpdateBoxPrice={setBoxPrice}
          onUpdateMinOrder={setMinOrder}
          onClose={handleCloseAdmin}
          initialView={isKiosk ? 'PEDIDOS' : undefined}
          {...adminExtraProps}
        />
      )}

      {toast && (
        <div className={`fixed top-12 left-1/2 -translate-x-1/2 px-8 py-4 rounded-full shadow-3xl z-[400] animate-in fade-in slide-in-from-top-12 duration-500 ${toast.type === 'success' ? 'bg-emerald-600' : toast.type === 'error' ? 'bg-red-600' : 'bg-slate-800'
          } text-white font-black text-xs uppercase tracking-widest`}>
          {toast.message}
        </div>
      )}

      {showInstallPrompt && (
        <div className="fixed bottom-[164px] right-3 md:right-6 z-[45] flex items-center h-10 pl-1 pr-0.5 rounded-full bg-slate-900/95 backdrop-blur-md border border-red-500/30 shadow-lg shadow-black/40 animate-in slide-in-from-bottom-4 fade-in duration-300">
          <button
            type="button"
            onClick={handleInstallClick}
            aria-label="Instalar o nosso aplicativo"
            className="h-10 min-w-[44px] flex items-center gap-1.5 pl-2.5 pr-2 rounded-full text-[12px] font-bold text-white active:scale-95 transition-transform"
          >
            <Download className="w-4 h-4 text-red-500" aria-hidden="true" />
            <span>Instalar app</span>
          </button>
          <button
            type="button"
            onClick={() => setShowInstallPrompt(false)}
            aria-label="Agora não"
            className="w-8 h-10 flex items-center justify-center rounded-full text-slate-400 hover:text-white transition-colors"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
      {!isGameOpen && <GamePodiumBanner onOpenGame={() => setIsGameOpen(true)} />}
    </div>
  );
};

export default App;
