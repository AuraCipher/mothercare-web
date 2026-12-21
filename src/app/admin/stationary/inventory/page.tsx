'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Boxes, Download, Printer } from 'lucide-react';
import { api } from '@/lib/api';
import { formatCanteenMoney } from '@/lib/canteen';
import { downloadCsvText } from '@/lib/expenses-export';
import { showToast } from '@/components/toast';
import HierarchyBackButton from '@/components/hierarchy-back-button';

const fieldClass =
  'w-full rounded-lg border border-warm-card-border bg-[#1a1614] px-3 py-2 text-xs text-warm-cream outline-none focus:border-warm-accent';

type StockFilter = 'all' | 'low' | 'out';
type ReportScope = 'available' | 'all';

function totalStockUnits(p: any) {
  const perBundle = Number(p.unitsPerBundle || 1);
  return Number(p.stockBundles || 0) * perBundle + Number(p.stockUnits || 0);
}

/** Stationary prices are stored in paise — convert to PKR for the report. */
const stockValue = (p: any) => totalStockUnits(p) * (Number(p.unitPrice || 0) / 100);

const csvCell = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;

export default function StationaryInventoryPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<StockFilter>('all');
  const [scope, setScope] = useState<ReportScope>('available');
  const [editing, setEditing] = useState<any | null>(null);
  const [stockBundles, setStockBundles] = useState('');
  const [stockUnits, setStockUnits] = useState('');
  const [saving, setSaving] = useState(false);
  const submittingRef = useRef(false);

  const load = useCallback(() => {
    setLoading(true);
    api.getStationaryInventory()
      .then((r) => setRows(r.data || []))
      .catch((e) => showToast('error', e instanceof Error ? e.message : 'Failed to load stock'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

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

  const activeRows = useMemo(() => rows.filter((p) => p.isActive), [rows]);

  const stats = useMemo(() => {
    const low = activeRows.filter((p) => {
      const total = totalStockUnits(p);
      return total > 0 && total <= p.lowStockThreshold;
    });
    const out = activeRows.filter((p) => totalStockUnits(p) <= 0);
    return { total: activeRows.length, low: low.length, out: out.length };
  }, [activeRows]);

  const filtered = useMemo(() => {
    if (filter === 'low') {
      return activeRows.filter((p) => {
        const total = totalStockUnits(p);
        return total > 0 && total <= p.lowStockThreshold;
      });
    }
    if (filter === 'out') {
      return activeRows.filter((p) => totalStockUnits(p) <= 0);
    }
    return activeRows;
  }, [activeRows, filter]);

  /** What Print / Download will include — independent of the screen filter. */
  const reportRows = useMemo(
    () => scope === 'available'
      ? activeRows.filter((p) => totalStockUnits(p) > 0)
      : activeRows,
    [activeRows, scope],
  );

  const reportTotals = useMemo(() => reportRows.reduce((acc, p) => ({
    bundles: acc.bundles + Number(p.stockBundles || 0),
    units: acc.units + Number(p.stockUnits || 0),
    totalUnits: acc.totalUnits + totalStockUnits(p),
    value: acc.value + stockValue(p),
  }), { bundles: 0, units: 0, totalUnits: 0, value: 0 }), [reportRows]);

  const openStockEdit = (p: any) => {
    setEditing(p);
    setStockBundles(String(p.stockBundles || 0));
    setStockUnits(String(p.stockUnits || 0));
  };

  const saveStock = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (submittingRef.current || !editing) return;
    const bundles = Number(stockBundles);
    const units = Number(stockUnits);
    if (!Number.isInteger(bundles) || bundles < 0 || !Number.isInteger(units) || units < 0) {
      showToast('error', 'Bundles and units must be whole numbers ≥ 0');
      return;
    }
    submittingRef.current = true;
    setSaving(true);
    try {
      await api.adjustStationaryInventory({
        productId: editing.id,
        quantityBundles: bundles - Number(editing.stockBundles || 0),
        quantityUnits: units - Number(editing.stockUnits || 0),
      });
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
      'Product Name', 'Category', 'Bundles', 'Loose Units', 'Units/Bundle',
      'Total Units', 'Unit Price', 'Stock Value',
    ];
    const rows = reportRows.map((p) => [
      csvCell(p.name),
      csvCell(p.category?.name || ''),
      csvCell(p.stockBundles || 0),
      csvCell(p.stockUnits || 0),
      csvCell(p.unitsPerBundle ?? ''),
      csvCell(totalStockUnits(p)),
      csvCell((Number(p.unitPrice || 0) / 100).toFixed(2)),
      csvCell(stockValue(p).toFixed(2)),
    ].join(','));
    const totalRow = [
      csvCell('TOTAL'), csvCell(''),
      csvCell(reportTotals.bundles), csvCell(reportTotals.units), csvCell(''),
      csvCell(reportTotals.totalUnits), csvCell(''), csvCell(reportTotals.value.toFixed(2)),
    ].join(',');
    // BOM keeps Excel from mangling UTF-8 product names.
    const csv = `\uFEFF${[headers.map(csvCell).join(','), ...rows, totalRow].join('\r\n')}`;
    const filename = `stationary-stock-${new Date().toISOString().slice(0, 10)}.csv`;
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

  const bundled = editing && Number(editing.unitsPerBundle || 0) > 1;

  return (
    <main className="mx-auto max-w-6xl px-6 py-10 print:max-w-none print:px-0 print:py-0">
      {/* Print-only report header: school + document title only. */}
      <div className="mb-5 hidden text-center text-[#111] print:block">
        <h1 className="text-[15pt] font-bold uppercase tracking-[0.08em]">Mother Care School</h1>
        <p className="mt-1 text-[10pt] uppercase tracking-[0.25em]">Available Stock List</p>
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <HierarchyBackButton parentHref="/admin/stationary" label="Stationary" className="flex items-center gap-1 text-xs text-warm-muted hover:text-warm-cream" />
        <div className="inline-flex items-center gap-[3px]">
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
      </div>

      <div className="mb-6 print:hidden">
        <h1 className="flex items-center gap-2 text-xl font-light text-warm-cream">
          <Boxes size={22} className="text-blue-400" /> Inventory
        </h1>
        <p className="mt-1 text-xs text-warm-muted">Stock as bundles + loose units per product</p>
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
        <div className="overflow-x-auto rounded-xl border border-warm-card-border print:overflow-visible print:rounded-none print:border-none">
          <table className="w-full text-xs print:w-full print:table-fixed print:border-collapse print:text-[9pt] print:text-[#111]">
            <thead>
              <tr className="border-b border-warm-card-border bg-warm-card/80 text-left text-warm-muted print:border-b print:border-[#111] print:bg-transparent print:text-[#111]">
                <th className="px-3 py-2.5 print:w-[5%] print:px-1.5 print:py-1">#</th>
                <th className="px-3 py-2.5 print:w-[27%] print:px-1.5 print:py-1">Product</th>
                <th className="px-3 py-2.5 print:w-[16%] print:px-1.5 print:py-1">Category</th>
                <th className="px-3 py-2.5 print:w-[9%] print:px-1.5 print:py-1 text-right">Bundles</th>
                <th className="px-3 py-2.5 print:w-[10%] print:px-1.5 print:py-1 text-right">Loose</th>
                <th className="px-3 py-2.5 print:w-[13%] print:px-1.5 print:py-1 text-right">Total Units</th>
                <th className="px-3 py-2.5 print:w-[20%] print:px-1.5 print:py-1 text-right">Stock Value</th>
                <th className="px-3 py-2.5 print:px-1.5 print:py-1 print:hidden">Status</th>
                <th className="px-3 py-2.5 print:px-1.5 print:py-1 print:hidden" />
              </tr>
            </thead>
            <tbody>
              {filtered.map((p, index) => {
                const total = totalStockUnits(p);
                const out = total <= 0;
                const low = !out && total <= p.lowStockThreshold;
                return (
                  <tr key={p.id} className={`border-b border-warm-card-border/50 print:border-b print:border-[#ddd] ${low || out ? 'bg-red-500/5 print:bg-transparent' : ''}`}>
                    <td className="px-3 py-2.5 print:px-1.5 print:py-1 text-warm-muted print:text-[#111]">{index + 1}</td>
                    <td className="px-3 py-2.5 print:break-words print:px-1.5 print:py-1 text-warm-cream print:text-[#111]">{p.name}</td>
                    <td className="px-3 py-2.5 print:break-words print:px-1.5 print:py-1 text-warm-muted print:text-[#111]">{p.category?.name || '—'}</td>
                    <td className="px-3 py-2.5 print:px-1.5 print:py-1 text-right tabular-nums">{Number(p.stockBundles || 0)}</td>
                    <td className="px-3 py-2.5 print:px-1.5 print:py-1 text-right tabular-nums">{Number(p.stockUnits || 0)}</td>
                    <td className="px-3 py-2.5 print:px-1.5 print:py-1 text-right font-medium tabular-nums text-warm-cream print:text-[#111]">{total}</td>
                    <td className="px-3 py-2.5 print:px-1.5 print:py-1 text-right tabular-nums">{formatCanteenMoney(stockValue(p))}</td>
                    <td className="px-3 py-2.5 print:px-1.5 print:py-1 print:hidden">
                      {out ? (
                        <span className="text-red-400">Out of stock</span>
                      ) : low ? (
                        <span className="text-amber-400">Low</span>
                      ) : (
                        <span className="text-green-400/80">OK</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 print:px-1.5 print:py-1 text-right print:hidden">
                      <button type="button" onClick={() => openStockEdit(p)} className="text-warm-accent hover:underline">
                        Edit stock
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t border-warm-card-border bg-warm-card/60 font-medium text-warm-cream print:border-t print:border-[#111] print:bg-transparent print:text-[#111]">
                <td className="px-3 py-2.5 print:px-1.5 print:py-1" colSpan={3}>Totals</td>
                <td className="px-3 py-2.5 print:px-1.5 print:py-1 text-right tabular-nums">{filtered.reduce((s, p) => s + Number(p.stockBundles || 0), 0)}</td>
                <td className="px-3 py-2.5 print:px-1.5 print:py-1 text-right tabular-nums">{filtered.reduce((s, p) => s + Number(p.stockUnits || 0), 0)}</td>
                <td className="px-3 py-2.5 print:px-1.5 print:py-1 text-right tabular-nums">{filtered.reduce((s, p) => s + totalStockUnits(p), 0)}</td>
                <td className="px-3 py-2.5 print:px-1.5 print:py-1 text-right tabular-nums">{formatCanteenMoney(filtered.reduce((s, p) => s + stockValue(p), 0))}</td>
                <td className="px-3 py-2.5 print:px-1.5 print:py-1 print:hidden" />
                <td className="px-3 py-2.5 print:px-1.5 print:py-1 print:hidden" />
              </tr>
            </tfoot>
          </table>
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
              {bundled ? ` · 1 bundle = ${editing.unitsPerBundle} units` : ''}
            </p>
            {bundled ? (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[10px] uppercase text-warm-muted/60">Bundles</label>
                  <input
                    value={stockBundles}
                    onChange={(e) => setStockBundles(e.target.value)}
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
              Preview: {bundled
                ? `${Number(stockBundles) || 0} bundles + ${Number(stockUnits) || 0} units`
                : `${Number(stockUnits) || 0} units`}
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
