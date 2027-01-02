import { readTestWebhook } from '../../../../src/infrastructure/paystack-webhook.ts';
import { subscriptionConfig, reconcileTestPayment } from '../../../../src/infrastructure/test-subscription.ts';
import { webMongoClient } from '../../../../src/infrastructure/web-mongo.ts';

export async function POST(request: Request) {
  const config = subscriptionConfig(process.env);
  if (!config) return new Response(null, { status: 404 });
  try {
    const event = await readTestWebhook(request, config.key);
    if (typeof event === 'number') return new Response(null, { status: event });
    const client = await webMongoClient(process.env.MONGODB_URI ?? '');
    await reconcileTestPayment(client.db(process.env.MONGODB_DATABASE || undefined), config, event);
    return new Response(null, { status: 200 });
  } catch {
    return new Response(null, { status: 503 });
  }
}
