/**
 * Shopify Webhooks Handler
 * Handles all Shopify webhooks registered in shopify.server.ts
 */

import { type ActionFunctionArgs } from '@remix-run/node';
import { authenticate } from '~/shopify.server';

export async function action({ request }: ActionFunctionArgs) {
  const { topic, shop, session, admin, payload } = await authenticate.webhook(request);

  console.log(`Webhook received: ${topic} from ${shop}`);

  // Webhooks are handled automatically by the webhook handlers
  // defined in shopify.server.ts
  // This route just needs to exist and call authenticate.webhook

  return new Response('OK', { status: 200 });
}
