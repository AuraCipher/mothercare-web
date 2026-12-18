import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '../helpers/test-utils';

const mockPush = vi.hoisted(() => vi.fn());
const mockReplace = vi.hoisted(() => vi.fn());
const captured = vi.hoisted(() => ({ props: [] as any[] }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace, back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  useParams: () => ({ id: 'record-1' }),
  usePathname: () => '/admin/staff',
}));

vi.mock('@/components/post-create-card', () => ({
  default: (props: any) => { captured.props.push(props); return null; },
  usePostCreateFlag: () => ({ open: true, close: vi.fn() }),
}));

const detail = {
  id: 'record-1',
  userId: 'u-1',
  name: 'Test Person',
  username: 'test_user',
  status: 'ACTIVE',
  branchRole: 'management',
  permissions: [],
  assignments: [],
  emergencyContacts: [],
  group: { id: 'g1', name: 'Class 5', section: 'A' },
  user: {
    id: 'u-1', name: 'Test Person', email: null, phone: null,
    username: 'test_user', role: 'teacher', status: 'active', profilePhotoId: null,
  },
};

vi.mock('@/lib/api', () => {
  const recordMethods = new Set(['getStudent', 'getTeacher', 'getStaffMember']);
  const listMethods = new Set(['getStaffList']);
  const cache = new Map<string, any>();
  const handler = (prop: string) => {
    if (!cache.has(prop)) {
      cache.set(prop, vi.fn().mockResolvedValue({
        success: true,
        data: recordMethods.has(prop) ? detail : listMethods.has(prop) ? [] : [],
        meta: { total: 0, page: 1, limit: 20, totalPages: 0 },
      }));
    }
    return cache.get(prop);
  };
  const apiStub = new Proxy({}, { get: (_target, prop: string) => handler(prop) });
  return {
    api: apiStub,
    apiRequest: vi.fn(),
    scopeQuery: () => '',
  };
});

import StudentDetailPage from '@/app/admin/students/[id]/page';
import TeacherDetailPage from '@/app/admin/teachers/[id]/page';
import StaffDetailPage from '@/app/admin/staff/[id]/page';
import StaffPage from '@/app/admin/staff/page';

beforeEach(() => {
  vi.clearAllMocks();
  captured.props.length = 0;
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => (key === 'activeBranchId' ? 'b-1' : key === 'token' ? 'token' : null),
      setItem: () => {},
      removeItem: () => {},
      clear: () => {},
    },
  });
  window.history.replaceState({}, '', '/admin/staff');
});

describe('post-create card — detail page wiring', () => {
  it('shows New Student and targets the student creation form', async () => {
    render(<StudentDetailPage />);
    await waitFor(() => expect(captured.props.length).toBeGreaterThan(0));
    const props = captured.props[0];
    expect(props.title).toBe('Student Created');
    expect(props.createButtonLabel).toBe('New Student');
    props.onCreateNew();
    expect(mockPush).toHaveBeenCalledWith('/admin/students/new');
  });

  it('shows New Teacher and targets the teacher creation form', async () => {
    render(<TeacherDetailPage />);
    await waitFor(() => expect(captured.props.length).toBeGreaterThan(0));
    const props = captured.props[0];
    expect(props.title).toBe('Teacher Created');
    expect(props.createButtonLabel).toBe('New Teacher');
    props.onCreateNew();
    expect(mockPush).toHaveBeenCalledWith('/admin/teachers?create=1');
  });

  it('shows New Staff and targets the staff creation form', async () => {
    render(<StaffDetailPage />);
    await waitFor(() => expect(captured.props.length).toBeGreaterThan(0));
    const props = captured.props[0];
    expect(props.title).toBe('Staff Member Created');
    expect(props.createButtonLabel).toBe('New Staff');
    props.onCreateNew();
    expect(mockPush).toHaveBeenCalledWith('/admin/staff?create=1');
  });
});

describe('staff list — create redirect and auto-open', () => {
  it('opens the create modal when arriving with ?create=1', async () => {
    window.history.replaceState({}, '', '/admin/staff?create=1');
    render(<StaffPage />);
    expect(await screen.findByText('Add Staff Member')).toBeInTheDocument();
    expect(mockReplace).toHaveBeenCalledWith('/admin/staff');
  });

  it('redirects to the new staff detail with ?created=1', async () => {
    const api = (await import('@/lib/api')).api as any;
    api.createStaffMember.mockResolvedValue({ success: true, data: { userId: 'staff-new' } });
    render(<StaffPage />);
    fireEvent.click((await screen.findAllByText('Add Staff'))[0]);
    await screen.findByText('Add Staff Member');
    fireEvent.change(screen.getByPlaceholderText('e.g. Ms. Rubina Shaheen'), { target: { value: 'New Staff' } });
    fireEvent.change(screen.getByPlaceholderText('e.g. rubina_fees'), { target: { value: 'new_staff' } });
    const checkbox = document.querySelector('input[type="checkbox"]') as HTMLInputElement;
    fireEvent.click(checkbox);
    fireEvent.click(screen.getByText('Create Staff'));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/admin/staff/staff-new?created=1'));
  });
});
