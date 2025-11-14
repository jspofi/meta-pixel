/**
 * Facebook OAuth - Connection Initiation
 *
 * Redirects merchant to Facebook OAuth flow
 */

import { redirect, type LoaderFunctionArgs } from '@remix-run/node';
import { authenticate } from '~/shopify.server';

export async function loader({ request }: LoaderFunctionArgs) {
  const { session } = await authenticate.admin(request);

  const facebookAppId = process.env.FACEBOOK_APP_ID!;
  const redirectUri = process.env.FACEBOOK_REDIRECT_URI!;

  // Required permissions for Facebook Business integration
  const scope = [
    'ads_management',
    'business_management',
    'catalog_management',
  ].join(',');

  // Store shop in state for callback
  const state = Buffer.from(JSON.stringify({
    shop: session.shop,
    timestamp: Date.now(),
  })).toString('base64');

  const facebookAuthUrl = `https://www.facebook.com/v18.0/dialog/oauth?` +
    `client_id=${facebookAppId}` +
    `&redirect_uri=${encodeURIComponent(redirectUri)}` +
    `&scope=${encodeURIComponent(scope)}` +
    `&state=${state}` +
    `&response_type=code`;

  return redirect(facebookAuthUrl);
}
