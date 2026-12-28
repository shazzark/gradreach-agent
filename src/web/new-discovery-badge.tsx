import { formatDiscoveryTimestamp } from './discovery-freshness.ts';
import { ui } from './ui-classes.ts';

export function NewDiscoveryBadge({ timestamp }: { timestamp?: string | undefined }) {
  const formatted = timestamp ? formatDiscoveryTimestamp(timestamp) : undefined;
  return formatted ? <span className={`${ui.tag} ${ui.professorTag}`}>NEW · {formatted}</span> : null;
}
