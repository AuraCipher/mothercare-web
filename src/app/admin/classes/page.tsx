'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/** Legacy URL — Classes / Sections now lives under Settings. */
export default function LegacyClassesRedirect() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/admin/settings/classes');
  }, [router]);

  return (
    <div className="flex items-center justify-center py-20">
      <p className="text-sm text-warm-muted">Redirecting…</p>
    </div>
  );
}
