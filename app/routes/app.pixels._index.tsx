/**
 * Pixels Management Page
 * List and manage all configured pixels
 */

import { json, type LoaderFunctionArgs } from '@remix-run/node';
import { useLoaderData } from '@remix-run/react';
import {
  Page,
  Layout,
  Card,
  Text,
  BlockStack,
  Button,
  Badge,
  DataTable,
  InlineStack,
} from '@shopify/polaris';
import { authenticate } from '~/shopify.server';
import { prisma } from '~/db.server';
import { getActivePixels } from '~/services/pixel.server';

export async function loader({ request }: LoaderFunctionArgs) {
  const { session } = await authenticate.admin(request);

  const shop = await prisma.shop.findUnique({
    where: { shopDomain: session.shop },
  });

  if (!shop) {
    throw new Response('Shop not found', { status: 404 });
  }

  const pixels = await prisma.pixel.findMany({
    where: { shopId: shop.id },
    orderBy: [
      { isPrimary: 'desc' },
      { createdAt: 'desc' },
    ],
  });

  return json({ pixels });
}

export default function PixelsIndex() {
  const { pixels } = useLoaderData<typeof loader>();

  return (
    <Page
      title="Manage Pixels"
      subtitle="Configure your Meta Pixels and Conversion API settings"
      primaryAction={{
        content: 'Add Pixel',
        url: '/app/pixels/new',
      }}
      backAction={{ content: 'Dashboard', url: '/app' }}
    >
      <Layout>
        <Layout.Section>
          <Card>
            <BlockStack gap="400">
              {pixels.length === 0 ? (
                <BlockStack gap="400">
                  <Text as="p" tone="subdued">
                    No pixels configured yet. Add your first pixel to start tracking.
                  </Text>
                  <Button url="/app/pixels/new">Add Pixel</Button>
                </BlockStack>
              ) : (
                <DataTable
                  columnContentTypes={['text', 'text', 'text', 'text', 'text', 'text', 'text']}
                  headings={[
                    'Name',
                    'Pixel ID',
                    'Status',
                    'Primary',
                    'CAPI',
                    'Events Sent',
                    'Actions',
                  ]}
                  rows={pixels.map((pixel: any) => [
                    pixel.pixelName,
                    pixel.pixelId,
                    <Badge tone={pixel.isActive ? 'success' : 'critical'}>
                      {pixel.isActive ? 'Active' : 'Inactive'}
                    </Badge>,
                    pixel.isPrimary ? (
                      <Badge tone="info">Primary</Badge>
                    ) : (
                      '-'
                    ),
                    <Badge tone={pixel.enableCAPI ? 'success' : 'warning'}>
                      {pixel.enableCAPI ? 'Enabled' : 'Disabled'}
                    </Badge>,
                    pixel.totalEventsSent.toString(),
                    <InlineStack gap="200">
                      <Button size="slim" url={`/app/pixels/${pixel.id}`}>
                        Edit
                      </Button>
                    </InlineStack>,
                  ])}
                />
              )}
            </BlockStack>
          </Card>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
