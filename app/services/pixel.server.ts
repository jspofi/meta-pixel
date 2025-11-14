/**
 * Pixel Service
 *
 * Manages pixel configurations and coordinates event sending
 * to both browser (Meta Pixel) and server (CAPI)
 */

import { prisma } from '~/db.server';
import {
  buildUserData,
  buildPageViewEvent,
  buildViewContentEvent,
  buildAddToCartEvent,
  buildInitiateCheckoutEvent,
  buildPurchaseEvent,
  sendEventToCAPI,
  generateEventId,
  type FacebookUserData,
  type FacebookEvent,
} from './facebook/capi.server';

export interface PixelConfig {
  id: string;
  pixelId: string;
  pixelName: string;
  isActive: boolean;
  isPrimary: boolean;
  trackPageView: boolean;
  trackViewContent: boolean;
  trackAddToCart: boolean;
  trackInitiateCheckout: boolean;
  trackPurchase: boolean;
  enableCAPI: boolean;
  capiAccessToken: string | null;
  testEventCode: string | null;
}

export interface TrackEventParams {
  shopId: string;
  eventName: string;
  eventId?: string;
  eventSourceUrl?: string;
  userData?: Partial<FacebookUserData>;
  customData?: Record<string, any>;
  orderId?: string;
  customerId?: string;
  sessionId?: string;
}

/**
 * Get all active pixels for a shop
 */
export async function getActivePixels(shopId: string): Promise<PixelConfig[]> {
  const pixels = await prisma.pixel.findMany({
    where: {
      shopId,
      isActive: true,
    },
    orderBy: [
      { isPrimary: 'desc' },
      { createdAt: 'asc' },
    ],
  });

  return pixels;
}

/**
 * Get primary pixel for a shop
 */
export async function getPrimaryPixel(shopId: string): Promise<PixelConfig | null> {
  const pixel = await prisma.pixel.findFirst({
    where: {
      shopId,
      isActive: true,
      isPrimary: true,
    },
  });

  return pixel;
}

/**
 * Get pixel by ID
 */
export async function getPixel(pixelId: string): Promise<PixelConfig | null> {
  return await prisma.pixel.findUnique({
    where: { id: pixelId },
  });
}

/**
 * Create a new pixel
 */
export async function createPixel(params: {
  shopId: string;
  pixelId: string;
  pixelName: string;
  adAccountId?: string;
  capiAccessToken?: string;
  isPrimary?: boolean;
}): Promise<PixelConfig> {
  // If this is set as primary, unset other primary pixels
  if (params.isPrimary) {
    await prisma.pixel.updateMany({
      where: { shopId: params.shopId, isPrimary: true },
      data: { isPrimary: false },
    });
  }

  const pixel = await prisma.pixel.create({
    data: {
      shopId: params.shopId,
      pixelId: params.pixelId,
      pixelName: params.pixelName,
      adAccountId: params.adAccountId,
      capiAccessToken: params.capiAccessToken,
      isPrimary: params.isPrimary ?? false,
      isActive: true,
      enableCAPI: !!params.capiAccessToken,
    },
  });

  return pixel;
}

/**
 * Update pixel configuration
 */
export async function updatePixel(
  id: string,
  data: Partial<Omit<PixelConfig, 'id' | 'shopId' | 'createdAt' | 'updatedAt'>>
): Promise<PixelConfig> {
  const pixel = await prisma.pixel.update({
    where: { id },
    data,
  });

  return pixel;
}

/**
 * Delete pixel
 */
export async function deletePixel(id: string): Promise<void> {
  await prisma.pixel.delete({
    where: { id },
  });
}

/**
 * Track event to all eligible pixels for a shop
 */
export async function trackEventToPixels(params: TrackEventParams): Promise<void> {
  const { shopId, eventName, eventId, eventSourceUrl, userData, customData } = params;

  // Get all active pixels for this shop
  const pixels = await getActivePixels(shopId);

  if (pixels.length === 0) {
    console.log(`No active pixels found for shop ${shopId}`);
    return;
  }

  const eventIdToUse = eventId || generateEventId();

  // Send to each pixel
  for (const pixel of pixels) {
    // Check if this event type is enabled for this pixel
    const isEventEnabled = checkEventEnabled(pixel, eventName);
    if (!isEventEnabled) {
      console.log(`Event ${eventName} not enabled for pixel ${pixel.pixelId}`);
      continue;
    }

    // Only send server-side if CAPI is enabled
    if (pixel.enableCAPI && pixel.capiAccessToken) {
      try {
        await sendEventToPixel(pixel, {
          eventName,
          eventId: eventIdToUse,
          eventSourceUrl,
          userData,
          customData,
        });

        // Log success
        await logEvent({
          shopId,
          eventName,
          eventId: eventIdToUse,
          pixelId: pixel.pixelId,
          source: 'server',
          status: 'sent',
          orderId: params.orderId,
          customerId: params.customerId,
          sessionId: params.sessionId,
          eventData: customData,
          userData,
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
        console.error(`Failed to send event to pixel ${pixel.pixelId}:`, error);

        // Log failure
        await logEvent({
          shopId,
          eventName,
          eventId: eventIdToUse,
          pixelId: pixel.pixelId,
          source: 'server',
          status: 'failed',
          statusMessage: error instanceof Error ? error.message : 'Unknown error',
          orderId: params.orderId,
          customerId: params.customerId,
          sessionId: params.sessionId,
        });
      }
    }
  }
}

/**
 * Check if an event type is enabled for a pixel
 */
function checkEventEnabled(pixel: PixelConfig, eventName: string): boolean {
  switch (eventName) {
    case 'PageView':
      return pixel.trackPageView;
    case 'ViewContent':
      return pixel.trackViewContent;
    case 'AddToCart':
      return pixel.trackAddToCart;
    case 'InitiateCheckout':
      return pixel.trackInitiateCheckout;
    case 'Purchase':
      return pixel.trackPurchase;
    default:
      return false;
  }
}

/**
 * Send event to a specific pixel via CAPI
 */
async function sendEventToPixel(
  pixel: PixelConfig,
  params: {
    eventName: string;
    eventId: string;
    eventSourceUrl?: string;
    userData?: Partial<FacebookUserData>;
    customData?: Record<string, any>;
  }
): Promise<void> {
  if (!pixel.capiAccessToken) {
    throw new Error('CAPI access token not configured');
  }

  const userDataObj = buildUserData({
    email: params.userData?.em,
    phone: params.userData?.ph,
    firstName: params.userData?.fn,
    lastName: params.userData?.ln,
    externalId: params.userData?.external_id,
    clientIpAddress: params.userData?.client_ip_address,
    clientUserAgent: params.userData?.client_user_agent,
    fbc: params.userData?.fbc,
    fbp: params.userData?.fbp,
  });

  let event: FacebookEvent;

  switch (params.eventName) {
    case 'PageView':
      event = buildPageViewEvent({
        eventId: params.eventId,
        eventSourceUrl: params.eventSourceUrl || '',
        userData: userDataObj,
      });
      break;

    case 'ViewContent':
      event = buildViewContentEvent({
        eventId: params.eventId,
        eventSourceUrl: params.eventSourceUrl || '',
        userData: userDataObj,
        contentId: params.customData?.content_id || '',
        contentName: params.customData?.content_name,
        value: params.customData?.value,
        currency: params.customData?.currency,
      });
      break;

    case 'AddToCart':
      event = buildAddToCartEvent({
        eventId: params.eventId,
        eventSourceUrl: params.eventSourceUrl || '',
        userData: userDataObj,
        contentId: params.customData?.content_id || '',
        contentName: params.customData?.content_name,
        value: params.customData?.value || 0,
        currency: params.customData?.currency || 'USD',
        quantity: params.customData?.quantity,
      });
      break;

    case 'InitiateCheckout':
      event = buildInitiateCheckoutEvent({
        eventId: params.eventId,
        eventSourceUrl: params.eventSourceUrl || '',
        userData: userDataObj,
        value: params.customData?.value || 0,
        currency: params.customData?.currency || 'USD',
        contentIds: params.customData?.content_ids,
        numItems: params.customData?.num_items,
      });
      break;

    case 'Purchase':
      event = buildPurchaseEvent({
        eventId: params.eventId,
        eventSourceUrl: params.eventSourceUrl,
        userData: userDataObj,
        value: params.customData?.value || 0,
        currency: params.customData?.currency || 'USD',
        contents: params.customData?.contents,
        contentIds: params.customData?.content_ids,
        numItems: params.customData?.num_items,
        utmData: params.customData?.utm_data,
      });
      break;

    default:
      throw new Error(`Unsupported event name: ${params.eventName}`);
  }

  await sendEventToCAPI({
    pixelId: pixel.pixelId,
    accessToken: pixel.capiAccessToken,
    event,
    testEventCode: pixel.testEventCode || undefined,
  });
}

/**
 * Log event for auditing and debugging
 */
async function logEvent(params: {
  shopId: string;
  eventName: string;
  eventId: string;
  pixelId?: string;
  source: 'browser' | 'server';
  status: 'pending' | 'sent' | 'failed';
  statusMessage?: string;
  orderId?: string;
  customerId?: string;
  sessionId?: string;
  eventData?: any;
  userData?: any;
}): Promise<void> {
  await prisma.eventLog.create({
    data: {
      shopId: params.shopId,
      eventName: params.eventName,
      eventId: params.eventId,
      pixelId: params.pixelId,
      source: params.source,
      status: params.status,
      statusMessage: params.statusMessage,
      orderId: params.orderId,
      customerId: params.customerId,
      sessionId: params.sessionId,
      eventData: params.eventData,
      userData: params.userData,
      sentAt: params.status === 'sent' ? new Date() : null,
    },
  });
}

/**
 * Get recent event logs for a shop
 */
export async function getRecentEventLogs(shopId: string, limit: number = 20) {
  return await prisma.eventLog.findMany({
    where: { shopId },
    orderBy: { createdAt: 'desc' },
    take: limit,
  });
}
