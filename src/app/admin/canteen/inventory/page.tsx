'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Boxes, ChevronLeft, Download, Printer } from 'lucide-react';
import { api } from '@/lib/api';
import {
  formatCanteenDateTime,
  formatCanteenMoney,
  formatStockDisplay,
  totalStockUnits,
  type CanteenProduct,
} from '@/lib/canteen';
import { downloadCsvText } from '@/lib/expenses-export';
import { showToast } from '@/components/toast';

const fieldClass =
  'w-full rounded-lg border border-warm-card-border bg-[#1a1614] px-3 py-2 text-xs text-warm-cream outline-none focus:border-warm-accent';

type StockFilter = 'all' | 'low' | 'out';
type ReportScope = 'available' | 'all';

const stockValue = (product: CanteenProduct) =>
  totalStockUnits(product) * Number(product.unitPrice || 0);

const csvCell = (value: string | number) =>
  `"${String(value).replace(/"/g, '""')}"`;

export default function CanteenInventoryPage() {
  const router = useRouter();
  const [products, setProducts] = useState<CanteenProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<StockFilter>('all');
  const [scope, setScope] = useState<ReportScope>('available');
  const [branchName, setBranchName] = useState('');
  const [editing, setEditing] = useState<CanteenProduct | null>(null);
  const [stockBoxes, setStockBoxes] = useState('');
  const [stockUnits, setStockUnits] = useState('');
  const [saving, setSaving] = useState(false);
  const submittingRef = useRef(false);

  const load = useCallback(() => {
    setLoading(true);
    api.getCanteenProducts(false)
      .then((r) => setProducts(r.data || []))
      .catch((e) => showToast('error', e instanceof Error ? e.message : 'Failed to load stock'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const branchId = localStorage.getItem('activeBranchId');
    if (!branchId) return;
    api.getBranch(branchId)
      .then((r) => setBranchName(r.data?.name || ''))
      .catch(() => setBranchName(''));
  }, []);

  useEffect(() => {
    const refresh = () => load();
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') refresh();
    });
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [load]);

  const activeProducts = useMemo(
    () => products.filter((p) => p.isActive),
    [products],
  );

  const stats = useMemo(() => {
    const low = activeProducts.filter((p) => {
      const total = totalStockUnits(p);
      return total > 0 && total <= p.lowStockThreshold;
    });
    const out = activeProducts.filter((p) => totalStockUnits(p) <= 0);
    return { total: activeProducts.length, low: low.length, out: out.length };
  }, [activeProducts]);

  const filtered = useMemo(() => {
    if (filter === 'low') {
      return activeProducts.filter((p) => {
        const total = totalStockUnits(p);
        return total > 0 && total <= p.lowStockThreshold;
      });
    }
    if (filter === 'out') {
      return activeProducts.filter((p) => totalStockUnits(p) <= 0);
    }
    return activeProducts;
  }, [activeProducts, filter]);

  /** What Print / Download will include — independent of the screen filter. */
  const reportRows = useMemo(
    () => scope === 'available'
      ? activeProducts.filter((p) => totalStockUnits(p) > 0)
      : activeProducts,
    [activeProducts, scope],
  );

  const reportTotals = useMemo(() => reportRows.reduce((acc, p) => ({
    boxes: acc.boxes + p.stockBoxes,
    units: acc.units + p.stockUnits,
    totalUnits: acc.totalUnits + totalStockUnits(p),
    value: acc.value + stockValue(p),
  }), { boxes: 0, units: 0, totalUnits: 0, value: 0 }), [reportRows]);

  const scopeLabel = scope === 'available' ? 'Available stock only' : 'All active items';
  const printedAt = formatCanteenDateTime(new Date());

  const openStockEdit = (p: CanteenProduct) => {
    setEditing(p);
    setStockBoxes(String(p.stockBoxes));
    setStockUnits(String(p.stockUnits));
  };

  const saveStock = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (submittingRef.current || !editing) return;
    const boxes = Number(stockBoxes);
    const units = Number(stockUnits);
    if (!Number.isInteger(boxes) || boxes < 0 || !Number.isInteger(units) || units < 0) {
      showToast('error', 'Boxes and units must be whole numbers ≥ 0');
      return;
    }
    submittingRef.current = true;
    setSaving(true);
    try {
      await api.patchCanteenProduct(editing.id, { stockBoxes: boxes, stockUnits: units });
      showToast('success', 'Stock updated');
      setEditing(null);
      load();
    } catch (err: unknown) {
      showToast('error', err instanceof Error ? err.message : 'Failed to update stock');
    } finally {
      submittingRef.current = false;
      setSaving(false);
    }
  };

  const downloadStockCsv = () => {
    if (!reportRows.length) return;
    const headers = [
      'Product Name', 'Category', 'Boxes', 'Loose Units', 'Units/Box',
      'Total Units', 'Unit Price', 'Stock Value',
    ];
    const rows = reportRows.map((p) => [
      csvCell(p.name),
      csvCell(p.category?.name || ''),
      csvCell(p.stockBoxes),
      csvCell(p.stockUnits),
      csvCell(p.unitsPerBox ?? ''),
      csvCell(totalStockUnits(p)),
      csvCell(Number(p.unitPrice || 0).toFixed(2)),
      csvCell(stockValue(p).toFixed(2)),
    ].join(','));
    const totalRow = [
      csvCell('TOTAL'), csvCell(''),
      csvCell(reportTotals.boxes), csvCell(reportTotals.units), csvCell(''),
      csvCell(reportTotals.totalUnits), csvCell(''), csvCell(reportTotals.value.toFixed(2)),
    ].join(',');
    // BOM keeps Excel from mangling UTF-8 product names.
    const csv = `\uFEFF${[headers.map(csvCell).join(','), ...rows, totalRow].join('\r\n')}`;
    const filename = `canteen-stock-${new Date().toISOString().slice(0, 10)}.csv`;
    downloadCsvText(filename, csv);
    showToast('success', 'Stock CSV downloaded');
  };

  const filterBtn = (id: StockFilter, label: string) => (
    <button
      type="button"
      onClick={() => setFilter(id)}
      className={`rounded-lg border px-3 py-1.5 text-xs transition-colors print:hidden ${
        filter === id
          ? 'border-warm-accent bg-warm-accent/10 text-warm-cream'
          : 'border-warm-card-border text-warm-muted hover:text-warm-cream'
      }`}
    >
      {label}
    </button>
  );

  const scopeBtn = (id: ReportScope, label: string) => (
    <button
      type="button"
      onClick={() => setScope(id)}
      className={`rounded-lg border px-3 py-1.5 text-[11px] transition-colors print:hidden ${
        scope === id
          ? 'border-warm-accent bg-warm-accent/10 text-warm-cream'
          : 'border-warm-card-border text-warm-muted hover:text-warm-cream'
      }`}
    >
      {label}
    </button>
  );

  const boxed = editing && editing.unitsPerBox != null && editing.unitsPerBox > 1;

  return (
    <main className="mx-auto max-w-6xl px-6 py-10 print:max-w-none print:px-0 print:py-0">
      {/* Print-only report header */}
      <div className="mb-6 hidden border-b-2 border-[#111] pb-4 text-[#111] print:block">
        <h1 className="text-lg font-bold uppercase tracking-wide">Canteen Available Stock List</h1>
        <div className="mt-2 flex flex-wrap gap-x-8 text-xs">
          <span>Branch: <strong>{branchName || '—'}</strong></span>
          <span>Printed: {printedAt}</span>
          <span>Scope: {scopeLabel}</span>
          <span>Items: {reportRows.length}</span>
          <span>Total units: {reportTotals.totalUnits}</span>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <button type="button" onClick={() => router.push('/admin/canteen')} className="flex items-center gap-1 text-xs text-warm-muted hover:text-warm-cream">
          <ChevronLeft size={14} /> Canteen
        </button>
        <button
          type="button"
          onClick={() => window.print()}
          disabled={!reportRows.length}
          className="inline-flex items-center gap-1.5 rounded-lg border border-warm-card-border px-3 py-1.5 text-xs text-warm-cream disabled:opacity-40 hover:border-warm-accent/50"
        >
          <Printer size={14} /> Print Stock
        </button>
        <button
          type="button"
          onClick={downloadStockCsv}
          disabled={!reportRows.length}
          className="inline-flex items-center gap-1.5 rounded-lg bg-warm-accent px-3 py-1.5 text-xs font-medium text-[#1a1614] disabled:opacity-40"
        >
          <Download size={14} /> Download CSV
        </button>
      </div>

      <div className="mb-6 print:hidden">
        <h1 className="flex items-center gap-2 text-xl font-light text-warm-cream">
          <Boxes size={22} className="text-blue-400" /> Inventory
        </h1>
        <p className="mt-1 text-xs text-warm-muted">Stock as boxes + loose units per product</p>
      </div>

      <div className="mb-6 grid grid-cols-3 gap-3 print:hidden">
        {[
          { label: 'Active products', value: stats.total },
          { label: 'Low stock', value: stats.low, warn: stats.low > 0 },
          { label: 'Out of stock', value: stats.out, warn: stats.out > 0 },
        ].map((s) => (
          <div key={s.label} className="rounded-lg border border-warm-card-border bg-warm-card px-4 py-3">
            <p className="text-[10px] uppercase text-warm-muted/60">{s.label}</p>
            <p className={`text-lg font-medium ${s.warn ? 'text-red-400' : 'text-warm-cream'}`}>{s.value}</p>
          </div>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2 print:hidden">
        {filterBtn('all', 'All')}
        {filterBtn('low', `Low stock (${stats.low})`)}
        {filterBtn('out', `Out of stock (${stats.out})`)}
        <span className="mx-1 text-[10px] uppercase text-warm-muted/50">Print / CSV scope</span>
        {scopeBtn('available', 'Available stock')}
        {scopeBtn('all', 'All active items')}
      </div>

      {loading ? (
        <div className="h-32 animate-pulse rounded-xl bg-warm-card print:hidden" />
      ) : filtered.length === 0 ? (
        <p className="text-sm text-warm-muted print:hidden">
          {filter === 'all' ? 'No active products. Add products from the Products page.' : 'Nothing in this filter.'}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-warm-card-border print:overflow-visible print:rounded-none print:border-[#999]">
          <table className="w-full text-xs print:w-full print:text-[#111]">
            <thead>
              <tr className="border-b border-warm-card-border bg-warm-card/80 text-left text-warm-muted print:border-[#111] print:bg-transparent print:text-[#111]">
                <th className="p-3">#</th>
                <th className="p-3">Product Name</th>
                <th className="p-3">Category</th>
                <th className="p-3 text-right">Boxes</th>
                <th className="p-3 text-right">Loose Units</th>
                <th className="p-3 text-right">Units/Box</th>
                <th className="p-3 text-right">Total Available Units</th>
                <th className="p-3 text-right">Unit Price (PKR)</th>
                <th className="p-3 text-right">Stock Value (PKR)</th>
                <th className="p-3 print:hidden">Status</th>
                <th className="p-3 print:hidden" />
              </tr>
            </thead>
            <tbody>
              {filtered.map((p, index) => {
                const total = totalStockUnits(p);
                const out = total <= 0;
                const low = !out && total <= p.lowStockThreshold;
                return (
                  <tr key={p.id} className={`border-b border-warm-card-border/50 print:border-[#ddd] ${low || out ? 'bg-red-500/5 print:bg-transparent' : ''}`}>
                    <td className="p-3 text-warm-muted print:text-[#111]">{index + 1}</td>
                    <td className="p-3 text-warm-cream print:text-[#111]">{p.name}</td>
                    <td className="p-3 text-warm-muted print:text-[#111]">{p.category?.name || '—'}</td>
                    <td className="p-3 text-right tabular-nums">{p.stockBoxes}</td>
                    <td className="p-3 text-right tabular-nums">{p.stockUnits}</td>
                    <td className="p-3 text-right tabular-nums">{p.unitsPerBox ?? '—'}</td>
                    <td className="p-3 text-right font-medium tabular-nums text-warm-cream print:text-[#111]">{total}</td>
                    <td className="p-3 text-right tabular-nums">{formatCanteenMoney(p.unitPrice)}</td>
                    <td className="p-3 text-right tabular-nums">{formatCanteenMoney(stockValue(p))}</td>
                    <td className="p-3 print:hidden">
                      {out ? (
                        <span className="text-red-400">Out of stock</span>
                      ) : low ? (
                        <span className="text-amber-400">Low</span>
                      ) : (
                        <span className="text-green-400/80">OK</span>
                      )}
                    </td>
                    <td className="p-3 text-right print:hidden">
                      <button type="button" onClick={() => openStockEdit(p)} className="text-warm-accent hover:underline">
                        Edit stock
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t border-warm-card-border bg-warm-card/60 font-medium text-warm-cream print:border-[#111] print:bg-transparent print:text-[#111]">
                <td className="p-3" colSpan={3}>Totals</td>
                <td className="p-3 text-right tabular-nums">{filtered.reduce((s, p) => s + p.stockBoxes, 0)}</td>
                <td className="p-3 text-right tabular-nums">{filtered.reduce((s, p) => s + p.stockUnits, 0)}</td>
                <td className="p-3 text-right">—</td>
                <td className="p-3 text-right tabular-nums">{filtered.reduce((s, p) => s + totalStockUnits(p), 0)}</td>
                <td className="p-3 text-right">—</td>
                <td className="p-3 text-right tabular-nums">{formatCanteenMoney(filtered.reduce((s, p) => s + stockValue(p), 0))}</td>
                <td className="p-3 print:hidden" />
                <td className="p-3 print:hidden" />
              </tr>
            </tfoot>
          </table>
          <p className="sr-only print:not-sr-only print:mt-3 print:text-xs">
            Scope: {scopeLabel} · Displayed items: {filtered.length}
          </p>
        </div>
      )}

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 print:hidden">
          <form
            onSubmit={saveStock}
            className="w-full max-w-sm rounded-xl border border-warm-card-border bg-[#1a1614] p-5 space-y-3"
          >
            <h3 className="text-sm font-medium text-warm-cream">Edit stock — {editing.name}</h3>
            <p className="text-[11px] text-warm-muted">
              {editing.category?.name}
              {boxed ? ` · 1 box = ${editing.unitsPerBox} units` : ''}
            </p>
            {boxed ? (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[10px] uppercase text-warm-muted/60">Boxes</label>
                  <input
                    value={stockBoxes}
                    onChange={(e) => setStockBoxes(e.target.value)}
                    type="number"
                    min="0"
                    step="1"
                    className={fieldClass}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] uppercase text-warm-muted/60">Extra units</label>
                  <input
                    value={stockUnits}
                    onChange={(e) => setStockUnits(e.target.value)}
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
                  value={stockUnits}
                  onChange={(e) => setStockUnits(e.target.value)}
                  type="number"
                  min="0"
                  step="1"
                  className={fieldClass}
                />
              </div>
            )}
            <p className="text-[11px] text-warm-muted">
              Preview: {formatStockDisplay({
                stockBoxes: boxed ? Number(stockBoxes) || 0 : 0,
                stockUnits: Number(stockUnits) || 0,
                unitsPerBox: editing.unitsPerBox,
              })}
            </p>
            <div className="flex gap-2 pt-2">
              <button type="button" onClick={() => setEditing(null)} disabled={saving} className="flex-1 rounded-lg border border-warm-card-border py-2 text-xs text-warm-muted disabled:opacity-50">Cancel</button>
              <button type="submit" disabled={saving} className="flex-1 rounded-lg bg-warm-accent py-2 text-xs font-medium text-[#1a1614] disabled:opacity-50">
                {saving ? 'Saving…' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
