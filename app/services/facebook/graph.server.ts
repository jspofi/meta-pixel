/**
 * Facebook Graph API Client
 *
 * Interacts with Facebook Graph API for:
 * - Business Manager data
 * - Ad Accounts
 * - Pixels
 * - Catalogs
 */

export interface FacebookBusiness {
  id: string;
  name: string;
}

export interface FacebookAdAccount {
  id: string;
  account_id: string;
  name: string;
  currency: string;
}

export interface FacebookPixel {
  id: string;
  name: string;
  code?: string;
}

export interface FacebookCatalog {
  id: string;
  name: string;
  product_count?: number;
}

/**
 * Get user's businesses
 */
export async function getBusinesses(accessToken: string): Promise<FacebookBusiness[]> {
  const response = await fetch(
    `https://graph.facebook.com/v18.0/me/businesses?access_token=${accessToken}`
  );

  const data = await response.json();

  if (data.error) {
    throw new Error(`Facebook API error: ${data.error.message}`);
  }

  return data.data || [];
}

/**
 * Get ad accounts for a business
 */
export async function getAdAccounts(
  businessId: string,
  accessToken: string
): Promise<FacebookAdAccount[]> {
  const response = await fetch(
    `https://graph.facebook.com/v18.0/${businessId}/owned_ad_accounts?` +
    `fields=id,account_id,name,currency&access_token=${accessToken}`
  );

  const data = await response.json();

  if (data.error) {
    throw new Error(`Facebook API error: ${data.error.message}`);
  }

  return data.data || [];
}

/**
 * Get pixels for an ad account
 */
export async function getPixels(
  adAccountId: string,
  accessToken: string
): Promise<FacebookPixel[]> {
  const response = await fetch(
    `https://graph.facebook.com/v18.0/${adAccountId}/adspixels?` +
    `fields=id,name,code&access_token=${accessToken}`
  );

  const data = await response.json();

  if (data.error) {
    throw new Error(`Facebook API error: ${data.error.message}`);
  }

  return data.data || [];
}

/**
 * Get pixel access token (for CAPI)
 * This generates a system user token for the pixel
 */
export async function getPixelAccessToken(
  pixelId: string,
  accessToken: string
): Promise<string> {
  // Note: In production, you should use a System User token
  // For now, we'll use the user's access token
  // See: https://developers.facebook.com/docs/marketing-api/conversions-api/get-started#access-token

  return accessToken;
}

/**
 * Get catalogs for a business
 */
export async function getCatalogs(
  businessId: string,
  accessToken: string
): Promise<FacebookCatalog[]> {
  const response = await fetch(
    `https://graph.facebook.com/v18.0/${businessId}/owned_product_catalogs?` +
    `fields=id,name,product_count&access_token=${accessToken}`
  );

  const data = await response.json();

  if (data.error) {
    throw new Error(`Facebook API error: ${data.error.message}`);
  }

  return data.data || [];
}

/**
 * Test CAPI connection by sending a test event
 */
export async function testCAPIConnection(
  pixelId: string,
  accessToken: string
): Promise<{ success: boolean; message: string }> {
  const testEvent = {
    data: [
      {
        event_name: 'PageView',
        event_time: Math.floor(Date.now() / 1000),
        event_id: 'test_' + Date.now(),
        action_source: 'website',
        user_data: {
          client_ip_address: '127.0.0.1',
          client_user_agent: 'Mozilla/5.0',
        },
      },
    ],
    test_event_code: 'TEST12345',
  };

  try {
    const response = await fetch(
      `https://graph.facebook.com/v18.0/${pixelId}/events?access_token=${accessToken}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(testEvent),
      }
    );

    const data = await response.json();

    if (data.error) {
      return {
        success: false,
        message: data.error.message,
      };
    }

    return {
      success: true,
      message: 'Test event sent successfully. Check Facebook Events Manager.',
    };
  } catch (error) {
    return {
      success: false,
      message: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}
