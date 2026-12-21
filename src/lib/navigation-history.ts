'use client';

import { useCallback } from 'react';
import { useRouter } from 'next/navigation';

/** Session-scoped memory of the route we came from (never persisted to disk). */
const PREV_PATH_KEY = 'mcs:navigation:prevPath';

/** Strip query/hash/trailing slash so `/admin/students?x=1` equals `/admin/students`. */
export function normalizePath(path: string | null | undefined): string {
  if (!path) return '';
  const clean = path.split('?')[0].split('#')[0].replace(/\/+$/, '');
  return clean || '/';
}

export function getPreviousPath(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.sessionStorage.getItem(PREV_PATH_KEY) || '';
  } catch {
    return '';
  }
}

export function setPreviousPath(path: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(PREV_PATH_KEY, path);
  } catch {
    /* private mode / storage disabled — fall back to replace-only navigation */
  }
}

export function clearPreviousPath(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(PREV_PATH_KEY);
  } catch {
    /* ignore */
  }
}

/**
 * Hierarchical back: when the immediately previous in-app route is the
 * declared parent, pop the child entry with router.back() so the stack stays
 * flat. Otherwise (deep link, refresh, new tab, foreign/sibling origin),
 * replace the current entry with the logical parent.
 */
export function useHierarchicalBack(parentHref: string) {
  const router = useRouter();

  return useCallback(() => {
    const parent = normalizePath(parentHref);
    const previous = normalizePath(getPreviousPath());

    if (
      parent &&
      previous === parent &&
      typeof window !== 'undefined' &&
      window.history.length > 1
    ) {
      router.back();
      return;
    }

    clearPreviousPath();
    router.replace(parentHref, { scroll: false });
  }, [router, parentHref]);
}
