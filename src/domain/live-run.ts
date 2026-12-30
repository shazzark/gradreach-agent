export const manualSearchLeaseMs = 2 * 60 * 60 * 1000;

/** The complete public projection for both realtime and fallback transports. */
export interface LiveRun {
  id: string;
  kind: 'professor' | 'opportunity';
  state: 'running' | 'completed' | 'failed' | 'partial';
  stage: string;
  searched: number;
  scanned: number;
  saved: number;
  seq: number;
  unread: boolean;
}
