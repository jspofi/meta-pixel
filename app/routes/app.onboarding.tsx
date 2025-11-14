/**
 * Onboarding Wizard
 *
 * 4-step process:
 * 1. Welcome & Connect Facebook
 * 2. Select Pixel
 * 3. Configure Events
 * 4. Complete & Activate
 */

import { json, redirect, type LoaderFunctionArgs, type ActionFunctionArgs } from '@remix-run/node';
import { useLoaderData, useNavigate, Form } from '@remix-run/react';
import { useState } from 'react';
import {
  Page,
  Layout,
  Card,
  Text,
  BlockStack,
  Button,
  ProgressBar,
  Banner,
  InlineStack,
  Checkbox,
  TextField,
  Select,
} from '@shopify/polaris';
import { authenticate } from '~/shopify.server';
import { prisma } from '~/db.server';
import { getBusinesses, getAdAccounts, getPixels } from '~/services/facebook/graph.server';
import { createPixel } from '~/services/pixel.server';

export async function loader({ request }: LoaderFunctionArgs) {
  const { session } = await authenticate.admin(request);
  const url = new URL(request.url);
  const step = parseInt(url.searchParams.get('step') || '0');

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

  let businesses = [];
  let adAccounts = [];
  let pixels = [];

  // If Facebook is connected, fetch data for later steps
  if (shop.facebookConnection?.isConnected && step >= 2) {
    try {
      businesses = await getBusinesses(shop.facebookConnection.accessToken);

      // If business is selected, get ad accounts
      if (shop.facebookConnection.businessId) {
        adAccounts = await getAdAccounts(
          shop.facebookConnection.businessId,
          shop.facebookConnection.accessToken
        );

        // If ad account is selected, get pixels
        if (shop.facebookConnection.defaultAdAccountId) {
          pixels = await getPixels(
            shop.facebookConnection.defaultAdAccountId,
            shop.facebookConnection.accessToken
          );
        }
      }
    } catch (error) {
      console.error('Error fetching Facebook data:', error);
    }
  }

  return json({
    step,
    shop: {
      domain: shop.shopDomain,
    },
    facebookConnected: shop.facebookConnection?.isConnected || false,
    businesses,
    adAccounts,
    pixels,
    settings: shop.settings,
  });
}

export async function action({ request }: ActionFunctionArgs) {
  const { session } = await authenticate.admin(request);
  const formData = await request.formData();
  const action = formData.get('action');

  const shop = await prisma.shop.findUnique({
    where: { shopDomain: session.shop },
    include: { settings: true, facebookConnection: true },
  });

  if (!shop) {
    throw new Response('Shop not found', { status: 404 });
  }

  // Step 2: Save business and ad account selection
  if (action === 'save_business') {
    const businessId = formData.get('businessId') as string;
    const adAccountId = formData.get('adAccountId') as string;

    await prisma.facebookConnection.update({
      where: { shopId: shop.id },
      data: {
        businessId,
        defaultAdAccountId: adAccountId,
      },
    });

    return redirect('/app/onboarding?step=2');
  }

  // Step 3: Save pixel selection
  if (action === 'save_pixel') {
    const pixelId = formData.get('pixelId') as string;
    const pixelName = formData.get('pixelName') as string;

    if (!shop.facebookConnection) {
      throw new Error('Facebook not connected');
    }

    // Create pixel
    await createPixel({
      shopId: shop.id,
      pixelId,
      pixelName,
      adAccountId: shop.facebookConnection.defaultAdAccountId || undefined,
      capiAccessToken: shop.facebookConnection.accessToken,
      isPrimary: true,
    });

    // Update onboarding step
    await prisma.settings.update({
      where: { shopId: shop.id },
      data: { onboardingStep: 3 },
    });

    return redirect('/app/onboarding?step=3');
  }

  // Step 4: Save event configuration and complete onboarding
  if (action === 'complete_onboarding') {
    await prisma.settings.update({
      where: { shopId: shop.id },
      data: {
        hasCompletedOnboarding: true,
        onboardingStep: 4,
      },
    });

    return redirect('/app');
  }

  return null;
}

export default function Onboarding() {
  const { step, shop, facebookConnected, businesses, adAccounts, pixels, settings } = useLoaderData<typeof loader>();
  const navigate = useNavigate();

  const [selectedBusiness, setSelectedBusiness] = useState('');
  const [selectedAdAccount, setSelectedAdAccount] = useState('');
  const [selectedPixel, setSelectedPixel] = useState('');

  const progress = ((step + 1) / 4) * 100;

  return (
    <Page
      title="Setup Wizard"
      subtitle={`Step ${step + 1} of 4`}
      backAction={{ content: 'Dashboard', url: '/app' }}
    >
      <Layout>
        <Layout.Section>
          <Card>
            <BlockStack gap="400">
              <ProgressBar progress={progress} size="small" />

              {/* Step 0: Welcome */}
              {step === 0 && (
                <BlockStack gap="400">
                  <Text as="h2" variant="headingLg">
                    Welcome to Fluxify Labs: Facebook Pixel & Feed
                  </Text>

                  <Text as="p" variant="bodyLg">
                    Set up your Facebook tracking in just 2 minutes. This wizard will help you:
                  </Text>

                  <BlockStack gap="200">
                    <Text as="p">✓ Connect your Facebook Business account</Text>
                    <Text as="p">✓ Select your Meta Pixel</Text>
                    <Text as="p">✓ Configure which events to track</Text>
                    <Text as="p">✓ Activate server-side tracking (CAPI)</Text>
                  </BlockStack>

                  <Banner status="info">
                    <p>
                      Server-side tracking helps you capture conversions that browser pixels might miss
                      due to iOS 14+ restrictions and ad blockers.
                    </p>
                  </Banner>

                  <Button
                    variant="primary"
                    onClick={() => navigate('/app/onboarding?step=1')}
                  >
                    Get Started
                  </Button>
                </BlockStack>
              )}

              {/* Step 1: Connect Facebook */}
              {step === 1 && (
                <BlockStack gap="400">
                  <Text as="h2" variant="headingLg">
                    Connect Your Facebook Account
                  </Text>

                  {!facebookConnected ? (
                    <BlockStack gap="400">
                      <Text as="p">
                        Connect your Facebook Business account to access your pixels and start tracking events.
                      </Text>

                      <Text as="p" tone="subdued">
                        You'll need:
                      </Text>

                      <BlockStack gap="200">
                        <Text as="p">• Access to a Facebook Business Manager account</Text>
                        <Text as="p">• Admin access to at least one ad account</Text>
                        <Text as="p">• A Meta Pixel already created in Facebook</Text>
                      </BlockStack>

                      <Button
                        variant="primary"
                        url="/api/facebook/connect"
                        external
                      >
                        Connect Facebook
                      </Button>
                    </BlockStack>
                  ) : (
                    <BlockStack gap="400">
                      <Banner status="success">
                        <p>Facebook account connected successfully!</p>
                      </Banner>

                      <Button
                        variant="primary"
                        onClick={() => navigate('/app/onboarding?step=2')}
                      >
                        Continue
                      </Button>
                    </BlockStack>
                  )}
                </BlockStack>
              )}

              {/* Step 2: Select Pixel */}
              {step === 2 && (
                <Form method="post">
                  <input type="hidden" name="action" value="save_pixel" />

                  <BlockStack gap="400">
                    <Text as="h2" variant="headingLg">
                      Select Your Meta Pixel
                    </Text>

                    {pixels.length === 0 ? (
                      <BlockStack gap="400">
                        <Banner status="warning">
                          <p>
                            No pixels found. Please create a pixel in Facebook Events Manager first,
                            then come back and refresh this page.
                          </p>
                        </Banner>

                        <Button
                          url="https://business.facebook.com/events_manager"
                          external
                        >
                          Create Pixel in Facebook
                        </Button>
                      </BlockStack>
                    ) : (
                      <BlockStack gap="400">
                        <Select
                          label="Choose a pixel"
                          options={[
                            { label: 'Select a pixel...', value: '' },
                            ...pixels.map((p: any) => ({
                              label: `${p.name} (${p.id})`,
                              value: `${p.id}|${p.name}`,
                            })),
                          ]}
                          value={selectedPixel}
                          onChange={(value) => setSelectedPixel(value)}
                        />

                        {selectedPixel && (
                          <>
                            <input
                              type="hidden"
                              name="pixelId"
                              value={selectedPixel.split('|')[0]}
                            />
                            <input
                              type="hidden"
                              name="pixelName"
                              value={selectedPixel.split('|')[1]}
                            />

                            <Button variant="primary" submit>
                              Continue
                            </Button>
                          </>
                        )}
                      </BlockStack>
                    )}
                  </BlockStack>
                </Form>
              )}

              {/* Step 3: Configure Events */}
              {step === 3 && (
                <Form method="post">
                  <input type="hidden" name="action" value="complete_onboarding" />

                  <BlockStack gap="400">
                    <Text as="h2" variant="headingLg">
                      Choose Events to Track
                    </Text>

                    <Text as="p">
                      Select which events you want to track. All events are enabled by default.
                    </Text>

                    <BlockStack gap="300">
                      <Checkbox
                        label="PageView - Track all page visits"
                        checked={true}
                        disabled
                        helpText="Recommended: Always on"
                      />

                      <Checkbox
                        label="ViewContent - Track product page views"
                        checked={true}
                        disabled
                        helpText="Helps optimize for product views"
                      />

                      <Checkbox
                        label="AddToCart - Track when items are added to cart"
                        checked={true}
                        disabled
                        helpText="Essential for remarketing"
                      />

                      <Checkbox
                        label="InitiateCheckout - Track checkout starts"
                        checked={true}
                        disabled
                        helpText="Track cart abandonment"
                      />

                      <Checkbox
                        label="Purchase - Track completed orders"
                        checked={true}
                        disabled
                        helpText="Most important for ROAS"
                      />
                    </BlockStack>

                    <Banner status="success">
                      <p>
                        All standard events are now enabled! You can customize these later in Settings.
                      </p>
                    </Banner>

                    <Button variant="primary" submit>
                      Complete Setup
                    </Button>
                  </BlockStack>
                </Form>
              )}
            </BlockStack>
          </Card>
        </Layout.Section>

        {/* Help Card */}
        <Layout.Section variant="oneThird">
          <Card>
            <BlockStack gap="200">
              <Text as="h3" variant="headingMd">
                Need Help?
              </Text>

              <Text as="p" variant="bodySm">
                Check out our documentation or contact support if you run into any issues.
              </Text>

              <Button variant="plain" url="https://docs.fluxifylabs.com" external>
                View Documentation
              </Button>
            </BlockStack>
          </Card>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
