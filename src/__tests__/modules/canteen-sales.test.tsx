/**
 * Canteen Sales — two-step Sent/Returned → Sales & Loss Settlement tests.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '../helpers/test-utils';
import CanteenSalesPage from '../../app/admin/canteen/sales/page';

const mockPush = vi.hoisted(() => vi.fn());
const mockShowToast = vi.hoisted(() => vi.fn());
const mockSearchParams = vi.hoisted(() => vi.fn(() => new URLSearchParams()));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, back: vi.fn(), replace: vi.fn() }),
  useParams: () => ({}),
  usePathname: () => '/admin/canteen/sales',
  useSearchParams: () => mockSearchParams(),
}));

vi.mock('@/components/toast', () => ({ showToast: mockShowToast }));

vi.mock('lucide-react', () => ({
  ChevronLeft: 'div', Minus: 'div', Plus: 'div', ShoppingCart: 'div', PackagePlus: 'div', X: 'div',
  Trash2: 'div', CalendarDays: 'div',
}));

let lsStore: Record<string, string> = {};
function setupLS(extra: Record<string, string> = {}) {
  lsStore = { token: 'test-jwt', activeBranchId: 'b-1', ...extra };
  Object.defineProperty(window, 'localStorage', {
    value: {
      getItem: (k: string) => lsStore[k] || null,
      setItem: (k: string, v: string) => { lsStore[k] = v; },
      removeItem: (k: string) => { delete lsStore[k]; },
      clear: () => { lsStore = {}; },
    },
    configurable: true,
  });
}

const baseProduct = (overrides: Record<string, unknown> = {}) => ({
  id: 'p1',
  name: 'Samosa',
  unitPrice: 30,
  stockBoxes: 2,
  stockUnits: 5,
  unitsPerBox: 12,
  lowStockThreshold: 10,
  isActive: true,
  category: { id: 'cat1', name: 'Snacks' },
  ...overrides,
});

const mockProducts = [
  baseProduct(),
  baseProduct({ id: 'p2', name: 'Juice', unitPrice: 50, category: { id: 'cat2', name: 'Drinks' } }),
  baseProduct({ id: 'p3', name: 'Chips', stockBoxes: 0, stockUnits: 0, category: { id: 'cat1', name: 'Snacks' } }),
];

type Captured = { bodies: string[]; urls: string[] };
type FetchOpts = {
  products?: typeof mockProducts;
  account?: { id: string; displayName: string } | null;
  draftItems?: Array<{ productId: string; sentQty: number; returnedQty: number }>;
  existingSales?: any[];
  saleResponse?: () => Promise<unknown>;
  captured?: Captured;
};

function createSalesFetch(opts: FetchOpts = {}): typeof fetch {
  const products = opts.products ?? mockProducts;
  return vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (init?.body) opts.captured?.bodies.push(init.body as string);
    opts.captured?.urls.push(url);

    if (url.includes('/canteen/products')) {
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true, data: products }) } as Response);
    }
    if (url.includes('/canteen/sales/dispatch') && init?.method === 'PUT') {
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true, data: { id: 'dispatch-1', items: [] } }) } as Response);
    }
    if (url.includes('/canteen/sales/dispatch')) {
      return Promise.resolve({ ok: true, json: () => Promise.resolve({
        success: true,
        data: { id: 'dispatch-1', status: 'DRAFT', items: opts.draftItems || [] },
      }) } as Response);
    }
    if (url.includes('/canteen/accounts/acc1')) {
      const acc = opts.account ?? { id: 'acc1', displayName: 'Ahmed Khan' };
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true, data: acc }) } as Response);
    }
    if (url.includes('/canteen/sales?') && !init?.method) {
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true, data: opts.existingSales || [] }) } as Response);
    }
    if (url.includes('/canteen/sales') && init?.method === 'POST') {
      const data = opts.saleResponse
        ? opts.saleResponse()
        : Promise.resolve({ success: true, data: { id: 'sale1' } });
      return Promise.resolve({ ok: true, json: () => data } as Response);
    }
    if (url.includes('/canteen/credit-classes')) {
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true, data: [{ id: 'g1', name: 'Class 5', section: 'A' }] }) } as Response);
    }
    if (url.includes('/canteen/credit-persons')) {
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true, data: [{ id: 's1', name: 'Ali', rollNumber: '1' }] }) } as Response);
    }
    return Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true, data: [] }) } as Response);
  }) as typeof fetch;
}

async function addProduct(name: string) {
  fireEvent.click((await screen.findAllByText('Add products'))[0]);
  fireEvent.click(await screen.findByText(name));
  fireEvent.click(screen.getByText('Done'));
}

async function goToSettlement(sent = 3, name = 'Samosa') {
  await addProduct(name);
  fireEvent.change(screen.getByLabelText(`Sent units for ${name}`), { target: { value: String(sent) } });
  fireEvent.click(await screen.findByText('Continue to Settlement →'));
  await screen.findByText('Step 2 — Sales & Loss Settlement');
  // Defaults are applied by an effect; wait until settlement can actually submit.
  const confirm = await screen.findByText('Confirm sales');
  await waitFor(() => expect(confirm).not.toBeDisabled());
}

beforeEach(() => {
  vi.clearAllMocks();
  setupLS();
  mockSearchParams.mockReturnValue(new URLSearchParams());
  global.fetch = createSalesFetch();
});

describe('CanteenSalesPage — Step 1 Sent vs. Returned', () => {
  it('starts new products at Sent = 0 and Returned = 0', async () => {
    render(<CanteenSalesPage />);
    await addProduct('Samosa');
    expect((screen.getByLabelText('Sent units for Samosa') as HTMLInputElement).value).toBe('0');
    expect((screen.getByLabelText('Returned units for Samosa') as HTMLInputElement).value).toBe('0');
  });

  it('calculates Sold = Sent - Returned live', async () => {
    render(<CanteenSalesPage />);
    await addProduct('Samosa');
    fireEvent.change(screen.getByLabelText('Sent units for Samosa'), { target: { value: '5' } });
    fireEvent.change(screen.getByLabelText('Returned units for Samosa'), { target: { value: '2' } });
    expect(screen.getAllByText('Sold').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Rs 90').length).toBeGreaterThan(0); // 3 × 30
  });

  it('caps Returned at Sent without setting state during render', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      render(<CanteenSalesPage />);
      await addProduct('Samosa');
      fireEvent.change(screen.getByLabelText('Sent units for Samosa'), { target: { value: '2' } });
      fireEvent.change(screen.getByLabelText('Returned units for Samosa'), { target: { value: '9' } });
      expect((screen.getByLabelText('Returned units for Samosa') as HTMLInputElement).value).toBe('2');
      expect(mockShowToast).toHaveBeenCalledWith('error', 'Returned cannot exceed Sent');
      expect(consoleError).not.toHaveBeenCalledWith(
        expect.stringContaining('Cannot update a component'),
      );
    } finally {
      consoleError.mockRestore();
    }
  });

  it('requires at least one sold unit before continuing', async () => {
    render(<CanteenSalesPage />);
    await addProduct('Samosa');
    expect(screen.getByText('Continue to Settlement →')).toBeDisabled();
  });

  it('persists the draft snapshot via PUT without posting a sale', async () => {
    const captured: Captured = { bodies: [], urls: [] };
    global.fetch = createSalesFetch({ captured });
    render(<CanteenSalesPage />);
    await addProduct('Samosa');
    fireEvent.change(screen.getByLabelText('Sent units for Samosa'), { target: { value: '4' } });
    fireEvent.change(screen.getByLabelText('Returned units for Samosa'), { target: { value: '1' } });
    fireEvent.click(screen.getByText('Continue to Settlement →'));
    await waitFor(() => expect(captured.urls.some((u) => u.includes('/sales/dispatch'))).toBe(true));
    const putBody = captured.bodies.map((b) => JSON.parse(b)).find((b) => b.sentQty !== undefined || b.items);
    expect(putBody.items).toEqual([{ productId: 'p1', sentQty: 4, returnedQty: 1 }]);
    expect(captured.bodies.every((b) => !b.includes('cashAmount'))).toBe(true);
  });

  it('hydrates an existing draft', async () => {
    global.fetch = createSalesFetch({ draftItems: [{ productId: 'p1', sentQty: 6, returnedQty: 2 }] });
    render(<CanteenSalesPage />);
    await waitFor(() => expect((screen.getByLabelText('Sent units for Samosa') as HTMLInputElement).value).toBe('6'));
    expect((screen.getByLabelText('Returned units for Samosa') as HTMLInputElement).value).toBe('2');
  });
});

describe('CanteenSalesPage — Step 2 settlement', () => {
  const inputFor = (label: string) =>
    screen.getByText(label).parentElement!.querySelector('input') as HTMLInputElement;

  it('carries sold units forward with no Add products button', async () => {
    render(<CanteenSalesPage />);
    await goToSettlement(3);
    expect(screen.queryByText('Add products')).not.toBeInTheDocument();
    expect(screen.getByText('Back to Sent / Returned')).toBeInTheDocument();
    expect(screen.getByText(/Sold:/)).toHaveTextContent('Sold: 3');
  });

  it('defaults cash to products total and loss to zero', async () => {
    render(<CanteenSalesPage />);
    await goToSettlement(3);
    const inputs = screen.getAllByRole('spinbutton');
    const cash = inputs.find((i) => i.getAttribute('placeholder') === '0') as HTMLInputElement;
    await waitFor(() => expect(cash.value).toBe('90'));
    const lossLabel = screen.getByText('Total loss (PKR)');
    const loss = lossLabel.parentElement!.querySelector('input') as HTMLInputElement;
    expect(loss.value).toBe('0');
  });

  it('reduces cash automatically when loss is added', async () => {
    render(<CanteenSalesPage />);
    await goToSettlement(3);
    fireEvent.change(inputFor('Total loss (PKR)'), { target: { value: '10' } });
    await waitFor(() => expect(inputFor('Total cash (PKR)').value).toBe('80'));
    expect(inputFor('Total credit (PKR)').value).toBe('0');
    expect(screen.queryByText(/Cash \+ credit \+ loss must equal products total/)).not.toBeInTheDocument();
    expect(screen.getByText('Confirm sales')).not.toBeDisabled();
  });

  it('reduces cash automatically when credit is added', async () => {
    render(<CanteenSalesPage />);
    await goToSettlement(3);
    fireEvent.change(inputFor('Total credit (PKR)'), { target: { value: '30' } });
    await waitFor(() => expect(inputFor('Total cash (PKR)').value).toBe('60'));
    expect(inputFor('Total loss (PKR)').value).toBe('0');
    expect(screen.queryByText(/Cash \+ credit \+ loss must equal products total/)).not.toBeInTheDocument();
    // Confirm stays disabled until credit is allocated, not because totals drifted.
    expect(screen.getByText('Confirm sales')).toBeDisabled();
  });

  it('clamps an over-large split field instead of exceeding products total', async () => {
    render(<CanteenSalesPage />);
    await goToSettlement(3);
    fireEvent.change(inputFor('Total credit (PKR)'), { target: { value: '200' } });
    await waitFor(() => expect(inputFor('Total credit (PKR)').value).toBe('90'));
    expect(inputFor('Total cash (PKR)').value).toBe('0');
    expect(screen.queryByText(/Cash \+ credit \+ loss must equal products total/)).not.toBeInTheDocument();
    expect(screen.getByText('Confirm sales')).toBeDisabled(); // credit still unallocated
  });

  it('posts the full settlement payload including sent/returned/sold and loss', async () => {
    const captured: Captured = { bodies: [], urls: [] };
    global.fetch = createSalesFetch({ captured });
    render(<CanteenSalesPage />);
    await goToSettlement(3);
    const lossLabel = screen.getByText('Total loss (PKR)');
    fireEvent.change(lossLabel.parentElement!.querySelector('input') as HTMLInputElement, { target: { value: '10' } });
    const cashLabel = screen.getByText('Total cash (PKR)');
    fireEvent.change(cashLabel.parentElement!.querySelector('input') as HTMLInputElement, { target: { value: '80' } });
    fireEvent.click(screen.getByText('Confirm sales'));
    await waitFor(() => expect(captured.bodies.some((b) => b.includes('"lossAmount":10'))).toBe(true));
    const body = captured.bodies.map((b) => JSON.parse(b)).find((b) => b.idempotencyKey)!;
    expect(body.items).toEqual([{ productId: 'p1', sentQty: 3, returnedQty: 0, quantity: 3 }]);
    expect(body.cashAmount).toBe(80);
    expect(body.creditAmount).toBe(0);
    expect(body.lossAmount).toBe(10);
    expect(body.businessDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(body.dispatchId).toBe('dispatch-1');
    expect(typeof body.idempotencyKey).toBe('string');
    expect(body.idempotencyKey.length).toBeGreaterThan(0);
  });

  it('keeps preset account credit posting intact', async () => {
    mockSearchParams.mockReturnValue(new URLSearchParams('accountId=acc1'));
    const captured: Captured = { bodies: [], urls: [] };
    global.fetch = createSalesFetch({ captured, account: { id: 'acc1', displayName: 'Ahmed Khan' } });
    render(<CanteenSalesPage />);
    await goToSettlement(3);
    expect(inputFor('Total cash (PKR)').value).toBe('0');
    fireEvent.change(inputFor('Total loss (PKR)'), { target: { value: '25' } });
    await waitFor(() => expect(inputFor('Total credit (PKR)').value).toBe('65'));
    expect(inputFor('Total cash (PKR)').value).toBe('0');
    fireEvent.click(screen.getByText('Confirm sales'));
    await waitFor(() => expect(captured.bodies.some((b) => b.includes('"accountId":"acc1"'))).toBe(true));
    const body = captured.bodies.map((b) => JSON.parse(b)).find((b) => b.idempotencyKey)!;
    expect(body.creditAmount).toBe(65);
    expect(body.lossAmount).toBe(25);
  });

  it('sends creditAllocations for an ad-hoc credit settlement', async () => {
    const captured: Captured = { bodies: [], urls: [] };
    global.fetch = createSalesFetch({ captured });
    render(<CanteenSalesPage />);
    await goToSettlement(3);
    const cashLabel = screen.getByText('Total cash (PKR)');
    const creditLabel = screen.getByText('Total credit (PKR)');
    fireEvent.change(cashLabel.parentElement!.querySelector('input') as HTMLInputElement, { target: { value: '0' } });
    fireEvent.change(creditLabel.parentElement!.querySelector('input') as HTMLInputElement, { target: { value: '90' } });
    fireEvent.click(await screen.findByText('Credit breakdown'));
    fireEvent.click((await screen.findAllByText('Select'))[0]);
    fireEvent.click(await screen.findByText(/Ali/));
    fireEvent.click(screen.getByText('Add to list'));
    fireEvent.change(await screen.findByPlaceholderText('Amount'), { target: { value: '90' } });
    await waitFor(() => expect(screen.getByText('Balanced')).toBeInTheDocument());
    fireEvent.click(screen.getByText('Confirm sales'));
    await waitFor(() => expect(captured.bodies.some((b) => b.includes('"creditAllocations"'))).toBe(true));
    const body = captured.bodies.map((b) => JSON.parse(b)).find((b) => b.idempotencyKey)!;
    expect(body.creditAllocations).toEqual([
      { personType: 'STUDENT', amount: 90, studentId: 's1' },
    ]);
  });

  it('ignores a second rapid confirm while the first is in flight', async () => {
    let resolveSale!: (value: unknown) => void;
    const captured: Captured = { bodies: [], urls: [] };
    global.fetch = createSalesFetch({
      captured,
      saleResponse: () => new Promise((resolve) => { resolveSale = resolve; }),
    });
    render(<CanteenSalesPage />);
    await goToSettlement(3);
    const confirm = screen.getByText('Confirm sales');
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await waitFor(() => expect(
      captured.bodies.filter((b) => b.includes('"idempotencyKey"')).length,
    ).toBe(1));
    resolveSale({ success: true, data: { id: 'sale1' } });
  });
});

describe('CanteenSalesPage — date selection', () => {
  it('defaults to today and warns when a previous date already has sales', async () => {
    global.fetch = createSalesFetch({
      existingSales: [{ id: 's1', paymentType: 'CASH', totalAmount: 100 }],
    });
    render(<CanteenSalesPage />);

    const picker = screen.getByLabelText('Sale date') as HTMLInputElement;
    expect(picker.value).toBe(new Date().toISOString().slice(0, 10));
    expect(picker.max).toBe(new Date().toISOString().slice(0, 10));

    fireEvent.change(picker, { target: { value: '2026-12-01' } });
    expect(await screen.findByText(/This date already has sales/)).toBeInTheDocument();
  });
});
