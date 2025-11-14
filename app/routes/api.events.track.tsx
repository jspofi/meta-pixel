/**
 * API Route: /api/events/track
 *
 * Receives client-side events from the storefront and forwards them to Facebook CAPI
 * This creates server-side events that complement browser pixel events
 */

import { json, type ActionFunctionArgs } from '@remix-run/node';
import { prisma } from '~/db.server';
import { trackEventToPixels } from '~/services/pixel.server';
import { trackUTMSession } from '~/services/utm.server';
import { buildUserData } from '~/services/facebook/capi.server';

export async function action({ request }: ActionFunctionArgs) {
  // This endpoint is called from the storefront (unauthenticated)
  if (request.method !== 'POST') {
    return json({ error: 'Method not allowed' }, { status: 405 });
  }

  try {
    const body = await request.json();

    const {
      shop,
      event_name,
      event_id,
      event_source_url,
      user_data,
      custom_data,
      session_id,
      utm_params,
    } = body;

    // Validate required fields
    if (!shop || !event_name) {
      return json({ error: 'Missing required fields: shop, event_name' }, { status: 400 });
    }

    // Get shop record
    const shopRecord = await prisma.shop.findUnique({
      where: { shopDomain: shop },
    });

    if (!shopRecord || !shopRecord.isActive) {
      return json({ error: 'Shop not found or inactive' }, { status: 404 });
    }

    // Check if server tracking is enabled
    const settings = await prisma.settings.findUnique({
      where: { shopId: shopRecord.id },
    });

    if (!settings?.enableServerTracking) {
      return json({ success: true, message: 'Server tracking disabled' });
    }

    // Track UTM session if UTM params provided
    if (utm_params && session_id && settings.enableUTMTracking) {
      try {
        await trackUTMSession(shopRecord.id, {
          sessionId: session_id,
          ...utm_params,
          ipAddress: request.headers.get('x-forwarded-for') || request.headers.get('cf-connecting-ip') || undefined,
          userAgent: request.headers.get('user-agent') || undefined,
          landingPage: event_source_url,
        });
      } catch (error) {
        console.error('Failed to track UTM session:', error);
        // Don't fail the whole request
      }
    }

    // Enrich user data with server-side information
    const enrichedUserData = {
      ...user_data,
      client_ip_address: user_data?.client_ip_address || request.headers.get('x-forwarded-for') || request.headers.get('cf-connecting-ip'),
      client_user_agent: user_data?.client_user_agent || request.headers.get('user-agent'),
    };

    // Track event to all active pixels
    await trackEventToPixels({
      shopId: shopRecord.id,
      eventName: event_name,
      eventId: event_id,
      eventSourceUrl: event_source_url,
      userData: enrichedUserData,
      customData: custom_data,
      sessionId: session_id,
    });

    return json({
      success: true,
      event_id,
      message: 'Event tracked successfully',
    });
  } catch (error) {
    console.error('Error tracking event:', error);
    return json(
      {
        error: 'Failed to track event',
        message: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 }
    );
  }
}

// Health check
export async function loader() {
  return json({ status: 'ok', endpoint: 'event-tracking' });
}
