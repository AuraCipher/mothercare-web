'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { BarChart3, ChevronLeft } from 'lucide-react';
import { api } from '@/lib/api';
import { formatCanteenMoney, type CanteenDailySummary } from '@/lib/canteen';
import { showToast } from '@/components/toast';

const PAYMENT_BADGES: Record<string, { label: string; className: string }> = {
  CASH: { label: 'Cash', className: 'border-green-900/40 bg-green-500/10 text-green-300' },
  CREDIT: { label: 'Credit', className: 'border-pink-500/30 bg-pink-500/10 text-pink-300' },
  LOSS: { label: 'Loss', className: 'border-amber-500/40 bg-amber-500/10 text-amber-300' },
};

const qty = (value: number | null | undefined) => (value == null ? '—' : value);

export default function CanteenSummaryPage() {
  const router = useRouter();
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [summary, setSummary] = useState<CanteenDailySummary | null>(null);
  const [sales, setSales] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    Promise.all([api.getCanteenSummary(date), api.getCanteenSales(date)])
      .then(([s, list]) => {
        setSummary(s.data);
        setSales(list.data || []);
      })
      .catch((e) => showToast('error', e instanceof Error ? e.message : 'Failed to load summary'))
      .finally(() => setLoading(false));
  }, [date]);

  const rows = summary?.itemsSoldBreakdown || [];
  const hasDispatchRows = rows.some((row) => row.sentQty != null);
  const sentTotal = rows.reduce((sum, row) => sum + (row.sentQty ?? 0), 0);
  const returnedTotal = rows.reduce((sum, row) => sum + (row.returnedQty ?? 0), 0);
  const soldTotal = rows.reduce((sum, row) => sum + row.soldQty, 0);
  const revenueTotal = rows.reduce((sum, row) => sum + Number(row.revenue || 0), 0);

  return (
    <main className="mx-auto max-w-6xl px-6 py-10">
      <button type="button" onClick={() => router.push('/admin/canteen')} className="mb-4 flex items-center gap-1 text-xs text-warm-muted hover:text-warm-cream">
        <ChevronLeft size={14} /> Canteen
      </button>

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-xl font-light text-warm-cream">
          <BarChart3 size={22} className="text-cyan-400" /> Daily Summary
        </h1>
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="rounded-lg border border-warm-card-border bg-warm-card px-3 py-2 text-xs text-warm-cream"
        />
      </div>

      {loading ? (
        <div className="h-32 animate-pulse rounded-xl bg-warm-card" />
      ) : summary && (
        <>
          <div className="grid grid-cols-2 gap-3 mb-6 sm:grid-cols-4">
            {[
              { label: 'Total Sales', value: formatCanteenMoney(summary.totalSales) },
              { label: 'Cash Sales', value: formatCanteenMoney(summary.cashTotal) },
              { label: 'Credit Sales', value: formatCanteenMoney(summary.creditTotal) },
              {
                label: 'Loss',
                value: formatCanteenMoney(summary.lossTotal),
                warn: Number(summary.lossTotal) > 0,
              },
            ].map((card) => (
              <div key={card.label} className="rounded-lg border border-warm-card-border bg-warm-card px-4 py-3">
                <p className="text-[10px] uppercase text-warm-muted/60">{card.label}</p>
                <p className={`mt-1 text-lg font-medium tabular-nums ${card.warn ? 'text-amber-400' : 'text-warm-cream'}`}>
                  {card.value}
                </p>
              </div>
            ))}
          </div>

          {summary.dispatchTotals?.hasDispatchData && (
            <div className="mb-6 grid grid-cols-3 gap-3 rounded-lg border border-warm-card-border bg-warm-card/50 px-4 py-3">
              {[
                { label: 'Total Sent', value: summary.dispatchTotals.sentQty },
                { label: 'Total Returned', value: summary.dispatchTotals.returnedQty },
                { label: 'Total Sold', value: summary.dispatchTotals.soldQty },
              ].map((item) => (
                <div key={item.label} className="text-center">
                  <p className="text-[10px] uppercase text-warm-muted/60">{item.label}</p>
                  <p className="mt-1 text-base font-medium text-warm-cream tabular-nums">{item.value}</p>
                </div>
              ))}
            </div>
          )}

          <h2 className="text-sm font-medium text-warm-cream mb-2">Items breakdown</h2>
          <div className="overflow-x-auto rounded-xl border border-warm-card-border mb-6">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-warm-card-border bg-warm-card/80 text-left text-warm-muted">
                  <th className="p-3">Product</th>
                  <th className="p-3 text-right">Sent</th>
                  <th className="p-3 text-right">Returned</th>
                  <th className="p-3 text-right">Sold</th>
                  <th className="p-3 text-right">Revenue</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.productId} className="border-b border-warm-card-border/50">
                    <td className="p-3 text-warm-cream">{row.productName}</td>
                    <td className="p-3 text-right text-warm-muted">{qty(row.sentQty)}</td>
                    <td className="p-3 text-right text-warm-muted">{qty(row.returnedQty)}</td>
                    <td className="p-3 text-right font-medium text-warm-accent">{row.soldQty}</td>
                    <td className="p-3 text-right">{formatCanteenMoney(row.revenue)}</td>
                  </tr>
                ))}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={5} className="p-6 text-center text-warm-muted">No items recorded for this date.</td>
                  </tr>
                )}
              </tbody>
              {rows.length > 0 && (
                <tfoot>
                  <tr className="border-t border-warm-card-border bg-warm-card/60 font-medium text-warm-cream">
                    <td className="p-3">Totals</td>
                    <td className="p-3 text-right">{hasDispatchRows ? sentTotal : '—'}</td>
                    <td className="p-3 text-right">{hasDispatchRows ? returnedTotal : '—'}</td>
                    <td className="p-3 text-right text-warm-accent">{soldTotal}</td>
                    <td className="p-3 text-right">{formatCanteenMoney(revenueTotal)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>

          <h2 className="text-sm font-medium text-warm-cream mb-2">Sales log</h2>
          <ul className="space-y-2">
            {sales.map((sale) => {
              const badge = PAYMENT_BADGES[sale.paymentType] ?? {
                label: sale.paymentType || 'Other',
                className: 'border-warm-card-border bg-warm-card text-warm-muted',
              };
              return (
                <li key={sale.id} className="rounded-lg border border-warm-card-border bg-warm-card/50 px-4 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
                  <span className="flex flex-wrap items-center gap-2 text-warm-cream">
                    <span className={`rounded-md border px-2 py-0.5 text-[10px] font-medium ${badge.className}`}>
                      {badge.label}
                    </span>
                    {new Date(sale.soldAt).toLocaleTimeString()}
                    {sale.account ? ` · ${sale.account.displayName}` : ''}
                  </span>
                  <span>{formatCanteenMoney(sale.totalAmount)}</span>
                </li>
              );
            })}
            {sales.length === 0 && (
              <li className="rounded-lg border border-warm-card-border bg-warm-card/50 px-4 py-3 text-xs text-warm-muted">
                No sales recorded for this date.
              </li>
            )}
          </ul>
        </>
      )}
    </main>
  );
}
