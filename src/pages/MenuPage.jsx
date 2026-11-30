import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import axios from 'axios';
import toast from 'react-hot-toast';
import useCartStore from '../store/cartStore';
import useCustomerStore, { useCustomerStoreHydrated } from '../store/customerStore';
import CartDrawer from '../components/menu/CartDrawer';
import ItemModal from '../components/menu/ItemModal';
import WaiterButton from '../components/menu/WaiterButton';
import CustomerSignIn from '../components/menu/CustomerSignIn';

function parseComboItems(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  try { return JSON.parse(raw); } catch { return []; }
}

export default function MenuPage() {
  const { slug, tableId } = useParams();
  const navigate = useNavigate();

  const [activeCategory,    setActiveCategory]  = useState(null);
  const [selectedItem,      setSelectedItem]     = useState(null);
  const [variantItem,       setVariantItem]      = useState(null);   // dish whose size is being chosen
  const [cartOpen,          setCartOpen]         = useState(false);
  const [searchQuery,       setSearchQuery]      = useState('');
  const [vegOnly,           setVegOnly]          = useState(false);
  const [showSignIn,        setShowSignIn]       = useState(false);
  const [highlightedItemId] = useState(null);

  const categoryRefs = useRef({});
  const stickyRef    = useRef(null);   // search + category bar (sticks to the top)

  // Highlight the category you are reading as you scroll
  useEffect(() => {
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const limit = (stickyRef.current?.offsetHeight || 0) + 24;
        let current = null;
        for (const [id, el] of Object.entries(categoryRefs.current)) {
          if (el && el.getBoundingClientRect().top <= limit) current = id;
        }
        if (current !== null) setActiveCategory(prev => (String(prev) === String(current) ? prev : Number(current)));
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); cancelAnimationFrame(raf); };
  }, []);
  const { addItem, getItemCount, getTotal, setTableContext, updateQuantity } = useCartStore();
  const cartItems = useCartStore(s => s.items);
  const qtyOf = (id) => cartItems.find(i => i.id === id)?.quantity || 0;
  const { customer, isLoggedIn } = useCustomerStore();
  const isHydrated = useCustomerStoreHydrated(); // true once customerStore has loaded from localStorage

  const { data: paymentSettings } = useQuery({
    queryKey: ['public-payment', slug, tableId],
    queryFn:  () => axios.get(`/api/v1/restaurant/public/${slug}${tableId ? `?table=${tableId}` : ''}`).then(r => r.data.data),
    staleTime: 10 * 60 * 1000,
  });
  const upiId        = paymentSettings?.upi_id      || null;
  const tableUpiOnly = paymentSettings?.tableUpiOnly || false;

  // Sizes (Half / Full …) per dish — empty for restaurants that don't use them
  const { data: variantMap = {} } = useQuery({
    queryKey: ['variants', slug],
    queryFn:  () => axios.get(`/api/v1/menu-variants/public/${slug}`).then(r => r.data.data || {}).catch(() => ({})),
    staleTime: 60 * 1000,
  });

  // Top sellers — only returns items when the restaurant owner switched recommendations on
  const { data: recData } = useQuery({
    queryKey: ['recs', slug],
    queryFn:  () => axios.get(`/api/v1/storefront/recommendations/${slug}`).then(r => r.data.data).catch(() => ({ enabled: false, items: [] })),
    staleTime: 5 * 60 * 1000,
  });

  const { data, isLoading, error } = useQuery({
    queryKey: ['menu', slug],
    queryFn:  () => axios.get(`/api/v1/menu-items/public?restaurantSlug=${slug}`).then(r => r.data.data),
    staleTime: 5 * 60 * 1000,
  });

  useEffect(() => {
    if (data && tableId) setTableContext(data.restaurant.id, tableId);
    if (data?.menu?.length) setActiveCategory(data.menu[0].id);
    // Only decide whether to show the sign-in sheet AFTER the customer store
    // has finished hydrating from localStorage. Without this guard, isLoggedIn()
    // can momentarily return false on first render (before hydration completes),
    // incorrectly showing the sign-in sheet to an already-signed-in customer —
    // e.g. when navigating back from the order tracking page.
    if (data && isHydrated && !isLoggedIn()) setShowSignIn(true);
  }, [data, isHydrated]);

  const filteredMenu = data?.menu?.map(cat => ({
    ...cat,
    items: cat.items.filter(item => {
      const matchSearch = !searchQuery || item.name_en.toLowerCase().includes(searchQuery.toLowerCase());
      const matchVeg    = !vegOnly || item.is_veg;
      return matchSearch && matchVeg;
    }).sort((a, b) => {
      // Available items first, sold out items pushed to the bottom
      if (a.is_available === b.is_available) return 0;
      return a.is_available ? -1 : 1;
    }),
  })).filter(cat => cat.items.length > 0);

  const itemCount = getItemCount();
  const total     = getTotal();

  if (isLoading) return (
    <div className="min-h-screen bg-[#0F0F0F] px-4 pt-10 animate-pulse">
      <div className="h-20 w-20 rounded-3xl bg-white/10 mx-auto mb-4" />
      <div className="h-8 w-48 bg-white/10 rounded-xl mx-auto mb-8" />
      {[1, 2, 3].map(i => <div key={i} className="h-28 bg-white/5 rounded-2xl mb-3" />)}
    </div>
  );

  if (error) return (
    <div className="min-h-screen bg-[#0F0F0F] flex items-center justify-center text-center px-4">
      <div>
        <div className="text-5xl mb-4">😕</div>
        <h2 className="text-white text-xl font-bold mb-2">Oops!</h2>
        <p className="text-white/50 text-sm">Could not load menu. Please scan QR again.</p>
      </div>
    </div>
  );

  const { restaurant } = data;
  const menu = data.menu.map(c => ({ ...c, items: (c.items || []).map(i => ({ ...i, variants: variantMap[i.id] || [] })) }));

  // Dishes with sizes open a size picker; everything else adds straight away
  const quickAdd = (item) => {
    if (item.variants?.length) { setSelectedItem(null); setVariantItem(item); return; }
    addItem(item);
    toast.success(`${item.name_en} added!`, { duration: 1500 });
  };
  const addVariant = (item, v) => {
    addItem({ ...item, id: `${item.id}#${v.id}`, menuItemId: item.id, variantId: v.id,
              name_en: `${item.name_en} (${v.label})`, price: v.price, discounted_price: null, variants: undefined });
    toast.success(`${item.name_en} (${v.label}) added!`, { duration: 1500 });
  };
  // Scroll so the category heading sits just BELOW the sticky bar (otherwise the first dishes hide under it)
  const scrollToCategory = (id) => {
    const el = categoryRefs.current[id];
    if (!el) return;
    setActiveCategory(id);
    const bar = stickyRef.current?.offsetHeight || 0;
    const y = el.getBoundingClientRect().top + window.scrollY - bar - 12;
    window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
  };

  const renderAdd = (item, isAvailable) => {
    if (!isAvailable) return <span className="text-white/40 text-[11px] font-bold bg-white/5 px-3 h-8 rounded-full flex items-center">Sold out</span>;
    const q = item.variants?.length ? 0 : qtyOf(item.id);
    return q > 0 ? (
      <div onClick={e => e.stopPropagation()} className="flex items-center bg-[#e94560] rounded-full shadow-lg shadow-[#e94560]/30 h-8">
        <button className="w-8 h-8 text-white text-lg font-black leading-none" onClick={() => updateQuantity(item.id, q - 1)}>−</button>
        <span className="text-white text-sm font-black w-5 text-center">{q}</span>
        <button className="w-8 h-8 text-white text-lg font-black leading-none" onClick={() => addItem(item)}>+</button>
      </div>
    ) : (
      <button onClick={e => { e.stopPropagation(); quickAdd(item); }}
        className="px-6 h-8 bg-[#1a1a1a] border border-[#e94560]/60 text-[#e94560] text-xs font-black rounded-full shadow-md active:scale-95 transition">
        {item.variants?.length ? (shownQty(item) > 0 ? `ADD · ${shownQty(item)}` : 'ADD ▾') : 'ADD'}
      </button>
    );
  };
  const shownQty = (item) => item.variants?.length
    ? cartItems.filter(i => i.menuItemId === item.id).reduce((s, i) => s + i.quantity, 0)
    : qtyOf(item.id);

  return (
    <div className="min-h-screen bg-[#0F0F0F] text-white">

      {/* Header */}
      <div className="relative overflow-hidden">
        {restaurant.logo_url && (
          <img src={restaurant.logo_url} alt="" aria-hidden
            className="absolute inset-0 w-full h-full object-cover opacity-20 blur-2xl scale-125" />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-[#e94560]/15 via-[#1a1a2e]/60 to-[#0F0F0F]" />
        <div className="relative px-5 pt-7 pb-5 flex flex-col items-center text-center">
          <div className="w-[72px] h-[72px] rounded-[22px] p-[2.5px] bg-gradient-to-br from-[#e94560] to-[#ff9a8b] shadow-xl shadow-[#e94560]/25">
            {restaurant.logo_url ? (
              <img src={restaurant.logo_url} alt={restaurant.name} className="w-full h-full rounded-[19.5px] object-cover bg-[#111]" />
            ) : (
              <div className="w-full h-full rounded-[19.5px] bg-[#111] flex items-center justify-center text-3xl font-black text-[#e94560]">
                {restaurant.name?.[0]?.toUpperCase()}
              </div>
            )}
          </div>
          <h1 className="text-2xl font-black tracking-tight mt-3 leading-tight">{restaurant.name}</h1>
          <div className="mt-3 flex items-center justify-center gap-2 flex-wrap">
            {tableId && (
              <span className="inline-flex items-center gap-1.5 bg-white/10 px-3 py-1.5 rounded-full text-xs font-semibold text-white/85">
                <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse" />
                Table {tableId}
              </span>
            )}
            {isLoggedIn() ? (
              <>
                <span className="inline-flex items-center gap-1 bg-white/5 border border-white/10 px-3 py-1.5 rounded-full text-xs text-white/60 max-w-[140px] truncate">
                  👤 {customer?.name}
                </span>
                <button onClick={() => navigate('/my-orders/' + slug)}
                  className="inline-flex items-center gap-1 bg-[#e94560]/15 border border-[#e94560]/30 text-[#e94560] px-3 py-1.5 rounded-full text-xs font-semibold">
                  📋 My Orders
                </button>
              </>
            ) : (
              <button onClick={() => setShowSignIn(true)}
                className="inline-flex items-center gap-1 bg-white/5 border border-white/10 text-white/50 px-3 py-1.5 rounded-full text-xs">
                Sign in to track orders →
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Most loved — only when the owner enabled recommendations */}
      {recData?.enabled && recData.items?.length > 0 && !searchQuery && !vegOnly && (
        <section className="px-4 mb-2">
          <div className="flex items-baseline gap-2 mb-3">
            <h2 className="text-lg font-black">🔥 Most loved here</h2>
            <span className="text-xs text-white/30">Top sellers this month</span>
          </div>
          <div className="flex gap-3 overflow-x-auto no-scrollbar pb-2 -mx-4 px-4 snap-x">
            {recData.items.map((r, idx) => {
              const full = menu.flatMap(c => c.items).find(i => i.id === r.id) || { ...r, variants: variantMap[r.id] || [] };
              const dp = Number(full.discounted_price), p = Number(full.price);
              const price = dp > 0 && dp < p ? dp : p;
              const q = full.variants?.length ? 0 : qtyOf(full.id);
              return (
                <div key={r.id} onClick={() => setSelectedItem(full)}
                  className="snap-start flex-shrink-0 w-40 bg-white/5 border border-white/10 rounded-2xl overflow-hidden cursor-pointer active:scale-[0.98] transition-transform">
                  <div className="relative h-28 bg-white/5">
                    {full.image_url
                      ? <img src={full.image_url} alt={full.name_en} className="w-full h-full object-cover" />
                      : <div className="w-full h-full flex items-center justify-center text-4xl">🍽</div>}
                    <span className="absolute top-2 left-2 bg-[#e94560] text-white text-[10px] font-black px-2 py-0.5 rounded-full shadow">
                      {idx === 0 ? '👑 #1' : `#${idx + 1}`}
                    </span>
                  </div>
                  <div className="p-3">
                    <p className="font-bold text-sm leading-tight line-clamp-1">{full.name_en}</p>
                    <div className="flex items-center justify-between mt-2">
                      <span className="font-black text-[#e94560]">₹{price}</span>
                      {q > 0 ? (
                        <div className="flex items-center gap-2 bg-[#e94560] rounded-full px-1" onClick={e => e.stopPropagation()}>
                          <button className="w-6 h-6 text-white font-black" onClick={() => updateQuantity(full.id, q - 1)}>−</button>
                          <span className="text-white text-xs font-black">{q}</span>
                          <button className="w-6 h-6 text-white font-black" onClick={() => addItem(full)}>+</button>
                        </div>
                      ) : (
                        <button onClick={e => { e.stopPropagation(); quickAdd(full); }}
                          className="px-3 h-7 rounded-full bg-[#e94560]/15 border border-[#e94560]/40 text-[#e94560] text-xs font-black">ADD</button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Search + Veg filter + Category pills */}
      <div ref={stickyRef} className="sticky top-0 z-30 bg-[#0F0F0F]/95 backdrop-blur-xl px-4 py-3 border-b border-white/5">
        <div className="flex gap-2 items-center">
          <div className="flex-1 relative">
            <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input
              type="text"
              placeholder="Search dishes..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full bg-white/5 border border-white/10 rounded-xl pl-9 pr-4 py-2.5 text-sm text-white placeholder-white/30 focus:outline-none focus:border-[#e94560]/60 transition-colors"
            />
          </div>
          <button
            onClick={() => setVegOnly(!vegOnly)}
            className={`flex items-center gap-1.5 px-3 py-2.5 rounded-xl border text-xs font-semibold transition-all ${
              vegOnly ? 'bg-green-500/20 border-green-500/50 text-green-400' : 'border-white/10 text-white/50'
            }`}
          >
            <span className="w-3 h-3 rounded-sm border-2 border-current" /> Veg
          </button>
        </div>
        {menu.some(c => c.image_url) ? (
          /* Photo rail — equal-width tiles so every circle and label lines up */
          <div className="flex gap-3 mt-2 overflow-x-auto no-scrollbar pt-2 pb-1 px-1 -mx-1">
            {menu.map(cat => {
              const on = activeCategory === cat.id;
              return (
                <button key={cat.id}
                  onClick={() => {
                    scrollToCategory(cat.id);
                  }}
                  className="flex-shrink-0 w-[76px] flex flex-col items-center">
                  <span className={`block w-[68px] h-[68px] rounded-full overflow-hidden transition-all ${
                    on ? 'ring-[3px] ring-[#e94560] ring-offset-2 ring-offset-[#0F0F0F]' : 'ring-1 ring-white/10'
                  }`}>
                    {cat.image_url
                      ? <img src={cat.image_url} alt={cat.name_en} className="w-full h-full object-cover" loading="lazy" />
                      : <span className="w-full h-full flex items-center justify-center text-2xl font-black text-[#e94560]/80 bg-gradient-to-br from-[#e94560]/15 to-white/5">
                          {cat.name_en?.[0]?.toUpperCase()}
                        </span>}
                  </span>
                  <span className={`mt-2 h-8 text-[11px] leading-4 text-center line-clamp-2 font-semibold w-full ${on ? 'text-[#e94560]' : 'text-white/60'}`}>
                    {cat.name_en}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="flex gap-2 mt-3 overflow-x-auto no-scrollbar pb-1">
            {menu.map(cat => {
              const on = activeCategory === cat.id;
              return (
                <button key={cat.id}
                  onClick={() => {
                    scrollToCategory(cat.id);
                  }}
                  className={`flex-shrink-0 h-9 px-4 rounded-full text-xs font-bold whitespace-nowrap transition-all ${
                    on ? 'bg-[#e94560] text-white shadow-lg shadow-[#e94560]/25' : 'bg-white/5 border border-white/10 text-white/65'
                  }`}>
                  {cat.name_en}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Menu items */}
      <div className="px-4 pb-40 space-y-10 mt-6">
        {filteredMenu?.length === 0 && (
          <div className="text-center py-20 text-white/30">
            <div className="text-4xl mb-3">🔍</div>
            <p>No dishes found</p>
          </div>
        )}

        {filteredMenu?.map((cat, ci) => (
          <motion.section
            key={cat.id}
            ref={el => categoryRefs.current[cat.id] = el}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: ci * 0.05 }}
          >
            <div className="flex items-center gap-3 mb-4">
              <h2 className="text-lg font-black">{cat.name_en}</h2>
              <span className="text-xs text-white/30">{cat.items.length} {cat.items.length === 1 ? 'item' : 'items'}</span>
              <span className="flex-1 h-px bg-white/5" />
            </div>

            <div className="grid grid-cols-1 gap-3">
              {cat.items.map((item, ii) => {
                const isAvailable = !!item.is_available;

                return (
                  <motion.div
                    key={item.id}
                    id={`menu-item-${item.id}`}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: ii * 0.04 }}
                    className={`flex gap-3 bg-white/5 border rounded-2xl p-3 transition-all ${
                      !isAvailable
                        ? 'opacity-60 cursor-not-allowed border-white/5'
                        : `cursor-pointer hover:bg-white/8 ${
                            highlightedItemId === item.id
                              ? 'border-[#e94560]/60 bg-[#e94560]/5 scale-[1.01]'
                              : 'border-white/5'
                          }`
                    }`}
                    onClick={() => isAvailable && setSelectedItem(item)}
                  >
                    <div className="flex-1 min-w-0">
                      <div className={`w-3.5 h-3.5 rounded-sm border-2 mb-1 ${item.is_veg ? 'border-green-500' : 'border-red-500'}`}>
                        <div className={`w-1.5 h-1.5 rounded-full m-px ${item.is_veg ? 'bg-green-500' : 'bg-red-500'}`} />
                      </div>

                      <h3 className="font-bold text-sm leading-tight mb-1 line-clamp-1">{item.name_en}</h3>
                      {item.variants?.length > 0 && (
                        <p className="text-[11px] text-white/45 mb-1 line-clamp-1">{item.variants.map(v => `${v.label} ₹${v.price}`).join(' · ')}</p>
                      )}

                      {!!item.description_en && String(item.description_en).trim() !== '0' && (
                        <p className="text-xs text-white/40 line-clamp-2 mb-2">{item.description_en}</p>
                      )}

                      {!!item.is_combo && parseComboItems(item.combo_items).length > 0 && (
                        <div className="flex flex-wrap gap-1 mb-2">
                          {parseComboItems(item.combo_items).map((comboItem, idx) => (
                            <span key={idx} className="text-xs bg-purple-500/15 border border-purple-500/25 text-purple-300 px-2 py-0.5 rounded-full">
                              {comboItem.qty > 1 ? `${comboItem.qty}× ` : ''}{comboItem.name}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="flex items-center gap-2 flex-wrap">
                        {(() => {
                          const dp = Number(item.discounted_price);
                          const p  = Number(item.price);
                          const hasDiscount = !isNaN(dp) && dp > 0 && dp < p;
                          return (
                            <>
                              <span className={`font-black text-base ${isAvailable ? 'text-[#e94560]' : 'text-white/30'}`}>
                                ₹{hasDiscount ? dp : p}
                              </span>
                              {hasDiscount && (
                                <span className="text-white/25 text-xs line-through">₹{p}</span>
                              )}
                            </>
                          );
                        })()}
                        {item.preparation_time_mins > 0 && isAvailable ? (
                          <span className="text-white/25 text-xs">· {item.preparation_time_mins}m</span>
                        ) : null}
                        {!!item.is_combo && isAvailable && (
                          <span className="text-xs bg-purple-500/15 border border-purple-500/25 text-purple-300 px-1.5 py-0.5 rounded-full">
                            🎁 Combo
                          </span>
                        )}
                        {!!item.is_combo && item.combo_savings > 0 && isAvailable && (
                          <span className="text-xs bg-green-500/15 border border-green-500/25 text-green-400 px-1.5 py-0.5 rounded-full">
                            Save ₹{item.combo_savings}
                          </span>
                        )}
                        {!isAvailable && (
                          <span className="text-xs bg-red-500/15 border border-red-500/25 text-red-400 px-2 py-0.5 rounded-full font-bold">
                            🚫 Sold Out
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="relative flex-shrink-0">
                      <div className="w-24 h-24 rounded-xl overflow-hidden bg-white/5 relative">
                        {item.image_url ? (
                          <img
                            src={item.image_url}
                            alt={item.name_en}
                            className={`w-full h-full object-cover ${!isAvailable ? 'opacity-40 grayscale' : ''}`}
                            onError={e => {
                              e.target.style.display = 'none';
                              e.target.nextSibling.style.display = 'flex';
                            }}
                          />
                        ) : null}
                        <div
                          className="w-full h-full items-center justify-center text-3xl"
                          style={{
                            display: item.image_url ? 'none' : 'flex',
                            opacity: isAvailable ? 1 : 0.4,
                          }}
                        >🍽</div>

                        {!isAvailable && (
                          <div className="absolute inset-0 flex items-center justify-center bg-black/55 rounded-xl">
                            <span className="text-white text-xs font-black bg-red-500/90 px-2 py-1 rounded-lg">
                              Sold Out
                            </span>
                          </div>
                        )}
                      </div>

                      {isAvailable ? (
                        <div className="absolute -bottom-2 left-1/2 -translate-x-1/2">{renderAdd(item, isAvailable)}</div>
                      ) : (
                        <div className="absolute -bottom-3 left-1/2 -translate-x-1/2 bg-white/10 border border-white/15 text-white/40 text-xs font-bold px-2.5 py-1 rounded-lg whitespace-nowrap">
                          Sold out
                        </div>
                      )}
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </motion.section>
        ))}
      </div>

      {/* Floating cart button */}
      <AnimatePresence>
        {itemCount > 0 && (
          <motion.button
            initial={{ y: 100, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 100, opacity: 0 }}
            onClick={() => setCartOpen(true)}
            className="fixed bottom-6 left-4 right-4 z-40 bg-[#e94560] text-white rounded-2xl py-4 px-6 flex items-center justify-between shadow-2xl shadow-[#e94560]/40"
          >
            <div className="flex items-center gap-2">
              <span className="bg-white/20 text-xs font-black rounded-lg w-6 h-6 flex items-center justify-center">
                {itemCount}
              </span>
              <span className="font-bold text-sm">View Cart</span>
            </div>
            <span className="text-sm font-bold">₹{total.toFixed(0)}</span>
          </motion.button>
        )}
      </AnimatePresence>

      {tableId && (
        <WaiterButton
          restaurantId={restaurant.id}
          tableId={tableId}
          slug={slug}
        />
      )}

      <CartDrawer
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        restaurant={restaurant}
        slug={slug}
        tableId={tableId}
        upiId={upiId}
        upiOnly={tableUpiOnly}
      />

      <ItemModal
        item={selectedItem}
        onClose={() => setSelectedItem(null)}
        onAdd={item => {
          const full = menu.flatMap(c => c.items).find(i => i.id === item.id) || item;
          if (full.variants?.length) { setVariantItem(full); return; }
          addItem(item);
          toast.success(`${item.name_en} added!`);
        }}
      />

      {/* Size picker (Half / Full …) */}
      <AnimatePresence>
        {variantItem && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/70 z-[60]" onClick={() => setVariantItem(null)} />
            <motion.div initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', damping: 30 }}
              className="fixed bottom-0 left-0 right-0 z-[61] bg-[#161616] rounded-t-3xl p-5 pb-8 max-w-md mx-auto">
              <div className="w-10 h-1 bg-white/20 rounded-full mx-auto mb-4" />
              <h3 className="font-black text-lg">{variantItem.name_en}</h3>
              <p className="text-white/40 text-xs mb-4">Choose a size</p>
              <div className="space-y-2">
                {variantItem.variants.map(v => {
                  const inCart = cartItems.find(i => i.id === `${variantItem.id}#${v.id}`)?.quantity || 0;
                  return (
                    <button key={v.id} onClick={() => addVariant(variantItem, v)}
                      className="w-full flex items-center justify-between bg-white/5 hover:bg-white/10 border border-white/10 rounded-2xl px-4 py-3.5 active:scale-[0.99] transition">
                      <span className="font-bold">{v.label}{inCart > 0 && <span className="ml-2 text-xs text-[#e94560]">× {inCart} in cart</span>}</span>
                      <span className="flex items-center gap-3">
                        <span className="font-black text-[#e94560]">₹{v.price}</span>
                        <span className="w-8 h-8 rounded-full bg-[#e94560] text-white flex items-center justify-center font-black">+</span>
                      </span>
                    </button>
                  );
                })}
              </div>
              <button onClick={() => setVariantItem(null)} className="w-full mt-4 text-white/50 text-sm font-semibold py-2">Done</button>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {showSignIn && (
        <CustomerSignIn
          restaurantName={restaurant?.name}
          onDone={() => setShowSignIn(false)}
        />
      )}
    </div>
  );
}