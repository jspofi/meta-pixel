/**
 * Facebook OAuth - Callback Handler
 *
 * Handles the OAuth callback from Facebook and stores the connection
 */

import { redirect, type LoaderFunctionArgs } from '@remix-run/node';
import { prisma } from '~/db.server';

export async function loader({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const error = url.searchParams.get('error');

  // Handle error
  if (error) {
    console.error('Facebook OAuth error:', error);
    return redirect(`/app?error=facebook_auth_failed`);
  }

  if (!code || !state) {
    return redirect(`/app?error=invalid_callback`);
  }

  try {
    // Decode state
    const stateData = JSON.parse(Buffer.from(state, 'base64').toString());
    const { shop } = stateData;

    // Exchange code for access token
    const tokenResponse = await fetch(
      `https://graph.facebook.com/v18.0/oauth/access_token?` +
      `client_id=${process.env.FACEBOOK_APP_ID}` +
      `&client_secret=${process.env.FACEBOOK_APP_SECRET}` +
      `&redirect_uri=${encodeURIComponent(process.env.FACEBOOK_REDIRECT_URI!)}` +
      `&code=${code}`
    );

    const tokenData = await tokenResponse.json();

    if (!tokenData.access_token) {
      throw new Error('Failed to get access token from Facebook');
    }

    // Get long-lived token (60 days)
    const longLivedTokenResponse = await fetch(
      `https://graph.facebook.com/v18.0/oauth/access_token?` +
      `grant_type=fb_exchange_token` +
      `&client_id=${process.env.FACEBOOK_APP_ID}` +
      `&client_secret=${process.env.FACEBOOK_APP_SECRET}` +
      `&fb_exchange_token=${tokenData.access_token}`
    );

    const longLivedTokenData = await longLivedTokenResponse.json();
    const accessToken = longLivedTokenData.access_token || tokenData.access_token;
    const expiresIn = longLivedTokenData.expires_in || tokenData.expires_in;

    // Get user info
    const userResponse = await fetch(
      `https://graph.facebook.com/v18.0/me?access_token=${accessToken}`
    );
    const userData = await userResponse.json();

    // Get shop record
    const shopRecord = await prisma.shop.findUnique({
      where: { shopDomain: shop },
    });

    if (!shopRecord) {
      throw new Error('Shop not found');
    }

    // Store Facebook connection
    const expiresAt = expiresIn ? new Date(Date.now() + expiresIn * 1000) : null;

    await prisma.facebookConnection.upsert({
      where: { shopId: shopRecord.id },
      update: {
        facebookUserId: userData.id,
        accessToken,
        tokenExpiresAt: expiresAt,
        isConnected: true,
        lastSyncAt: new Date(),
      },
      create: {
        shopId: shopRecord.id,
        facebookUserId: userData.id,
        accessToken,
        tokenExpiresAt: expiresAt,
        isConnected: true,
      },
    });

    // Redirect to onboarding or dashboard
    return redirect(`/app/onboarding?step=2&success=facebook_connected`);
  } catch (error) {
    console.error('Facebook OAuth callback error:', error);
    return redirect(`/app?error=facebook_connection_failed`);
  }
}
