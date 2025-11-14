/**
 * Product Feed API Route
 *
 * Generates a product feed for Facebook Catalog in CSV format
 * Public endpoint: /api/feed/products?shop=example.myshopify.com
 */

import { type LoaderFunctionArgs } from '@remix-run/node';
import { prisma } from '~/db.server';
import { shopify } from '~/shopify.server';

interface ShopifyProduct {
  id: string;
  title: string;
  description: string;
  handle: string;
  vendor: string;
  product_type: string;
  status: string;
  variants: Array<{
    id: string;
    title: string;
    price: string;
    compare_at_price?: string;
    sku?: string;
    inventory_quantity: number;
    available: boolean;
    image_id?: string;
  }>;
  images: Array<{
    id: string;
    src: string;
    position: number;
  }>;
}

export async function loader({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url);
  const shopDomain = url.searchParams.get('shop');

  if (!shopDomain) {
    return new Response('Missing shop parameter', { status: 400 });
  }

  try {
    // Get shop from database
    const shopRecord = await prisma.shop.findUnique({
      where: { shopDomain },
      include: { settings: true },
    });

    if (!shopRecord || !shopRecord.isActive) {
      return new Response('Shop not found or inactive', { status: 404 });
    }

    if (!shopRecord.settings?.enableProductFeed) {
      return new Response('Product feed not enabled', { status: 403 });
    }

    // Create admin session to fetch products
    const session = await prisma.session.findFirst({
      where: {
        shop: shopDomain,
        isOnline: false,
      },
      orderBy: {
        updatedAt: 'desc',
      },
    });

    if (!session) {
      return new Response('No valid session found', { status: 500 });
    }

    // Fetch products from Shopify
    const admin = shopify.unauthenticated.admin(shopDomain);

    const response = await admin.rest.get({
      path: 'products',
      query: { limit: '250', status: 'active' },
      session: session as any,
    });

    const products = (response.body as any).products as ShopifyProduct[];

    // Generate CSV feed
    const csv = generateProductFeedCSV(products, {
      shopDomain,
      currency: shopRecord.settings.feedCurrency || 'USD',
      language: shopRecord.settings.feedLanguage || 'en',
    });

    return new Response(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv',
        'Content-Disposition': 'attachment; filename="facebook-product-feed.csv"',
        'Cache-Control': 'public, max-age=3600', // Cache for 1 hour
      },
    });
  } catch (error) {
    console.error('Error generating product feed:', error);
    return new Response('Failed to generate product feed', { status: 500 });
  }
}

/**
 * Generate CSV feed compatible with Facebook Catalog
 * Reference: https://developers.facebook.com/docs/commerce-platform/catalog/fields
 */
function generateProductFeedCSV(
  products: ShopifyProduct[],
  config: {
    shopDomain: string;
    currency: string;
    language: string;
  }
): string {
  const rows: string[] = [];

  // CSV Header (required fields for Facebook)
  rows.push([
    'id',
    'title',
    'description',
    'availability',
    'condition',
    'price',
    'link',
    'image_link',
    'brand',
    'google_product_category',
    'fb_product_category',
  ].join(','));

  // Generate rows for each product variant
  for (const product of products) {
    for (const variant of product.variants) {
      const mainImage = product.images.find((img) => img.id === variant.image_id) || product.images[0];

      const row = [
        variant.id, // id (variant ID)
        escapeCSV(variant.title === 'Default Title' ? product.title : `${product.title} - ${variant.title}`),
        escapeCSV(product.description || product.title),
        variant.available && variant.inventory_quantity > 0 ? 'in stock' : 'out of stock',
        'new',
        `${variant.price} ${config.currency}`,
        `https://${config.shopDomain}/products/${product.handle}?variant=${variant.id}`,
        mainImage?.src || '',
        escapeCSV(product.vendor || 'Generic'),
        product.product_type || '',
        product.product_type || '',
      ];

      rows.push(row.join(','));
    }
  }

  return rows.join('\n');
}

/**
 * Escape CSV values
 */
function escapeCSV(value: string): string {
  if (!value) return '';

  // Remove newlines and extra whitespace
  let escaped = value.replace(/\n/g, ' ').replace(/\r/g, '').trim();

  // If contains comma, quote, or newline, wrap in quotes and escape internal quotes
  if (escaped.includes(',') || escaped.includes('"') || escaped.includes('\n')) {
    escaped = '"' + escaped.replace(/"/g, '""') + '"';
  }

  return escaped;
}
