'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { ChevronLeft, Package, Plus, RotateCcw, Truck, Wallet } from 'lucide-react';
import { api } from '@/lib/api';
import { ApiError } from '@/lib/api-error';
import { friendlyErrorMessage } from '@/lib/errors';
import {
  formatCanteenDateTime,
  formatCanteenMoney,
  formatStockDisplay,
  totalStockUnits,
  unitsPerBoxOf,
  type CanteenReturnReason,
  type CanteenSupplierReturn,
} from '@/lib/canteen';
import { showToast } from '@/components/toast';

const fieldClass =
  'w-full rounded-lg border border-warm-card-border bg-[#1a1614] px-3 py-2 text-xs text-warm-cream outline-none focus:border-warm-accent';

type RestockLine = {
  productId: string;
  stockBoxes: string;
  stockUnits: string;
  unitCost: string;
  lineTotalPaid: string;
};

const emptyRestockLine = (): RestockLine => ({
  productId: '',
  stockBoxes: '',
  stockUnits: '',
  unitCost: '',
  lineTotalPaid: '',
});

function parseRestockQuantity(
  product: { unitsPerBox?: number | null } | undefined,
  stockBoxes: string,
  stockUnits: string,
): number | null {
  if (!product) return null;
  const upb = unitsPerBoxOf(product.unitsPerBox);
  const boxes = stockBoxes.trim() === '' ? 0 : Number(stockBoxes);
  const units = stockUnits.trim() === '' ? 0 : Number(stockUnits);

  if (upb > 1) {
    if (!Number.isInteger(boxes) || boxes < 0 || !Number.isInteger(units) || units < 0) return null;
    if (boxes === 0 && units === 0) return null;
    const total = boxes * upb + units;
    return total > 0 ? total : null;
  }

  if (stockUnits.trim() === '') return null;
  if (!Number.isInteger(units) || units <= 0) return null;
  return units;
}

function buildRestockItem(
  line: RestockLine,
  product: { id: string; unitsPerBox?: number | null },
) {
  const quantity = parseRestockQuantity(product, line.stockBoxes, line.stockUnits);
  if (quantity == null) return null;

  let unitCost: number;
  let lineTotal: number;

  if (line.lineTotalPaid.trim() !== '') {
    lineTotal = Number(line.lineTotalPaid);
    if (!Number.isFinite(lineTotal) || lineTotal < 0) return null;
    unitCost = lineTotal / quantity;
  } else if (line.unitCost.trim() !== '') {
    unitCost = Number(line.unitCost);
    if (!Number.isFinite(unitCost) || unitCost < 0) return null;
    lineTotal = quantity * unitCost;
  } else {
    return null;
  }

  return { productId: line.productId, quantity, unitCost, lineTotal };
}

function syncLineCosts(
  line: RestockLine,
  product: { unitsPerBox?: number | null } | undefined,
  source: 'unit' | 'total' | 'qty',
): RestockLine {
  const next = { ...line };
  const quantity = product ? parseRestockQuantity(product, line.stockBoxes, line.stockUnits) : null;
  if (!quantity) return next;

  if (source === 'unit' && line.unitCost.trim() !== '') {
    const unitCost = Number(line.unitCost);
    if (Number.isFinite(unitCost) && unitCost >= 0) {
      next.lineTotalPaid = String(Math.round(unitCost * quantity * 100) / 100);
    }
  } else if (source === 'total' && line.lineTotalPaid.trim() !== '') {
    const total = Number(line.lineTotalPaid);
    if (Number.isFinite(total) && total >= 0) {
      next.unitCost = String(Math.round((total / quantity) * 100) / 100);
    }
  } else if (source === 'qty') {
    if (line.lineTotalPaid.trim() !== '') {
      const total = Number(line.lineTotalPaid);
      if (Number.isFinite(total) && total >= 0) {
        next.unitCost = String(Math.round((total / quantity) * 100) / 100);
      }
    } else if (line.unitCost.trim() !== '') {
      const unitCost = Number(line.unitCost);
      if (Number.isFinite(unitCost) && unitCost >= 0) {
        next.lineTotalPaid = String(Math.round(unitCost * quantity * 100) / 100);
      }
    }
  }

  return next;
}

type ReturnLine = {
  productId: string;
  boxes: string;
  units: string;
  unitCost: string;
  lineTotal: string;
  /** Which money field the user last edited — kept stable when qty changes. */
  costSource: 'unit' | 'total';
};

const emptyReturnLine = (): ReturnLine => ({
  productId: '', boxes: '', units: '', unitCost: '', lineTotal: '', costSource: 'unit',
});

const asRestockLine = (line: ReturnLine): RestockLine => ({
  productId: line.productId,
  stockBoxes: line.boxes,
  stockUnits: line.units,
  unitCost: line.unitCost,
  lineTotalPaid: line.lineTotal,
});

const asReturnLine = (line: RestockLine, costSource: 'unit' | 'total' = 'unit'): ReturnLine => ({
  productId: line.productId,
  boxes: line.stockBoxes,
  units: line.stockUnits,
  unitCost: line.unitCost,
  lineTotal: line.lineTotalPaid,
  costSource,
});

const syncReturnCosts = (
  line: ReturnLine,
  product: { unitsPerBox?: number | null } | undefined,
  source: 'unit' | 'total' | 'qty',
) => {
  // Quantity edits must preserve whichever money field the user last set.
  const effective: 'unit' | 'total' = source === 'qty' ? line.costSource : source;
  return asReturnLine(syncLineCosts(asRestockLine(line), product, effective), effective);
};

function buildReturnItem(
  line: ReturnLine,
  product: { id: string; unitsPerBox?: number | null },
) {
  const quantity = parseRestockQuantity(product, line.boxes, line.units);
  if (quantity == null) return null;

  let unitCost: number;
  let lineTotal: number;
  if (line.lineTotal.trim() !== '') {
    lineTotal = Number(line.lineTotal);
    if (!Number.isFinite(lineTotal) || lineTotal < 0) return null;
    unitCost = lineTotal / quantity;
  } else if (line.unitCost.trim() !== '') {
    unitCost = Number(line.unitCost);
    if (!Number.isFinite(unitCost) || unitCost < 0) return null;
    lineTotal = quantity * unitCost;
  } else {
    return null;
  }

  return {
    productId: line.productId,
    returnedBoxes: line.boxes.trim() === '' ? 0 : Number(line.boxes),
    returnedUnits: line.units.trim() === '' ? 0 : Number(line.units),
    quantity,
    unitCost,
    lineTotal: Math.round(lineTotal * 100) / 100,
  };
}

type HistoryRow = {
  id: string;
  kind: 'order' | 'return';
  date: string;
  items: string;
  by?: string | null;
  amount: number | string;
};

type SupplierDetail = {
  supplier: {
    id: string;
    name: string;
    contactNumber?: string | null;
    note?: string | null;
    balanceOwedToSupplier: number | string;
    balanceSupplierOwesUs: number | string;
  };
  stats: {
    totalPurchased: number;
    totalReturns: number;
    netPurchased: number;
    totalPaid: number;
    remainingOwed: number;
    theyOweUs: number;
    purchaseCount: number;
    returnCount: number;
    paymentCount: number;
  };
  purchases: Array<{
    id: string;
    purchaseDate: string;
    totalCost: number | string;
    note?: string | null;
    items?: Array<{ quantity: number; unitCost: number | string; product?: { name: string } }>;
    createdBy?: { name: string } | null;
  }>;
  payments: Array<{
    id: string;
    paidAt: string;
    amount: number | string;
    direction: string;
    note?: string | null;
    createdBy?: { name: string } | null;
  }>;
  returns: CanteenSupplierReturn[];
};

export default function CanteenSupplierDetailPage() {
  const router = useRouter();
  const params = useParams();
  const id = params.id as string;
  const [detail, setDetail] = useState<SupplierDetail | null>(null);
  const [products, setProducts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [activePanel, setActivePanel] = useState<'history' | 'payments' | 'returns' | 'restock' | 'pay'>('history');
  const [historyFilter, setHistoryFilter] = useState<'all' | 'orders' | 'returns'>('all');
  const [restockLines, setRestockLines] = useState<RestockLine[]>([emptyRestockLine()]);
  const [returnLines, setReturnLines] = useState<ReturnLine[]>([emptyReturnLine()]);
  const [returnReasons, setReturnReasons] = useState<CanteenReturnReason[]>([]);
  const [reasonId, setReasonId] = useState('');
  const [newReason, setNewReason] = useState('');
  const [returnNote, setReturnNote] = useState('');
  const [returnSubmitting, setReturnSubmitting] = useState(false);
  const returnSubmittingRef = useRef(false);
  const returnIdemRef = useRef<string | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payNote, setPayNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [editProfile, setEditProfile] = useState(false);
  const [profileForm, setProfileForm] = useState({ name: '', contactNumber: '', note: '' });

  const load = useCallback(() => {
    if (!id) return;
    setLoading(true);
    Promise.all([
      api.getCanteenSupplierDetail(id),
      api.getCanteenProducts(false),
      api.getCanteenReturnReasons(),
    ])
      .then(([d, p, reasons]) => {
        setDetail(d.data);
        setProducts(p.data || []);
        setReturnReasons(reasons.data || []);
      })
      .catch((e) => showToast('error', e.message))
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!detail?.supplier) return;
    setProfileForm({
      name: detail.supplier.name,
      contactNumber: detail.supplier.contactNumber || '',
      note: detail.supplier.note || '',
    });
  }, [detail?.supplier]);

  const saveProfile = async () => {
    if (!profileForm.name.trim()) {
      showToast('error', 'Supplier name is required');
      return;
    }
    setSubmitting(true);
    try {
      await api.patchCanteenSupplier(id, {
        name: profileForm.name.trim(),
        contactNumber: profileForm.contactNumber.trim() || null,
        note: profileForm.note.trim() || null,
      });
      showToast('success', 'Supplier updated');
      setEditProfile(false);
      load();
    } catch (e: unknown) {
      showToast('error', e instanceof Error ? e.message : 'Failed');
    } finally {
      setSubmitting(false);
    }
  };

  const submitRestock = async () => {
    const items = restockLines
      .map((l) => {
        if (!l.productId || !productIds.has(l.productId)) return null;
        const product = activeProducts.find((p) => p.id === l.productId);
        const built = product ? buildRestockItem(l, product) : null;
        if (!built) return null;
        return { productId: built.productId, quantity: built.quantity, unitCost: built.unitCost };
      })
      .filter((l): l is { productId: string; quantity: number; unitCost: number } => l !== null);

    if (!items.length) {
      showToast('error', 'Select product, boxes and/or units, and unit cost');
      return;
    }

    const seen = new Set<string>();
    for (const item of items) {
      if (seen.has(item.productId)) {
        showToast('error', 'Same product cannot appear twice — combine quantities');
        return;
      }
      seen.add(item.productId);
    }

    setSubmitting(true);
    try {
      await api.createCanteenRestock({ supplierId: id, items, paidImmediately: false });
      showToast('success', 'Restock order recorded');
      setRestockLines([emptyRestockLine()]);
      load();
      setActivePanel('history');
    } catch (e: unknown) {
      showToast('error', e instanceof Error ? e.message : 'Failed');
    } finally {
      setSubmitting(false);
    }
  };

  const newReturnIdempotencyKey = (): string => {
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
  const getReturnIdemKey = () => {
    if (!returnIdemRef.current) returnIdemRef.current = newReturnIdempotencyKey();
    return returnIdemRef.current;
  };

  const submitReturn = async () => {
    if (returnSubmittingRef.current) return;

    const items = parsedReturnLines
      .filter((r) => r.built != null && !r.overStock)
      .map((r) => ({
        productId: r.built!.productId,
        returnedBoxes: r.built!.returnedBoxes,
        returnedUnits: r.built!.returnedUnits,
        unitCost: r.built!.unitCost,
      }));
    if (!items.length) {
      showToast('error', 'Select a product, quantity and cost for the return');
      return;
    }
    if (returnOverStock) {
      showToast('error', `Only ${returnOverStock.available} units in stock — cannot return ${returnOverStock.built!.quantity}`);
      return;
    }
    const seen = new Set<string>();
    for (const item of items) {
      if (seen.has(item.productId)) {
        showToast('error', 'Same product cannot appear twice — combine quantities');
        return;
      }
      seen.add(item.productId);
    }
    if (!reasonId && !newReason.trim()) {
      showToast('error', 'Select or enter a return reason');
      return;
    }

    returnSubmittingRef.current = true;
    setReturnSubmitting(true);
    let outcome: 'success' | 'terminal' | 'uncertain' = 'uncertain';
    try {
      await api.createCanteenSupplierReturn({
        supplierId: id,
        items,
        ...(reasonId === '__new__'
          ? { reasonName: newReason.trim() }
          : { reasonId: reasonId || undefined }),
        note: returnNote.trim() || undefined,
        idempotencyKey: getReturnIdemKey(),
      });
      outcome = 'success';
      showToast('success', 'Return recorded');
      setReturnLines([emptyReturnLine()]);
      setReasonId('');
      setNewReason('');
      setReturnNote('');
      load();
      setActivePanel('history');
    } catch (e) {
      outcome = e instanceof ApiError && e.isUncertain ? 'uncertain' : 'terminal';
      showToast('error', friendlyErrorMessage(e));
    } finally {
      returnSubmittingRef.current = false;
      setReturnSubmitting(false);
      if (outcome !== 'uncertain') returnIdemRef.current = null;
    }
  };

  const recordPayment = async (amount?: number) => {
    const paid = amount ?? Number(payAmount);
    if (!paid || paid <= 0) {
      showToast('error', 'Enter a valid amount');
      return;
    }
    setSubmitting(true);
    try {
      await api.postCanteenSupplierPayment(id, {
        amount: paid,
        direction: 'WE_PAID_SUPPLIER',
        note: payNote.trim() || undefined,
      });
      setPayAmount('');
      setPayNote('');
      showToast('success', 'Payment recorded');
      load();
      setActivePanel('payments');
    } catch (e: unknown) {
      showToast('error', e instanceof Error ? e.message : 'Failed');
    } finally {
      setSubmitting(false);
    }
  };

  // One combined ledger: newest activity first ("appended at top").
  // Kept above the early returns so hook order stays stable while loading.
  const historyRows = useMemo<HistoryRow[]>(() => {
    const orderHistory = detail?.purchases || [];
    const returnHistory = detail?.returns || [];
    const rows: HistoryRow[] = [
      ...orderHistory.map((p) => ({
        id: `order-${p.id}`,
        kind: 'order' as const,
        date: p.purchaseDate,
        items: (p.items || []).map((i) => `${i.product?.name ?? 'Item'} ×${i.quantity}`).join(', '),
        by: p.createdBy?.name,
        amount: p.totalCost,
      })),
      ...returnHistory.map((r) => ({
        id: `return-${r.id}`,
        kind: 'return' as const,
        date: r.returnDate,
        items: (r.items || []).map((i) => `${i.product?.name ?? 'Item'} ×${i.quantity}`).join(', '),
        by: r.createdBy?.name,
        amount: r.totalReturnAmount,
      })),
    ];
    return rows
      .filter((row) => historyFilter === 'all'
        || (historyFilter === 'orders' ? row.kind === 'order' : row.kind === 'return'))
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [detail?.purchases, detail?.returns, historyFilter]);

  if (loading) {
    return <main className="mx-auto max-w-5xl px-6 py-10"><div className="h-48 animate-pulse rounded-xl bg-warm-card" /></main>;
  }

  if (!detail) {
    return <main className="mx-auto max-w-5xl px-6 py-10"><p className="text-sm text-warm-muted">Supplier not found</p></main>;
  }

  const { supplier, stats, purchases, payments, returns } = detail;
  const owed = stats.remainingOwed;
  const activeProducts = products.filter((p) => p.isActive !== false);
  const productIds = new Set(activeProducts.map((p) => p.id));
  const productMap = new Map(activeProducts.map((p) => [p.id, p]));

  const parsedRestockLines = restockLines.map((line) => {
    const product = line.productId ? productMap.get(line.productId) : undefined;
    const built = product ? buildRestockItem(line, product) : null;
    return { line, product, built };
  });

  const hasValidRestockLine = parsedRestockLines.some((r) => r.built != null);

  const orderGrandTotal = parsedRestockLines.reduce((sum, r) => sum + (r.built?.lineTotal ?? 0), 0);

  const parsedReturnLines = returnLines.map((line) => {
    const product = line.productId ? productMap.get(line.productId) : undefined;
    const built = product ? buildReturnItem(line, product) : null;
    const available = product ? totalStockUnits(product) : 0;
    return { line, product, built, available, overStock: built != null && built.quantity > available };
  });
  const returnOverStock = parsedReturnLines.find((r) => r.overStock);
  const returnGrandTotal = parsedReturnLines.reduce((sum, r) => sum + (r.built?.lineTotal ?? 0), 0);
  const hasValidReturnLine = parsedReturnLines.some((r) => r.built != null && !r.overStock);

  return (
    <main className="mx-auto max-w-5xl px-6 py-10">
      <button type="button" onClick={() => router.push('/admin/canteen/suppliers')} className="mb-4 flex items-center gap-1 text-xs text-warm-muted hover:text-warm-cream">
        <ChevronLeft size={14} /> Suppliers
      </button>

      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="rounded-xl border border-warm-card-border bg-warm-card p-3">
            <Truck size={22} className="text-yellow-400" />
          </div>
          <div>
            <h1 className="text-xl font-light text-warm-cream">{supplier.name}</h1>
            <p className="mt-1 text-xs text-warm-muted">{supplier.contactNumber || 'No contact info'}</p>
            {supplier.note && (
              <p className="mt-2 text-xs text-warm-muted/80 max-w-lg whitespace-pre-wrap">{supplier.note}</p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setEditProfile((v) => !v)} className="inline-flex items-center gap-1.5 rounded-lg border border-warm-card-border px-4 py-2 text-xs text-warm-cream hover:border-warm-accent/50">
            Edit details
          </button>
          <button type="button" onClick={() => setActivePanel('restock')} className="inline-flex items-center gap-1.5 rounded-lg bg-warm-accent px-4 py-2 text-xs font-medium text-[#1a1614]">
            <Package size={14} /> New order
          </button>
          <button type="button" onClick={() => setActivePanel('returns')} className="inline-flex items-center gap-1.5 rounded-lg border border-warm-card-border px-4 py-2 text-xs text-warm-cream hover:border-warm-accent/50">
            <RotateCcw size={14} /> Return items
          </button>
          <button type="button" onClick={() => setActivePanel('pay')} className="inline-flex items-center gap-1.5 rounded-lg border border-warm-card-border px-4 py-2 text-xs text-warm-cream hover:border-warm-accent/50">
            <Wallet size={14} /> Record payment
          </button>
        </div>
      </div>

      {editProfile && (
        <section className="mb-6 rounded-xl border border-warm-card-border bg-warm-card p-5 max-w-lg space-y-3">
          <h2 className="text-sm font-medium text-warm-cream">Supplier details</h2>
          <input value={profileForm.name} onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })} placeholder="Supplier name" className={fieldClass} />
          <input value={profileForm.contactNumber} onChange={(e) => setProfileForm({ ...profileForm, contactNumber: e.target.value })} placeholder="Contact info" className={fieldClass} />
          <textarea value={profileForm.note} onChange={(e) => setProfileForm({ ...profileForm, note: e.target.value })} placeholder="Note" rows={3} className={`${fieldClass} resize-none`} />
          <div className="flex gap-2">
            <button type="button" onClick={() => setEditProfile(false)} disabled={submitting} className="flex-1 rounded-lg border py-2 text-xs text-warm-muted">Cancel</button>
            <button type="button" onClick={saveProfile} disabled={submitting} className="flex-1 rounded-lg bg-warm-accent py-2 text-xs text-[#1a1614]">{submitting ? 'Saving…' : 'Save'}</button>
          </div>
        </section>
      )}

      <div className="mb-8 grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Total purchased', value: formatCanteenMoney(stats.totalPurchased), sub: `${stats.purchaseCount} orders` },
          { label: 'Total returned', value: formatCanteenMoney(stats.totalReturns), sub: `${stats.returnCount} returns` },
          { label: 'Total paid', value: formatCanteenMoney(stats.totalPaid), sub: `${stats.paymentCount} payments` },
          { label: 'We owe (remaining)', value: formatCanteenMoney(owed), warn: owed > 0 },
          { label: 'They owe us', value: formatCanteenMoney(stats.theyOweUs), warn: stats.theyOweUs > 0 },
        ].map((s) => (
          <div key={s.label} className="rounded-xl border border-warm-card-border bg-warm-card px-4 py-3">
            <p className="text-[10px] uppercase tracking-wide text-warm-muted/60">{s.label}</p>
            <p className={`mt-1 text-lg font-medium ${s.warn ? 'text-amber-400' : 'text-warm-cream'}`}>{s.value}</p>
            {s.sub && <p className="text-[10px] text-warm-muted/50 mt-0.5">{s.sub}</p>}
          </div>
        ))}
      </div>

      <div className="mb-4 flex gap-2 border-b border-warm-card-border overflow-x-auto">
        {([
          ['history', `History (${stats.purchaseCount + stats.returnCount})`],
          ['payments', `Payments (${stats.paymentCount})`],
          ['restock', 'New order'],
          ['pay', 'Pay'],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setActivePanel(key)}
            className={`px-4 py-2 text-xs border-b-2 -mb-px whitespace-nowrap transition-colors ${
              activePanel === key ? 'border-warm-accent text-warm-cream' : 'border-transparent text-warm-muted hover:text-warm-cream'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {activePanel === 'history' && (
        <section className="rounded-xl border border-warm-card-border overflow-hidden">
          <div className="flex gap-2 border-b border-warm-card-border bg-warm-card/60 px-3 py-2">
            {([
              ['all', 'All'],
              ['orders', 'Orders'],
              ['returns', 'Return'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setHistoryFilter(key)}
                className={`rounded-lg border px-3 py-1 text-[11px] transition-colors ${
                  historyFilter === key
                    ? 'border-warm-accent bg-warm-accent/10 text-warm-cream'
                    : 'border-warm-card-border text-warm-muted hover:text-warm-cream'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {historyRows.length === 0 ? (
            <p className="p-6 text-sm text-warm-muted">No orders or returns recorded yet.</p>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-warm-card-border bg-warm-card/80 text-left text-warm-muted">
                  <th className="p-3">Date</th>
                  <th className="p-3">Type</th>
                  <th className="p-3">Items</th>
                  <th className="p-3">Recorded by</th>
                  <th className="p-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {historyRows.map((row) => (
                  <tr key={row.id} className="border-b border-warm-card-border/50">
                    <td className="p-3 text-warm-cream whitespace-nowrap">{formatCanteenDateTime(row.date)}</td>
                    <td className="p-3">
                      <span className={`inline-flex rounded-md border px-2 py-0.5 text-[10px] font-medium ${
                        row.kind === 'order'
                          ? 'border-green-900/40 bg-green-500/10 text-green-300'
                          : 'border-red-900/40 bg-red-500/10 text-red-300'
                      }`}>
                        {row.kind === 'order' ? 'Order' : 'Return'}
                      </span>
                    </td>
                    <td className="p-3 text-warm-muted">{row.items || '—'}</td>
                    <td className="p-3 text-warm-muted">{row.by || '—'}</td>
                    <td className={`p-3 text-right font-medium ${row.kind === 'order' ? 'text-warm-cream' : 'text-red-300'}`}>
                      {formatCanteenMoney(row.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}

      {activePanel === 'payments' && (
        <section className="rounded-xl border border-warm-card-border overflow-hidden">
          {payments.length === 0 ? (
            <p className="p-6 text-sm text-warm-muted">No payments yet.</p>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-warm-card-border bg-warm-card/80 text-left text-warm-muted">
                  <th className="p-3">Date</th>
                  <th className="p-3">Direction</th>
                  <th className="p-3">Note</th>
                  <th className="p-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={p.id} className="border-b border-warm-card-border/50">
                    <td className="p-3 text-warm-cream whitespace-nowrap">{formatCanteenDateTime(p.paidAt)}</td>
                    <td className="p-3 text-warm-muted">{p.direction === 'WE_PAID_SUPPLIER' ? 'We paid' : 'They paid us'}</td>
                    <td className="p-3 text-warm-muted">{p.note || '—'}</td>
                    <td className="p-3 text-right font-medium text-green-400">{formatCanteenMoney(p.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}

      {activePanel === 'restock' && (
        <section className="rounded-xl border border-warm-card-border bg-warm-card p-5 space-y-4 max-w-2xl">
          <div>
            <h2 className="text-sm font-medium text-warm-cream">New restock order</h2>
            <p className="mt-1 text-[11px] text-warm-muted">Enter boxes and/or units, then unit cost or total paid for that product.</p>
          </div>
          {parsedRestockLines.map(({ line, product, built }, i) => {
            const touched = line.productId || line.stockBoxes || line.stockUnits || line.unitCost || line.lineTotalPaid;
            const productMissing = !!touched && (!line.productId || !productIds.has(line.productId));
            const qtyTouched = line.stockBoxes !== '' || line.stockUnits !== '';
            const qtyMissing = !!touched && line.productId && !qtyTouched;
            const costTouched = line.unitCost !== '' || line.lineTotalPaid !== '';
            const costMissing = !!touched && line.productId && qtyTouched && !costTouched;
            const qtyInvalid = qtyTouched && line.productId && !parseRestockQuantity(product, line.stockBoxes, line.stockUnits) && costTouched;
            const boxed = product && unitsPerBoxOf(product.unitsPerBox) > 1;

            const patchLine = (patch: Partial<RestockLine>, syncSource?: 'unit' | 'total' | 'qty') => {
              const next = [...restockLines];
              let updated = { ...next[i], ...patch };
              if (syncSource) {
                updated = syncLineCosts(updated, productMap.get(updated.productId), syncSource);
              }
              next[i] = updated;
              setRestockLines(next);
            };

            return (
              <div key={i} className="rounded-lg border border-warm-card-border/60 bg-[#1a1614]/40 p-3 space-y-2">
                <select
                  value={line.productId}
                  onChange={(e) => {
                    const next = [...restockLines];
                    next[i] = { ...emptyRestockLine(), productId: e.target.value };
                    setRestockLines(next);
                  }}
                  className={`${fieldClass} ${productMissing ? 'border-red-500/50' : ''}`}
                >
                  <option value="" disabled className="bg-[#1a1614] text-warm-muted">Select product…</option>
                  {activeProducts.map((p) => (
                    <option key={p.id} value={p.id} className="bg-[#1a1614]">{p.name}</option>
                  ))}
                </select>

                {product && boxed ? (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-[10px] uppercase text-warm-muted/60">Boxes</label>
                      <input
                        value={line.stockBoxes}
                        onChange={(e) => patchLine({ stockBoxes: e.target.value }, 'qty')}
                        placeholder="0"
                        type="number"
                        min="0"
                        step="1"
                        className={fieldClass}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[10px] uppercase text-warm-muted/60">Extra units</label>
                      <input
                        value={line.stockUnits}
                        onChange={(e) => patchLine({ stockUnits: e.target.value }, 'qty')}
                        placeholder="0"
                        type="number"
                        min="0"
                        step="1"
                        className={fieldClass}
                      />
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="mb-1 block text-[10px] uppercase text-warm-muted/60">Units</label>
                    <input
                      value={line.stockUnits}
                      onChange={(e) => patchLine({ stockUnits: e.target.value }, 'qty')}
                      placeholder="Quantity"
                      type="number"
                      min="1"
                      step="1"
                      className={fieldClass}
                    />
                  </div>
                )}

                {product && boxed && (
                  <p className="text-[10px] text-warm-muted">1 box = {unitsPerBoxOf(product.unitsPerBox)} units</p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[10px] uppercase text-warm-muted/60">Cost per unit (PKR)</label>
                    <input
                      value={line.unitCost}
                      onChange={(e) => patchLine({ unitCost: e.target.value }, 'unit')}
                      placeholder="Single piece"
                      type="number"
                      min="0"
                      step="0.01"
                      className={fieldClass}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] uppercase text-warm-muted/60">Total paid (PKR)</label>
                    <input
                      value={line.lineTotalPaid}
                      onChange={(e) => patchLine({ lineTotalPaid: e.target.value }, 'total')}
                      placeholder="For this product line"
                      type="number"
                      min="0"
                      step="0.01"
                      className={fieldClass}
                    />
                  </div>
                </div>

                {built && product && (
                  <div className="rounded-lg border border-warm-accent/20 bg-warm-accent/5 px-3 py-2.5 text-xs text-warm-cream">
                    <span className="font-medium text-warm-accent">{formatCanteenMoney(built.lineTotal)}</span>
                    {' '}paid for{' '}
                    <span className="font-medium">
                      {boxed
                        ? formatStockDisplay({
                          stockBoxes: line.stockBoxes.trim() === '' ? 0 : Number(line.stockBoxes),
                          stockUnits: line.stockUnits.trim() === '' ? 0 : Number(line.stockUnits),
                          unitsPerBox: product.unitsPerBox,
                        })
                        : `${built.quantity} unit${built.quantity === 1 ? '' : 's'}`}
                    </span>
                    <span className="text-warm-muted">
                      {' '}({built.quantity} units @ {formatCanteenMoney(built.unitCost)}/unit)
                    </span>
                  </div>
                )}

                {productMissing && <p className="text-[10px] text-red-400">Choose a product</p>}
                {qtyMissing && <p className="text-[10px] text-red-400">Enter boxes and/or units</p>}
                {costMissing && <p className="text-[10px] text-red-400">Enter cost per unit or total paid</p>}
                {qtyInvalid && <p className="text-[10px] text-red-400">Invalid quantity</p>}
              </div>
            );
          })}
          {activeProducts.length === 0 && (
            <p className="text-xs text-warm-muted">No products yet. Add products before restocking.</p>
          )}
          <button type="button" onClick={() => setRestockLines([...restockLines, emptyRestockLine()])} className="text-xs text-warm-accent inline-flex items-center gap-1">
            <Plus size={12} /> Add line
          </button>
          {orderGrandTotal > 0 && (
            <div className="flex items-center justify-between rounded-lg border border-warm-accent/30 bg-warm-accent/5 px-4 py-3">
              <span className="text-xs text-warm-muted">Order total</span>
              <span className="text-base font-medium text-warm-cream">{formatCanteenMoney(orderGrandTotal)}</span>
            </div>
          )}
          <button type="button" disabled={submitting || !hasValidRestockLine || activeProducts.length === 0} onClick={submitRestock} className="w-full rounded-lg bg-warm-accent py-2.5 text-xs font-medium text-[#1a1614] disabled:opacity-50">
            {submitting ? 'Saving…' : 'Save order'}
          </button>
        </section>
      )}

      {activePanel === 'returns' && (
        <section className="rounded-xl border border-warm-card-border bg-warm-card p-5 space-y-4 max-w-2xl">
          <div>
            <h2 className="text-sm font-medium text-warm-cream">Return items to supplier</h2>
            <p className="mt-1 text-[11px] text-warm-muted">
              Returned units are removed from stock once and reduce what you owe this supplier.
            </p>
          </div>

          {returnOverStock?.built && (
            <div role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              Only {returnOverStock.available} units in stock — cannot return {returnOverStock.built.quantity}
            </div>
          )}

          {parsedReturnLines.map(({ line, product, built, available, overStock }, i) => {
            const patchLine = (patch: Partial<ReturnLine>, syncSource?: 'unit' | 'total' | 'qty') => {
              const next = [...returnLines];
              let updated = { ...next[i], ...patch };
              if (syncSource) updated = syncReturnCosts(updated, productMap.get(updated.productId), syncSource);
              next[i] = updated;
              setReturnLines(next);
            };
            const boxed = product && unitsPerBoxOf(product.unitsPerBox) > 1;

            return (
              <div key={i} className="rounded-lg border border-warm-card-border/60 bg-[#1a1614]/40 p-3 space-y-2">
                <select
                  value={line.productId}
                  onChange={(e) => {
                    const selected = productMap.get(e.target.value);
                    const next = [...returnLines];
                    let added: ReturnLine = {
                      ...emptyReturnLine(),
                      productId: e.target.value,
                      unitCost: selected ? String(selected.unitPrice) : '',
                    };
                    added = syncReturnCosts(added, selected, 'unit');
                    next[i] = added;
                    setReturnLines(next);
                  }}
                  className={fieldClass}
                >
                  <option value="" disabled className="bg-[#1a1614] text-warm-muted">Select product…</option>
                  {activeProducts.map((p) => (
                    <option key={p.id} value={p.id} className="bg-[#1a1614]">
                      {p.name} — {totalStockUnits(p)} units available
                    </option>
                  ))}
                </select>

                {product && boxed ? (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-[10px] uppercase text-warm-muted/60">Boxes</label>
                      <input value={line.boxes} onChange={(e) => patchLine({ boxes: e.target.value }, 'qty')}
                        placeholder="0" type="number" min="0" step="1" className={fieldClass} />
                    </div>
                    <div>
                      <label className="mb-1 block text-[10px] uppercase text-warm-muted/60">Extra units</label>
                      <input value={line.units} onChange={(e) => patchLine({ units: e.target.value }, 'qty')}
                        placeholder="0" type="number" min="0" step="1" className={fieldClass} />
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="mb-1 block text-[10px] uppercase text-warm-muted/60">Units</label>
                    <input value={line.units} onChange={(e) => patchLine({ units: e.target.value }, 'qty')}
                      placeholder="Quantity" type="number" min="0" step="1" className={fieldClass} />
                  </div>
                )}

                {product && (
                  <p className="text-[10px] text-warm-muted">
                    Available: {available} units
                    {boxed ? ` · 1 box = ${unitsPerBoxOf(product.unitsPerBox)} units` : ''}
                  </p>
                )}

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[10px] uppercase text-warm-muted/60">Cost per unit (PKR)</label>
                    <input value={line.unitCost} onChange={(e) => patchLine({ unitCost: e.target.value }, 'unit')}
                      placeholder="Unit cost" type="number" min="0" step="0.01" className={fieldClass} />
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] uppercase text-warm-muted/60">Total paid (PKR)</label>
                    <input value={line.lineTotal} onChange={(e) => patchLine({ lineTotal: e.target.value }, 'total')}
                      placeholder="Return amount" type="number" min="0" step="0.01" className={fieldClass} />
                  </div>
                </div>

                {built && !overStock && (
                  <p className="text-[11px] text-warm-cream">
                    {formatCanteenMoney(built.lineTotal)} for {built.quantity} units @ {formatCanteenMoney(built.unitCost)}/unit
                  </p>
                )}
                {overStock && built && (
                  <p role="alert" className="text-[11px] text-red-400">
                    Only {available} units in stock — cannot return {built.quantity}
                  </p>
                )}
              </div>
            );
          })}

          <button type="button" onClick={() => setReturnLines([...returnLines, emptyReturnLine()])} className="text-xs text-warm-accent inline-flex items-center gap-1">
            <Plus size={12} /> Add line
          </button>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[10px] uppercase text-warm-muted/60">Reason</label>
              <select value={reasonId} onChange={(e) => setReasonId(e.target.value)} className={fieldClass}>
                <option value="">Select reason…</option>
                {returnReasons.map((r) => (
                  <option key={r.id} value={r.id} className="bg-[#1a1614]">{r.name}</option>
                ))}
                <option value="__new__" className="bg-[#1a1614]">Type a new reason…</option>
              </select>
            </div>
            {reasonId === '__new__' && (
              <div>
                <label className="mb-1 block text-[10px] uppercase text-warm-muted/60">New reason</label>
                <input value={newReason} onChange={(e) => setNewReason(e.target.value)}
                  placeholder="e.g. Damaged in transit" className={fieldClass} />
              </div>
            )}
          </div>
          <input value={returnNote} onChange={(e) => setReturnNote(e.target.value)}
            placeholder="Note (optional)" className={fieldClass} />

          {returnGrandTotal > 0 && (
            <div className="flex items-center justify-between rounded-lg border border-warm-accent/30 bg-warm-accent/5 px-4 py-3">
              <span className="text-xs text-warm-muted">Return total</span>
              <span className="text-base font-medium text-warm-cream">{formatCanteenMoney(returnGrandTotal)}</span>
            </div>
          )}

          <button type="button"
            disabled={returnSubmitting || !hasValidReturnLine || !!returnOverStock || (!reasonId && !newReason.trim())}
            onClick={submitReturn}
            className="w-full rounded-lg bg-warm-accent py-2.5 text-xs font-medium text-[#1a1614] disabled:opacity-50">
            {returnSubmitting ? 'Saving…' : 'Confirm Return'}
          </button>
        </section>
      )}

      {activePanel === 'pay' && (
        <section className="rounded-xl border border-warm-card-border bg-warm-card p-5 max-w-md">
          <h2 className="text-sm font-medium text-warm-cream mb-1">Pay supplier</h2>
          <p className="text-xs text-warm-muted mb-4">
            We owe: <span className="text-amber-400 font-medium">{formatCanteenMoney(owed)}</span>
          </p>
          <div className="space-y-3">
            <input value={payAmount} onChange={(e) => setPayAmount(e.target.value)} placeholder="Amount (PKR)" type="number" min="0" className={fieldClass} />
            <input value={payNote} onChange={(e) => setPayNote(e.target.value)} placeholder="Note (optional)" className={fieldClass} />
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={submitting} onClick={() => recordPayment()} className="flex-1 rounded-lg bg-warm-accent py-2.5 text-xs font-medium text-[#1a1614] disabled:opacity-50">
                {submitting ? 'Saving…' : 'Save payment'}
              </button>
              {owed > 0 && (
                <button type="button" disabled={submitting} onClick={() => recordPayment(owed)} className="rounded-lg border border-warm-accent/50 px-4 py-2.5 text-xs text-warm-accent disabled:opacity-50">
                  Pay full {formatCanteenMoney(owed)}
                </button>
              )}
            </div>
          </div>
        </section>
      )}
    </main>
  );
}
