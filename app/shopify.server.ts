/**
 * Shopify App Configuration
 * Sets up the Shopify app with OAuth, session storage, and webhooks
 */

import '@shopify/shopify-app-remix/adapters/node';
import {
  ApiVersion,
  AppDistribution,
  DeliveryMethod,
  shopifyApp,
  type AppConfigArg,
  type WebhookHandlersParam,
} from '@shopify/shopify-app-remix/server';
import { PrismaSessionStorage } from '@shopify/shopify-app-session-storage-prisma';
import { restResources } from '@shopify/shopify-api/rest/admin/2024-01';
import { prisma } from './db.server';

const sessionStorage = new PrismaSessionStorage(prisma);

// Webhook handlers
const webhooks: WebhookHandlersParam = {
  /**
   * Handle app uninstallation
   * Clean up shop data and revoke tokens
   */
  APP_UNINSTALLED: {
    deliveryMethod: DeliveryMethod.Http,
    callbackUrl: '/webhooks',
    callback: async ({ session }) => {
      if (!session?.shop) return;

      console.log(`App uninstalled from ${session.shop}`);

      // Mark shop as inactive and set uninstall date
      await prisma.shop.updateMany({
        where: { shopDomain: session.shop },
        data: {
          isActive: false,
          uninstalledAt: new Date(),
        },
      });

      // Note: In production, you might want to:
      // 1. Queue a job to delete data after X days (GDPR compliance)
      // 2. Notify team via Slack/email
      // 3. Cancel any active subscriptions
    },
  },

  /**
   * Handle order creation
   * Track Purchase event to Facebook CAPI
   */
  ORDERS_CREATE: {
    deliveryMethod: DeliveryMethod.Http,
    callbackUrl: '/webhooks',
    callback: async ({ topic, shop, session, payload }) => {
      console.log(`Order created webhook received from ${shop}`);

      // Import here to avoid circular dependencies
      const { trackPurchaseEvent } = await import('./services/events/purchase.server');

      try {
        await trackPurchaseEvent({
          shop,
          order: payload,
        });
      } catch (error) {
        console.error('Failed to track purchase event:', error);
        // Don't throw - we don't want to fail the webhook
      }
    },
  },

  /**
   * Handle order payment
   * Can be used to send a secondary confirmation event
   */
  ORDERS_PAID: {
    deliveryMethod: DeliveryMethod.Http,
    callbackUrl: '/webhooks',
    callback: async ({ topic, shop, payload }) => {
      console.log(`Order paid webhook received from ${shop}`);
      // Optional: Track a custom "OrderPaid" event or update existing Purchase event
    },
  },

  /**
   * Handle customer creation
   * Can be used to track Lead events
   */
  CUSTOMERS_CREATE: {
    deliveryMethod: DeliveryMethod.Http,
    callbackUrl: '/webhooks',
    callback: async ({ topic, shop, payload }) => {
      console.log(`Customer created webhook received from ${shop}`);
      // Optional: Track Lead or CompleteRegistration event
    },
  },
};

// App configuration
const config: AppConfigArg = {
  apiKey: process.env.SHOPIFY_API_KEY!,
  apiSecretKey: process.env.SHOPIFY_API_SECRET!,
  scopes: process.env.SCOPES?.split(',') || [
    'read_products',
    'write_script_tags',
    'read_orders',
    'read_customers',
  ],
  appUrl: process.env.SHOPIFY_APP_URL!,
  authPathPrefix: '/auth',
  sessionStorage,
  distribution: AppDistribution.AppStore, // Change to AppDistribution.SingleMerchant for custom apps
  apiVersion: ApiVersion.January24,
  webhooks,
  hooks: {
    /**
     * After authentication, create/update shop record
     */
    afterAuth: async ({ session, admin }) => {
      console.log(`Shop authenticated: ${session.shop}`);

      // Create or update shop record
      const shop = await prisma.shop.upsert({
        where: { shopDomain: session.shop },
        update: {
          accessToken: session.accessToken,
          scope: session.scope || '',
          isActive: true,
          uninstalledAt: null,
        },
        create: {
          shopDomain: session.shop,
          accessToken: session.accessToken,
          scope: session.scope || '',
          isActive: true,
        },
      });

      // Create default settings if not exists
      await prisma.settings.upsert({
        where: { shopId: shop.id },
        update: {},
        create: {
          shopId: shop.id,
          hasCompletedOnboarding: false,
          onboardingStep: 0,
        },
      });

      // Register webhooks
      await admin?.rest.resources.Webhook.all({ session });

      console.log(`Shop ${session.shop} setup completed`);
    },
  },
  future: {
    v3_webhookAdminContext: true,
    v3_authenticatePublic: true,
    v3_lineItemBilling: true,
  },
  restResources,
};

export const shopify = shopifyApp(config);

export const authenticate = shopify.authenticate;
export const unauthenticated = shopify.unauthenticated;
export const login = shopify.login;
export const sessionStorage as prismaSessionStorage = sessionStorage;
