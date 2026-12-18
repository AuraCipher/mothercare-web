import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '../helpers/test-utils';
import CanteenSummaryPage from '../../app/admin/canteen/summary/page';

const mockSummary = vi.hoisted(() => vi.fn());
const mockSales = vi.hoisted(() => vi.fn());
const mockPush = vi.hoisted(() => vi.fn());
const mockShowToast = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: vi.fn(), back: vi.fn() }),
}));
vi.mock('@/components/toast', () => ({ showToast: mockShowToast }));
vi.mock('@/lib/api', () => ({
  api: { getCanteenSummary: mockSummary, getCanteenSales: mockSales },
}));
vi.mock('lucide-react', () => ({ BarChart3: 'div', ChevronLeft: 'div' }));

const baseSummary = {
  date: '2026-07-05',
  totalSales: 220,
  cashTotal: 100,
  creditTotal: 80,
  lossTotal: 40,
  saleCount: 3,
  dispatchTotals: { sentQty: 8, returnedQty: 2, soldQty: 6, hasDispatchData: true },
  itemsSoldBreakdown: [
    {
      productId: 'p1', productName: 'Chips',
      sentQty: 5, returnedQty: 2, soldQty: 3, revenue: 100,
    },
    {
      productId: 'p2', productName: 'Juice',
      sentQty: null, returnedQty: null, soldQty: 4, revenue: 80,
    },
  ],
};

const baseSales = [
  { id: 's1', soldAt: '2026-07-05T09:00:00Z', paymentType: 'CASH', totalAmount: 100 },
  { id: 's2', soldAt: '2026-07-05T10:00:00Z', paymentType: 'CREDIT', totalAmount: 80 },
  { id: 's3', soldAt: '2026-07-05T11:00:00Z', paymentType: 'LOSS', totalAmount: 40 },
];

beforeEach(() => {
  vi.clearAllMocks();
  mockSummary.mockResolvedValue({ success: true, data: baseSummary });
  mockSales.mockResolvedValue({ success: true, data: baseSales });
});

describe('CanteenSummaryPage — KPI cards', () => {
  it('shows Total Sales, Cash Sales, Credit Sales and Loss', async () => {
    render(<CanteenSummaryPage />);
    expect(await screen.findByText('Total Sales')).toBeInTheDocument();
    expect(screen.getByText('Cash Sales')).toBeInTheDocument();
    expect(screen.getByText('Credit Sales')).toBeInTheDocument();
    expect(screen.getAllByText('Loss').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Rs 220').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Rs 40').length).toBeGreaterThan(0);
  });

  it('always shows the Loss card, even at zero', async () => {
    mockSummary.mockResolvedValueOnce({
      success: true,
      data: { ...baseSummary, lossTotal: 0, totalSales: 180, itemsSoldBreakdown: [] },
    });
    render(<CanteenSummaryPage />);
    expect((await screen.findAllByText('Loss')).length).toBeGreaterThan(0);
    expect(screen.getByText('Rs 0')).toBeInTheDocument();
  });

  it('shows the dispatch unit strip when dispatch data exists', async () => {
    render(<CanteenSummaryPage />);
    expect(await screen.findByText('Total Sent')).toBeInTheDocument();
    expect(screen.getByText('Total Returned')).toBeInTheDocument();
    expect(screen.getByText('Total Sold')).toBeInTheDocument();
  });
});

describe('CanteenSummaryPage — items breakdown', () => {
  it('renders Sent/Returned/Sold/Revenue with a totals footer and legacy dashes', async () => {
    render(<CanteenSummaryPage />);
    expect(await screen.findByText('Items breakdown')).toBeInTheDocument();
    for (const column of ['Sent', 'Returned', 'Sold', 'Revenue']) {
      expect(screen.getByRole('columnheader', { name: column })).toBeInTheDocument();
    }

    const chillsRow = screen.getByText('Chips').closest('tr')!;
    expect(within(chillsRow).getByText('5')).toBeInTheDocument();
    expect(within(chillsRow).getByText('2')).toBeInTheDocument();
    expect(within(chillsRow).getByText('3')).toBeInTheDocument();

    const legacyRow = screen.getByText('Juice').closest('tr')!;
    expect(within(legacyRow).getAllByText('—')).toHaveLength(2); // sent + returned
    expect(within(legacyRow).getByText('4')).toBeInTheDocument(); // sold fallback

    const footer = within(screen.getByText('Totals').closest('tr')!);
    expect(footer.getByText('5')).toBeInTheDocument(); // sent total
    expect(footer.getByText('2')).toBeInTheDocument(); // returned total
    expect(footer.getByText('7')).toBeInTheDocument(); // sold total
    expect(footer.getByText('Rs 180')).toBeInTheDocument();
  });

  it('hides the dispatch strip and shows dashed sent/returned totals for legacy days', async () => {
    mockSummary.mockResolvedValueOnce({
      success: true,
      data: {
        ...baseSummary,
        dispatchTotals: { sentQty: 0, returnedQty: 0, soldQty: 0, hasDispatchData: false },
        itemsSoldBreakdown: [
          { productId: 'p2', productName: 'Juice', sentQty: null, returnedQty: null, soldQty: 4, revenue: 80 },
        ],
      },
    });
    render(<CanteenSummaryPage />);
    await screen.findByText('Items breakdown');
    expect(screen.queryByText('Total Sent')).not.toBeInTheDocument();
    const footer = within(screen.getByText('Totals').closest('tr')!);
    expect(footer.getAllByText('—')).toHaveLength(2);
    expect(footer.getByText('4')).toBeInTheDocument();
  });
});

describe('CanteenSummaryPage — sales log badges', () => {
  it('labels Cash, Credit and Loss entries distinctly', async () => {
    render(<CanteenSummaryPage />);
    expect(await screen.findByText('Sales log')).toBeInTheDocument();
    expect(screen.getByText('Cash')).toBeInTheDocument();
    expect(screen.getByText('Credit')).toBeInTheDocument();
    expect(screen.getAllByText('Loss').length).toBeGreaterThan(0);
  });
});
