'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { downloadDraft } from './manual-outreach-actions.ts';
import { ui } from './ui-classes.ts';

export function ManualDownload({ id, scheduledFor }: { id: string; scheduledFor: string }) {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const router = useRouter();
  async function download() {
    setPending(true);
    setFailed(false);
    try {
      const eml = await downloadDraft(id, scheduledFor);
      if (!eml) throw new Error();
      const href = URL.createObjectURL(new Blob([eml], { type: 'message/rfc822' }));
      const link = document.createElement('a');
      link.href = href;
      link.download = 'gradreach-draft.eml';
      link.click();
      setTimeout(() => URL.revokeObjectURL(href), 30000);
      router.refresh();
    } catch { setFailed(true); }
    finally { setPending(false); }
  }
  return <div className="mt-4">
    <p>Download once to open in a compatible mail app. This uses one daily slot, even if you never send. Review and send manually today, then confirm here.</p>
    <button type="button" disabled={pending} className={ui.secondaryButton} onClick={download}>{pending ? 'Preparing draft…' : 'Download approved draft (.eml)'}</button>
    {failed && <p className={ui.warning} role="alert">Download unavailable. Refresh and check your queue, evidence and daily limit before trying again.</p>}
  </div>;
}
