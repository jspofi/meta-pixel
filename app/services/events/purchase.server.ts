/**
 * Purchase Event Tracking
 *
 * Handles tracking Purchase events from Shopify orders to Facebook CAPI
 */

import { prisma } from '~/db.server';
import { buildUserData, buildPurchaseEvent, generateEventId } from '../facebook/capi.server';
import { getActivePixels } from '../pixel.server';
import { sendEventToCAPI } from '../facebook/capi.server';
import { getUTMDataByOrder } from '../utm.server';

interface ShopifyOrder {
  id: number;
  email?: string;
  phone?: string;
  total_price: string;
  currency: string;
  order_number: number;
  customer?: {
    id: number;
    email?: string;
    phone?: string;
    first_name?: string;
    last_name?: string;
    default_address?: {
      city?: string;
      province?: string;
      zip?: string;
      country_code?: string;
    };
  };
  line_items: Array<{
    id: number;
    variant_id: number;
    product_id: number;
    title: string;
    price: string;
    quantity: number;
  }>;
  billing_address?: {
    city?: string;
    province?: string;
    zip?: string;
    country_code?: string;
  };
  browser_ip?: string;
  client_details?: {
    user_agent?: string;
  };
}

export async function trackPurchaseEvent(params: {
  shop: string;
  order: ShopifyOrder;
}): Promise<void> {
  const { shop, order } = params;

  // Get shop from database
  const shopRecord = await prisma.shop.findUnique({
    where: { shopDomain: shop },
  });

  if (!shopRecord || !shopRecord.isActive) {
    console.log(`Shop ${shop} not found or inactive`);
    return;
  }

  // Get active pixels for this shop
  const pixels = await getActivePixels(shopRecord.id);

  if (pixels.length === 0) {
    console.log(`No active pixels for shop ${shop}`);
    return;
  }

  // Check settings to see if purchase tracking is enabled
  const settings = await prisma.settings.findUnique({
    where: { shopId: shopRecord.id },
  });

  if (!settings?.enableServerTracking) {
    console.log(`Server tracking disabled for shop ${shop}`);
    return;
  }

  // Generate event ID for deduplication
  const eventId = generateEventId('purchase');

  // Build user data from order
  const userData = buildUserData({
    email: order.email || order.customer?.email,
    phone: order.phone || order.customer?.phone,
    firstName: order.customer?.first_name,
    lastName: order.customer?.last_name,
    city: order.billing_address?.city || order.customer?.default_address?.city,
    state: order.billing_address?.province || order.customer?.default_address?.province,
    zip: order.billing_address?.zip || order.customer?.default_address?.zip,
    country: order.billing_address?.country_code || order.customer?.default_address?.country_code,
    externalId: order.customer?.id.toString(),
    clientIpAddress: order.browser_ip,
    clientUserAgent: order.client_details?.user_agent,
  });

  // Build contents array
  const contents = order.line_items.map((item) => ({
    id: item.variant_id.toString(),
    quantity: item.quantity,
    item_price: parseFloat(item.price),
  }));

  const contentIds = order.line_items.map((item) => item.variant_id.toString());

  // Try to get UTM data for this order
  // Note: This requires the order to be linked to a UTM session during checkout
  // This would typically happen via client-side tracking that sends session ID
  let utmData;
  try {
    const utmRecord = await getUTMDataByOrder(order.id.toString());
    if (utmRecord) {
      utmData = {
        utm_source: utmRecord.utmSource || undefined,
        utm_medium: utmRecord.utmMedium || undefined,
        utm_campaign: utmRecord.utmCampaign || undefined,
        utm_content: utmRecord.utmContent || undefined,
        utm_term: utmRecord.utmTerm || undefined,
      };
    }
  } catch (error) {
    console.log('Could not fetch UTM data for order:', error);
  }

  // Build purchase event
  const purchaseEvent = buildPurchaseEvent({
    eventId,
    userData,
    value: parseFloat(order.total_price),
    currency: order.currency,
    contents,
    contentIds,
    numItems: order.line_items.reduce((sum, item) => sum + item.quantity, 0),
    utmData,
  });

  // Send to each pixel
  for (const pixel of pixels) {
    if (!pixel.trackPurchase || !pixel.enableCAPI || !pixel.capiAccessToken) {
      continue;
    }

    try {
      const response = await sendEventToCAPI({
        pixelId: pixel.pixelId,
        accessToken: pixel.capiAccessToken,
        event: purchaseEvent,
        testEventCode: pixel.testEventCode || undefined,
      });

      console.log(`Purchase event sent to pixel ${pixel.pixelId}:`, response);

      // Log successful event
      await prisma.eventLog.create({
        data: {
          shopId: shopRecord.id,
          eventName: 'Purchase',
          eventId,
          pixelId: pixel.pixelId,
          source: 'server',
          status: 'sent',
          orderId: order.id.toString(),
          customerId: order.customer?.id.toString(),
          eventData: {
            value: order.total_price,
            currency: order.currency,
            num_items: contents.length,
          },
          userData: {
            em: userData.em ? '[hashed]' : undefined,
            ph: userData.ph ? '[hashed]' : undefined,
          },
          facebookResponse: response,
          sentAt: new Date(),
        },
      });

      // Update pixel stats
      await prisma.pixel.update({
        where: { id: pixel.id },
        data: {
          lastEventAt: new Date(),
          totalEventsSent: { increment: 1 },
        },
      });
    } catch (error) {
      console.error(`Failed to send purchase event to pixel ${pixel.pixelId}:`, error);

      // Log failed event
      await prisma.eventLog.create({
        data: {
          shopId: shopRecord.id,
          eventName: 'Purchase',
          eventId,
          pixelId: pixel.pixelId,
          source: 'server',
          status: 'failed',
          statusMessage: error instanceof Error ? error.message : 'Unknown error',
          orderId: order.id.toString(),
          customerId: order.customer?.id.toString(),
        },
      });
    }
  }
}
