export const workspaceGoals = [
  { href: '/workspace', label: 'Find matches' },
  { href: '/workspace?view=saved', label: 'Saved' },
  { href: '/workspace?view=applications', label: 'Applications' },
] as const;

export function activeGoal(pathname: string, view: string | null) {
  if (pathname !== '/workspace') return undefined;
  return workspaceGoals[view === 'saved' ? 1 : view === 'applications' ? 2 : 0].href;
}

export const workspaceNavigation = [
  workspaceGoals[0],
  { href: '/leads', label: 'Leads & evidence' },
  { href: '/confirmed-professors', label: 'Confirmed professors' },
  { href: '/programs', label: 'Programs' },
  { href: '/profile', label: 'Profile settings' },
  { href: '/drafts', label: 'Draft review' },
  { href: '/outreach', label: 'Outreach queue' },
  { href: '/discovery', label: 'Search & schedules' },
  { href: '/inbox', label: 'Inbox & support' },
  { href: '/admin', label: 'Administration' },
] as const;

export function isWorkspaceNavigationActive(pathname: string, href: string): boolean {
  return pathname === href || (href !== '/workspace' && pathname.startsWith(`${href}/`));
}
