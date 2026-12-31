import React, { useEffect, useState } from 'react';
import { Heart, Search, ShoppingBag, ShoppingCart, Trash2 } from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { useMkk } from '../context/MkkContext';
import { formatMkp } from '../i18n';
import { executeAtomicTransfer, makeId } from '../services/mkpService';
import { GENERATED_IMAGES, type StoreOrder, type StoreProduct } from '../types';

const FORBIDDEN_PATTERN = /mobiltelefon|smartphone|iphone|samsung|android phone|mataffär|supermarket|livsmedel|dagligvaror/i;

export const StoreScreen: React.FC = () => {
  const { user, profile, accounts, membership, isAdmin, staffRole, showToast } = useMkk();
  const canManage = isAdmin || (staffRole?.active && (staffRole.department === 'store' || staffRole.department === 'super'));

  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [orders, setOrders] = useState<StoreOrder[]>([]);
  const [favs, setFavs] = useState<Record<string, string>>({});
  const [cart, setCart] = useState<Record<string, number>>({});
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('alla');
  const [tab, setTab] = useState<'shop' | 'cart' | 'orders'>('shop');
  const [busy, setBusy] = useState(false);

  // Admin create product
  const [pName, setPName] = useState('');
  const [pDesc, setPDesc] = useState('');
  const [pCat, setPCat] = useState<StoreProduct['category']>('accessoarer');
  const [pPrice, setPPrice] = useState('199');
  const [pStock, setPStock] = useState('20');

  const personalAccount = accounts.find((a) => a.accountType === 'personal') ?? accounts[0];
  const discountPct = membership?.discountPercent ?? 0;

  useEffect(() => {
    if (!user) return;
    const u1 = onSnapshot(
      query(collection(db, 'products'), limit(40)),
      (snap) => setProducts(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StoreProduct, 'id'>) }))),
      (err) => handleFirestoreError(err, OperationType.LIST, 'products'),
    );
    const u2 = onSnapshot(
      query(collection(db, 'orders'), where('buyerId', '==', user.uid), limit(30)),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StoreOrder, 'id'>) }));
        list.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
        setOrders(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'orders'),
    );
    const u3 = onSnapshot(
      query(collection(db, 'favorites'), where('ownerId', '==', user.uid), limit(50)),
      (snap) => {
        const map: Record<string, string> = {};
        snap.docs.forEach((d) => {
          const data = d.data() as { productId: string };
          map[data.productId] = d.id;
        });
        setFavs(map);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'favorites'),
    );
    return () => {
      u1();
      u2();
      u3();
    };
  }, [user]);

  const filtered = products.filter((p) => {
    if (!p.active) return false;
    if (category !== 'alla' && p.category !== category) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q);
    }
    return true;
  });

  const cartItems = Object.entries(cart)
    .map(([id, qty]) => ({ product: products.find((p) => p.id === id), qty }))
    .filter((i): i is { product: StoreProduct; qty: number } => Boolean(i.product) && i.qty > 0);

  const rawTotal = cartItems.reduce((sum, i) => sum + i.product.priceMkp * i.qty, 0);
  const finalTotal = Math.max(1, Math.round(rawTotal * (1 - discountPct / 100) * 100) / 100);
  const cartCount = cartItems.reduce((sum, i) => sum + i.qty, 0);

  const toggleFav = async (productId: string) => {
    if (!user) return;
    try {
      const existingFavId = favs[productId];
      if (existingFavId) {
        await deleteDoc(doc(db, 'favorites', existingFavId));
      } else {
        const id = makeId('fav');
        await setDoc(doc(db, 'favorites', id), {
          ownerId: user.uid,
          productId,
          createdAt: serverTimestamp(),
        });
      }
    } catch {
      showToast('Kunde inte uppdatera favorit.', 'error');
    }
  };

  const handleCheckout = async () => {
    if (!user || !personalAccount || cartItems.length === 0) return;
    setBusy(true);
    try {
      const summary = cartItems.map((i) => `${i.qty}× ${i.product.name}`).join(', ').slice(0, 300);
      const tx = await executeAtomicTransfer({
        actorUid: user.uid,
        fromAccountId: personalAccount.id,
        amount: finalTotal,
        channel: 'store',
        fromLabel: personalAccount.accountName,
        toLabel: 'MKK Store',
        note: summary,
      });

      const orderId = makeId('ord');
      await setDoc(doc(db, 'orders', orderId), {
        buyerId: user.uid,
        buyerName: profile?.displayName || 'Medborgare',
        itemsCount: cartCount,
        summary,
        totalMkp: finalTotal,
        txId: tx.txId,
        status: 'paid',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      for (const item of cartItems) {
        if (item.product.stock >= item.qty) {
          await updateDoc(doc(db, 'products', item.product.id), {
            stock: item.product.stock - item.qty,
            updatedAt: serverTimestamp(),
          });
        }
      }

      setCart({});
      setTab('orders');
      showToast(`Beställning betald (${tx.reference}).`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Kunde inte slutföra köpet.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAddProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !canManage) return;
    if (pName.trim().length < 2 || pDesc.trim().length < 4) {
      showToast('Produktnamn (minst 2 tecken) och beskrivning (minst 4 tecken) krävs.', 'error');
      return;
    }
    if (FORBIDDEN_PATTERN.test(pName) || FORBIDDEN_PATTERN.test(pDesc)) {
      showToast('MKK Store säljer inte mobiltelefoner eller matvaror.', 'error');
      return;
    }
    const id = makeId('prd');
    try {
      await setDoc(doc(db, 'products', id), {
        sellerId: user.uid,
        name: pName.trim().slice(0, 80),
        description: pDesc.trim().slice(0, 500),
        category: pCat,
        priceMkp: Math.max(1, Number(pPrice) || 100),
        stock: Math.max(0, Number(pStock) || 10),
        imageUrl: pCat === 'klader' ? GENERATED_IMAGES.storeHoodie : pCat === 'hem' ? GENERATED_IMAGES.storeMug : GENERATED_IMAGES.storeBackpack,
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setPName('');
      setPDesc('');
      showToast('Produkt tillagd i MKK Store.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `products/${id}`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight inline-flex items-center gap-2.5">
            <ShoppingBag className="w-6 h-6 text-sky-400" />
            MKK Store
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Kläder, hemartiklar, accessoarer och kontorsmaterial. Inga mobiltelefoner eller matvaror.
          </p>
        </div>
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => setTab('shop')}
            className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold ${tab === 'shop' ? 'bg-blue-600 text-white' : 'bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800'}`}
          >
            Butik
          </button>
          <button
            type="button"
            onClick={() => setTab('cart')}
            className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 ${tab === 'cart' ? 'bg-blue-600 text-white' : 'bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800'}`}
          >
            <ShoppingCart className="w-3.5 h-3.5" />
            Varukorg ({cartCount})
          </button>
          <button
            type="button"
            onClick={() => setTab('orders')}
            className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold ${tab === 'orders' ? 'bg-blue-600 text-white' : 'bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800'}`}
          >
            Ordrar
          </button>
        </div>
      </div>

      {tab === 'shop' && (
        <>
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Sök produkter..."
                className="w-full min-h-[42px] pl-10 pr-4 rounded-xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 text-sm"
              />
            </div>
            <div className="flex gap-1.5 overflow-x-auto">
              {['alla', 'klader', 'hem', 'accessoarer', 'kontor', 'digitalt'].map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCategory(c)}
                  className={`min-h-[42px] px-3 rounded-xl text-xs font-semibold capitalize whitespace-nowrap ${
                    category === c
                      ? 'bg-blue-600 text-white'
                      : 'bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          {canManage && (
            <form
              onSubmit={(e) => void handleAddProduct(e)}
              className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 space-y-3"
            >
              <h2 className="font-display text-sm font-semibold">Lägg till produkt (admin)</h2>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <input
                  value={pName}
                  onChange={(e) => setPName(e.target.value)}
                  placeholder="Produktnamn"
                  className="sm:col-span-2 min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
                />
                <select
                  value={pCat}
                  onChange={(e) => setPCat(e.target.value as StoreProduct['category'])}
                  className="min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
                >
                  <option value="klader">Kläder</option>
                  <option value="hem">Hem</option>
                  <option value="accessoarer">Accessoarer</option>
                  <option value="kontor">Kontor</option>
                  <option value="digitalt">Digitalt</option>
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min="1"
                    value={pPrice}
                    onChange={(e) => setPPrice(e.target.value)}
                    placeholder="MKP"
                    className="min-h-[40px] px-2.5 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm tabular-nums"
                  />
                  <input
                    type="number"
                    min="0"
                    value={pStock}
                    onChange={(e) => setPStock(e.target.value)}
                    placeholder="Lager"
                    className="min-h-[40px] px-2.5 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm tabular-nums"
                  />
                </div>
              </div>
              <input
                value={pDesc}
                onChange={(e) => setPDesc(e.target.value)}
                placeholder="Beskrivning"
                className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
              />
              <button
                type="submit"
                className="min-h-[40px] px-4 rounded-xl bg-blue-600 text-white text-xs font-semibold"
              >
                Spara produkt
              </button>
            </form>
          )}

          {filtered.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-6 text-sm text-slate-500">
              Inga produkter i katalogen ännu. Administratörer kan lägga till produkter eller initiera grunddata i Adminpanelen.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filtered.map((product) => {
                const isFav = Boolean(favs[product.id]);
                return (
                  <div
                    key={product.id}
                    className="rounded-2xl overflow-hidden bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 flex flex-col"
                  >
                    <div className="relative h-48 bg-slate-900">
                      <img
                        src={product.imageUrl || GENERATED_IMAGES.storeHoodie}
                        alt={product.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => void toggleFav(product.id)}
                        className="absolute top-3 right-3 w-9 h-9 rounded-full bg-black/60 text-white flex items-center justify-center"
                        aria-label="Favorit"
                      >
                        <Heart className={`w-4 h-4 ${isFav ? 'fill-sky-400 text-sky-400' : ''}`} />
                      </button>
                    </div>
                    <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                      <div className="space-y-1">
                        <div className="text-[11px] text-slate-500 capitalize">
                          {product.category} · {product.stock} i lager
                        </div>
                        <h3 className="font-semibold text-base">{product.name}</h3>
                        <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                          {product.description}
                        </p>
                      </div>
                      <div className="flex items-center justify-between pt-2">
                        <span className="font-display font-bold text-lg tabular-nums">
                          {formatMkp(product.priceMkp)}
                        </span>
                        <button
                          type="button"
                          disabled={product.stock <= 0}
                          onClick={() => {
                            setCart((prev) => ({ ...prev, [product.id]: (prev[product.id] || 0) + 1 }));
                            showToast(`${product.name} lades i varukorgen.`, 'success');
                          }}
                          className="min-h-[38px] px-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-semibold"
                        >
                          Lägg till
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {tab === 'cart' && (
        <div className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-6 space-y-4 max-w-2xl">
          <h2 className="font-display text-lg font-semibold">Varukorg</h2>
          {cartItems.length === 0 ? (
            <p className="text-sm text-slate-500">Din varukorg är tom.</p>
          ) : (
            <>
              <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
                {cartItems.map(({ product, qty }) => (
                  <div key={product.id} className="py-3 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-sm font-medium">{product.name}</div>
                      <div className="text-xs text-slate-500 tabular-nums">
                        {qty} × {formatMkp(product.priceMkp)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setCart((prev) => {
                          const next = { ...prev };
                          delete next[product.id];
                          return next;
                        })
                      }
                      className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center text-slate-400 hover:text-red-500"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
              <div className="space-y-1.5 pt-3 border-t border-slate-200 dark:border-slate-800 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-500">Delsumma</span>
                  <span className="tabular-nums">{formatMkp(rawTotal)}</span>
                </div>
                {discountPct > 0 && (
                  <div className="flex justify-between text-sky-500">
                    <span>Medlemsrabatt ({discountPct}%)</span>
                    <span className="tabular-nums">−{formatMkp(rawTotal - finalTotal)}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-base pt-1">
                  <span>Att betala</span>
                  <span className="tabular-nums">{formatMkp(finalTotal)}</span>
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleCheckout()}
                className="w-full min-h-[46px] rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold"
              >
                Betala med MKP ({formatMkp(finalTotal)})
              </button>
            </>
          )}
        </div>
      )}

      {tab === 'orders' && (
        <div className="space-y-3">
          {orders.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 text-sm text-slate-500">
              Inga beställningar ännu.
            </div>
          ) : (
            orders.map((ord) => (
              <div
                key={ord.id}
                className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 flex items-center justify-between gap-4"
              >
                <div>
                  <div className="text-xs text-slate-500">Status: {ord.status} · {ord.itemsCount} artiklar</div>
                  <div className="font-medium text-sm mt-0.5">{ord.summary}</div>
                </div>
                <div className="font-semibold tabular-nums whitespace-nowrap">{formatMkp(ord.totalMkp)}</div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
