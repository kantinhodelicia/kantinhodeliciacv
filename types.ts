
export type PizzaSize = 'FAMILIAR' | 'MEDIO' | 'PEQ';
export type DrinkSize = 'UN';

export interface Product {
  id: string;
  name: string;
  description: string;
  prices: Record<string, number>;
  category: string;
  isActive?: boolean;
  image?: string;
}

export interface Extra {
  name: string;
  price: number;
}

export interface CartItem {
  id: string;
  uniqueId: string;
  name: string;
  price: number;
  size: string;
  quantity: number;
  isHalfAndHalf?: boolean;
  leftHalf?: Product;
  rightHalf?: Product;
  extras: Extra[];
  needsBox: boolean;
}

export interface DeliveryZone {
  id: string;
  name: string;
  price: number;
  time: string;
}

export interface User {
  name: string;
  phone: string;
  email?: string;
  photoURL?: string;
  memberSince?: string;
  points: number;
  ordersCount: number;
  level: 'BRONZE' | 'PRATA' | 'OURO' | 'DIAMANTE';
  isAdmin?: boolean;
}

// Pedido guardado localmente no aparelho do cliente (só para o cliente ver os seus próprios
// pedidos). Os pedidos reais vivem em `web_orders` no servidor, que só a equipa pode ler.
export interface MyOrder {
  id: string;
  timestamp: number;
  total: number;
  itemsDetail: string;
  status: OrderStatus;
  paymentMethod?: 'DINHEIRO' | 'CARTAO' | 'USDT' | 'VINTI4';
  zoneName?: string;
  /** Telefone usado no pedido — permite consultar o estado ao vivo (RPC get_web_order_status). */
  phone?: string;
}

export type OrderStatus = 'RECEBIDO' | 'PREPARO' | 'PRONTO' | 'ENTREGUE' | 'CONCLUIDO' | 'CANCELADO';

export interface SaleRecord {
  id: string;
  timestamp: number;
  total: number;
  itemsCount: number;
  itemsDetail: string; 
  items?: CartItem[];
  customerName: string;
  customerPhone?: string;
  zoneName?: string;
  status: OrderStatus;
  paymentMethod?: 'DINHEIRO' | 'CARTAO' | 'USDT' | 'VINTI4';
  notes?: string;
}

export interface AppSettings {
  boxPrice: number;
  minOrder: number;
  deliveryZones: DeliveryZone[];
  streamUrl?: string;
}

export interface StoreSettings {
  id?: number;
  header_bg?: string;
  stream_url?: string;
  scheduled_start?: string;
  box_price: number;
  min_order: number;
  iptv_playlist?: any[];
  categories?: string[];
  zones?: any[];
  created_at?: string;
  updated_at?: string;
}
