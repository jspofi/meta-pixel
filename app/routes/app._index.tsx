/**
 * Main App Route - Dashboard
 *
 * Shows overview of pixel tracking, recent events, and quick stats
 */

import { json, type LoaderFunctionArgs } from '@remix-run/node';
import { useLoaderData, useNavigate } from '@remix-run/react';
import {
  Page,
  Layout,
  Card,
  Text,
  BlockStack,
  InlineStack,
  Button,
  Badge,
  DataTable,
  Banner,
  Icon,
} from '@shopify/polaris';
import {
  CheckCircleIcon,
  AlertCircleIcon,
  ChartIcon,
} from '@shopify/polaris-icons';
import { authenticate } from '~/shopify.server';
import { prisma } from '~/db.server';
import { getActivePixels, getRecentEventLogs } from '~/services/pixel.server';
import { getRecentUTMSessions } from '~/services/utm.server';

export async function loader({ request }: LoaderFunctionArgs) {
  const { session } = await authenticate.admin(request);

  // Get shop
  const shop = await prisma.shop.findUnique({
    where: { shopDomain: session.shop },
    include: {
      settings: true,
      facebookConnection: true,
    },
  });

  if (!shop) {
    throw new Response('Shop not found', { status: 404 });
  }

  // Check if onboarding is complete
  if (!shop.settings?.hasCompletedOnboarding) {
    // Redirect to onboarding
    return json({ redirect: '/app/onboarding' });
  }

  // Get pixels
  const pixels = await getActivePixels(shop.id);

  // Get recent event logs
  const recentEvents = await getRecentEventLogs(shop.id, 10);

  // Get recent UTM sessions
  const utmSessions = await getRecentUTMSessions(shop.id, 5);

  // Calculate stats
  const totalEvents = await prisma.eventLog.count({
    where: {
      shopId: shop.id,
      status: 'sent',
      createdAt: {
        gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000), // Last 7 days
      },
    },
  });

  const failedEvents = await prisma.eventLog.count({
    where: {
      shopId: shop.id,
      status: 'failed',
      createdAt: {
        gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
      },
    },
  });

  return json({
    shop: {
      domain: shop.shopDomain,
      isActive: shop.isActive,
    },
    facebookConnected: shop.facebookConnection?.isConnected || false,
    pixels,
    recentEvents,
    utmSessions,
    stats: {
      totalEvents,
      failedEvents,
      successRate: totalEvents > 0 ? ((totalEvents - failedEvents) / totalEvents * 100).toFixed(1) : 100,
    },
    settings: shop.settings,
  });
}

export default function AppIndex() {
  const data = useLoaderData<typeof loader>();
  const navigate = useNavigate();

  // Handle redirect
  if ('redirect' in data && data.redirect) {
    navigate(data.redirect);
    return null;
  }

  const {
    shop,
    facebookConnected,
    pixels,
    recentEvents,
    utmSessions,
    stats,
    settings,
  } = data as any;

  return (
    <Page
      title="Dashboard"
      subtitle="Monitor your Facebook Pixel & CAPI tracking"
    >
      <Layout>
        {/* Connection Status */}
        <Layout.Section>
          {!facebookConnected && (
            <Banner
              title="Connect your Facebook account"
              action={{ content: 'Connect Now', url: '/app/onboarding' }}
              status="warning"
            >
              <p>Connect your Facebook Business account to start tracking events with Meta Pixel and Conversion API.</p>
            </Banner>
          )}

          {facebookConnected && pixels.length === 0 && (
            <Banner
              title="Add your first pixel"
              action={{ content: 'Add Pixel', url: '/app/pixels/new' }}
              status="info"
            >
              <p>You're connected to Facebook! Now add a pixel to start tracking events.</p>
            </Banner>
          )}
        </Layout.Section>

        {/* Stats Cards */}
        <Layout.Section>
          <InlineStack gap="400" wrap={false}>
            <Card>
              <BlockStack gap="200">
                <Text as="h2" variant="headingMd">Active Pixels</Text>
                <Text as="p" variant="heading2xl">{pixels.length}</Text>
                <Button variant="plain" url="/app/pixels">Manage Pixels</Button>
              </BlockStack>
            </Card>

            <Card>
              <BlockStack gap="200">
                <Text as="h2" variant="headingMd">Events (7 days)</Text>
                <Text as="p" variant="heading2xl">{stats.totalEvents}</Text>
                <Text as="p" variant="bodySm" tone="subdued">
                  {stats.successRate}% success rate
                </Text>
              </BlockStack>
            </Card>

            <Card>
              <BlockStack gap="200">
                <Text as="h2" variant="headingMd">Failed Events</Text>
                <Text as="p" variant="heading2xl" tone={stats.failedEvents > 0 ? 'critical' : 'success'}>
                  {stats.failedEvents}
                </Text>
                {stats.failedEvents > 0 && (
                  <Button variant="plain" url="/app/events">View Details</Button>
                )}
              </BlockStack>
            </Card>
          </InlineStack>
        </Layout.Section>

        {/* Active Pixels */}
        <Layout.Section>
          <Card>
            <BlockStack gap="400">
              <InlineStack align="space-between">
                <Text as="h2" variant="headingMd">Active Pixels</Text>
                <Button url="/app/pixels/new">Add Pixel</Button>
              </InlineStack>

              {pixels.length === 0 ? (
                <Text as="p" tone="subdued">No pixels configured yet.</Text>
              ) : (
                <DataTable
                  columnContentTypes={['text', 'text', 'text', 'text', 'text']}
                  headings={['Pixel Name', 'Pixel ID', 'Status', 'Events Sent', 'Last Event']}
                  rows={pixels.map((pixel: any) => [
                    pixel.pixelName,
                    pixel.pixelId,
                    <Badge tone={pixel.isActive ? 'success' : 'critical'}>
                      {pixel.isActive ? 'Active' : 'Inactive'}
                    </Badge>,
                    pixel.totalEventsSent.toString(),
                    pixel.lastEventAt
                      ? new Date(pixel.lastEventAt).toLocaleString()
                      : 'Never',
                  ])}
                />
              )}
            </BlockStack>
          </Card>
        </Layout.Section>

        {/* Recent Events */}
        <Layout.Section>
          <Card>
            <BlockStack gap="400">
              <InlineStack align="space-between">
                <Text as="h2" variant="headingMd">Recent Events</Text>
                <Button variant="plain" url="/app/events">View All</Button>
              </InlineStack>

              {recentEvents.length === 0 ? (
                <Text as="p" tone="subdued">No events tracked yet.</Text>
              ) : (
                <DataTable
                  columnContentTypes={['text', 'text', 'text', 'text', 'text']}
                  headings={['Event', 'Status', 'Source', 'Pixel ID', 'Time']}
                  rows={recentEvents.map((event: any) => [
                    event.eventName,
                    <Badge tone={event.status === 'sent' ? 'success' : event.status === 'failed' ? 'critical' : 'attention'}>
                      {event.status}
                    </Badge>,
                    event.source,
                    event.pixelId || 'N/A',
                    new Date(event.createdAt).toLocaleString(),
                  ])}
                />
              )}
            </BlockStack>
          </Card>
        </Layout.Section>

        {/* Quick Tips */}
        <Layout.Section>
          <Card>
            <BlockStack gap="400">
              <Text as="h2" variant="headingMd">Quick Tips</Text>

              <BlockStack gap="300">
                <InlineStack gap="200" blockAlign="start">
                  <Icon source={CheckCircleIcon} tone="success" />
                  <BlockStack gap="100">
                    <Text as="p" variant="bodyMd" fontWeight="semibold">
                      Verify Events in Facebook Events Manager
                    </Text>
                    <Text as="p" variant="bodySm" tone="subdued">
                      Check your events are being received properly in Facebook's Events Manager dashboard.
                    </Text>
                  </BlockStack>
                </InlineStack>

                <InlineStack gap="200" blockAlign="start">
                  <Icon source={ChartIcon} tone="info" />
                  <BlockStack gap="100">
                    <Text as="p" variant="bodyMd" fontWeight="semibold">
                      Improve Event Match Quality
                    </Text>
                    <Text as="p" variant="bodySm" tone="subdued">
                      Server-side events with customer data (email, phone) provide better attribution and ad performance.
                    </Text>
                  </BlockStack>
                </InlineStack>

                <InlineStack gap="200" blockAlign="start">
                  <Icon source={AlertCircleIcon} tone="warning" />
                  <BlockStack gap="100">
                    <Text as="p" variant="bodyMd" fontWeight="semibold">
                      Enable Theme App Extension
                    </Text>
                    <Text as="p" variant="bodySm" tone="subdued">
                      Make sure the Fluxify pixel block is enabled in your theme customizer for client-side tracking.
                    </Text>
                  </BlockStack>
                </InlineStack>
              </BlockStack>
            </BlockStack>
          </Card>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
