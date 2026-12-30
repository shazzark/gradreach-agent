'use client';

import { errorReference } from '../../src/web/recovery.ts';
import { RecoveryPanel } from '../../src/web/recovery-panel.tsx';

export default function WorkspaceError({ error, retry }: { error: unknown; retry: () => void }) {
  return <div role="alert"><RecoveryPanel state="error" reference={errorReference(error)} retry={retry}/></div>;
}
