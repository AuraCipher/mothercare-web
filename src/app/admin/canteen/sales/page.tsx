'use client';

import { useCallback, useEffect, useMemo, useRef, useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { CalendarDays, ChevronLeft, Minus, PackagePlus, Plus, ShoppingCart, X } from 'lucide-react';
import { api } from '@/lib/api';
import { ApiError } from '@/lib/api-error';
import { friendlyErrorMessage } from '@/lib/errors';
import { formatCanteenMoney, formatStockDisplay, totalStockUnits, type CanteenProduct } from '@/lib/canteen';
import { showToast } from '@/components/toast';
import HierarchyBackButton from '@/components/hierarchy-back-button';
import {
  CreditAllocationSection,
  creditLinesAreValid,
  creditLinesToPayload,
  type CreditLine,
} from './credit-allocation';

/** Sent/Returned are strings so inputs stay editable while typing. */
type CartLine = { product: CanteenProduct; sent: string; returned: string };

const fieldClass =
  'w-full rounded-lg border border-warm-card-border bg-[#1a1614] px-3 py-2 text-xs text-warm-cream outline-none focus:border-warm-accent';

function qtyOf(raw: string): number {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function soldOf(line: CartLine): number {
  return Math.max(0, qtyOf(line.sent) - qtyOf(line.returned));
}

export default function CanteenSalesPage() {
  return (
    <Suspense fallback={<main className="mx-auto max-w-6xl px-6 py-10"><div className="h-40 animate-pulse rounded-xl bg-warm-card" /></main>}>
      <CanteenSalesContent />
    </Suspense>
  );
}

function CanteenSalesContent() {
  const searchParams = useSearchParams();
  const presetAccountId = searchParams.get('accountId');
  const [businessDate, setBusinessDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [existingSalesWarning, setExistingSalesWarning] = useState(false);
  const [step, setStep] = useState<1 | 2>(1);
  const [products, setProducts] = useState<CanteenProduct[]>([]);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [productsOpen, setProductsOpen] = useState(false);
  const [productSearch, setProductSearch] = useState('');
  const [cashAmount, setCashAmount] = useState('');
  const [creditAmount, setCreditAmount] = useState('');
  const [lossAmount, setLossAmount] = useState('0');
  const [creditLines, setCreditLines] = useState<CreditLine[]>([]);
  const [presetAccount, setPresetAccount] = useState<{ id: string; displayName: string } | null>(null);
  const [dispatchId, setDispatchId] = useState<string | null>(null);
  const idempotencyKeyRef = useRef<string | null>(null);
  const dateInputRef = useRef<HTMLInputElement>(null);

  const openDatePicker = () => {
    const input = dateInputRef.current as (HTMLInputElement & { showPicker?: () => void }) | null;
    if (!input) return;
    try {
      if (typeof input.showPicker === 'function') {
        input.showPicker();
        return;
      }
    } catch {
      // Fall back to native click below.
    }
    input.click();
  };

  const newIdempotencyKey = (): string => {
    if (typeof crypto !== 'undefined') {
      if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
      if (typeof crypto.getRandomValues === 'function') {
        const bytes = crypto.getRandomValues(new Uint8Array(16));
        bytes[6] = (bytes[6] & 0x0f) | 0x40;
        bytes[8] = (bytes[8] & 0x3f) | 0x80;
        const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
        return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
      }
    }
    throw new Error('Secure random generator unavailable in this browser.');
  };
  const getIdemKey = () => {
    if (!idempotencyKeyRef.current) idempotencyKeyRef.current = newIdempotencyKey();
    return idempotencyKeyRef.current;
  };

  const handleDateChange = (value: string) => {
    if (!value || value === businessDate) return;
    setBusinessDate(value);
    setStep(1);
    setCart([]);
    setCashAmount('');
    setCreditAmount('');
    setLossAmount('0');
    setCreditLines([]);
    setDispatchId(null);
    setExistingSalesWarning(false);
    idempotencyKeyRef.current = null;
    api.getCanteenSales(value)
      .then((r) => setExistingSalesWarning((r.data || []).length > 0))
      .catch(() => setExistingSalesWarning(false));
  };

  const loadProducts = useCallback(() => {
    setLoading(true);
    api.getCanteenProducts(true)
      .then((r) => setProducts(r.data || []))
      .catch((e) => showToast('error', e.message || 'Failed to load products'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { loadProducts(); }, [loadProducts]);

  // Hydrate an existing DRAFT snapshot so refreshes preserve Sent / Returned.
  useEffect(() => {
    if (!products.length) return;
    api.getCanteenDailyDispatch(businessDate)
      .then((r) => {
        const items = r.data?.items || [];
        if (!items.length) return;
        const restored = items
          .map((item: any) => {
            const product = products.find((p) => p.id === item.productId);
            if (!product) return null;
            return {
              product,
              sent: String(Math.max(0, Number(item.sentQty) || 0)),
              returned: String(Math.max(0, Number(item.returnedQty) || 0)),
            } as CartLine;
          })
          .filter(Boolean) as CartLine[];
        if (restored.length) setCart(restored);
        if (r.data?.id) setDispatchId(r.data.id);
      })
      .catch(() => {});
  }, [products, businessDate]);

  useEffect(() => {
    if (!presetAccountId) {
      setPresetAccount(null);
      return;
    }
    api.getCanteenAccount(presetAccountId)
      .then((r) => {
        if (r.data) setPresetAccount({ id: r.data.id, displayName: r.data.displayName });
      })
      .catch(() => setPresetAccount(null));
  }, [presetAccountId]);

  const total = useMemo(
    () => cart.reduce((sum, l) => sum + Number(l.product.unitPrice) * soldOf(l), 0),
    [cart],
  );
  const totalUnits = useMemo(() => cart.reduce((sum, l) => sum + soldOf(l), 0), [cart]);
  // Money is always rounded to paise so the three split fields stay balanced.
  const money = (n: number) => Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
  const hasSold = cart.some((l) => soldOf(l) > 0);
  const settlementLines = useMemo(() => cart.filter((l) => soldOf(l) > 0), [cart]);

  // Step 2 defaults: cash-first, or all-credit for a preset account.
  useEffect(() => {
    if (step !== 2) return;
    setCashAmount(presetAccount ? '0' : String(total));
    setCreditAmount(presetAccount ? String(total) : '0');
    setLossAmount('0');
  }, [step, total, presetAccount?.id]);

  useEffect(() => {
    const credit = creditAmount.trim() === '' ? 0 : Number(creditAmount);
    if (credit <= 0) setCreditLines([]);
  }, [creditAmount]);

  const cashNum = cashAmount.trim() === '' ? 0 : Number(cashAmount);
  const creditNum = creditAmount.trim() === '' ? 0 : Number(creditAmount);
  const lossNum = lossAmount.trim() === '' ? 0 : Number(lossAmount);
  const amountsValid = [cashNum, creditNum, lossNum].every(
    (n) => Number.isFinite(n) && n >= 0,
  ) && cashNum + creditNum + lossNum > 0;
  const balanceMismatch = settlementLines.length > 0
    && Math.abs((cashNum + creditNum + lossNum) - total) > 0.02;
  const creditInvalid = creditNum > 0
    && !presetAccount
    && !creditLinesAreValid(creditLines, creditNum);

  /**
   * Products total is fixed. Editing one settlement field rebalances the
   * others instead of letting the sum drift above the sold-goods total:
   * - normal sale: cash is the buffer (cash = total - credit - loss)
   * - preset account: cash is pinned to 0, credit is the buffer.
   */
  const changeSettlement = (field: 'cash' | 'credit' | 'loss', raw: string) => {
    const requested = money(Number(raw));
    const productsTotal = money(total);

    if (presetAccount) {
      if (field === 'cash') return; // preset account is credit-only
      if (field === 'credit') {
        const credit = Math.min(requested, productsTotal);
        setCreditAmount(String(credit));
        setLossAmount(String(money(productsTotal - credit)));
      } else {
        const loss = Math.min(requested, productsTotal);
        setLossAmount(String(loss));
        setCreditAmount(String(money(productsTotal - loss)));
      }
      setCashAmount('0');
      return;
    }

    if (field === 'cash') {
      const cash = Math.min(requested, productsTotal);
      setCashAmount(String(cash));
      setCreditAmount(String(money(Math.max(0, productsTotal - cash - lossNum))));
      return;
    }
    if (field === 'credit') {
      const credit = Math.min(requested, money(Math.max(0, productsTotal - lossNum)));
      setCreditAmount(String(credit));
      setCashAmount(String(money(Math.max(0, productsTotal - credit - lossNum))));
      return;
    }
    const loss = Math.min(requested, money(Math.max(0, productsTotal - creditNum)));
    setLossAmount(String(loss));
    setCashAmount(String(money(Math.max(0, productsTotal - creditNum - loss))));
  };

  const addToCart = (product: CanteenProduct) => {
    if (totalStockUnits(product) <= 0) {
      showToast('error', 'Out of stock');
      return;
    }
    if (cart.some((l) => l.product.id === product.id)) {
      showToast('error', 'Product already added');
      return;
    }
    // Step 1 always starts at Sent = 0, Returned = 0.
    setCart((prev) => [...prev, { product, sent: '0', returned: '0' }]);
  };

  const setSent = (productId: string, raw: string) => {
    const line = cart.find((l) => l.product.id === productId);
    if (!line) return;
    const requested = Math.floor(Number(raw) || 0);
    const onHand = totalStockUnits(line.product);
    const next = Math.max(0, Math.min(requested, onHand));
    // Validate/notify OUTSIDE the state updater — React may run updaters
    // during render, and showToast() sets state in ToastContainer.
    if (next !== requested) {
      showToast('error', requested > onHand ? 'Not enough stock' : 'Enter a whole number of units');
    }
    const returned = qtyOf(line.returned) > next ? String(next) : line.returned;
    setCart((prev) => prev.map((l) =>
      l.product.id === productId ? { ...l, sent: String(next), returned } : l,
    ));
  };

  const setReturned = (productId: string, raw: string) => {
    const line = cart.find((l) => l.product.id === productId);
    if (!line) return;
    const requested = Math.floor(Number(raw) || 0);
    const next = Math.max(0, Math.min(requested, qtyOf(line.sent)));
    if (next !== requested) showToast('error', 'Returned cannot exceed Sent');
    setCart((prev) => prev.map((l) =>
      l.product.id === productId ? { ...l, returned: String(next) } : l,
    ));
  };

  const removeLine = (productId: string) => {
    setCart((prev) => prev.filter((l) => l.product.id !== productId));
  };

  const continueToSettlement = async () => {
    if (!hasSold) {
      showToast('error', 'Add at least one product with sold units');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.saveCanteenDailyDispatch({
        date: businessDate,
        items: cart.map((l) => ({
          productId: l.product.id,
          sentQty: qtyOf(l.sent),
          returnedQty: qtyOf(l.returned),
        })),
      });
      if (res?.data?.id) setDispatchId(res.data.id);
      setStep(2);
    } catch (e: unknown) {
      showToast('error', e instanceof Error ? e.message : 'Failed to save dispatch');
    } finally {
      setSubmitting(false);
    }
  };

  const postSale = async () => {
    if (submittingRef.current) return;
    if (!settlementLines.length) {
      showToast('error', 'Add at least one product with sold units');
      return;
    }
    if (!amountsValid) {
      showToast('error', 'Enter valid cash, credit and loss amounts');
      return;
    }
    if (balanceMismatch) {
      showToast('error', 'Cash + credit + loss must equal products total');
      return;
    }
    if (creditNum > 0 && !presetAccount && !creditLinesAreValid(creditLines, creditNum)) {
      showToast('error', 'Assign credit amounts that add up to total credit');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    let outcome: 'success' | 'terminal' | 'uncertain' = 'uncertain';
    try {
      const payload: Record<string, unknown> = {
        items: settlementLines.map((l) => ({
          productId: l.product.id,
          sentQty: qtyOf(l.sent),
          returnedQty: qtyOf(l.returned),
          quantity: soldOf(l),
        })),
        cashAmount: cashNum,
        creditAmount: creditNum,
        lossAmount: lossNum,
        businessDate,
        dispatchId: dispatchId || undefined,
        idempotencyKey: getIdemKey(),
      };
      if (creditNum > 0) {
        if (presetAccount) payload.accountId = presetAccount.id;
        else payload.creditAllocations = creditLinesToPayload(creditLines);
      }

      await api.postCanteenSale(payload);
      outcome = 'success';
      showToast('success', `Sale recorded for ${businessDate}`);
      // Fresh dispatch for the next day's work.
      setCart([]);
      setCashAmount('');
      setCreditAmount('');
      setLossAmount('0');
      setCreditLines([]);
      setDispatchId(null);
      setStep(1);
    } catch (e) {
      outcome = e instanceof ApiError && e.isUncertain ? 'uncertain' : 'terminal';
      showToast('error', friendlyErrorMessage(e));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
      if (outcome !== 'uncertain') idempotencyKeyRef.current = null;
    }
  };

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return products;
    return products.filter((p) =>
      p.name.toLowerCase().includes(q)
      || (p.category?.name || '').toLowerCase().includes(q),
    );
  }, [products, productSearch]);

  const groupedProducts = useMemo(() => {
    const map = new Map<string, CanteenProduct[]>();
    for (const p of filteredProducts) {
      const cat = p.category?.name || 'Other';
      if (!map.has(cat)) map.set(cat, []);
      map.get(cat)!.push(p);
    }
    return Array.from(map.entries());
  }, [filteredProducts]);

  return (
    <main className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <HierarchyBackButton
          parentHref={presetAccount ? `/admin/canteen/accounts/${presetAccount.id}` : '/admin/canteen'}
          label={presetAccount ? 'Account' : 'Canteen'}
          className="flex items-center gap-1 text-xs text-warm-muted hover:text-warm-cream"
        />
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-lg font-light text-warm-cream">
          <ShoppingCart size={20} className="text-green-400" /> Daily Sales
        </h1>
        <div className="relative">
          <button
            type="button"
            onClick={openDatePicker}
            className="inline-flex items-center gap-1.5 rounded-lg border border-warm-card-border bg-warm-card px-3 py-1.5 text-xs text-warm-cream hover:border-warm-accent/50 transition-colors"
          >
            <CalendarDays size={14} className="text-warm-accent" />
            <span>{new Date(`${businessDate}T00:00:00Z`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' })}</span>
          </button>
          <input
            ref={dateInputRef}
            type="date"
            value={businessDate}
            max={new Date().toISOString().slice(0, 10)}
            onChange={(e) => handleDateChange(e.target.value)}
            aria-label="Sale date"
            className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
            tabIndex={-1}
          />
        </div>
      </div>

      {existingSalesWarning && (
        <div className="mb-4 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-300">
          This date already has sales — new entries will be added to the existing totals.
        </div>
      )}

      {presetAccount && (
        <div className="mb-4 rounded-lg border border-pink-500/30 bg-pink-500/10 px-4 py-3 text-xs text-warm-cream">
          Credit order for <span className="font-medium text-pink-300">{presetAccount.displayName}</span>
          {' '}— checkout will post to their account.
        </div>
      )}

      <section className="rounded-xl border border-warm-card-border bg-warm-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-warm-card-border px-4 py-3">
          <div>
            <h2 className="text-sm font-medium text-warm-cream">
              {step === 1 ? 'Step 1 — Sent vs. Returned' : 'Step 2 — Sales & Loss Settlement'}
            </h2>
            <p className="text-[11px] text-warm-muted">
              {cart.length === 0
                ? 'No products added yet'
                : `${totalUnits} sold unit${totalUnits === 1 ? '' : 's'} · ${cart.length} product${cart.length === 1 ? '' : 's'}`}
            </p>
          </div>
          {step === 1 ? (
            <button
              type="button"
              onClick={() => { setProductsOpen(true); setProductSearch(''); }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-warm-accent px-4 py-2 text-xs font-medium text-[#1a1614] hover:opacity-90"
            >
              <PackagePlus size={14} /> Add products
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setStep(1)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-warm-card-border px-3 py-2 text-xs text-warm-cream hover:border-warm-accent/50"
            >
              <ChevronLeft size={14} /> Back to Sent / Returned
            </button>
          )}
        </div>

        {cart.length === 0 ? (
          <div className="px-4 py-12 text-center">
            <p className="text-sm text-warm-muted">
              {step === 1 ? 'Tap "Add products" to build this dispatch.' : 'No products to settle.'}
            </p>
            {step === 1 && (
              <button
                type="button"
                onClick={() => { setProductsOpen(true); setProductSearch(''); }}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-warm-card-border px-4 py-2 text-xs text-warm-cream hover:border-warm-accent/50"
              >
                <PackagePlus size={14} /> Select products
              </button>
            )}
          </div>
        ) : (
          <ul className="divide-y divide-warm-card-border/60">
            {(step === 1 ? cart : settlementLines).map((l) => (
              <li key={l.product.id} className="px-4 py-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm text-warm-cream truncate">{l.product.name}</p>
                    <p className="text-[11px] text-warm-muted">{formatCanteenMoney(l.product.unitPrice)} / unit</p>
                  </div>
                  {step === 1 && (
                    <button type="button" onClick={() => removeLine(l.product.id)}
                      className="rounded-lg p-1.5 text-warm-muted hover:text-red-400" aria-label={`Remove ${l.product.name}`}>
                      <X size={14} />
                    </button>
                  )}
                </div>
                {step === 1 ? (
                  <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div>
                      <label className="mb-1 block text-[10px] uppercase text-warm-muted/60">Sent</label>
                      <input type="number" min="0" step="1" value={l.sent}
                        onChange={(e) => setSent(l.product.id, e.target.value)}
                        aria-label={`Sent units for ${l.product.name}`} className={fieldClass} />
                      <p className="mt-1 text-[10px] text-warm-muted/60">Stock: {formatStockDisplay(l.product)}</p>
                    </div>
                    <div>
                      <label className="mb-1 block text-[10px] uppercase text-warm-muted/60">Returned</label>
                      <input type="number" min="0" step="1" value={l.returned}
                        onChange={(e) => setReturned(l.product.id, e.target.value)}
                        aria-label={`Returned units for ${l.product.name}`} className={fieldClass} />
                    </div>
                    <div>
                      <p className="mb-1 text-[10px] uppercase text-warm-muted/60">Sold</p>
                      <p className="py-2 text-sm font-medium text-warm-cream tabular-nums">{soldOf(l)}</p>
                    </div>
                    <div>
                      <p className="mb-1 text-[10px] uppercase text-warm-muted/60">Line amount</p>
                      <p className="py-2 text-sm font-medium text-warm-accent tabular-nums">
                        {formatCanteenMoney(Number(l.product.unitPrice) * soldOf(l))}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-xs text-warm-muted">
                    <span>Sent: <span className="text-warm-cream">{qtyOf(l.sent)}</span></span>
                    <span>Returned: <span className="text-warm-cream">{qtyOf(l.returned)}</span></span>
                    <span>Sold: <span className="text-warm-cream">{soldOf(l)}</span></span>
                    <span>Amount: <span className="text-warm-accent">{formatCanteenMoney(Number(l.product.unitPrice) * soldOf(l))}</span></span>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}

        <div className="border-t border-warm-card-border bg-[#1a1614]/30 px-4 py-4 space-y-4">
          <div className="flex items-center justify-between text-xs">
            <span className="text-warm-muted">Products total</span>
            <span className="font-medium text-warm-cream tabular-nums">{formatCanteenMoney(total)}</span>
          </div>

          {step === 2 && (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[10px] uppercase text-warm-muted/60">Total cash (PKR)</label>
                  <input type="number" min="0" step="0.01" value={cashAmount}
                    onChange={(e) => changeSettlement('cash', e.target.value)} placeholder="0" className={fieldClass} />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] uppercase text-warm-muted/60">Total credit (PKR)</label>
                  <input type="number" min="0" step="0.01" value={creditAmount}
                    onChange={(e) => changeSettlement('credit', e.target.value)} placeholder="0" className={fieldClass} />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] uppercase text-warm-muted/60">Total loss (PKR)</label>
                  <input type="number" min="0" step="0.01" value={lossAmount}
                    onChange={(e) => changeSettlement('loss', e.target.value)} placeholder="0" className={fieldClass} />
                </div>
              </div>

              <div className="flex items-center justify-between rounded-lg border border-warm-card-border bg-warm-card px-3 py-2.5 text-sm">
                <span className="text-warm-muted">Total sales</span>
                <span className="text-lg font-medium text-warm-accent tabular-nums">
                  {formatCanteenMoney(cashNum + creditNum + lossNum)}
                </span>
              </div>

              {balanceMismatch && (
                <p className="text-[11px] text-amber-400">
                  Cash + credit + loss must equal products total ({formatCanteenMoney(total)}).
                </p>
              )}

              {!presetAccount && creditNum > 0 && Number.isFinite(creditNum) && (
                <CreditAllocationSection
                  creditTotal={creditNum}
                  lines={creditLines}
                  onChange={setCreditLines}
                />
              )}
            </>
          )}

          <button
            type="button"
            disabled={step === 1
              ? submitting || !hasSold
              : submitting || !settlementLines.length || !amountsValid || balanceMismatch || creditInvalid}
            onClick={step === 1 ? continueToSettlement : postSale}
            className="w-full rounded-lg bg-warm-accent py-2.5 text-sm font-medium text-[#1a1614] disabled:opacity-50"
          >
            {submitting ? 'Saving…' : step === 1 ? 'Continue to Settlement →' : 'Confirm sales'}
          </button>
        </div>
      </section>

      {step === 1 && productsOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4">
          <div className="flex max-h-[90vh] w-full sm:max-w-2xl flex-col rounded-t-2xl sm:rounded-xl border border-warm-card-border bg-[#1a1614] shadow-xl">
            <div className="flex items-center justify-between border-b border-warm-card-border px-4 py-3">
              <div>
                <h3 className="text-sm font-medium text-warm-cream">Select products</h3>
                <p className="text-[11px] text-warm-muted">Tap a product to add — stays open for multiple items</p>
              </div>
              <button type="button" onClick={() => setProductsOpen(false)}
                className="rounded-lg p-1.5 text-warm-muted hover:text-warm-cream" aria-label="Close">
                <X size={18} />
              </button>
            </div>

            <div className="border-b border-warm-card-border px-4 py-3">
              <input value={productSearch} onChange={(e) => setProductSearch(e.target.value)}
                placeholder="Search products…" className={fieldClass} autoFocus />
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-3">
              {loading ? (
                <div className="h-32 animate-pulse rounded-xl bg-warm-card" />
              ) : groupedProducts.length === 0 ? (
                <p className="py-8 text-center text-sm text-warm-muted">
                  {products.length === 0 ? 'No active products. Add inventory first.' : 'No products match your search.'}
                </p>
              ) : (
                <div className="space-y-4">
                  {groupedProducts.map(([cat, items]) => (
                    <div key={cat}>
                      <p className="mb-2 text-[10px] uppercase tracking-wide text-warm-muted/50">{cat}</p>
                      <div className="grid grid-cols-2 gap-2">
                        {items.map((p) => {
                          const onHand = totalStockUnits(p);
                          const out = onHand <= 0;
                          const added = cart.some((l) => l.product.id === p.id);
                          return (
                            <button key={p.id} type="button" disabled={out || added}
                              onClick={() => addToCart(p)}
                              className={`rounded-lg border p-3 text-left transition-colors disabled:opacity-40 ${
                                added ? 'border-warm-accent/50 bg-warm-accent/10' : 'border-warm-card-border bg-warm-card hover:border-warm-accent/50'
                              }`}>
                              <div className="flex items-start justify-between gap-2">
                                <p className="text-sm font-medium text-warm-cream truncate">{p.name}</p>
                                {added && (
                                  <span className="shrink-0 rounded-md bg-warm-accent px-1.5 py-0.5 text-[10px] font-semibold text-[#1a1614]">Added</span>
                                )}
                              </div>
                              <p className="text-xs text-warm-accent">{formatCanteenMoney(p.unitPrice)}</p>
                              <p className={`text-[10px] mt-1 ${out ? 'text-red-400' : 'text-warm-muted/60'}`}>
                                {out ? 'Out of stock' : `Stock: ${formatStockDisplay(p)}`}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="border-t border-warm-card-border px-4 py-3 flex items-center justify-between gap-3">
              <p className="text-xs text-warm-muted">
                {cart.length > 0 ? `${totalUnits} sold units · ${formatCanteenMoney(total)}` : 'Nothing selected yet'}
              </p>
              <button type="button" onClick={() => setProductsOpen(false)}
                className="rounded-lg bg-warm-accent px-4 py-2 text-xs font-medium text-[#1a1614]">
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
