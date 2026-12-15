
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { PizzaSize, CartItem, Product, DeliveryZone, User, Extra, SaleRecord, OrderStatus } from './types';
import { PIZZAS as DEFAULT_PIZZAS, DRINKS as DEFAULT_DRINKS, ZONES as DEFAULT_ZONES } from './constants';
import { useAuth } from './contexts/AuthContext';
import Header from './components/Header';
import MenuList from './components/MenuList';
import CartSheet from './components/CartSheet';
import ZonePicker from './components/ZonePicker';
import GameModal from './components/GameModal';
import Onboarding from './components/Onboarding';
import ProfileModal from './components/ProfileModal';
import AdminPanel from './components/AdminPanel';
import AdminLogin from './components/AdminLogin';
import LiveModal from './components/LiveModal';
import AuthWrapper from './components/Auth/AuthWrapper';
import OrderSuccessModal from './components/OrderSuccessModal';
import ChatBot from './components/ChatBot';
import { ShoppingBag, Gamepad2, Sparkles, Award, Lock, ShieldAlert, X, Tv, MapPin, Pizza, Coffee } from 'lucide-react';
import { supabase } from './lib/supabase';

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

  const [minOrder, setMinOrder] = useState<number>(() => {
    const saved = localStorage.getItem('kd_min_order');
    return saved ? parseInt(saved) : 500;
  });

  const [products, setProducts] = useState<Product[]>(() => {
    const saved = localStorage.getItem('kd_products_data');
    const defaults = [
      ...DEFAULT_PIZZAS.map(p => ({ ...p, isActive: true, category: 'PIZZAS' })),
      ...DEFAULT_DRINKS.map(d => ({ ...d, isActive: true, category: 'BEBIDAS' }))
    ];

    if (saved) {
      const savedProducts: Product[] = JSON.parse(saved);
      // Merge: Update existing products with new data from constants, but keep isActive state from saved
      // and add any brand new products.
      return defaults.map(d => {
        const s = savedProducts.find(item => item.id === d.id);
        if (s) {
          return { ...d, isActive: s.isActive ?? true };
        }
        return d;
      });
    }
    return defaults;
  });

  const [categories, setCategories] = useState<string[]>(() => {
    const saved = localStorage.getItem('kd_categories_data');
    return saved ? JSON.parse(saved) : ['PIZZAS', 'BEBIDAS'];
  });

  const [zones, setZones] = useState<DeliveryZone[]>(() => {
    const saved = localStorage.getItem('kd_zones_data');
    return saved ? JSON.parse(saved) : DEFAULT_ZONES;
  });

  const [sales, setSales] = useState<SaleRecord[]>(() => {
    const saved = localStorage.getItem('kd_sales_history');
    return saved ? JSON.parse(saved) : [];
  });

  const [cart, setCart] = useState<CartItem[]>(() => {
    const saved = localStorage.getItem('kd_cart');
    return saved ? JSON.parse(saved) : [];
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

  const loadOrders = useCallback(async () => {
    const { data: ords } = await supabase.from('web_orders').select('*').order('timestamp', { ascending: false });
    if (ords && ords.length > 0) {
      const formattedOrders: SaleRecord[] = ords.map(o => ({
        id: o.id,
        timestamp: o.timestamp,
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
      }));
      setSales(formattedOrders);
    }
  }, []);

  useEffect(() => {
    async function fetchSupabaseData() {
      try {
        const { data: settings } = await supabase.from('restaurant_settings').select('box_fee_cve').maybeSingle();
        if (settings?.box_fee_cve != null) setBoxPrice(settings.box_fee_cve);

        const { data: zoneRows } = await supabase
          .from('delivery_zones')
          .select('id,name,fee_cve,conditions')
          .eq('is_active', true)
          .not('fee_cve', 'is', null);
        if (zoneRows && zoneRows.length > 0) {
          setZones(zoneRows.map(z => ({ id: String(z.id), name: z.name, price: z.fee_cve as number, time: z.conditions || '' })));
        }

        const { data: prods } = await supabase
          .from('products')
          .select('id,name,description,is_active,sort_order,product_sizes(size_code,price_cve,is_available)')
          .order('sort_order');
        if (prods && prods.length > 0) {
          const sizeKey: Record<string, string> = { pequeno: 'PEQ', medio: 'MEDIO', familiar: 'FAMILIAR' };
          setProducts(prev => {
            const fromDb = prods.map((p: any) => {
              const prices: Record<string, number> = {};
              (p.product_sizes || []).forEach((sz: any) => {
                if (sz.is_available && sz.price_cve != null && sizeKey[sz.size_code]) prices[sizeKey[sz.size_code]] = sz.price_cve;
              });
              const local = prev.find(x => x.id === String(p.id));
              return {
                ...(local || { category: 'PIZZAS' }),
                id: String(p.id),
                name: String(p.name).toUpperCase(),
                description: p.description || local?.description || '',
                prices: Object.keys(prices).length > 0 ? prices : (local?.prices || {}),
                isActive: p.is_active
              } as Product;
            });
            return [...fromDb, ...prev.filter(x => x.category !== 'PIZZAS')];
          });
        }

        await loadOrders();
      } catch (err) {
        console.error("Error fetching from Supabase:", err);
      }
    }
    fetchSupabaseData();
  }, []);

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
    localStorage.setItem('kd_min_order', minOrder.toString());
  }, [boxPrice, minOrder]);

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
    localStorage.setItem('kd_sales_history', JSON.stringify(sales));
  }, [sales]);

  useEffect(() => {
    localStorage.setItem('kd_cart', JSON.stringify(cart));
  }, [cart]);

  useEffect(() => {
    localStorage.setItem('kd_notes', orderNotes);
  }, [orderNotes]);

  const showToast = useCallback((message: string, type: 'success' | 'info' | 'error' = 'info') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3000);
  }, []);

  // O acesso admin usa sessão Supabase (código por email) + papel staff/superadmin em user_roles.
  // A proteção real dos dados está nas regras de RLS (is_staff()).
  const handleAdminAccess = useCallback(async () => {
    if (!authUser?.isAdmin) {
      showToast('Acesso restrito a administradores', 'error');
      return;
    }
    const { data: access } = await supabase.rpc('current_access');
    if (access?.is_staff) {
      await loadOrders();
      setIsProfileOpen(false);
      setIsAdminOpen(true);
    } else if (access?.user_id) {
      showToast('Esta conta não tem permissão de administrador', 'error');
    } else {
      setIsAdminLoginOpen(true);
    }
  }, [authUser?.isAdmin, loadOrders, showToast]);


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

  const finalizeOrder = useCallback(async (orderTotal: number, paymentMethod: 'DINHEIRO' | 'CARTAO' | 'USDT' = 'DINHEIRO', guestData?: { name: string, phone: string }) => {
    if (!user && !guestData) return;

    const finalName = user?.name || guestData?.name || 'Cliente';
    const finalPhone = user?.phone || guestData?.phone || '';

    const itemsDetail = cart.map(i => `${i.quantity}x ${i.name}`).join(', ');
    const newId = `sale-${Date.now()}`;
    const timestamp = Date.now();

    const newSale: SaleRecord = {
      id: newId,
      timestamp,
      total: orderTotal,
      itemsCount: cart.length,
      itemsDetail: itemsDetail,
      items: [...cart],
      customerName: finalName,
      customerPhone: finalPhone,
      zoneName: selectedZone?.name || 'Retirada',
      status: 'RECEBIDO',
      paymentMethod: paymentMethod,
      notes: orderNotes
    };

    setSales(prev => [newSale, ...prev]);

    try {
      const { error: orderError } = await supabase.from('web_orders').insert([{
         id: newId,
         customer_name: finalName,
         customer_phone: finalPhone,
         customer_email: firebaseUser?.email || null,
         firebase_uid: firebaseUser?.uid || null,
         items: cart,
         items_detail: itemsDetail,
         total: Math.round(orderTotal),
         status: 'RECEBIDO',
         zone_name: selectedZone?.name || 'Retirada',
         payment_method: paymentMethod,
         notes: orderNotes,
         timestamp
      }]);
      if (orderError) console.error("Erro ao salvar pedido no Supabase", orderError);
    } catch (e) {
      console.error("Erro ao salvar pedido no Supabase", e);
    }

    setCart([]);
    setOrderNotes('');
    localStorage.removeItem('kd_notes');
    setIsCartOpen(false);
    showToast('Pedido enviado com sucesso!', 'success');
  }, [user, firebaseUser, cart, selectedZone, orderNotes, showToast]);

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

  const handleUpdateSales = (updatedSales: SaleRecord[]) => {
    setSales(updatedSales);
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
      <Header
        user={user}
        cartCount={cart.length}
        onLogin={() => setIsAuthModalOpen(true)}
        onLogout={() => { setUser(null); localStorage.removeItem('kd_user'); signOut(); }}
        onOpenProfile={() => setIsProfileOpen(true)}
        onOpenAdmin={handleAdminAccess}
        backgroundUrl={headerBg}
        hasLive={!!streamUrl}
        onOpenLive={() => setIsLiveOpen(true)}
        onOpenCart={() => setIsCartOpen(true)}
      />

      <main className="max-w-4xl mx-auto px-4 mt-10">

        {/* Navegação de Categorias Premium */}
        <div className="flex bg-slate-900/40 backdrop-blur-2xl p-2 rounded-[32px] border border-white/5 mb-12 overflow-x-auto scrollbar-hide snap-x shadow-2xl">
          {([...categories, 'ZONES']).map(tab => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`flex-1 min-w-[150px] snap-center flex items-center justify-center gap-3 py-4.5 px-6 rounded-[26px] font-black text-[10px] uppercase tracking-[0.25em] transition-all duration-700 relative overflow-hidden group ${activeTab === tab ? 'text-white' : 'text-slate-500 hover:text-slate-200'}`}
            >
              {activeTab === tab && (
                <div className="absolute inset-0 bg-gradient-to-r from-red-600 to-orange-600 animate-in fade-in zoom-in duration-500 shadow-lg shadow-red-900/40" />
              )}
              <span className="relative z-10 flex items-center gap-3">
                {tab === 'PIZZAS' ? <Pizza className="w-4 h-4" /> : tab === 'BEBIDAS' ? <Coffee className="w-4 h-4" /> : tab === 'ZONES' ? <MapPin className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
                {tab === 'PIZZAS' ? 'Pizzas' : tab === 'BEBIDAS' ? 'Bebidas' : tab === 'ZONES' ? 'Entregas' : tab}
              </span>
            </button>
          ))}
        </div>

        {activeTab === 'PIZZAS' && !halfMode && (
          <div className="relative bg-slate-900/30 backdrop-blur-xl p-1.5 rounded-[36px] border border-white/5 mb-14 overflow-hidden shadow-xl">
            {/* Sliding Indicator */}
            <div 
              className="absolute top-1.5 bottom-1.5 rounded-[30px] bg-gradient-to-br from-red-600 via-red-500 to-orange-500 shadow-2xl shadow-red-900/50 transition-all duration-700 ease-[cubic-bezier(0.34,1.56,0.64,1)]"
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
                if (newMode) setSelectedSize('MEDIO');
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

      {/* Floating Bottom Navigation */}
      <div className="fixed bottom-0 left-0 right-0 bg-slate-950/60 backdrop-blur-2xl border-t border-white/5 p-5 z-50">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-5">
          <button onClick={() => setIsGameOpen(true)} className="p-4 bg-slate-900 border border-slate-800 rounded-[24px] text-slate-400 hover:text-white transition-all shadow-xl active:scale-95">
            <Gamepad2 className="w-7 h-7" />
          </button>
          <button onClick={() => setIsCartOpen(true)} className="flex-1 bg-red-600 hover:bg-red-500 py-5 rounded-[28px] flex items-center justify-center gap-4 shadow-2xl shadow-red-900/40 group active:scale-[0.98] transition-all">
            <ShoppingBag className="w-6 h-6 group-hover:rotate-12 transition-transform" />
            <span className="font-black uppercase tracking-[0.2em] text-xs">Finalizar Carrinho ({cart.length})</span>
          </button>
          <button onClick={() => setIsProfileOpen(true)} className="p-4 bg-slate-900 border border-slate-800 rounded-[24px] text-slate-400 hover:text-white transition-all shadow-xl active:scale-95">
            <Award className="w-7 h-7" />
          </button>
        </div>
      </div>


      {isCartOpen && (
        <CartSheet
          cart={cart}
          products={products}
          zone={selectedZone}
          notes={orderNotes}
          onNotesChange={setOrderNotes}
          onClose={() => setIsCartOpen(false)}
          onUpdateQty={updateQuantity}
          onRemove={removeItem}
          onToggleExtra={() => { }}
          clearCart={() => setCart([])}
          user={user}
          onOrderComplete={finalizeOrder}
          boxPrice={boxPrice}
          minOrder={minOrder}
          onAddProduct={addToCart}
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
      {isProfileOpen && user && <ProfileModal user={user} onClose={() => setIsProfileOpen(false)} onOpenAdmin={handleAdminAccess} />}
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
          onClose={() => setIsAdminOpen(false)}
        />
      )}

      {toast && (
        <div className={`fixed top-12 left-1/2 -translate-x-1/2 px-8 py-4 rounded-full shadow-3xl z-[400] animate-in fade-in slide-in-from-top-12 duration-500 ${toast.type === 'success' ? 'bg-emerald-600' : toast.type === 'error' ? 'bg-red-600' : 'bg-slate-800'
          } text-white font-black text-xs uppercase tracking-widest`}>
          {toast.message}
        </div>
      )}

      {showInstallPrompt && (
        <div className="fixed bottom-[110px] left-4 right-4 md:left-auto md:right-8 md:w-80 bg-slate-900 border border-slate-700/50 p-4 rounded-3xl shadow-[0_0_40px_rgba(0,0,0,0.5)] z-[45] flex items-center gap-4 animate-in slide-in-from-bottom-10 fade-in duration-500">
          <div className="bg-red-600/10 p-3 rounded-2xl border border-red-500/20">
             <span className="text-2xl pt-1 block">🍕</span>
          </div>
          <div className="flex-1">
             <p className="text-xs font-black text-white uppercase tracking-widest leading-tight">Instale nosso App!</p>
             <p className="text-[10px] text-slate-400 font-medium mt-0.5">Acesso rápido direto na sua tela.</p>
          </div>
          <div className="flex flex-col gap-2">
             <button onClick={handleInstallClick} className="px-4 py-2.5 bg-red-600 hover:bg-red-500 text-white rounded-xl text-[9px] font-black uppercase tracking-widest shadow-lg shadow-red-900/30 transition-all active:scale-95">
               Instalar
             </button>
             <button onClick={() => setShowInstallPrompt(false)} className="text-slate-500 hover:text-slate-300 text-[9px] font-bold uppercase tracking-widest text-center transition-colors">
               Agora não
             </button>
          </div>
        </div>
      )}
      <ChatBot />
    </div>
  );
};

export default App;
