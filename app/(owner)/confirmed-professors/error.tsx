'use client';

import { RecoveryPanel } from '../../../src/web/recovery-panel.tsx';

export default function WorkspaceError({ retry }: { error: unknown; retry: () => void }) {
  return <div role="alert"><RecoveryPanel retry={retry}/></div>;
}
