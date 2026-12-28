import type { DiscoveryMode } from '../application/research-discovery.ts';
import { ui } from './ui-classes.ts';

export function DiscoveryModeSelect({ mode = 'allowlist' }: { mode?: DiscoveryMode | undefined }) {
  return <label className={ui.formLabel}>Discovery mode
    <select className={ui.input} name="mode" defaultValue={mode}>
      <option value="allowlist">Allowlist</option>
      <option value="open-web">Open web</option>
      <option value="hybrid">Hybrid (allowlist first)</option>
    </select>
  </label>;
}
