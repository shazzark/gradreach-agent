'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useFormStatus } from 'react-dom';

export function ExtractionRefresh({ running }: { running: boolean }) {
  const router = useRouter();
  const { pending } = useFormStatus();
  useEffect(() => {
    if (!running && !pending) return;
    const refresh = () => router.refresh();
    const timer = setInterval(refresh, 5000);
    window.addEventListener('online', refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', refresh);
    };
  }, [router, running, pending]);
  return pending ? <p role="status">Reading sources… You can reopen Programs to check progress.</p> : null;
}
