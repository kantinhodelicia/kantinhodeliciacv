
import React, { useState, useMemo, useEffect } from 'react';
import { Product } from '../types';
import { resolveSize, isValidPrice, sizeLabel } from '../utils/cart';
import { Target, Pizza, Search, Heart, Flame, Star, X, Coffee, ArrowRight, Expand } from 'lucide-react';

interface ExtendedProduct extends Product {
  isPopular?: boolean;
  isChefChoice?: boolean;
  image?: string;
}

interface ReviewRow {
  rating: number;
  comment?: string | null;
  author_name?: string | null;
  created_at: string;
}

interface Props {
  products: ExtendedProduct[];
  selectedSize: string;
  onSelect: (p: Product, s: string) => void;
  halfMode?: boolean;
  halfSelection?: { left?: Product; right?: Product };
  /** Resumo de avaliações por id de produto. */
  ratings?: Record<string, { avg: number; count: number }>;
  /** Envia uma avaliação; devolve mensagem de erro ou null em sucesso. */
  onSubmitReview?: (productId: string, rating: number, comment: string, name: string) => Promise<string | null>;
  /** Lista as avaliações de um produto. */
  fetchReviews?: (productId: string) => Promise<ReviewRow[]>;
}

interface FlyParticle {
  id: number;
  x: number;
  y: number;
  image?: string;
}

const SIZE_ORDER = ['PEQ', 'MEDIO', 'FAMILIAR'];
const SIZE_SHORT: Record<string, string> = { PEQ: 'P', MEDIO: 'M', FAMILIAR: 'F', UN: 'UN' };

/** Pesquisa sem distinguir maiúsculas nem acentos ("linguica" encontra "LINGUIÇA"). */
const normalize = (s: string) =>
  (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** Imagem do produto com alternativa quando não há foto ou a foto não carrega. */
const ProductImage: React.FC<{ src?: string; alt: string; drink?: boolean; className?: string }> = ({ src, alt, drink, className }) => {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [src]);
  if (!src || failed) {
    return (
      <div role="img" aria-label={`${alt} (sem foto)`} className={`${className || ''} bg-slate-900 flex flex-col items-center justify-center gap-2`}>
        {drink ? <Coffee className="w-12 h-12 text-slate-600" /> : <Pizza className="w-12 h-12 text-slate-600" />}
        <span className="text-xs font-bold text-slate-500 uppercase tracking-widest">Sem foto</span>
      </div>
    );
  }
  return <img src={src} alt={alt} loading="lazy" onError={() => setFailed(true)} className={className} />;
};

/** Cartão fantasma (shimmer) enquanto o cardápio ainda não tem produtos. */
const SkeletonCard: React.FC = () => (
  <div className="flex flex-col rounded-[36px] md:rounded-[44px] border border-white/5 glass overflow-hidden">
    <div className="skeleton aspect-[16/9] w-full" />
    <div className="p-5 md:p-8 flex flex-col gap-4">
      <div className="flex justify-between items-start gap-3">
        <div className="skeleton h-6 w-40 rounded-xl" />
        <div className="skeleton h-7 w-16 rounded-xl" />
      </div>
      <div className="skeleton h-4 w-full rounded-lg" />
      <div className="skeleton h-4 w-2/3 rounded-lg" />
      <div className="flex gap-2 pt-4 border-t border-white/5">
        <div className="skeleton h-9 w-9 rounded-xl" />
        <div className="skeleton h-9 w-9 rounded-xl" />
        <div className="skeleton h-9 w-9 rounded-xl" />
      </div>
    </div>
  </div>
);

const MenuList: React.FC<Props> = ({ products, selectedSize, onSelect, halfMode, halfSelection, ratings = {}, onSubmitReview, fetchReviews }) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(false);
  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('kd_favorites');
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [flyParticles, setFlyParticles] = useState<FlyParticle[]>([]);
  const [pressedId, setPressedId] = useState<string | null>(null);
  const [sizeNotice, setSizeNotice] = useState<string | null>(null);
  // Foto ampliada (lightbox) ao tocar na lupa do produto.
  const [lightbox, setLightbox] = useState<{ id: string; src: string; name: string } | null>(null);
  // Avaliações dentro da foto ampliada.
  const [reviews, setReviews] = useState<ReviewRow[]>([]);
  const [reviewsLoading, setReviewsLoading] = useState(false);
  const [myRating, setMyRating] = useState(0);
  const [myComment, setMyComment] = useState('');
  const [myName, setMyName] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewMsg, setReviewMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!lightbox || !fetchReviews) { setReviews([]); return; }
    setMyRating(0); setMyComment(''); setMyName(''); setReviewMsg(null);
    setReviewsLoading(true);
    let alive = true;
    fetchReviews(lightbox.id)
      .then(r => { if (alive) setReviews(r); })
      .finally(() => { if (alive) setReviewsLoading(false); });
    return () => { alive = false; };
  }, [lightbox, fetchReviews]);

  const handleSubmitReview = async () => {
    if (!lightbox || !onSubmitReview) return;
    if (myRating < 1) { setReviewMsg('Escolhe uma nota (1 a 5 estrelas).'); return; }
    setSubmittingReview(true);
    const err = await onSubmitReview(lightbox.id, myRating, myComment.trim(), myName.trim());
    setSubmittingReview(false);
    if (err) { setReviewMsg('Não foi possível enviar. Tenta de novo.'); return; }
    setReviewMsg('Obrigado pela tua avaliação! 🙌');
    setMyRating(0); setMyComment(''); setMyName('');
    if (fetchReviews) { const r = await fetchReviews(lightbox.id); setReviews(r); }
  };

  useEffect(() => {
    localStorage.setItem('kd_favorites', JSON.stringify(favorites));
  }, [favorites]);

  useEffect(() => {
    if (!sizeNotice) return;
    const t = setTimeout(() => setSizeNotice(null), 3500);
    return () => clearTimeout(t);
  }, [sizeNotice]);

  const toggleFavorite = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setFavorites(prev =>
      prev.includes(id) ? prev.filter(fid => fid !== id) : [...prev, id]
    );
  };

  const isPickingLeft = halfMode && !halfSelection?.left;
  const isPickingRight = halfMode && halfSelection?.left && !halfSelection?.right;

  const filteredProducts = useMemo(() => {
    const q = normalize(searchTerm);
    return products.filter(p => {
      const matchesSearch = !q || normalize(p.name).includes(q) || normalize(p.description).includes(q);
      const matchesFavorite = showFavoritesOnly ? favorites.includes(p.id) : true;
      return matchesSearch && matchesFavorite;
    });
  }, [products, searchTerm, showFavoritesOnly, favorites]);

  const highlights = useMemo(() => {
    return products.filter(p => (p.isPopular || p.isChefChoice) && p.isActive !== false).slice(0, 4);
  }, [products]);

  const favoritesInList = useMemo(() => products.filter(p => favorites.includes(p.id)).length, [products, favorites]);

  const handleProductSelect = (e: React.MouseEvent, p: ExtendedProduct) => {
    if (p.isActive === false) return;

    const sizeToUse = resolveSize(p, selectedSize);
    if (!sizeToUse) {
      const others = SIZE_ORDER.filter(s => isValidPrice(p.prices?.[s])).map(sizeLabel);
      setSizeNotice(
        p.category === 'PIZZAS'
          ? `${p.name} não está disponível no tamanho ${sizeLabel(selectedSize)}.` + (others.length ? ' Disponível em: ' + others.join(', ') + '.' : '')
          : `${p.name} está indisponível de momento.`
      );
      return;
    }
    setSizeNotice(null);

    if (halfMode) {
      setPressedId(p.id);
      setTimeout(() => setPressedId(null), 300);
      onSelect(p, sizeToUse);
    } else {
      triggerFlyAnimation(e.clientX, e.clientY, p.image);
      onSelect(p, sizeToUse);
    }
  };

  const triggerFlyAnimation = (x: number, y: number, image?: string) => {
    const newParticle = { id: Date.now(), x, y, image };
    setFlyParticles(prev => [...prev, newParticle]);
    setTimeout(() => {
      setFlyParticles(prev => prev.filter(pt => pt.id !== newParticle.id));
    }, 950);
  };

  return (
    <div className="space-y-8 md:space-y-12 relative">
      {/* Barra de Pesquisa */}
      <div className="flex gap-3 animate-in slide-in-from-top-4 duration-700">
        <div className="relative flex-1 min-w-0">
          <div className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none">
            <Search className="w-5 h-5" />
          </div>
          <input
            type="search"
            aria-label="Pesquisar no cardápio"
            placeholder="Pesquisar..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full glass rounded-[28px] min-h-[56px] py-4 pl-13 pr-12 text-base text-white focus:outline-none focus:border-red-500/50 transition-all font-medium shadow-2xl placeholder:text-slate-500 [&::-webkit-search-cancel-button]:hidden"
            style={{ paddingLeft: '3.25rem' }}
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              aria-label="Limpar pesquisa"
              className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
        <button
          onClick={() => setShowFavoritesOnly(!showFavoritesOnly)}
          aria-pressed={showFavoritesOnly}
          aria-label={showFavoritesOnly ? 'Mostrar todos os produtos' : 'Mostrar só favoritos'}
          className={`min-w-[56px] min-h-[56px] px-4 rounded-[28px] border transition-all duration-500 flex items-center justify-center gap-2 ${
            showFavoritesOnly ? 'bg-red-600 border-red-500 text-white' : 'glass border-white/5 text-slate-400 hover:text-red-500'
          }`}
        >
          <Heart className={`w-6 h-6 ${showFavoritesOnly ? 'fill-current' : ''}`} />
        </button>
      </div>

      {sizeNotice && (
        <div role="status" className="bg-amber-500/10 border border-amber-500/30 rounded-2xl px-4 py-3 text-sm font-bold text-amber-300">
          {sizeNotice}
        </div>
      )}

      {!searchTerm && !showFavoritesOnly && highlights.length > 0 && (
        <div className="space-y-4 md:space-y-6">
           <h4 className="text-xs font-black text-slate-400 uppercase tracking-[0.3em] ml-2 flex items-center gap-3">
              <Star className="w-4 h-4 text-yellow-500 fill-current" /> Sugestões do Chef
           </h4>
           <div className="flex gap-4 overflow-x-auto pb-4 scrollbar-hide snap-x px-1">
              {highlights.map(p => {
                const hs = resolveSize(p, selectedSize);
                const isDrink = p.category !== 'PIZZAS';
                return (
                <button
                  type="button"
                  key={`h-${p.id}`}
                  onClick={(e) => handleProductSelect(e, p)}
                  aria-label={`${p.name}` + (hs ? '' : ', indisponível no tamanho ' + sizeLabel(selectedSize))}
                  className={`min-w-[240px] md:min-w-[300px] snap-center relative aspect-[16/10] rounded-[32px] overflow-hidden group text-left shadow-2xl transition-transform active:scale-95 ${hs ? '' : 'opacity-70'}`}
                >
                   <ProductImage src={p.image} alt={p.name} drink={isDrink} className="absolute inset-0 w-full h-full object-cover group-hover:scale-110 transition-all duration-700" />
                   <div className="absolute inset-0 bg-gradient-to-t from-black via-black/30 to-transparent" />
                   <div className="absolute inset-0 bg-gradient-to-t from-orange-950/30 via-transparent to-amber-500/5 pointer-events-none mix-blend-soft-light" />
                   <div className="absolute bottom-5 left-5 right-5">
                      <h5 className="text-xl font-black text-white uppercase tracking-tight leading-none mb-1">{p.name}</h5>
                      {hs ? (
                        <p className="text-sm font-black text-red-500">
                          {p.prices[hs]}$ <span className="text-xs text-white/70 font-bold">{isDrink ? '' : sizeLabel(hs)}</span>
                        </p>
                      ) : (
                        <p className="text-xs font-black text-amber-300 uppercase tracking-wider">Indisponível em {sizeLabel(selectedSize)}</p>
                      )}
                   </div>
                </button>
                );
              })}
           </div>
        </div>
      )}

      {halfMode && (isPickingLeft || isPickingRight) && (
        <div className="bg-red-600 p-6 md:p-8 rounded-[32px] flex items-center justify-between animate-in zoom-in shadow-2xl">
          <div className="flex items-center gap-4">
            <Target className="w-8 h-8 text-white animate-pulse flex-shrink-0" />
            <div>
              <p className="text-xs font-black text-white/70 uppercase tracking-widest">Meio a meio · tamanho {sizeLabel(selectedSize)}</p>
              <h4 className="text-lg md:text-xl font-black text-white uppercase">Escolha o {isPickingLeft ? 'lado esquerdo' : 'lado direito'}</h4>
              <p className="text-xs font-medium text-white/80 mt-1">O preço é o do lado mais caro.</p>
            </div>
          </div>
        </div>
      )}

      {/* Grid de Produtos */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 md:gap-8 pb-12">
        {products.length === 0 && !searchTerm && !showFavoritesOnly && (
          <>
            {Array.from({ length: 4 }).map((_, i) => <SkeletonCard key={`sk-${i}`} />)}
          </>
        )}
        {filteredProducts.length === 0 && (products.length > 0 || !!searchTerm || showFavoritesOnly) && (
          <div className="md:col-span-2 py-12 px-6 flex flex-col items-center text-center border-2 border-dashed border-slate-800 rounded-[32px]">
            {showFavoritesOnly ? <Heart className="w-10 h-10 text-slate-700 mb-4" /> : <Search className="w-10 h-10 text-slate-700 mb-4" />}
            <p className="text-slate-200 font-black text-base">
              {showFavoritesOnly
                ? (favoritesInList === 0 ? 'Ainda não tem favoritos aqui' : 'Nenhum favorito corresponde à pesquisa')
                : 'Nenhum produto encontrado'}
            </p>
            <p className="text-sm text-slate-400 mt-2">
              {showFavoritesOnly ? 'Toque no coração de um produto para o guardar nos favoritos.' : 'Tente outro nome ou ingrediente.'}
            </p>
            {(searchTerm || showFavoritesOnly) && (
              <button
                onClick={() => { setSearchTerm(''); setShowFavoritesOnly(false); }}
                className="mt-5 min-h-[44px] px-5 rounded-2xl bg-slate-800 hover:bg-red-600 text-white text-xs font-black uppercase tracking-widest transition-all"
              >
                Ver todo o cardápio
              </button>
            )}
          </div>
        )}
        {filteredProducts.map((p) => {
          const isDrink = p.category !== 'PIZZAS';
          const sizeToUse = resolveSize(p, selectedSize);
          const sizeUnavailable = !sizeToUse;
          const price = sizeToUse ? p.prices[sizeToUse] : undefined;
          const rating = ratings[String(p.id)];

          const isActive = p.isActive !== false;
          const isFav = favorites.includes(p.id);
          const isSelected = (halfMode && (halfSelection?.left?.id === p.id || halfSelection?.right?.id === p.id));
          const canOrder = isActive && !sizeUnavailable;
          const otherSizes = SIZE_ORDER.filter(s => isValidPrice(p.prices?.[s]));

          return (
            <div
              key={p.id}
              data-product-id={p.id}
              onClick={(e) => isActive && handleProductSelect(e, p)}
              className={`group relative flex flex-col rounded-[36px] md:rounded-[44px] border transition-all duration-500 overflow-hidden ${
                !isActive ? 'opacity-60 grayscale' : sizeUnavailable ? 'opacity-80 cursor-pointer' : 'cursor-pointer hover:shadow-[0_40px_80px_-20px_rgba(0,0,0,0.8)] shadow-2xl'
              } ${isSelected ? 'border-red-600 bg-red-600/10' : 'border-white/5 glass'} ${pressedId === p.id ? 'scale-[0.98]' : ''}`}
            >
              <div className="relative aspect-[16/9] overflow-hidden">
                 <ProductImage src={p.image} alt={p.name} drink={isDrink} className={`w-full h-full object-cover transition-transform duration-700 ${canOrder ? 'group-hover:scale-105' : ''}`} />
                 <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-transparent to-transparent opacity-80" />
                 {/* Tom quente subtil para um look coerente e apetitoso em todas as fotos */}
                 <div className="absolute inset-0 bg-gradient-to-t from-orange-950/25 via-transparent to-amber-500/5 pointer-events-none mix-blend-soft-light" />
                 <button
                   onClick={(e) => toggleFavorite(e, p.id)}
                   aria-pressed={isFav}
                   aria-label={isFav ? `Remover ${p.name} dos favoritos` : `Adicionar ${p.name} aos favoritos`}
                   className="absolute top-3 right-3 min-w-[48px] min-h-[48px] flex items-center justify-center bg-black/50 backdrop-blur-xl rounded-2xl border border-white/10 text-white hover:text-red-500 transition-all z-10"
                 >
                    <Heart className={`w-5 h-5 ${isFav ? 'fill-current text-red-500' : ''}`} />
                 </button>
                 {p.image && (
                   <button
                     onClick={(e) => { e.stopPropagation(); setLightbox({ id: String(p.id), src: p.image!, name: p.name }); }}
                     aria-label={`Ver foto de ${p.name}`}
                     className="absolute bottom-3 right-3 min-w-[48px] min-h-[48px] flex items-center justify-center bg-black/50 backdrop-blur-xl rounded-2xl border border-white/10 text-white hover:text-orange-400 transition-all z-10"
                   >
                      <Expand className="w-5 h-5" />
                   </button>
                 )}
                 <div className="absolute bottom-4 left-5 flex gap-2 flex-wrap">
                    {p.isPopular && <div className="bg-gradient-to-r from-amber-500 via-orange-500 to-red-600 px-3 py-1 rounded-lg text-xs font-black uppercase text-white shadow-lg shadow-orange-900/30"><Flame className="w-3.5 h-3.5 inline mr-1" /> Hot</div>}
                    {p.isChefChoice && <div className="bg-slate-800 border border-blue-500/40 px-3 py-1 rounded-lg text-xs font-black uppercase text-blue-300 shadow-lg"><Star className="w-3.5 h-3.5 inline mr-1" /> Elite</div>}
                 </div>
                 {!isActive && (
                   <div className="absolute top-3 left-3 bg-slate-950/90 border border-red-500/40 text-red-400 px-3 py-1.5 rounded-xl text-xs font-black uppercase tracking-widest">
                     Esgotado
                   </div>
                 )}
                 {isActive && sizeUnavailable && (
                   <div className="absolute top-3 left-3 bg-slate-950/90 border border-amber-500/40 text-amber-300 px-3 py-1.5 rounded-xl text-xs font-black uppercase tracking-widest">
                     Sem tamanho {SIZE_SHORT[selectedSize] || selectedSize}
                   </div>
                 )}
              </div>

              <div className="p-5 md:p-8 flex flex-col flex-1">
                <div className="flex justify-between items-start gap-3 mb-3">
                  <h3 className="text-xl md:text-2xl font-black text-white tracking-tight uppercase leading-tight min-w-0 break-words">{p.name}</h3>
                  <div className="text-right flex-shrink-0">
                     {price !== undefined ? (
                       <>
                         <p className="text-2xl md:text-3xl font-black tracking-tighter"><span className="text-brand">{price}</span><span className="text-red-600">$</span></p>
                         <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mt-0.5">{isDrink ? 'unidade' : sizeLabel(sizeToUse!)}</p>
                       </>
                     ) : (
                       <p className="text-sm font-black text-amber-300 uppercase tracking-wider max-w-[120px]">Indisponível</p>
                     )}
                  </div>
                </div>
                {rating && rating.count > 0 && (
                  <div className="flex items-center gap-1.5 mb-3 -mt-1">
                    <Star className="w-4 h-4 text-yellow-500 fill-current" />
                    <span className="text-sm font-black text-slate-200">{rating.avg.toFixed(1)}</span>
                    <span className="text-xs font-medium text-slate-500">({rating.count})</span>
                  </div>
                )}
                <p className="text-sm text-slate-400 font-medium leading-relaxed mb-5 flex-1">{p.description}</p>
                {isActive && sizeUnavailable && p.category === 'PIZZAS' && otherSizes.length > 0 && (
                  <p className="text-sm font-bold text-amber-300 mb-4">
                    Não há no tamanho {sizeLabel(selectedSize)}. Disponível em: {otherSizes.map(sizeLabel).join(', ')}.
                  </p>
                )}
                {!isActive && (
                  <p className="text-sm font-bold text-red-400 mb-4">Esgotado de momento.</p>
                )}
                <div className="flex items-center justify-between pt-4 border-t border-white/5">
                   <div className="flex gap-2" aria-label="Tamanhos disponíveis">
                      {!isDrink && SIZE_ORDER.map(s => {
                        const has = isValidPrice(p.prices?.[s]);
                        const current = selectedSize === s;
                        return (
                        <div
                          key={s}
                          title={`${sizeLabel(s)}${has ? '' : ': indisponível'}`}
                          aria-label={`${sizeLabel(s)}${has ? '' : ': indisponível'}`}
                          className={`w-9 h-9 rounded-xl flex items-center justify-center text-xs font-black border transition-all ${
                            !has
                              ? 'bg-slate-900 border-slate-800 text-slate-600 line-through'
                              : current
                                ? 'bg-brand border-orange-500/60 text-white shadow-lg shadow-orange-900/30'
                                : 'bg-slate-800 border-slate-700 text-slate-300'
                          }`}
                        >
                          {SIZE_SHORT[s]}
                        </div>
                        );
                      })}
                      {isDrink && (
                        <div className="h-9 px-3 rounded-xl flex items-center justify-center text-xs font-black border bg-slate-800 border-slate-700 text-slate-300">Unidade</div>
                      )}
                   </div>
                   {!halfMode && canOrder && (
                     <span className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.15em] text-slate-500 group-hover:text-orange-400 transition-colors" aria-hidden="true">
                       Toque para adicionar
                       <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                     </span>
                   )}
                   {!halfMode && isActive && sizeUnavailable && (
                     <span className="text-xs font-black uppercase tracking-wider text-amber-300">Escolha outro tamanho</span>
                   )}
                   {halfMode && canOrder && (
                     <span className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.15em] text-slate-500 group-hover:text-orange-400 transition-colors" aria-hidden="true">
                       Escolher metade
                       <Target className="w-3.5 h-3.5" />
                     </span>
                   )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {flyParticles.map(pt => (
        <div key={pt.id} className="fixed pointer-events-none z-[1000] animate-fly-to-cart" style={{ left: pt.x, top: pt.y }}>
          <div className="w-24 h-24 rounded-full overflow-hidden border-4 border-white shadow-[0_20px_50px_rgba(0,0,0,0.5)] bg-slate-900">
            <ProductImage src={pt.image} alt="" className="w-full h-full object-cover" />
          </div>
        </div>
      ))}

      {/* Foto ampliada + avaliações */}
      {lightbox && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${lightbox.name} — foto e avaliações`}
          onClick={() => setLightbox(null)}
          className="fixed inset-0 z-[1100] bg-black/90 backdrop-blur-sm flex items-start sm:items-center justify-center p-3 sm:p-6 overflow-y-auto animate-in fade-in duration-200"
        >
          <button
            onClick={() => setLightbox(null)}
            aria-label="Fechar"
            className="fixed top-5 right-5 min-w-[48px] min-h-[48px] flex items-center justify-center rounded-2xl bg-white/10 text-white hover:bg-white/20 transition-all z-10"
          >
            <X className="w-6 h-6" />
          </button>

          <div className="w-full max-w-2xl my-auto" onClick={(e) => e.stopPropagation()}>
            <img src={lightbox.src} alt={lightbox.name} className="w-full max-h-[45vh] object-contain rounded-[28px] shadow-2xl" />
            <h3 className="mt-4 text-center text-lg font-black text-white uppercase tracking-tight">{lightbox.name}</h3>

            {/* Resumo das avaliações */}
            {(() => {
              const r = ratings[lightbox.id];
              if (!r || r.count === 0) {
                return <p className="mt-2 text-center text-xs font-medium text-slate-400">Ainda sem avaliações. Sê o primeiro!</p>;
              }
              return (
                <div className="mt-2 flex items-center justify-center gap-2">
                  <div className="flex">
                    {[1, 2, 3, 4, 5].map(n => (
                      <Star key={n} className={`w-4 h-4 ${n <= Math.round(r.avg) ? 'text-yellow-500 fill-current' : 'text-slate-600'}`} />
                    ))}
                  </div>
                  <span className="text-sm font-black text-white">{r.avg.toFixed(1)}</span>
                  <span className="text-xs text-slate-400">({r.count})</span>
                </div>
              );
            })()}

            {/* Deixar avaliação */}
            {onSubmitReview && (
              <div className="mt-5 glass border border-white/10 rounded-[24px] p-5">
                <p className="text-xs font-black text-slate-300 uppercase tracking-widest mb-3">Deixa a tua avaliação</p>
                <div className="flex items-center gap-1 mb-3" role="radiogroup" aria-label="Nota em estrelas">
                  {[1, 2, 3, 4, 5].map(n => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setMyRating(n)}
                      aria-label={`${n} ${n > 1 ? 'estrelas' : 'estrela'}`}
                      aria-pressed={myRating === n}
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center"
                    >
                      <Star className={`w-7 h-7 transition-colors ${n <= myRating ? 'text-yellow-500 fill-current' : 'text-slate-600 hover:text-yellow-500/60'}`} />
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={myName}
                  onChange={(e) => setMyName(e.target.value)}
                  placeholder="O teu nome (opcional)"
                  maxLength={60}
                  className="w-full mb-2 bg-slate-900/60 border border-slate-700 rounded-2xl min-h-[44px] px-4 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-orange-500/50"
                />
                <textarea
                  value={myComment}
                  onChange={(e) => setMyComment(e.target.value)}
                  placeholder="Um comentário (opcional)"
                  maxLength={400}
                  rows={2}
                  className="w-full bg-slate-900/60 border border-slate-700 rounded-2xl p-3 text-sm text-white placeholder:text-slate-500 resize-none focus:outline-none focus:border-orange-500/50"
                />
                {reviewMsg && <p className="mt-2 text-xs font-bold text-amber-300">{reviewMsg}</p>}
                <button
                  onClick={handleSubmitReview}
                  disabled={submittingReview}
                  className="mt-3 w-full btn-brand min-h-[48px] rounded-2xl text-white text-xs font-black uppercase tracking-widest shadow-lg shadow-orange-900/30 active:scale-[0.98] transition-all disabled:opacity-60"
                >
                  {submittingReview ? 'A enviar…' : 'Enviar avaliação'}
                </button>
              </div>
            )}

            {/* Lista de avaliações */}
            <div className="mt-5 space-y-3 pb-6">
              {reviewsLoading ? (
                <p className="text-center text-xs text-slate-500">A carregar avaliações…</p>
              ) : (
                reviews.map((rv, i) => (
                  <div key={i} className="glass border border-white/5 rounded-2xl p-4">
                    <div className="flex items-center justify-between mb-1">
                      <div className="flex">
                        {[1, 2, 3, 4, 5].map(n => (
                          <Star key={n} className={`w-3.5 h-3.5 ${n <= rv.rating ? 'text-yellow-500 fill-current' : 'text-slate-600'}`} />
                        ))}
                      </div>
                      <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">{rv.author_name || 'Cliente'}</span>
                    </div>
                    {rv.comment && <p className="text-sm text-slate-300 font-medium leading-snug">{rv.comment}</p>}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default React.memo(MenuList);
