'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import {
  clearPreviousPath,
  normalizePath,
  setPreviousPath,
  useHierarchicalBack,
} from '@/lib/navigation-history';

/**
 * Mount once in the root layout. Updates the previous-path marker on route
 * changes (no popstate interception — Next.js 16 owns the History API).
 */
export function NavigationHistoryTracker() {
  const pathname = usePathname();
  const lastPathRef = useRef(normalizePath(pathname));
  const firstRenderRef = useRef(true);

  useEffect(() => {
    const current = normalizePath(pathname);

    // A fresh load / refresh / new tab has no reliable in-app parent.
    if (firstRenderRef.current) {
      firstRenderRef.current = false;
      clearPreviousPath();
      lastPathRef.current = current;
      return;
    }

    if (lastPathRef.current && lastPathRef.current !== current) {
      setPreviousPath(lastPathRef.current);
    }
    lastPathRef.current = current;
  }, [pathname]);

  return null;
}

type HierarchyBackButtonProps = {
  parentHref: string;
  label: string;
  className?: string;
};

/** Standard in-app back control: always targets the logical parent route. */
export default function HierarchyBackButton({
  parentHref,
  label,
  className = 'flex items-center gap-1.5 text-xs text-warm-muted transition-colors hover:text-warm-cream',
}: HierarchyBackButtonProps) {
  const goBack = useHierarchicalBack(parentHref);

  return (
    <button type="button" onClick={goBack} className={className}>
      <span aria-hidden="true">←</span> {label}
    </button>
  );
}
