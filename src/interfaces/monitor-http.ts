import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { requestTrace, webEvent } from '../infrastructure/monitor-events.ts';

const areas = new Set(['workspace', 'profile', 'signup', 'login', 'admin', 'inbox', 'programs', 'discovery',
  'outreach', 'drafts', 'leads', 'confirmed-professors', 'forgot-password', 'reset-password', 'verify-email',
  'api/account/login', 'api/auth', 'api/chat', 'api/live-runs', 'api/paystack/webhook', 'api/application-calendar']);
export function routeLabel(url: string) {
  const path = url.split('?', 1)[0] ?? '';
  if (path.startsWith('/_next/') || path === '/api/health' || path === '/favicon.ico') return;
  if (path === '/') return 'home';
  for (const area of areas) {
    if (path === '/' + area || path.startsWith('/' + area + '/')) return area.replaceAll(/[-/]/g, '_');
  }
  return 'other';
}

export function traceHttp(req: IncomingMessage, res: ServerResponse, handle: () => Promise<void>) {
  const route = routeLabel(req.url ?? '');
  if (!route) return handle();
  const started = performance.now();
  const trace: { requestId: string; userId?: string } = { requestId: randomUUID() };
  res.setHeader('X-Request-Id', trace.requestId);
  const method = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'].includes(req.method ?? '') ? req.method!.toLowerCase() : 'other';
  res.once('close', () => {
    const status = res.statusCode;
    const action = method + '_' + route;
    const denied = route === 'admin' && String(res.getHeader('location') ?? '').includes('/recovery/forbidden');
    void webEvent({
      ...trace, category: 'http', action, durationMs: Math.round(performance.now() - started),
      ...(!res.writableFinished ? { status: 'cancelled', reason: 'connection_closed' } as const
        : { status: status >= 400 || denied ? 'failed' : 'success', httpStatus: status,
          ...(denied ? { reason: 'admin_denied' } : status >= 400 ? { reason: 'http_' + status } : {}) }),
    });
    if (denied || (route === 'api_paystack_webhook' && [401, 403].includes(status))) {
      void webEvent({ ...trace, category: 'security', action, status: 'failed',
        reason: denied ? 'admin_denied' : 'invalid_webhook' });
    }
  });
  return requestTrace.run(trace, handle);
}
