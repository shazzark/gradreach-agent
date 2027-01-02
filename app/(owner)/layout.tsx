import { usageOwner } from '../../src/infrastructure/usage.ts';
import { LiveUpdates } from '../../src/web/live-updates.tsx';
import { requireOwner } from '../../src/web/owner-data.ts';
import { WorkspaceNavigation } from '../../src/web/workspace-navigation-client.tsx';

export const dynamic = 'force-dynamic';

export default async function OwnerLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const session = await requireOwner();
  return <div id="workspace-shell" className="min-h-screen bg-paper">
    <LiveUpdates key={session.user.id} navigation={<WorkspaceNavigation admin={usageOwner(session.user.id)}/>}>
      <div id="workspace-content" className="mx-auto w-full min-w-0 max-w-[1280px] px-4 pb-24 sm:px-6 md:pb-8 lg:px-8">
        {children}
        <footer className="mt-12 border-t border-line py-6 text-xs leading-5 text-muted">GradReach · Check dates and requirements with the official source before applying.</footer>
      </div>
    </LiveUpdates>
  </div>;
}
