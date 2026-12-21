'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ReceiptText, Search, X } from 'lucide-react';
import { api } from '@/lib/api';
import { formatCanteenDateTime, formatCanteenMoney } from '@/lib/canteen';
import { showToast } from '@/components/toast';
import HierarchyBackButton from '@/components/hierarchy-back-button';

const monthLabel = (record: any) =>
  record.studentFee?.month != null && record.studentFee?.year != null
    ? `${record.studentFee.month}/${record.studentFee.year}`
    : '—';

const itemTotalPaise = (record: any) =>
  (record.items || []).reduce((sum: number, item: any) => sum + Number(item.lineTotal || 0), 0);

const itemQuantity = (record: any) =>
  (record.items || []).reduce((sum: number, item: any) => sum + Number(item.quantity || 0), 0);

export default function StationarySalesRecordsPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [month, setMonth] = useState('all');
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    api.getStationarySalesRecords(search.trim() || undefined)
      .then((r) => setRows(r.data || []))
      .catch((e) => showToast('error', e instanceof Error ? e.message : 'Failed to load records'))
      .finally(() => setLoading(false));
  }, [search]);

  useEffect(() => { load(); }, []); // search runs only on explicit Submit

  const months = useMemo(() => {
    const values = rows.map(monthLabel).filter((v) => v !== '—');
    return Array.from(new Set(values)).sort((a, b) => {
      const [am, ay] = a.split('/').map(Number);
      const [bm, by] = b.split('/').map(Number);
      return ay - by || am - bm;
    });
  }, [rows]);

  const visibleRows = useMemo(
    () => month === 'all' ? rows : rows.filter((r) => monthLabel(r) === month),
    [rows, month],
  );

  const stats = useMemo(() => ({
    records: visibleRows.length,
    students: new Set(visibleRows.map((r) => r.student?.id).filter(Boolean)).size,
    units: visibleRows.reduce((sum, r) => sum + itemQuantity(r), 0),
    value: visibleRows.reduce((sum, r) => sum + itemTotalPaise(r), 0) / 100,
  }), [visibleRows]);

  return (
    <main className="mx-auto max-w-6xl px-6 py-10">
      <HierarchyBackButton parentHref="/admin/stationary" label="Stationary" className="mb-4 flex items-center gap-1 text-xs text-warm-muted hover:text-warm-cream" />

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-light text-warm-cream">
            <ReceiptText size={22} className="text-green-400" /> Sales Records
          </h1>
          <p className="mt-1 text-xs text-warm-muted">Stationary issued to students and linked to their fee month</p>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          disabled={!visibleRows.length}
          className="rounded-lg border border-warm-card-border px-3 py-2 text-xs text-warm-cream transition-colors hover:border-warm-accent/50 disabled:opacity-40 print:hidden"
        >
          Print list
        </button>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: 'Records', value: stats.records },
          { label: 'Students', value: stats.students },
          { label: 'Units issued', value: stats.units },
          { label: 'Total value', value: formatCanteenMoney(stats.value) },
        ].map((card) => (
          <div key={card.label} className="rounded-lg border border-warm-card-border bg-warm-card px-4 py-3">
            <p className="text-[10px] uppercase tracking-wide text-warm-muted/60">{card.label}</p>
            <p className="mt-1 text-lg font-medium tabular-nums text-warm-cream">{card.value}</p>
          </div>
        ))}
      </div>

      <div className="mb-5 flex flex-wrap items-center gap-2 print:hidden">
        <div className="flex min-w-[240px] flex-1 items-center gap-2 rounded-lg border border-warm-card-border bg-[#1a1614] px-3">
          <Search size={14} className="shrink-0 text-warm-muted" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') load(); }}
            placeholder="Search by student name"
            className="w-full bg-transparent py-2 text-xs text-warm-cream outline-none placeholder:text-warm-muted/50"
          />
          {search && (
            <button type="button" onClick={() => setSearch('')} aria-label="Clear search" className="text-warm-muted hover:text-warm-cream">
              <X size={13} />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={load}
          className="rounded-lg bg-warm-accent px-4 py-2 text-xs font-medium text-[#1a1614] transition-colors hover:bg-[#b39a76]"
        >
          Search
        </button>
        <select
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          className="rounded-lg border border-warm-card-border bg-[#1a1614] px-3 py-2 text-xs text-warm-cream outline-none focus:border-warm-accent"
        >
          <option value="all">All fee months</option>
          {months.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
      </div>

      {loading ? (
        <div className="h-32 animate-pulse rounded-xl bg-warm-card" />
      ) : visibleRows.length === 0 ? (
        <div className="rounded-xl border border-warm-card-border bg-warm-card px-6 py-12 text-center">
          <ReceiptText size={28} className="mx-auto mb-3 text-warm-muted" />
          <p className="text-sm text-warm-cream">No stationary records found</p>
          <p className="mt-1 text-xs text-warm-muted">Assign stationary from a student&apos;s fee to see it here.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-warm-card-border">
          <table className="w-full text-xs print:w-full print:border-collapse print:text-[#111]">
            <thead>
              <tr className="border-b border-warm-card-border bg-warm-card/80 text-left text-warm-muted print:border-b print:border-[#111] print:bg-transparent print:text-[#111]">
                <th className="px-3 py-2.5 print:px-2">Date</th>
                <th className="px-3 py-2.5 print:px-2">Student</th>
                <th className="px-3 py-2.5 print:px-2">Fee month</th>
                <th className="px-3 py-2.5 print:px-2">Items</th>
                <th className="px-3 py-2.5 text-right print:px-2">Units</th>
                <th className="px-3 py-2.5 text-right print:px-2">Value</th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((record) => (
                <tr key={record.id} className="border-b border-warm-card-border/50 align-top print:border-b print:border-[#ddd]">
                  <td className="whitespace-nowrap px-3 py-3 text-warm-muted print:px-2 print:text-[#111]">
                    {formatCanteenDateTime(record.createdAt)}
                  </td>
                  <td className="px-3 py-3 print:px-2 print:text-[#111]">
                    <p className="font-medium text-warm-cream print:text-[#111]">{record.student?.name || '—'}</p>
                    <p className="mt-0.5 text-[10px] text-warm-muted/70">
                      {record.student?.rollNumber || '—'}
                      {record.student?.group?.name ? ` · ${record.student.group.name}` : ''}
                      {record.student?.group?.section ? ` ${record.student.group.section}` : ''}
                    </p>
                    {record.note && <p className="mt-1 text-[10px] italic text-warm-muted/60">{record.note}</p>}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-warm-muted print:px-2 print:text-[#111]">{monthLabel(record)}</td>
                  <td className="px-3 py-3 print:px-2 print:text-[#111]">
                    <div className="space-y-0.5">
                      {(record.items || []).map((item: any) => (
                        <p key={item.id} className="text-[11px] text-warm-cream/90 print:text-[#111]">
                          {item.productName} <span className="text-warm-muted">×{item.quantity}</span>
                        </p>
                      ))}
                    </div>
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums text-warm-muted print:px-2 print:text-[#111]">{itemQuantity(record)}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-right font-medium tabular-nums text-warm-cream print:px-2 print:text-[#111]">
                    {formatCanteenMoney(itemTotalPaise(record) / 100)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-warm-card-border bg-warm-card/60 font-medium text-warm-cream print:border-t print:border-[#111] print:bg-transparent print:text-[#111]">
                <td className="px-3 py-3 print:px-2" colSpan={4}>Totals</td>
                <td className="px-3 py-3 text-right tabular-nums print:px-2">{stats.units}</td>
                <td className="px-3 py-3 text-right tabular-nums print:px-2">{formatCanteenMoney(stats.value)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </main>
  );
}
