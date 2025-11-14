# Fluxify Labs: Facebook Pixel & Feed - Architecture

## Overview

Production-grade Shopify app for Facebook/Instagram tracking using Meta Pixel and Conversion API (CAPI).

## Tech Stack

- **Backend**: Node.js + TypeScript + Remix
- **Frontend**: React + Shopify Polaris
- **Database**: PostgreSQL with Prisma ORM
- **Authentication**: Shopify OAuth + Facebook OAuth
- **Hosting**: Compatible with Shopify hosting (Fly.io/Railway/Vercel)

## Architecture Layers

```
┌─────────────────────────────────────────────────────────────┐
│                     Shopify Merchant                        │
│                    (Admin Interface)                        │
└────────────────────┬────────────────────────────────────────┘
                     │
┌────────────────────▼────────────────────────────────────────┐
│              React + Polaris Frontend                       │
│  - Onboarding Wizard                                        │
│  - Dashboard (Pixels, Events, UTMs)                         │
│  - Settings Management                                      │
└────────────────────┬────────────────────────────────────────┘
                     │
┌────────────────────▼────────────────────────────────────────┐
│              Remix Backend (Node.js)                        │
│  ┌──────────────────────────────────────────────────────┐  │
│  │ Auth Layer                                           │  │
│  │  - Shopify OAuth                                     │  │
│  │  - Facebook OAuth                                    │  │
│  │  - Session Management                                │  │
│  └──────────────────────────────────────────────────────┘  │
│  ┌──────────────────────────────────────────────────────┐  │
│  │ API Routes                                           │  │
│  │  - /api/facebook/connect                             │  │
│  │  - /api/pixels (CRUD)                                │  │
│  │  - /api/events/track (client-side proxy)             │  │
│  │  - /api/feed/products.xml                            │  │
│  └──────────────────────────────────────────────────────┘  │
│  ┌──────────────────────────────────────────────────────┐  │
│  │ Services                                             │  │
│  │  - FacebookCAPIService                               │  │
│  │  - PixelService                                      │  │
│  │  - UTMTrackingService                                │  │
│  │  - ProductFeedService                                │  │
│  └──────────────────────────────────────────────────────┘  │
│  ┌──────────────────────────────────────────────────────┐  │
│  │ Webhook Handlers                                     │  │
│  │  - orders/create → Purchase event                    │  │
│  │  - orders/paid → Purchase confirmation               │  │
│  │  - customers/create → Lead event                     │  │
│  └──────────────────────────────────────────────────────┘  │
└────────────────────┬────────────────────────────────────────┘
                     │
┌────────────────────▼────────────────────────────────────────┐
│              PostgreSQL Database                            │
│  - Shop (store info, tokens)                                │
│  - FacebookConnection (business, pixels, tokens)            │
│  - Pixel (pixel configs)                                    │
│  - Settings (events enabled, preferences)                   │
│  - UTMData (campaign tracking)                              │
│  - EventLog (audit trail)                                   │
└─────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────┐
│              Shopify Storefront                             │
│  ┌──────────────────────────────────────────────────────┐  │
│  │ Theme App Extension (App Embed)                      │  │
│  │  - Inject Meta Pixel script                          │  │
│  │  - Track client-side events:                         │  │
│  │    • PageView                                        │  │
│  │    • ViewContent                                     │  │
│  │    • AddToCart                                       │  │
│  │    • InitiateCheckout                                │  │
│  │  - Capture UTM parameters                            │  │
│  │  - Store event_id for deduplication                  │  │
│  └──────────────────────────────────────────────────────┘  │
└────────────────────┬────────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────────┐
│              Meta/Facebook Platform                         │
│  - Facebook Business Manager                                │
│  - Events Manager (receives Pixel + CAPI events)            │
│  - Catalog (product feed)                                   │
└─────────────────────────────────────────────────────────────┘
```

## Data Flow

### Client-Side Event Flow
1. Customer browses store → Theme extension loads
2. Extension captures event (e.g., AddToCart) with event_id
3. Event sent to Meta Pixel (browser)
4. Event also proxied to backend `/api/events/track`
5. Backend enriches event with server data (IP, user agent)
6. Backend sends to Facebook CAPI with same event_id (deduplication)

### Server-Side Event Flow (Orders)
1. Customer completes purchase
2. Shopify fires `orders/create` webhook
3. Backend receives webhook
4. Backend builds Purchase event with:
   - Order data (value, currency, contents)
   - Customer data (hashed email, phone)
   - Associated UTM parameters
   - event_id for deduplication
5. Backend sends to Facebook CAPI

### UTM Tracking Flow
1. Customer lands on store with UTM parameters
2. Theme extension captures UTMs from URL
3. UTMs stored in localStorage + cookie
4. Backend API endpoint associates UTMs with session
5. On order, UTMs attached to order record
6. UTMs included in CAPI events as custom_data

## Key Integrations

### Shopify Integration
- **OAuth Scopes Required**:
  - `read_products` (for feed)
  - `write_script_tags` (for pixel injection fallback)
  - `read_orders` (for purchase tracking)
  - `read_customers` (for enhanced matching)
- **Webhooks**:
  - `orders/create`
  - `orders/paid`
  - `customers/create` (optional)
  - `app/uninstalled`
- **Theme App Extension**: App embed block for pixel script

### Facebook Integration
- **OAuth Scopes Required**:
  - `ads_management`
  - `business_management`
  - `catalog_management` (if using feed)
- **APIs Used**:
  - Graph API for business/pixel selection
  - Conversions API (CAPI) for server events
  - Marketing API for catalogs (optional)

## Security Considerations

1. **Token Storage**: All tokens encrypted at rest
2. **HTTPS Only**: All communications over TLS
3. **Rate Limiting**: Implement on all API endpoints
4. **Input Validation**: Sanitize all user inputs
5. **GDPR/Privacy**:
   - Hash PII before sending to Facebook
   - Provide data deletion on uninstall
   - Support privacy preferences
6. **Webhook Verification**: Validate all Shopify webhook signatures

## Scalability

- Async job queue for CAPI events (BullMQ/Redis)
- Database indexing on shop domain, pixel IDs
- Caching for frequently accessed settings
- CDN for theme extension assets

## Monitoring & Logging

- Structured logging (Winston/Pino)
- Error tracking (Sentry)
- Analytics for app usage
- Facebook Test Events integration for debugging

## Deployment

- Environment-based configuration
- Database migrations via Prisma
- CI/CD pipeline for automated deployments
- Health check endpoints
