import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';

const mockGetBranchStats = vi.hoisted(() => vi.fn());
const mockGetStaffList = vi.hoisted(() => vi.fn());
const mockGetExpensesSummary = vi.hoisted(() => vi.fn());
const mockGetUtilityReminders = vi.hoisted(() => vi.fn());
const mockGetCanteenSummary = vi.hoisted(() => vi.fn());
const mockApiRequest = vi.hoisted(() => vi.fn());

vi.mock('@/lib/api', () => ({
  api: {
    getBranchStats: mockGetBranchStats,
    getStaffList: mockGetStaffList,
    getExpensesSummary: mockGetExpensesSummary,
    getUtilityReminders: mockGetUtilityReminders,
    getCanteenSummary: mockGetCanteenSummary,
  },
  apiRequest: mockApiRequest,
  scopeQuery: () => '',
}));

import AdminDashboard from '@/app/admin/page';

const branchStats = {
  success: true,
  data: {
    name: 'Test Branch',
    code: 'TB',
    stats: { totalTeachers: 5, totalStudents: 200, totalClasses: 13, totalAcademicYears: 1 },
    admins: [{ name: 'Principal Admin', email: 'principal@school.com', since: '2025-06-01' }],
  },
};

const feeAnalytics = {
  success: true,
  data: {
    summary: {
      totalDue: 20000000, totalCollected: 18000000, outstanding: 2000000,
      pendingCount: 4, collectionRate: 90,
    },
    lineTrend: [
      { label: 'Oct', due: 18000000, collected: 15000000, rate: 83 },
      { label: 'Nov', due: 19000000, collected: 17000000, rate: 89 },
      { label: 'Dec', due: 20000000, collected: 18000000, rate: 90 },
    ],
    topDefaulters: [
      { id: 'fee-1', studentName: 'Ali Khan', groupName: 'Class 5', pending: 500000 },
    ],
  },
};

const attendanceToday = {
  success: true,
  data: {
    date: '2026-12-23',
    summary: { present: 170, absent: 18, late: 12, leave: 0, total: 200 },
    classes: [{ groupId: 'g1', groupName: 'Class 5 — A', present: 35, absent: 3, late: 2, total: 40 }],
  },
};

function mockAllRequests() {
  mockGetBranchStats.mockResolvedValue(branchStats);
  mockGetStaffList.mockResolvedValue({ success: true, data: [{ userId: 'u1' }], meta: { total: 1 } });
  mockGetExpensesSummary.mockResolvedValue({
    success: true,
    data: {
      month: '2026-12',
      grandTotal: '45000.00',
      byType: {
        PAYROLL: { total: '30000.00', count: 4 },
        UTILITY: { total: '10000.00', count: 2 },
        OTHER: { total: '5000.00', count: 3 },
      },
    },
  });
  mockGetUtilityReminders.mockResolvedValue({ success: true, data: [{ id: 'u1', name: 'Electricity', reminderDayOfMonth: 23, isDueSoon: true }] });
  mockGetCanteenSummary.mockResolvedValue({
    success: true,
    data: { totalSales: '3200', cashTotal: '2200', creditTotal: '1000', saleCount: 18 },
  });
  mockApiRequest.mockImplementation(async (path: string) => {
    if (path.startsWith('/admin/fees/analytics')) return feeAnalytics;
    if (path.startsWith('/staff/campus/attendance')) return attendanceToday;
    return { success: true, data: null };
  });
}

describe('Admin Dashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    mockAllRequests();
  });

  it('renders the signature hero with the Dashboard heading', () => {
    render(<AdminDashboard />);
    expect(screen.getByRole('heading', { name: /Dashboard/i })).toBeInTheDocument();
    expect(screen.getByText(/Admin Portal/i)).toBeInTheDocument();
    expect(screen.getByText(/Good (morning|afternoon|evening)/i)).toBeInTheDocument();
  });

  it('renders KPIs and live widgets with data', async () => {
    localStorage.setItem('activeBranchId', 'branch-1');
    localStorage.setItem('activeAYId', 'ay-1');

    render(<AdminDashboard />);

    await waitFor(() => {
      expect(screen.getByText('200')).toBeInTheDocument();
      expect(screen.getByText('13')).toBeInTheDocument();
      expect(screen.getByText('5')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /Total Staff/i })).toHaveTextContent('1');
      expect(screen.getByText('90%')).toBeInTheDocument();
      expect(screen.getAllByText('91%').length).toBe(2);
    });

    expect(screen.getAllByText('Students').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Classes').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Teachers').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Total Staff')).toBeInTheDocument();
    expect(screen.getAllByText('Fee Collection').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Attendance Today')).toBeInTheDocument();

    expect(await screen.findByText('Ali Khan')).toBeInTheDocument();
    expect(screen.getByText('Electricity')).toBeInTheDocument();
    expect(screen.getByText('Class 5 — A')).toBeInTheDocument();
    expect(screen.getByText('Rs 3,200')).toBeInTheDocument();
    expect(screen.getByText('45,000')).toBeInTheDocument();
  });

  it('renders dynamic expenses breakdown and canteen split', async () => {
    localStorage.setItem('activeBranchId', 'branch-1');
    render(<AdminDashboard />);

    expect(await screen.findByText('Outgoing · December 2026')).toBeInTheDocument();
    expect(screen.getByText('45,000')).toBeInTheDocument();
    expect(screen.getByText('(4)')).toBeInTheDocument();
    expect(screen.getByText('(2)')).toBeInTheDocument();
    expect(screen.getByText('(3)')).toBeInTheDocument();
    expect(screen.getAllByText('30,000').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('10,000')).toBeInTheDocument();
    expect(screen.getByText('5,000')).toBeInTheDocument();

    expect(screen.getByText('18 sales')).toBeInTheDocument();
    expect(screen.getByText('Rs 2,200')).toBeInTheDocument();
    expect(screen.getByText('Rs 1,000')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open ledger/i })).toHaveAttribute('href', '/admin/expenses');
  });

  it('handles null expenses and canteen data gracefully', async () => {
    localStorage.setItem('activeBranchId', 'branch-1');
    mockGetExpensesSummary.mockResolvedValue({ success: true, data: null });
    mockGetCanteenSummary.mockResolvedValue({ success: true, data: null });
    render(<AdminDashboard />);

    expect(await screen.findByText('No expense data for this month yet.')).toBeInTheDocument();
    expect(screen.getByText('No canteen sales today yet.')).toBeInTheDocument();
  });

  it('shows select branch message when no activeBranchId', async () => {
    render(<AdminDashboard />);
    await waitFor(() => {
      expect(screen.getByText(/No branch selected/i)).toBeInTheDocument();
    });
    expect(mockGetBranchStats).not.toHaveBeenCalled();
  });

  it('greets the branch admin by first name', async () => {
    localStorage.setItem('activeBranchId', 'branch-1');
    render(<AdminDashboard />);
    expect(await screen.findByText(/Principal\./)).toBeInTheDocument();
  });

  it('renders all quick action buttons and primary actions', async () => {
    render(<AdminDashboard />);
    await waitFor(() => {
      expect(screen.getByText('Register & manage students')).toBeInTheDocument();
      expect(screen.getByText('Manage teaching staff')).toBeInTheDocument();
      expect(screen.getByText('View branch members & roles')).toBeInTheDocument();
      expect(screen.getByText('Manage class groups')).toBeInTheDocument();
    });
    expect(screen.getByText('Admit Student')).toBeInTheDocument();
    expect(screen.getByText('Record Payment')).toBeInTheDocument();
    expect(screen.getByText('Take Attendance')).toBeInTheDocument();
    expect(screen.getAllByText('Canteen').length).toBeGreaterThanOrEqual(2);
  });

  it('shows loading skeleton with 6 animated placeholders when branch selected', () => {
    localStorage.setItem('activeBranchId', 'branch-1');
    mockGetBranchStats.mockReturnValue(new Promise(() => {}));
    mockApiRequest.mockReturnValue(new Promise(() => {}));
    const { container } = render(<AdminDashboard />);
    expect(container.querySelectorAll('.animate-pulse').length).toBe(6);
  });

  it('shows error message when branch stats fail', async () => {
    localStorage.setItem('activeBranchId', 'branch-1');
    mockGetBranchStats.mockRejectedValue(new Error('fail'));
    render(<AdminDashboard />);
    await waitFor(() => {
      expect(mockGetBranchStats).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(screen.getByText('fail')).toBeInTheDocument();
    });
  });

  it('reloads when the branch scope changes', async () => {
    localStorage.setItem('activeBranchId', 'branch-1');
    render(<AdminDashboard />);
    await waitFor(() => expect(mockGetBranchStats).toHaveBeenCalledTimes(1));

    localStorage.setItem('activeBranchId', 'branch-2');
    fireEvent(window, new Event('mcs:scope-changed'));

    await waitFor(() => expect(mockGetBranchStats).toHaveBeenCalledTimes(2));
    expect(mockGetBranchStats).toHaveBeenLastCalledWith('branch-2');
  });
});
