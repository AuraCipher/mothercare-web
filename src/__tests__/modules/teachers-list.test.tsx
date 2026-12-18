import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '../helpers/test-utils';
import userEvent from '@testing-library/user-event';

const mockGetTeachers = vi.hoisted(() => vi.fn());
const mockGetUsers = vi.hoisted(() => vi.fn());
const mockCreateTeacher = vi.hoisted(() => vi.fn());
const mockPush = vi.hoisted(() => vi.fn());
const mockUpdateTeacher = vi.hoisted(() => vi.fn());
const mockDeactivateTeacher = vi.hoisted(() => vi.fn());
const mockReactivateTeacher = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/admin/teachers',
}));

vi.mock('@/lib/api', () => ({
  api: {
    getTeachers: mockGetTeachers,
    getUsers: mockGetUsers,
    createTeacher: mockCreateTeacher,
    updateTeacher: mockUpdateTeacher,
    deleteTeacher: vi.fn(),
    deactivateTeacher: mockDeactivateTeacher,
    reactivateTeacher: mockReactivateTeacher,
  },
}));

const localStorageMock = (() => {
  let store: Record<string, string> = { token: 'test-jwt' };
  return {
    getItem: (key: string) => store[key] || null,
    setItem: (key: string, value: string) => { store[key] = value; },
    removeItem: (key: string) => { delete store[key]; },
    clear: () => { store = {}; },
  };
})();
Object.defineProperty(window, 'localStorage', { value: localStorageMock });

import TeachersPage from '@/app/admin/teachers/page';

const mockTeachers = [
  {
    id: 'tp-1', userId: 'u-1', employeeId: 'TCH-001', qualification: 'M.Sc. Mathematics',
    specialization: 'Mathematics', joiningDate: '2024-01-15', salary: null,
    phone: '1234567890', emergencyContact: null, address: '123 School St',
    dateOfBirth: null, gender: 'female', bloodGroup: null,
    createdAt: '2024-01-15', updatedAt: '2024-01-15',
    user: { id: 'u-1', name: 'Ms. Sarah', email: 'sarah@school.com', phone: null, role: 'teacher', status: 'active' },
    _count: { assignments: 2 },
  },
  {
    id: 'tp-2', userId: 'u-2', employeeId: null, qualification: 'B.Ed',
    specialization: 'English', joiningDate: '2024-02-01', salary: null,
    phone: '9876543210', emergencyContact: null, address: null,
    dateOfBirth: null, gender: 'male', bloodGroup: null,
    createdAt: '2024-02-01', updatedAt: '2024-02-01',
    user: { id: 'u-2', name: 'Mr. Ahmed', email: 'ahmed@school.com', phone: null, role: 'teacher', status: 'active' },
    _count: { assignments: 0 },
  },
];

describe('TeachersPage — rendering', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetTeachers.mockResolvedValue({
      success: true,
      data: mockTeachers,
      meta: { page: 1, limit: 20, total: 2, totalPages: 1 },
    });
  });

  it('renders the page title', async () => {
    render(<TeachersPage />);
    expect(await screen.findByText('Teachers')).toBeInTheDocument();
  });

  it('renders Add Teacher button', async () => {
    render(<TeachersPage />);
    expect(await screen.findByText('Add Teacher')).toBeInTheDocument();
  });

  it('lists all teachers', async () => {
    render(<TeachersPage />);
    expect(await screen.findByText('Ms. Sarah')).toBeInTheDocument();
    expect(await screen.findByText('Mr. Ahmed')).toBeInTheDocument();
  });

  it('shows teacher qualifications', async () => {
    render(<TeachersPage />);
    expect(await screen.findByText('M.Sc. Mathematics')).toBeInTheDocument();
    const bEdElements = await screen.findAllByText('B.Ed');
    // B.Ed appears on the teacher card AND in the filter dropdown
    expect(bEdElements.length).toBeGreaterThanOrEqual(1);
  });

  it('shows employee ID badge', async () => {
    render(<TeachersPage />);
    expect(await screen.findByText('(TCH-001)')).toBeInTheDocument();
  });

  it('shows assignment count on cards', async () => {
    render(<TeachersPage />);
    expect(await screen.findByText(/2 assignments/)).toBeInTheDocument();
    expect(await screen.findByText(/0 assignments/)).toBeInTheDocument();
  });

  it('shows loading skeleton initially', () => {
    mockGetTeachers.mockReturnValue(new Promise(() => {}));
    const { container } = render(<TeachersPage />);
    expect(container.querySelectorAll('.animate-pulse').length).toBe(4);
  });
});

describe('TeachersPage — search and filter', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetTeachers.mockResolvedValue({
      success: true,
      data: [mockTeachers[0]],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });
  });

  it('renders search input', async () => {
    render(<TeachersPage />);
    expect(await screen.findByPlaceholderText(/Search by name or employee ID/)).toBeInTheDocument();
  });

  it('renders qualification filter dropdown', async () => {
    render(<TeachersPage />);
    expect(await screen.findByText('All Qualifications')).toBeInTheDocument();
  });
});

describe('TeachersPage — create modal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetTeachers.mockResolvedValue({
      success: true, data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
    });
    mockGetUsers.mockResolvedValue({
      success: true,
      data: [{ id: 'u-3', name: 'New Teacher', email: 'new@school.com' }],
    });
  });

  it('opens create modal when Add Teacher is clicked', async () => {
    render(<TeachersPage />);
    const user = userEvent.setup();
    const addBtn = await screen.findByText('Add Teacher');
    await user.click(addBtn);

    expect(await screen.findByText('Add Teacher Profile')).toBeInTheDocument();
    expect(await screen.findByText(/Full Name/)).toBeInTheDocument();
    expect(await screen.findByText(/Username/)).toBeInTheDocument();
  });

  it('shows all form fields in create modal', async () => {
    render(<TeachersPage />);
    const user = userEvent.setup();
    await user.click(await screen.findByText('Add Teacher'));

    expect(await screen.findByText('Employee ID')).toBeInTheDocument();
    expect(screen.getByText('Qualification')).toBeInTheDocument();
    expect(screen.getByText('Specialization')).toBeInTheDocument();
    expect(screen.getByText('Joining Date')).toBeInTheDocument();
    expect(screen.getByText('Date of Birth')).toBeInTheDocument();
    expect(screen.getByText('Phone')).toBeInTheDocument();
    expect(screen.getByText('Emergency Contact')).toBeInTheDocument();
    expect(screen.getByText('Address')).toBeInTheDocument();
    expect(screen.getByText('Salary')).toBeInTheDocument();
    expect(screen.getByText('Blood Group')).toBeInTheDocument();
  });

  it('shows new fields in create modal (Father Name, Card ID, Severe Disease, Experience, Bio)', async () => {
    render(<TeachersPage />);
    const user = userEvent.setup();
    await user.click(await screen.findByText('Add Teacher'));

    expect(await screen.findByText('Father Name')).toBeInTheDocument();
    expect(screen.getByText('Card ID')).toBeInTheDocument();
    expect(screen.getByText('Severe Disease')).toBeInTheDocument();
    expect(screen.getByText('Experience')).toBeInTheDocument();
    expect(screen.getByText('Bio')).toBeInTheDocument();
  });

  it('redirects to the new teacher detail with ?created=1', async () => {
    localStorage.setItem('activeBranchId', 'b-1');
    mockCreateTeacher.mockResolvedValue({ success: true, data: { id: 'tp-new' } });
    render(<TeachersPage />);
    const user = userEvent.setup();
    await user.click(await screen.findByText('Add Teacher'));
    await user.type(screen.getByPlaceholderText('e.g. Ms. Fatima'), 'New Teacher');
    await user.type(screen.getByPlaceholderText('e.g. fatima_teacher'), 'new_teacher');
    await user.click(screen.getByText('Create Teacher'));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/admin/teachers/tp-new?created=1'));
  });
});

describe('TeachersPage — edit modal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetTeachers.mockResolvedValue({
      success: true,
      data: mockTeachers,
      meta: { page: 1, limit: 20, total: 2, totalPages: 1 },
    });
  });

  it('opens edit modal with pre-filled fields', async () => {
    render(<TeachersPage />);
    const user = userEvent.setup();

    const editBtns = await screen.findAllByTitle('Edit teacher');
    await user.click(editBtns[0]);

    expect(await screen.findByText('Edit Teacher Profile')).toBeInTheDocument();
    expect(screen.getByDisplayValue('TCH-001')).toBeInTheDocument(); // employeeId
    expect(screen.getByDisplayValue('M.Sc. Mathematics')).toBeInTheDocument(); // qualification
  });

  it('shows new fields in edit modal (Card ID, Severe Disease, Experience, Bio)', async () => {
    render(<TeachersPage />);
    const user = userEvent.setup();

    const editBtns = await screen.findAllByTitle('Edit teacher');
    await user.click(editBtns[0]);

    expect(await screen.findByText('Edit Teacher Profile')).toBeInTheDocument();
    expect(screen.getByText('Card ID')).toBeInTheDocument();
    expect(screen.getByText('Severe Disease')).toBeInTheDocument();
    expect(screen.getByText('Experience')).toBeInTheDocument();
    expect(screen.getByText('Bio')).toBeInTheDocument();
  });
});

describe('TeachersPage — delete', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetTeachers.mockResolvedValue({
      success: true,
      data: mockTeachers,
      meta: { page: 1, limit: 20, total: 2, totalPages: 1 },
    });
  });

  it('shows warning when deleting teacher with assignments', async () => {
    render(<TeachersPage />);
    const user = userEvent.setup();

    const deactivateBtns = await screen.findAllByTitle('Deactivate teacher');
    await user.click(deactivateBtns[0]); // Ms. Sarah has 2 assignments

    expect(await screen.findByText(/Deactivate "Ms. Sarah"\?/)).toBeInTheDocument();
  });

  it('shows delete confirmation when teacher has no assignments', async () => {
    render(<TeachersPage />);
    const user = userEvent.setup();

    const deactivateBtns = await screen.findAllByTitle('Deactivate teacher');
    await user.click(deactivateBtns[1]); // Mr. Ahmed has 0 assignments

    expect(await screen.findByText(/Deactivate "Mr. Ahmed"\?/)).toBeInTheDocument();
  });
});

describe('TeachersPage — empty state', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetTeachers.mockResolvedValue({
      success: true, data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
    });
  });

  it('shows empty state when no teachers', async () => {
    render(<TeachersPage />);
    expect(await screen.findByText('No teachers found.')).toBeInTheDocument();
    expect(await screen.findByText('Add your first teacher')).toBeInTheDocument();
  });
});

describe('TeachersPage — pagination', () => {
  const row = (id: string, name: string) => ({
    id, userId: `u-${id}`, employeeId: null, qualification: 'M.Sc',
    specialization: null, joiningDate: null, salary: null,
    phone: null, emergencyContact: null, address: null,
    dateOfBirth: null, gender: null, bloodGroup: null,
    createdAt: '2024-01-15', updatedAt: '2024-01-15',
    user: { id: `u-${id}`, name, email: null, phone: null, role: 'teacher', status: 'active' },
    _count: { assignments: 0 },
  });

  beforeEach(() => {
    vi.clearAllMocks();
    // 22 teachers, limit 20 → page 1 has “Teacher 1”, page 2 has “Teacher 21”.
    mockGetTeachers.mockImplementation((params: any) => {
      if (params?.status === 'inactive') {
        return Promise.resolve({ success: true, data: [], meta: { page: 1, limit: 1, total: 0, totalPages: 0 } });
      }
      if (params?.page === 2) {
        return Promise.resolve({
          success: true,
          data: [row('tp-21', 'Teacher 21'), row('tp-22', 'Teacher 22')],
          meta: { page: 2, limit: 20, total: 22, totalPages: 2 },
        });
      }
      return Promise.resolve({
        success: true,
        data: [row('tp-1', 'Teacher 1')],
        meta: { page: 1, limit: 20, total: 22, totalPages: 2 },
      });
    });
  });

  it('fetches and shows page 2 when Next is clicked (no infinite loading)', async () => {
    const user = userEvent.setup();
    render(<TeachersPage />);
    await screen.findByText('Teacher 1');

    await user.click(screen.getByRole('button', { name: 'Next' }));

    expect(mockGetTeachers).toHaveBeenCalledWith(expect.objectContaining({ page: 2 }));
    expect(await screen.findByText('Teacher 21')).toBeInTheDocument();
    expect(await screen.findByText('Teacher 22')).toBeInTheDocument();
    expect(screen.queryByText('Teacher 1')).not.toBeInTheDocument();
  });

  it('Previous returns to page 1', async () => {
    const user = userEvent.setup();
    render(<TeachersPage />);
    await screen.findByText('Teacher 1');

    await user.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByText('Teacher 21');

    await user.click(screen.getByRole('button', { name: 'Previous' }));
    expect(mockGetTeachers).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1 }));
    expect(await screen.findByText('Teacher 1')).toBeInTheDocument();
  });

  it('changing the qualification filter reloads page 1 with that filter', async () => {
    const user = userEvent.setup();
    render(<TeachersPage />);
    await screen.findByText('Teacher 1');

    await user.selectOptions(screen.getByDisplayValue('All Qualifications'), 'M.Sc');
    expect(mockGetTeachers).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 1, qualification: 'M.Sc' }),
    );
  });
});
