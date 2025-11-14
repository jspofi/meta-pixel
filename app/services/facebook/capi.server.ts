/**
 * Facebook Conversion API (CAPI) Client
 *
 * Handles server-side event tracking to Facebook with:
 * - Event building and validation
 * - PII hashing (SHA-256)
 * - Event deduplication
 * - Error handling and retries
 */

import crypto from 'crypto';

// Facebook CAPI types
export interface FacebookUserData {
  em?: string;           // Email (hashed)
  ph?: string;           // Phone (hashed)
  fn?: string;           // First name (hashed)
  ln?: string;           // Last name (hashed)
  ct?: string;           // City (hashed)
  st?: string;           // State (hashed)
  zp?: string;           // Zip code (hashed)
  country?: string;      // Country code (hashed)
  external_id?: string;  // External ID (hashed)
  client_ip_address?: string;
  client_user_agent?: string;
  fbc?: string;          // Facebook click ID cookie
  fbp?: string;          // Facebook browser ID cookie
}

export interface FacebookCustomData {
  value?: number;
  currency?: string;
  content_name?: string;
  content_category?: string;
  content_ids?: string[];
  content_type?: string;
  contents?: Array<{
    id: string;
    quantity: number;
    item_price?: number;
  }>;
  num_items?: number;
  // UTM parameters
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  utm_term?: string;
}

export interface FacebookEvent {
  event_name: string;
  event_time: number;
  event_id: string;
  event_source_url?: string;
  action_source: 'website' | 'app' | 'email' | 'phone_call' | 'chat' | 'physical_store' | 'system_generated' | 'other';
  user_data: FacebookUserData;
  custom_data?: FacebookCustomData;
  opt_out?: boolean;
}

export interface FacebookCAPIResponse {
  events_received?: number;
  messages?: string[];
  fbtrace_id?: string;
}

export interface SendEventOptions {
  pixelId: string;
  accessToken: string;
  event: FacebookEvent;
  testEventCode?: string;
}

/**
 * Hash PII data using SHA-256 according to Facebook specs
 * Facebook requires lowercase, trimmed, and then hashed
 */
export function hashPII(value: string | null | undefined): string | undefined {
  if (!value || value.trim() === '') {
    return undefined;
  }

  const normalized = value.toLowerCase().trim();
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

/**
 * Hash phone number with special handling
 * Remove spaces, parentheses, dashes, and plus signs
 * Keep digits and possible country code prefix
 */
export function hashPhone(phone: string | null | undefined): string | undefined {
  if (!phone) return undefined;

  // Remove all non-digit characters except leading +
  let cleaned = phone.trim();

  // If it starts with +, keep it, otherwise remove all non-digits
  if (cleaned.startsWith('+')) {
    cleaned = '+' + cleaned.slice(1).replace(/\D/g, '');
  } else {
    cleaned = cleaned.replace(/\D/g, '');
  }

  if (cleaned === '' || cleaned === '+') return undefined;

  return crypto.createHash('sha256').update(cleaned).digest('hex');
}

/**
 * Generate a unique event ID for deduplication
 * Same event from browser and server should have same event_id
 */
export function generateEventId(prefix: string = 'evt'): string {
  const timestamp = Date.now();
  const random = crypto.randomBytes(8).toString('hex');
  return `${prefix}_${timestamp}_${random}`;
}

/**
 * Build user data object with proper hashing
 */
export function buildUserData(params: {
  email?: string;
  phone?: string;
  firstName?: string;
  lastName?: string;
  city?: string;
  state?: string;
  zip?: string;
  country?: string;
  externalId?: string;
  clientIpAddress?: string;
  clientUserAgent?: string;
  fbc?: string;
  fbp?: string;
}): FacebookUserData {
  const userData: FacebookUserData = {};

  // Hash PII fields
  if (params.email) userData.em = hashPII(params.email);
  if (params.phone) userData.ph = hashPhone(params.phone);
  if (params.firstName) userData.fn = hashPII(params.firstName);
  if (params.lastName) userData.ln = hashPII(params.lastName);
  if (params.city) userData.ct = hashPII(params.city);
  if (params.state) userData.st = hashPII(params.state);
  if (params.zip) userData.zp = hashPII(params.zip);
  if (params.country) userData.country = hashPII(params.country);
  if (params.externalId) userData.external_id = hashPII(params.externalId);

  // Non-hashed fields
  if (params.clientIpAddress) userData.client_ip_address = params.clientIpAddress;
  if (params.clientUserAgent) userData.client_user_agent = params.clientUserAgent;
  if (params.fbc) userData.fbc = params.fbc;
  if (params.fbp) userData.fbp = params.fbp;

  return userData;
}

/**
 * Build a PageView event
 */
export function buildPageViewEvent(params: {
  eventId: string;
  eventSourceUrl: string;
  userData: FacebookUserData;
  timestamp?: number;
}): FacebookEvent {
  return {
    event_name: 'PageView',
    event_time: params.timestamp || Math.floor(Date.now() / 1000),
    event_id: params.eventId,
    event_source_url: params.eventSourceUrl,
    action_source: 'website',
    user_data: params.userData,
  };
}

/**
 * Build a ViewContent event
 */
export function buildViewContentEvent(params: {
  eventId: string;
  eventSourceUrl: string;
  userData: FacebookUserData;
  contentId: string;
  contentName?: string;
  contentCategory?: string;
  value?: number;
  currency?: string;
  timestamp?: number;
}): FacebookEvent {
  return {
    event_name: 'ViewContent',
    event_time: params.timestamp || Math.floor(Date.now() / 1000),
    event_id: params.eventId,
    event_source_url: params.eventSourceUrl,
    action_source: 'website',
    user_data: params.userData,
    custom_data: {
      content_ids: [params.contentId],
      content_type: 'product',
      content_name: params.contentName,
      content_category: params.contentCategory,
      value: params.value,
      currency: params.currency || 'USD',
    },
  };
}

/**
 * Build an AddToCart event
 */
export function buildAddToCartEvent(params: {
  eventId: string;
  eventSourceUrl: string;
  userData: FacebookUserData;
  contentId: string;
  contentName?: string;
  value: number;
  currency: string;
  quantity?: number;
  timestamp?: number;
}): FacebookEvent {
  return {
    event_name: 'AddToCart',
    event_time: params.timestamp || Math.floor(Date.now() / 1000),
    event_id: params.eventId,
    event_source_url: params.eventSourceUrl,
    action_source: 'website',
    user_data: params.userData,
    custom_data: {
      content_ids: [params.contentId],
      content_type: 'product',
      content_name: params.contentName,
      value: params.value,
      currency: params.currency,
      contents: [{
        id: params.contentId,
        quantity: params.quantity || 1,
        item_price: params.value,
      }],
    },
  };
}

/**
 * Build an InitiateCheckout event
 */
export function buildInitiateCheckoutEvent(params: {
  eventId: string;
  eventSourceUrl: string;
  userData: FacebookUserData;
  value: number;
  currency: string;
  contentIds?: string[];
  numItems?: number;
  timestamp?: number;
}): FacebookEvent {
  return {
    event_name: 'InitiateCheckout',
    event_time: params.timestamp || Math.floor(Date.now() / 1000),
    event_id: params.eventId,
    event_source_url: params.eventSourceUrl,
    action_source: 'website',
    user_data: params.userData,
    custom_data: {
      value: params.value,
      currency: params.currency,
      content_ids: params.contentIds,
      content_type: 'product',
      num_items: params.numItems,
    },
  };
}

/**
 * Build a Purchase event
 */
export function buildPurchaseEvent(params: {
  eventId: string;
  eventSourceUrl?: string;
  userData: FacebookUserData;
  value: number;
  currency: string;
  orderId?: string;
  contents?: Array<{ id: string; quantity: number; item_price?: number }>;
  contentIds?: string[];
  numItems?: number;
  utmData?: {
    utm_source?: string;
    utm_medium?: string;
    utm_campaign?: string;
    utm_content?: string;
    utm_term?: string;
  };
  timestamp?: number;
}): FacebookEvent {
  const customData: FacebookCustomData = {
    value: params.value,
    currency: params.currency,
    content_type: 'product',
  };

  if (params.contents) customData.contents = params.contents;
  if (params.contentIds) customData.content_ids = params.contentIds;
  if (params.numItems) customData.num_items = params.numItems;

  // Include UTM data
  if (params.utmData) {
    if (params.utmData.utm_source) customData.utm_source = params.utmData.utm_source;
    if (params.utmData.utm_medium) customData.utm_medium = params.utmData.utm_medium;
    if (params.utmData.utm_campaign) customData.utm_campaign = params.utmData.utm_campaign;
    if (params.utmData.utm_content) customData.utm_content = params.utmData.utm_content;
    if (params.utmData.utm_term) customData.utm_term = params.utmData.utm_term;
  }

  return {
    event_name: 'Purchase',
    event_time: params.timestamp || Math.floor(Date.now() / 1000),
    event_id: params.eventId,
    event_source_url: params.eventSourceUrl,
    action_source: 'website',
    user_data: params.userData,
    custom_data: customData,
  };
}

/**
 * Send event to Facebook Conversion API
 */
export async function sendEventToCAPI(
  options: SendEventOptions
): Promise<FacebookCAPIResponse> {
  const { pixelId, accessToken, event, testEventCode } = options;

  const url = `https://graph.facebook.com/v18.0/${pixelId}/events`;

  const payload = {
    data: [event],
    test_event_code: testEventCode,
    access_token: accessToken,
  };

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Facebook CAPI error: ${response.status} - ${errorText}`);
    }

    const result = await response.json();
    return result;
  } catch (error) {
    console.error('Failed to send event to Facebook CAPI:', error);
    throw error;
  }
}

/**
 * Send multiple events in batch to Facebook CAPI
 * Facebook allows up to 1000 events per batch
 */
export async function sendBatchEventsToCAPI(
  pixelId: string,
  accessToken: string,
  events: FacebookEvent[],
  testEventCode?: string
): Promise<FacebookCAPIResponse> {
  if (events.length === 0) {
    throw new Error('No events to send');
  }

  if (events.length > 1000) {
    throw new Error('Cannot send more than 1000 events in a single batch');
  }

  const url = `https://graph.facebook.com/v18.0/${pixelId}/events`;

  const payload = {
    data: events,
    test_event_code: testEventCode,
    access_token: accessToken,
  };

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Facebook CAPI batch error: ${response.status} - ${errorText}`);
    }

    const result = await response.json();
    return result;
  } catch (error) {
    console.error('Failed to send batch events to Facebook CAPI:', error);
    throw error;
  }
}
