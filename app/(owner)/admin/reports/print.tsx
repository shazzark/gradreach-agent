'use client';

import { ui } from '../../../../src/web/ui-classes.ts';

export function PrintReport() {
  return <button type="button" onClick={() => window.print()} className={ui.secondaryButton}>Print / Save PDF</button>;
}
