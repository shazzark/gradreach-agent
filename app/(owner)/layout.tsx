import { requireOwner } from '../../src/web/owner-data.ts';
import { WorkspaceNavigation } from '../../src/web/workspace-navigation-client.tsx';

export const dynamic = 'force-dynamic';

export default async function OwnerLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  await requireOwner();
  return <div className="min-h-screen bg-paper">
    <WorkspaceNavigation/>
    <div className="mx-auto w-full min-w-0 max-w-[1280px] px-4 pb-8 sm:px-6 lg:px-8">
      {children}
      <footer className="mt-12 border-t border-line py-6 text-xs leading-5 text-muted">GradReach · Check dates and requirements with the official source before applying.</footer>
    </div>
  </div>;
}
