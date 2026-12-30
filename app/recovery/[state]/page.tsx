import { notFound } from 'next/navigation';
import { isRecoveryState } from '../../../src/web/recovery.ts';
import { RecoveryPanel } from '../../../src/web/recovery-panel.tsx';

export default async function RecoveryPage({ params, searchParams }: {
  params: Promise<{ state: string }>;
  searchParams: Promise<{ from?: string }>;
}) {
  const { state } = await params;
  if (!isRecoveryState(state)) notFound();
  return <RecoveryPanel state={state} retryPath={(await searchParams).from === 'login' ? '/login' : '/workspace'}/>;
}
