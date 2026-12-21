// Revalidação do carrinho e cálculo de totais (Cardápio Digital, Fase 1).
// Funções puras: não tocam na base de dados nem no localStorage.
import { CartItem, DeliveryZone, Product } from '../types';

export const DEFAULT_BOX_FEE_CVE = 100;
export const DEFAULT_MIN_ORDER_CVE = 500;

export const SIZE_LABELS: Record<string, string> = {
  FAMILIAR: 'Familiar',
  MEDIO: 'Média',
  PEQ: 'Pequena',
  UN: 'Unidade',
};

export const sizeLabel = (s: string) => SIZE_LABELS[s] || s;

/** Preço válido = número finito maior que 0. */
export const isValidPrice = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;

/** Tamanho que deve ser usado para um produto (bebidas usam sempre UN). */
export const resolveSize = (product: Product, selectedSize: string): string | null => {
  if (product.category !== 'PIZZAS') {
    if (isValidPrice(product.prices?.UN)) return 'UN';
    const first = Object.keys(product.prices || {}).find(k => isValidPrice(product.prices[k]));
    return first ?? null;
  }
  return isValidPrice(product.prices?.[selectedSize]) ? selectedSize : null;
};

export interface CartTotals {
  subtotal: number;
  boxesPrice: number;
  boxCount: number;
  deliveryPrice: number;
  total: number;
}

export const computeTotals = (
  cart: CartItem[],
  boxPrice: number = DEFAULT_BOX_FEE_CVE,
  zone: DeliveryZone | null = null
): CartTotals => {
  const fee = Number.isFinite(boxPrice) && boxPrice >= 0 ? boxPrice : DEFAULT_BOX_FEE_CVE;
  const subtotal = cart.reduce((acc, item) => {
    const extras = (item.extras || []).reduce((sum, e) => sum + (Number(e.price) || 0), 0);
    return acc + ((Number(item.price) || 0) + extras) * (item.quantity || 1);
  }, 0);
  const boxCount = cart.reduce((acc, item) => (item.needsBox ? acc + (item.quantity || 1) : acc), 0);
  const boxesPrice = boxCount * fee;
  const deliveryPrice = zone?.price || 0;
  return { subtotal, boxesPrice, boxCount, deliveryPrice, total: subtotal + boxesPrice + deliveryPrice };
};

export interface RevalidateResult {
  cart: CartItem[];
  messages: string[];
  changed: boolean;
}

const findProduct = (products: Product[], id: string | undefined) =>
  id == null ? undefined : products.find(p => String(p.id) === String(id));

/**
 * Compara cada item do carrinho com a lista atual de produtos:
 * - produto/tamanho removido ou indisponível -> item sai do carrinho (com aviso)
 * - preço alterado -> preço atualizado (com aviso)
 * - meio a meio: preço = lado mais caro; nome atualizado se um lado mudou de nome
 */
export const revalidateCart = (cart: CartItem[], products: Product[]): RevalidateResult => {
  const messages: string[] = [];
  const next: CartItem[] = [];
  let changed = false;

  for (const item of cart) {
    if (item.isHalfAndHalf) {
      const left = findProduct(products, item.leftHalf?.id);
      const right = findProduct(products, item.rightHalf?.id);
      const size = item.size;
      const sidesOk =
        !!left && !!right &&
        left.isActive !== false && right.isActive !== false &&
        left.category === 'PIZZAS' && right.category === 'PIZZAS' &&
        isValidPrice(left.prices?.[size]) && isValidPrice(right.prices?.[size]);

      if (!sidesOk) {
        changed = true;
        messages.push(`"${item.name}" (${sizeLabel(size)}) já não está disponível e foi retirado do carrinho.`);
        continue;
      }

      // Regra do meio a meio: preço do lado mais caro.
      const price = Math.max(left!.prices[size], right!.prices[size]);
      const name = `Meio ${left!.name} / Meio ${right!.name}`;
      if (price !== item.price) {
        changed = true;
        messages.push(`O preço de "${name}" (${sizeLabel(size)}) mudou de ${item.price}$ para ${price}$.`);
      } else if (name !== item.name) {
        changed = true;
      }
      next.push({ ...item, price, name, leftHalf: left, rightHalf: right, needsBox: item.needsBox });
      continue;
    }

    const product = findProduct(products, item.id);
    if (!product || product.isActive === false) {
      changed = true;
      messages.push(`"${item.name}" já não está disponível e foi retirado do carrinho.`);
      continue;
    }
    const size = product.category !== 'PIZZAS' && !isValidPrice(product.prices?.[item.size]) ? 'UN' : item.size;
    const price = product.prices?.[size];
    if (!isValidPrice(price)) {
      changed = true;
      messages.push(
        product.category === 'PIZZAS'
          ? `"${product.name}" já não está disponível no tamanho ${sizeLabel(item.size)} e foi retirado do carrinho.`
          : `"${product.name}" já não está disponível e foi retirado do carrinho.`
      );
      continue;
    }
    if (price !== item.price) {
      changed = true;
      messages.push(
        product.category === 'PIZZAS'
          ? `O preço de "${product.name}" (${sizeLabel(size)}) mudou de ${item.price}$ para ${price}$.`
          : `O preço de "${product.name}" mudou de ${item.price}$ para ${price}$.`
      );
    } else if (product.name !== item.name || size !== item.size) {
      changed = true;
    }
    next.push({
      ...item,
      name: product.name,
      price,
      size,
      // Só pizzas podem ter caixa; preserva a escolha do cliente (pode ter desmarcado).
      needsBox: product.category === 'PIZZAS' ? item.needsBox : false,
    });
  }

  return { cart: next, messages, changed };
};

/**
 * Telefone de Cabo Verde: 7 dígitos (aceita espaços, hífenes e o indicativo +238 / 238 / 00238).
 * Devolve os 7 dígitos, ou null se não for válido.
 */
export const normalizeCvPhone = (raw: string | null | undefined): string | null => {
  let digits = String(raw ?? '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('00238')) digits = digits.slice(5);
  else if (digits.length === 10 && digits.startsWith('238')) digits = digits.slice(3);
  return /^[2-9]\d{6}$/.test(digits) ? digits : null;
};

/** Zona usada quando o cliente escolhe levantar na loja (taxa 0). */
export const PICKUP_ZONE: DeliveryZone = { id: 'retirada', name: 'Retirada (levantar na loja)', price: 0, time: '' };
