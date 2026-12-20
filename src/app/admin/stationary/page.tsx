'use client';

import { useRouter } from 'next/navigation';
import { ChevronLeft, Boxes, Package, Truck, ReceiptText, NotebookPen } from 'lucide-react';

const cards = [
  { href: '/admin/stationary/products', icon: Package, label: 'Products', desc: 'Branch catalog with bundle + unit prices', color: 'text-violet-400' },
  { href: '/admin/stationary/inventory', icon: Boxes, label: 'Inventory', desc: 'Stock adjustments and live stock view', color: 'text-blue-400' },
  { href: '/admin/stationary/suppliers', icon: Truck, label: 'Suppliers', desc: 'Supplier details for stationary purchasing', color: 'text-yellow-400' },
  { href: '/admin/stationary/sales-records', icon: ReceiptText, label: 'Sales Records', desc: 'Student assignment history linked to fees', color: 'text-green-400' },
];

export default function StationaryHubPage() {
  const router = useRouter();
  return (
    <main className="mx-auto max-w-5xl px-6 py-10">
      <button type="button" onClick={() => router.push('/admin')} className="mb-4 flex items-center gap-1 text-xs text-warm-muted hover:text-warm-cream">
        <ChevronLeft size={14} /> Admin
      </button>
      <div className="mb-8 flex items-center gap-3">
        <NotebookPen size={24} className="text-warm-accent" />
        <div>
          <h1 className="text-xl font-light text-warm-cream">Stationary</h1>
          <p className="text-xs text-warm-muted">Branch-only products and inventory, with fee-linked student assignment.</p>
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <button key={c.href} type="button" onClick={() => router.push(c.href)}
              className="text-left rounded-xl border border-warm-card-border bg-warm-card p-4 hover:border-warm-accent/50 transition-colors">
              <Icon size={20} className={`${c.color} mb-2`} />
              <p className="text-sm font-medium text-warm-cream">{c.label}</p>
              <p className="text-[11px] text-warm-muted/60">{c.desc}</p>
            </button>
          );
        })}
      </div>
    </main>
  );
}
