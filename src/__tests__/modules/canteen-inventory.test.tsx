import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '../helpers/test-utils';
import CanteenInventoryPage from '../../app/admin/canteen/inventory/page';

const mockProducts = vi.hoisted(() => vi.fn());
const mockPatchProduct = vi.hoisted(() => vi.fn());
const mockGetBranch = vi.hoisted(() => vi.fn());
const mockDownloadCsv = vi.hoisted(() => vi.fn());
const mockPush = vi.hoisted(() => vi.fn());
const mockShowToast = vi.hoisted(() => vi.fn());
const mockPrint = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: vi.fn(), back: vi.fn() }),
}));
vi.mock('@/components/toast', () => ({ showToast: mockShowToast }));
vi.mock('@/lib/expenses-export', () => ({ downloadCsvText: mockDownloadCsv }));
vi.mock('@/lib/api', () => ({
  api: {
    getCanteenProducts: mockProducts,
    patchCanteenProduct: mockPatchProduct,
    getBranch: mockGetBranch,
  },
}));

const products = [
  {
    id: 'p1', name: 'Samosa', unitPrice: 30, stockBoxes: 2, stockUnits: 5,
    unitsPerBox: 12, lowStockThreshold: 10, isActive: true,
    category: { id: 'c1', name: 'Snacks' },
  },
  {
    id: 'p2', name: 'Juice', unitPrice: 50, stockBoxes: 1, stockUnits: 0,
    unitsPerBox: 6, lowStockThreshold: 5, isActive: true,
    category: { id: 'c2', name: 'Drinks' },
  },
  {
    id: 'p3', name: 'Chips', unitPrice: 20, stockBoxes: 0, stockUnits: 0,
    unitsPerBox: null, lowStockThreshold: 5, isActive: true,
    category: { id: 'c1', name: 'Snacks' },
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => (key === 'activeBranchId' ? 'b-1' : null),
      setItem: () => {},
      removeItem: () => {},
      clear: () => {},
    },
  });
  Object.defineProperty(window, 'print', { configurable: true, value: mockPrint });
  mockProducts.mockResolvedValue({ success: true, data: products });
  mockGetBranch.mockResolvedValue({ success: true, data: { id: 'b-1', name: 'Main Branch' } });
  mockPatchProduct.mockResolvedValue({ success: true, data: {} });
});

async function rendered() {
  render(<CanteenInventoryPage />);
  await screen.findByText('Samosa');
  return document.querySelector('form') as HTMLFormElement | null;
}

describe('CanteenInventoryPage — print & download', () => {
  it('triggers window.print from Print Stock', async () => {
    await rendered();
    fireEvent.click(screen.getByText('Print Stock'));
    expect(mockPrint).toHaveBeenCalledTimes(1);
  });

  it('uses a minimal centered print header without extra meta lines', async () => {
    await rendered();
    expect(screen.getByText('Mother Care School')).toBeInTheDocument();
    expect(screen.getByText('Available Stock List')).toBeInTheDocument();
    expect(screen.queryByText(/Printed:/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Scope:/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Displayed items:/)).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Units/Box' })).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: /Unit Price/ })).not.toBeInTheDocument();
  });

  it('downloads a UTF-8 CSV with stock rows and a totals row', async () => {
    await rendered();
    fireEvent.click(screen.getByText('Download CSV'));
    expect(mockDownloadCsv).toHaveBeenCalledTimes(1);

    const [filename, csv] = mockDownloadCsv.mock.calls[0];
    expect(filename).toMatch(/^canteen-stock-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('"Product Name","Category","Boxes","Loose Units","Units/Box","Total Units","Unit Price","Stock Value"');
    expect(csv).toContain('"Samosa","Snacks","2","5","12","29","30.00","870.00"');
    expect(csv).toContain('"Juice","Drinks","1","0","6","6","50.00","300.00"');
    // Default scope is Available stock, so out-of-stock Chips is excluded.
    expect(csv).not.toContain('"Chips"');
    expect(csv).toContain('"TOTAL","","3","5","","35","","1170.00"');
  });

  it('includes all active items when the scope is switched', async () => {
    await rendered();
    fireEvent.click(screen.getByText('All active items'));
    fireEvent.click(screen.getByText('Download CSV'));
    const [, csv] = mockDownloadCsv.mock.calls[0];
    expect(csv).toContain('"Chips"');
  });

  it('disables print/download when the selected scope has no items', async () => {
    mockProducts.mockResolvedValueOnce({ success: true, data: [] });
    render(<CanteenInventoryPage />);
    await waitFor(() => expect(screen.getByText('Print Stock')).toBeDisabled());
    expect(screen.getByText('Download CSV')).toBeDisabled();
  });
});

describe('CanteenInventoryPage — Edit Stock form', () => {
  it('saves on Enter inside a quantity input', async () => {
    await rendered();
    fireEvent.click(screen.getAllByText('Edit stock')[0]);
    const form = document.querySelector('form') as HTMLFormElement;
    expect(form).toBeTruthy();

    const boxesInput = within(form).getByText('Boxes').parentElement!.querySelector('input') as HTMLInputElement;
    fireEvent.change(boxesInput, { target: { value: '4' } });
    fireEvent.submit(form);

    await waitFor(() => expect(mockPatchProduct).toHaveBeenCalledWith('p1', {
      stockBoxes: 4, stockUnits: 5,
    }));
    expect(mockShowToast).toHaveBeenCalledWith('success', 'Stock updated');
  });

  it('blocks duplicate submits while a save is in flight', async () => {
    let resolvePatch!: (value: unknown) => void;
    mockPatchProduct.mockImplementationOnce(() => new Promise((resolve) => { resolvePatch = resolve; }));
    await rendered();
    fireEvent.click(screen.getAllByText('Edit stock')[0]);
    const form = document.querySelector('form') as HTMLFormElement;

    fireEvent.submit(form);
    fireEvent.submit(form);
    await waitFor(() => expect(mockPatchProduct).toHaveBeenCalledTimes(1));
    resolvePatch({ success: true, data: {} });
  });

  it('uses a submit button and a non-submitting Cancel button', async () => {
    await rendered();
    fireEvent.click(screen.getAllByText('Edit stock')[0]);
    expect((screen.getByText('Save') as HTMLButtonElement).type).toBe('submit');
    expect((screen.getByText('Cancel') as HTMLButtonElement).type).toBe('button');
  });
});
