import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, render, act } from '../helpers/test-utils';

const mockBack = vi.hoisted(() => vi.fn());
const mockReplace = vi.hoisted(() => vi.fn());
const linkProps = vi.hoisted(() => ({ items: [] as any[] }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: mockReplace, back: mockBack, forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/admin/settings/academic-years',
}));

vi.mock('next/link', () => ({
  default: (props: any) => { linkProps.items.push(props); return null; },
}));

vi.mock('lucide-react', () => ({
  Calendar: 'div', BookOpen: 'div', Archive: 'div', Users: 'div', ArrowLeft: 'div',
}));

import { useHierarchicalBack, setPreviousPath } from '@/lib/navigation-history';
import { TeacherSubjectTabs } from '@/components/teacher/teacher-subject-tabs';
import SettingsLayout from '@/app/admin/settings/layout';

beforeEach(() => {
  vi.clearAllMocks();
  linkProps.items.length = 0;
  window.sessionStorage.clear();
  Object.defineProperty(window.history, 'length', { configurable: true, value: 2 });
});

describe('useHierarchicalBack', () => {
  it('calls router.back() when the previous in-app route is the parent', () => {
    setPreviousPath('/admin/students?search=ali');
    const { result } = renderHook(() => useHierarchicalBack('/admin/students'));
    act(() => result.current());
    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('replaces with the parent on a direct deep link / refresh', () => {
    const { result } = renderHook(() => useHierarchicalBack('/admin/students'));
    act(() => result.current());
    expect(mockReplace).toHaveBeenCalledWith('/admin/students', { scroll: false });
    expect(mockBack).not.toHaveBeenCalled();
  });

  it('replaces with the parent when arriving from a sibling route', () => {
    setPreviousPath('/admin/students/new');
    const { result } = renderHook(() => useHierarchicalBack('/admin/students'));
    act(() => result.current());
    expect(mockReplace).toHaveBeenCalledWith('/admin/students', { scroll: false });
    expect(mockBack).not.toHaveBeenCalled();
  });
});

describe('lateral links never push history', () => {
  it('teacher subject tabs use replace + scroll=false', () => {
    render(<TeacherSubjectTabs assignmentId="a1" active="students" />);
    expect(linkProps.items.length).toBeGreaterThan(0);
    expect(linkProps.items.every((p) => p.replace === true && p.scroll === false)).toBe(true);
  });

  it('settings sub-menu links use replace', () => {
    render(<SettingsLayout><div /></SettingsLayout>);
    expect(linkProps.items.length).toBe(4);
    expect(linkProps.items.every((p) => p.replace === true)).toBe(true);
  });
});
