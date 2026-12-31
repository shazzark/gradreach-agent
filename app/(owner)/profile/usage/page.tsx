import { UsageDashboard } from '../../../../src/web/usage-dashboard.tsx';

export const metadata = { title: 'My usage' };

export default function UsagePage() {
  return <UsageDashboard project={false}/>;
}
