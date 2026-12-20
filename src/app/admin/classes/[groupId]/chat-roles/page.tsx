'use client';

import { useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';

/** Legacy URL — class chat roles now lives under Settings. */
export default function LegacyClassChatRolesRedirect() {
  const router = useRouter();
  const params = useParams();
  const groupId = typeof params.groupId === 'string' ? params.groupId : '';

  useEffect(() => {
    router.replace(`/admin/settings/classes/${groupId}/chat-roles`);
  }, [router, groupId]);

  return (
    <div className="flex items-center justify-center py-20">
      <p className="text-sm text-warm-muted">Redirecting…</p>
    </div>
  );
}
