import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

const payload = z.object({
  event: z.enum(['charge.success', 'refund.processed']),
  data: z.object({
    domain: z.literal('test').optional(),
    reference: z.string().optional(),
    transaction_reference: z.string().optional(),
    transaction: z.unknown().optional(),
  }),
});

export async function readTestWebhook(request: Request, key: string) {
  const signature = request.headers.get('x-paystack-signature') ?? '';
  if (!/^sk_test_[a-zA-Z0-9]+$/.test(key) || !/^[a-fA-F0-9]{128}$/.test(signature)) return 401;
  if (!request.body) return 400;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 65536) {
      await reader.cancel();
      return 413;
    }
    chunks.push(value);
  }
  const bytes = Buffer.concat(chunks);
  const computed = createHmac('sha512', key).update(bytes).digest();
  if (!timingSafeEqual(computed, Buffer.from(signature, 'hex'))) return 401;
  let raw: unknown;
  try { raw = JSON.parse(bytes.toString('utf8')); } catch { return 400; }
  const parsed = payload.safeParse(raw);
  if (!parsed.success) return 200; // Unrelated event or another application's data.
  const { event: type, data } = parsed.data;
  const transaction = z.object({ reference: z.string() }).safeParse(data.transaction);
  const reference = type === 'charge.success' ? data.reference :
    data.transaction_reference ?? transaction.data?.reference;
  if (!reference || !/^gr-[a-f0-9-]{36}$/.test(reference)) return 200;
  return { type, reference };
}
