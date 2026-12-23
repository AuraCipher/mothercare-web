'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { AppLogo } from '@/components/app-logo';
import { FeeLineChart, type LineTrendPoint } from '@/components/fees/FeeCharts';
import config from '@/config';
import { api, apiRequest, scopeQuery } from '@/lib/api';
import { formatPkr } from '@/lib/feeAnalytics';
import { safeErrorMessage } from '@/lib/errors';
import { decodeJwtPayload } from '@/lib/teacher/auth-routing';
import {
  AlertCircle, ArrowRight, Bell, BookOpen, CalendarDays, CheckCircle2,
  ClipboardCheck, ClipboardList, DollarSign, GraduationCap, LayoutDashboard,
  Menu, Package, RefreshCw, School, Settings, UserCog, Users, UtensilsCrossed,
  Wallet, type LucideIcon,
} from 'lucide-react';

interface BranchStats {
  totalTeachers: number; totalStudents: number; totalClasses: number;
  totalAcademicYears: number;
}

interface DashboardScope {
  branchId: string | null;
  ayId: string | null;
  ayStatus: string | null;
}

interface FeeSummary {
  totalDue: number; totalCollected: number; outstanding: number;
  pendingCount: number; collectionRate: number;
}

interface FeeAnalyticsData {
  summary?: FeeSummary;
  lineTrend?: LineTrendPoint[];
  topDefaulters?: Array<{ id: string; studentName: string; groupName?: string; pending: number }>;
}

interface AttendanceTodayData {
  date?: string;
  summary?: { present: number; absent: number; late: number; leave: number; total: number };
  classes?: Array<{ groupId: string; groupName: string; present: number; absent: number; late: number; total: number }>;
}

interface CanteenSummaryData {
  totalSales?: number | string; saleCount?: number;
  cashTotal?: number | string; creditTotal?: number | string;
}

interface ExpensesSummaryData {
  month?: string; grandTotal?: number | string;
  byType?: Record<string, { total: number | string; count: number }>;
}

interface UtilityReminder {
  id: string; name: string; reminderDayOfMonth: number | null;
  isDueSoon?: boolean; typicalAmount?: number | null;
}

function readScope(): DashboardScope {
  if (typeof window === 'undefined') return { branchId: null, ayId: null, ayStatus: null };
  return {
    branchId: localStorage.getItem('activeBranchId'),
    ayId: localStorage.getItem('activeAYId'),
    ayStatus: localStorage.getItem('activeAYStatus'),
  };
}

function greetingForHour(hour: number): string {
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function ayStatusClass(status: string): string {
  if (status === 'ACTIVE') return 'border-green-500/30 bg-green-500/10 text-green-400';
  if (status === 'BUILD_STAGE') return 'border-blue-500/30 bg-blue-500/10 text-blue-200';
  if (status === 'ARCHIVED') return 'border-yellow-500/30 bg-yellow-500/10 text-yellow-300';
  return 'border-warm-card-border bg-warm-card text-warm-muted';
}

function ayStatusLabel(status: string): string {
  return status.replace(/_/g, ' ').toLowerCase();
}

/** Amounts come back from Prisma decimals as either numbers or numeric strings. */
function formatAmount(value: number | string | null | undefined): string {
  if (value == null || value === '') return '—';
  const n = Number(value);
  return Number.isFinite(n) ? n.toLocaleString() : '—';
}

function monthLabel(monthKey?: string): string {
  if (!monthKey || !/^\d{4}-\d{2}$/.test(monthKey)) return 'This month';
  const d = new Date(`${monthKey}-01T00:00:00`);
  return Number.isNaN(d.getTime())
    ? 'This month'
    : d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

const EXPENSE_TYPES: Array<{ key: string; label: string }> = [
  { key: 'PAYROLL', label: 'Payroll' },
  { key: 'UTILITY', label: 'Utilities' },
  { key: 'OTHER', label: 'Others' },
];

type ActionTileProps = {
  href: string; label: string; desc: string; icon: LucideIcon;
};

function ActionTile({ href, label, desc, icon: Icon }: ActionTileProps) {
  return (
    <Link
      href={href}
      className="group flex items-center justify-between rounded-lg border border-warm-card-border bg-warm-card px-4 py-3 text-left transition-colors hover:border-warm-accent/50 hover:bg-warm-card/70 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-warm-accent"
    >
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-warm-accent/10">
          <Icon size={16} className="text-warm-accent" />
        </div>
        <div>
          <p className="text-sm font-medium text-warm-cream">{label}</p>
          <p className="text-xs text-warm-muted">{desc}</p>
        </div>
      </div>
      <ArrowRight size={14} className="shrink-0 text-warm-muted transition-transform group-hover:translate-x-0.5 group-hover:text-warm-accent" />
    </Link>
  );
}

type KpiCardProps = {
  href: string; label: string; value: number | string | null;
  hint?: string; icon: LucideIcon; tone?: string;
};

function KpiCard({ href, label, value, hint, icon: Icon, tone = 'text-warm-accent' }: KpiCardProps) {
  return (
    <Link
      href={href}
      className="rounded-xl border border-warm-card-border bg-warm-card p-4 transition-colors hover:border-warm-accent/50 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-warm-accent"
    >
      <div className="mb-3 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-warm-card border border-warm-card-border">
        <Icon size={16} className={tone} />
      </div>
      <p className="text-xl font-light text-warm-cream">
        {value !== null ? value : '—'}
      </p>
      <p className="mt-0.5 text-xs text-warm-muted">{label}</p>
      {hint && <p className="mt-0.5 text-[10px] text-warm-muted/60">{hint}</p>}
    </Link>
  );
}

type PanelProps = {
  title: string; icon: LucideIcon; action?: React.ReactNode; children: React.ReactNode;
};

function Panel({ title, icon: Icon, action, children }: PanelProps) {
  return (
    <section className="rounded-xl border border-warm-card-border bg-warm-card p-4 sm:p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Icon size={16} className="text-warm-accent shrink-0" />
          <h2 className="text-sm font-medium text-warm-cream">{title}</h2>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export default function AdminDashboard() {
  const [scope, setScope] = useState<DashboardScope>(readScope);
  const [refreshTick, setRefreshTick] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [branchName, setBranchName] = useState('');
  const [branchCode, setBranchCode] = useState('');
  const [stats, setStats] = useState<BranchStats | null>(null);
  const [staffCount, setStaffCount] = useState<number | null>(null);
  const [adminName, setAdminName] = useState('');
  const [feeAnalytics, setFeeAnalytics] = useState<FeeAnalyticsData | null>(null);
  const [attendance, setAttendance] = useState<AttendanceTodayData | null>(null);
  const [canteen, setCanteen] = useState<CanteenSummaryData | null>(null);
  const [expenses, setExpenses] = useState<ExpensesSummaryData | null>(null);
  const [reminders, setReminders] = useState<UtilityReminder[]>([]);

  // React to branch / academic-year changes made in the sidebar without a reload.
  useEffect(() => {
    const syncScope = () => setScope(readScope());
    const onStorage = (e: StorageEvent) => {
      if (['activeBranchId', 'activeAYId', 'activeAYStatus'].includes(e.key || '')) syncScope();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('mcs:scope-changed', syncScope);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('mcs:scope-changed', syncScope);
    };
  }, []);

  const load = useCallback(async () => {
    const { branchId, ayId } = scope;
    setLoading(true);
    setError('');

    if (!branchId) {
      setError('No branch selected. Select a branch from the sidebar to view stats.');
      setStats(null);
      setStaffCount(null);
      setBranchName('');
      setBranchCode('');
      setFeeAnalytics(null);
      setAttendance(null);
      setCanteen(null);
      setExpenses(null);
      setReminders([]);
      setLoading(false);
      return;
    }

    const now = new Date();
    const month = String(now.getMonth() + 1);
    const year = String(now.getFullYear());
    const monthKey = `${year}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const today = `${year}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    const tasks: Array<Promise<void>> = [
      api.getBranchStats(branchId)
        .then((d) => {
          if (!d.success) return;
          setBranchName(d.data?.name || '');
          setBranchCode(d.data?.code || '');
          setStats(d.data?.stats ?? null);
          if (d.data?.admins?.length > 0) {
            setAdminName(d.data.admins[0].name || '');
          }
        })
        .catch((e) => setError(safeErrorMessage(e.message || 'Failed to load'))),

      apiRequest<{ success: boolean; data?: FeeAnalyticsData }>(
        `/admin/fees/analytics${scopeQuery({ period: 'monthly', month, year })}`,
      )
        .then((d) => { if (d.success) setFeeAnalytics(d.data ?? null); })
        .catch(() => setFeeAnalytics(null)),

      // Same source as /admin/staff (active Staff-module rows only), not the
      // branch-wide member count from /admin/branches/:id/stats.
      api.getStaffList({ status: 'active' })
        .then((d) => {
          if (d.success) setStaffCount(d.meta?.total ?? d.data?.length ?? 0);
        })
        .catch(() => setStaffCount(null)),

      api.getExpensesSummary(monthKey)
        .then((d) => { if (d.success) setExpenses(d.data ?? null); })
        .catch(() => setExpenses(null)),

      api.getUtilityReminders()
        .then((d) => { if (d.success) setReminders(Array.isArray(d.data) ? d.data : []); })
        .catch(() => setReminders([])),

      api.getCanteenSummary(today)
        .then((d) => { if (d.success) setCanteen(d.data ?? null); })
        .catch(() => setCanteen(null)),
    ];

    if (ayId) {
      tasks.push(
        apiRequest<{ success: boolean; data?: AttendanceTodayData }>(
          `/staff/campus/attendance${scopeQuery()}`,
        )
          .then((d) => { if (d.success) setAttendance(d.data ?? null); })
          .catch(() => setAttendance(null)),
      );
    } else {
      setAttendance(null);
    }

    await Promise.allSettled(tasks);
    setLoading(false);
  }, [scope]);

  useEffect(() => {
    load();
  }, [load, refreshTick]);

  const firstName = useMemo(() => {
    const payload = decodeJwtPayload(localStorage.getItem('token') || '');
    const name = adminName || payload?.name || '';
    return name ? String(name).split(' ')[0] : '';
  }, [adminName]);

  const dateLabel = new Date().toLocaleDateString(undefined, {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });
  const greeting = greetingForHour(new Date().getHours());

  const feeSummary = feeAnalytics?.summary;
  const attendanceSummary = attendance?.summary;
  const attendancePct = attendanceSummary?.total
    ? Math.round(((attendanceSummary.present + attendanceSummary.late) / attendanceSummary.total) * 100)
    : null;

  const dueSoonReminders = useMemo(
    () => reminders.filter(r => r.isDueSoon).slice(0, 3),
    [reminders],
  );
  const topDefaulters = useMemo(
    () => (feeAnalytics?.topDefaulters || []).slice(0, 3),
    [feeAnalytics],
  );
  const attentionCount = topDefaulters.length + dueSoonReminders.length;

  const kpis: KpiCardProps[] = [
    { href: '/admin/students', label: 'Students', value: stats?.totalStudents ?? null, icon: Users },
    { href: '/admin/classes', label: 'Classes', value: stats?.totalClasses ?? null, icon: BookOpen },
    { href: '/admin/teachers', label: 'Teachers', value: stats?.totalTeachers ?? null, icon: GraduationCap },
    { href: '/admin/staff', label: 'Total Staff', value: staffCount, icon: UserCog },
    {
      href: '/admin/fees/analytics', label: 'Fee Collection',
      value: feeSummary ? `${feeSummary.collectionRate}%` : null,
      hint: 'This month', icon: DollarSign, tone: 'text-green-400',
    },
    {
      href: '/admin/attendance', label: 'Attendance Today',
      value: attendancePct !== null ? `${attendancePct}%` : null,
      hint: attendanceSummary ? `${attendanceSummary.total} marked` : 'Today',
      icon: ClipboardCheck, tone: 'text-blue-400',
    },
  ];

  const primaryActions: ActionTileProps[] = [
    { href: '/admin/students/new', label: 'Admit Student', desc: 'Register a new student', icon: UserCog },
    { href: '/admin/fees/collections', label: 'Record Payment', desc: 'Collect fees & dues', icon: DollarSign },
    { href: '/admin/attendance', label: 'Take Attendance', desc: 'Mark today’s classes', icon: ClipboardCheck },
    { href: '/admin/canteen', label: 'Canteen', desc: 'Sales, accounts & inventory', icon: UtensilsCrossed },
  ];

  const quickActions: ActionTileProps[] = [
    { href: '/admin/students', label: 'Students', desc: 'Register & manage students', icon: Users },
    { href: '/admin/teachers', label: 'Teachers', desc: 'Manage teaching staff', icon: GraduationCap },
    { href: '/admin/staff', label: 'Staff', desc: 'View branch members & roles', icon: UserCog },
    { href: '/admin/settings/classes', label: 'Classes', desc: 'Manage class groups', icon: BookOpen },
    { href: '/admin/timetable', label: 'Timetable', desc: 'Weekly schedules & datesheets', icon: CalendarDays },
    { href: '/admin/result', label: 'Result & Grade', desc: 'Exams, marks & report cards', icon: ClipboardList },
    { href: '/admin/canteen', label: 'Canteen', desc: 'Sales, accounts & inventory', icon: UtensilsCrossed },
    { href: '/admin/expenses', label: 'Expenses', desc: 'Payroll, utilities & vouchers', icon: Wallet },
    { href: '/admin/stationary', label: 'Stationary', desc: 'Products, stock & sales', icon: Package },
    { href: '/admin/settings', label: 'Settings', desc: 'Academic years & subjects', icon: Settings },
  ];

  const setupLinks: ActionTileProps[] = [
    { href: '/admin/settings/classes', label: 'Sections & Classes', desc: 'Set up class groups', icon: BookOpen },
    { href: '/admin/settings/subjects', label: 'Subjects', desc: 'Define subjects & HODs', icon: ClipboardList },
    { href: '/admin/fees/heads', label: 'Fee Heads', desc: 'Configure fee categories', icon: DollarSign },
    { href: '/admin/fees/structures', label: 'Fee Structures', desc: 'Set amounts per class', icon: Wallet },
    { href: '/admin/timetable', label: 'Timetable', desc: 'Create weekly slots', icon: CalendarDays },
  ];

  return (
    <main className="mx-auto max-w-6xl px-6 py-8">
      {/* ── Signature hero band ───────────────────────────── */}
      <section className="mb-6 rounded-xl border border-warm-card-border bg-warm-card/60 px-6 py-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <AppLogo size={44} className="h-11 w-11 shrink-0 rounded-lg" />
            <div>
              <p className="text-[10px] font-medium uppercase tracking-wider text-warm-accent">
                {config.appName} · Admin Portal
              </p>
              <h1 className="mt-0.5 flex items-center gap-2 text-2xl font-light tracking-tight text-warm-cream">
                <LayoutDashboard size={20} className="text-warm-accent" />
                Dashboard
              </h1>
              <p className="mt-1 text-xs text-warm-muted">
                {greeting}{firstName ? `, ${firstName}` : ''}. {' '}
                {branchName ? `${branchName} — ` : ''}{dateLabel}.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {scope.ayStatus && (
              <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wide ${ayStatusClass(scope.ayStatus)}`}>
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-current" />
                {ayStatusLabel(scope.ayStatus)}
              </span>
            )}
            {branchCode && (
              <span className="rounded-full border border-warm-card-border bg-warm-card px-2.5 py-0.5 text-[10px] tracking-wide text-warm-muted uppercase">
                {branchCode}
              </span>
            )}
            <button
              type="button"
              onClick={() => setRefreshTick(t => t + 1)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-warm-card-border bg-warm-card px-3 py-1.5 text-xs text-warm-muted transition-colors hover:border-warm-accent/50 hover:text-warm-cream"
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
              Refresh
            </button>
          </div>
        </div>

        {/* Daily actions */}
        <div className="mt-5 flex flex-wrap gap-2 border-t border-warm-card-border pt-4">
          {primaryActions.map((action, i) => {
            const Icon = action.icon;
            return (
              <Link
                key={action.href}
                href={action.href}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
                  i === 0
                    ? 'bg-warm-accent text-[#1a1614] hover:bg-[#b39a76]'
                    : 'border border-warm-card-border bg-warm-card text-warm-cream hover:border-warm-accent/50'
                }`}
              >
                <Icon size={14} />
                {action.label}
              </Link>
            );
          })}
        </div>
      </section>

      {/* ── Context / alerts ──────────────────────────────── */}
      {error && (
        <div className="mb-6 flex items-center gap-2 rounded-lg border border-warm-card-border bg-warm-card px-4 py-2.5 text-xs text-[#b39a76]">
          <AlertCircle size={14} className="shrink-0" />
          <span>{error}</span>
          {!scope.branchId && <Menu size={13} className="ml-auto shrink-0 text-warm-muted" />}
        </div>
      )}

      {!error && attentionCount > 0 && (
        <div className="mb-6 flex items-center gap-2 rounded-lg border border-warm-accent/20 bg-warm-accent/5 px-4 py-2.5 text-xs text-warm-muted">
          <Bell size={14} className="shrink-0 text-warm-accent" />
          <span>
            <span className="font-medium text-warm-cream">{attentionCount}</span> item{attentionCount > 1 ? 's' : ''} need your attention — pending fees and utility reminders below.
          </span>
        </div>
      )}

      {/* ── KPI row ───────────────────────────────────────── */}
      {loading ? (
        <div className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {[1, 2, 3, 4, 5, 6].map(i => (
            <div key={i} className="h-28 rounded-xl border border-warm-card-border bg-warm-card animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {kpis.map(kpi => <KpiCard key={kpi.label} {...kpi} />)}
        </div>
      )}

      {/* ── Fee trend + Needs attention ───────────────────── */}
      <div className="mb-6 grid gap-4 lg:grid-cols-3">
        <Panel
          title="Fee Collection"
          icon={DollarSign}
          action={
            <Link href="/admin/fees/analytics" className="inline-flex items-center gap-1 text-[11px] text-warm-accent hover:underline">
              Analytics <ArrowRight size={12} />
            </Link>
          }
        >
          {feeSummary && (
            <div className="mb-4 grid grid-cols-3 gap-3">
              <div>
                <p className="text-[10px] uppercase tracking-wide text-warm-muted/60">Collected</p>
                <p className="mt-1 text-base font-light text-green-400">{formatPkr(feeSummary.totalCollected)}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wide text-warm-muted/60">Outstanding</p>
                <p className="mt-1 text-base font-light text-red-400">{formatPkr(feeSummary.outstanding)}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wide text-warm-muted/60">Pending</p>
                <p className="mt-1 text-base font-light text-warm-cream">{feeSummary.pendingCount} students</p>
              </div>
            </div>
          )}
          {feeAnalytics?.lineTrend?.length ? (
            <FeeLineChart data={feeAnalytics.lineTrend} height={200} />
          ) : (
            <div className="flex flex-col items-start justify-center gap-2 py-8">
              <p className="text-xs text-warm-muted">No fee trend data for this academic year yet.</p>
              <Link href="/admin/fees/generate" className="inline-flex items-center gap-1 text-[11px] text-warm-accent hover:underline">
                Generate monthly fees <ArrowRight size={12} />
              </Link>
            </div>
          )}
        </Panel>

        <Panel
          title="Needs Attention"
          icon={AlertCircle}
          action={
            <Link href="/admin/fees/collections" className="text-[11px] text-warm-accent hover:underline">
              Collections
            </Link>
          }
        >
          {attentionCount === 0 ? (
            <div className="flex items-center gap-2 py-8 text-xs text-warm-muted">
              <CheckCircle2 size={16} className="text-green-400 shrink-0" />
              Nothing needs attention right now.
            </div>
          ) : (
            <div className="space-y-3">
              {topDefaulters.map(d => (
                <Link
                  key={d.id}
                  href="/admin/fees/collections"
                  className="flex items-center justify-between gap-3 rounded-lg border border-warm-card-border bg-warm-card/50 px-3 py-2.5 transition-colors hover:border-warm-accent/50"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-warm-cream">{d.studentName || 'Student'}</p>
                    <p className="text-[10px] text-warm-muted">Pending fee{d.groupName ? ` · ${d.groupName}` : ''}</p>
                  </div>
                  <span className="shrink-0 text-xs font-medium text-red-400">{formatPkr(d.pending)}</span>
                </Link>
              ))}
              {dueSoonReminders.map(r => (
                <Link
                  key={r.id}
                  href="/admin/expenses/utilities"
                  className="flex items-center justify-between gap-3 rounded-lg border border-warm-card-border bg-warm-card/50 px-3 py-2.5 transition-colors hover:border-warm-accent/50"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-warm-cream">{r.name}</p>
                    <p className="text-[10px] text-warm-muted">
                      Utility reminder · day {r.reminderDayOfMonth} of month
                    </p>
                  </div>
                  <ArrowRight size={13} className="shrink-0 text-yellow-400" />
                </Link>
              ))}
            </div>
          )}
        </Panel>

        <Panel
          title="Expenses"
          icon={Wallet}
          action={
            <Link href="/admin/expenses" className="inline-flex items-center gap-1 text-[11px] text-warm-accent hover:underline">
              Open ledger <ArrowRight size={12} />
            </Link>
          }
        >
          {expenses == null ? (
            <div className="flex flex-col items-start justify-center gap-2 py-8">
              <p className="text-xs text-warm-muted">No expense data for this month yet.</p>
              <Link href="/admin/expenses" className="inline-flex items-center gap-1 text-[11px] text-warm-accent hover:underline">
                Open expenses <ArrowRight size={12} />
              </Link>
            </div>
          ) : (
            <>
              <p className="text-[10px] uppercase tracking-wide text-warm-muted/60">
                Outgoing · {monthLabel(expenses.month)}
              </p>
              <p className="mt-1 text-xl font-light text-warm-cream">
                {formatAmount(expenses.grandTotal)}
              </p>
              <div className="mt-3 space-y-2 border-t border-warm-card-border pt-3">
                {EXPENSE_TYPES.map(row => {
                  const entry = expenses.byType?.[row.key];
                  return (
                    <div key={row.key} className="flex items-center justify-between gap-3 text-xs">
                      <span className="flex items-center gap-1.5 text-warm-muted">
                        {row.label}
                        {entry?.count != null && (
                          <span className="text-[10px] text-warm-muted/60">({entry.count})</span>
                        )}
                      </span>
                      <span className="shrink-0 font-medium text-warm-cream">
                        {expenses.byType ? formatAmount(entry?.total ?? 0) : '—'}
                      </span>
                    </div>
                  );
                })}
              </div>
              <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 border-t border-warm-card-border pt-3 text-[11px]">
                <Link href="/admin/expenses/payroll" className="text-warm-muted hover:text-warm-accent">Payroll</Link>
                <Link href="/admin/expenses/utilities" className="text-warm-muted hover:text-warm-accent">Utilities</Link>
                <Link href="/admin/expenses/vouchers" className="text-warm-muted hover:text-warm-accent">Vouchers</Link>
              </div>
            </>
          )}
        </Panel>
      </div>

      {/* ── Today's operations ───────────────────────────── */}
      <div className="mb-6 grid gap-4 lg:grid-cols-3">
        <Panel
          title="Today’s Attendance"
          icon={ClipboardCheck}
          action={
            <Link href="/admin/attendance" className="text-[11px] text-warm-accent hover:underline">
              Open register
            </Link>
          }
        >
          {attendanceSummary && attendanceSummary.total > 0 ? (
            <>
              <div className="mb-3 flex items-baseline gap-2">
                <p className="text-xl font-light text-warm-cream">{attendancePct}%</p>
                <p className="text-xs text-warm-muted">
                  {attendanceSummary.present + attendanceSummary.late} of {attendanceSummary.total} present
                </p>
              </div>
              <div className="mb-3 h-1.5 w-full overflow-hidden rounded-full bg-warm-card-border">
                <div
                  className="h-full rounded-full bg-green-500/70"
                  style={{ width: `${Math.min(attendancePct ?? 0, 100)}%` }}
                />
              </div>
              <ul className="space-y-2">
                {(attendance?.classes || []).slice(0, 4).map(c => {
                  const pct = c.total ? Math.round((c.present / c.total) * 100) : 0;
                  return (
                    <li key={c.groupId} className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate text-warm-muted">{c.groupName}</span>
                      <span className="shrink-0 text-warm-cream">{c.present}/{c.total}</span>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : (
            <div className="flex flex-col items-start justify-center gap-2 py-6">
              <p className="text-xs text-warm-muted">No attendance marked today yet.</p>
              <Link href="/admin/attendance" className="inline-flex items-center gap-1 text-[11px] text-warm-accent hover:underline">
                Mark attendance <ArrowRight size={12} />
              </Link>
            </div>
          )}
        </Panel>

        <Panel
          title="Canteen Today"
          icon={UtensilsCrossed}
          action={
            <Link href="/admin/canteen/sales" className="inline-flex items-center gap-1 text-[11px] text-warm-accent hover:underline">
              Open sales <ArrowRight size={12} />
            </Link>
          }
        >
          {canteen == null ? (
            <div className="flex flex-col items-start justify-center gap-2 py-6">
              <p className="text-xs text-warm-muted">No canteen sales today yet.</p>
              <Link href="/admin/canteen/sales" className="inline-flex items-center gap-1 text-[11px] text-warm-accent hover:underline">
                View sales <ArrowRight size={12} />
              </Link>
            </div>
          ) : (
            <>
              <p className="text-[10px] uppercase tracking-wide text-warm-muted/60">Total sales</p>
              <div className="mt-1 flex items-baseline gap-2">
                <p className="text-xl font-light text-warm-cream">
                  Rs {formatAmount(canteen.totalSales)}
                </p>
                <p className="text-xs text-warm-muted">{canteen.saleCount ?? 0} sales</p>
              </div>
              <div className="mt-3 space-y-2 border-t border-warm-card-border pt-3 text-xs">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-warm-muted">Cash</span>
                  <span className="font-medium text-warm-cream">Rs {formatAmount(canteen.cashTotal)}</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-warm-muted">Credit</span>
                  <span className="font-medium text-warm-cream">Rs {formatAmount(canteen.creditTotal)}</span>
                </div>
              </div>
            </>
          )}
        </Panel>

        <Panel
          title={scope.ayStatus === 'BUILD_STAGE' ? 'Setup Checklist' : 'Campus Tools'}
          icon={School}
          action={
            <Link href="/admin/settings" className="text-[11px] text-warm-accent hover:underline">
              Settings
            </Link>
          }
        >
          <div className="space-y-1">
            {(scope.ayStatus === 'BUILD_STAGE' ? setupLinks : [
              { href: '/admin/settings/academic-years', label: 'Academic Years', desc: 'Publish, archive & promote', icon: CalendarDays },
              { href: '/admin/fees/reports', label: 'Fee Reports', desc: 'Collection & defaulter sheets', icon: DollarSign },
              { href: '/admin/result/analytics', label: 'Result Analytics', desc: 'Exam & class performance', icon: ClipboardList },
              { href: '/admin/attendance/reports', label: 'Attendance Reports', desc: 'Student & staff registers', icon: ClipboardCheck },
            ] as ActionTileProps[]).map(item => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="flex items-center justify-between rounded-lg px-2 py-2 text-xs transition-colors hover:bg-warm-card/60"
                >
                  <span className="flex items-center gap-2">
                    <Icon size={14} className="text-warm-accent shrink-0" />
                    <span className="text-warm-cream">{item.label}</span>
                  </span>
                  <ArrowRight size={13} className="text-warm-muted" />
                </Link>
              );
            })}
          </div>
        </Panel>
      </div>

      {/* ── Quick Actions ─────────────────────────────────── */}
      <div>
        <h2 className="mb-3 text-sm font-medium text-warm-cream">Quick Actions</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {quickActions.map(action => <ActionTile key={action.href} {...action} />)}
        </div>
      </div>
    </main>
  );
}
