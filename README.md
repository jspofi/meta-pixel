# Fluxify Labs: Facebook Pixel & Feed

**Production-grade Shopify app for Facebook & Instagram conversion tracking using Meta Pixel and Conversion API (CAPI)**

Capture conversions on Facebook platforms with advanced server-side tracking. Stay ahead of pixel tracking changes (iOS 14+, ad blockers, browser privacy) with Facebook Conversion API. Improve ROAS with accurate attribution and premium event matching.

---

## Features

### Core Tracking
- **Dual-Mode Tracking**: Browser-side Meta Pixel + Server-side CAPI for maximum coverage
- **Event Deduplication**: Smart deduplication using event IDs to prevent double-counting
- **Premium Event Matching**: SHA-256 hashed PII (email, phone) for superior attribution
- **Multi-Pixel Support**: Manage multiple pixels from one dashboard
- **Real-Time UTM Tracking**: Capture and persist campaign parameters through conversion

### Supported Events
- PageView
- ViewContent (Product Views)
- AddToCart
- InitiateCheckout
- Purchase (with order details)
- Lead / CompleteRegistration (optional)

### Advanced Features
- **Product Feed Generator**: CSV feed for Facebook Catalog
- **Event Logging & Debugging**: Audit trail for all events
- **Test Mode**: Send test events to Facebook Events Manager
- **Privacy-Compliant**: GDPR mode, DNT support, IP anonymization
- **2-Minute Setup**: Guided onboarding wizard

---

## Quick Start

### Prerequisites

1. **Shopify Partner Account**: Create at [partners.shopify.com](https://partners.shopify.com)
2. **Facebook Business Manager**: With admin access to ad accounts and pixels
3. **Node.js**: Version 18 or higher
4. **PostgreSQL**: Database for production (or SQLite for development)

### Installation

```bash
# Clone the repository
git clone https://github.com/your-org/fluxify-labs-facebook-pixel.git
cd fluxify-labs-facebook-pixel

# Install dependencies
npm install

# Copy environment variables
cp .env.example .env

# Configure your .env file (see Configuration section below)

# Run database migrations
npm run prisma:migrate

# Start development server
npm run dev
```

---

## Configuration

### Environment Variables

Create a `.env` file with the following:

```bash
# Shopify App Configuration
SHOPIFY_API_KEY=your_shopify_api_key
SHOPIFY_API_SECRET=your_shopify_api_secret
SCOPES=read_products,write_script_tags,read_orders,read_customers
SHOPIFY_APP_URL=https://your-app-url.com
HOST=your-app-url.com

# Database
DATABASE_URL="postgresql://user:password@localhost:5432/fluxify_labs?schema=public"

# Facebook App Configuration
FACEBOOK_APP_ID=your_facebook_app_id
FACEBOOK_APP_SECRET=your_facebook_app_secret
FACEBOOK_REDIRECT_URI=https://your-app-url.com/api/facebook/callback

# Session Storage
SESSION_SECRET=your_random_session_secret_min_32_chars

# Environment
NODE_ENV=development
```

### Creating a Shopify App

1. Go to [Shopify Partners Dashboard](https://partners.shopify.com)
2. Click **Apps** → **Create App** → **Public App**
3. Fill in app details:
   - **App name**: Fluxify Labs: Facebook Pixel & Feed
   - **App URL**: Your ngrok/deployed URL (e.g., `https://your-app.ngrok.io`)
   - **Allowed redirection URLs**: `https://your-app.ngrok.io/auth/callback`
4. Copy the **API key** and **API secret** to your `.env` file

### Creating a Facebook App

1. Go to [Facebook Developers](https://developers.facebook.com)
2. Click **My Apps** → **Create App** → **Business**
3. Fill in app details and create
4. Go to **Settings** → **Basic**:
   - Copy **App ID** and **App Secret** to `.env`
   - Add **Valid OAuth Redirect URIs**: `https://your-app.ngrok.io/api/facebook/callback`
5. Enable **Marketing API** and **Business Management API**
6. Request permissions:
   - `ads_management`
   - `business_management`
   - `catalog_management`

---

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                  Shopify Storefront                         │
│                                                             │
│  Theme App Extension → Meta Pixel (Browser)                 │
│         ↓                        ↓                          │
│    Captures Events         Sends to Facebook                │
│         ↓                                                   │
│  Sends to Server API (/api/events/track)                   │
└────────────────────┬────────────────────────────────────────┘
                     │
┌────────────────────▼────────────────────────────────────────┐
│              Remix Backend (Node.js + TypeScript)           │
│                                                             │
│  ┌──────────────────────────────────────────────────────┐  │
│  │ Services Layer                                       │  │
│  │  - FacebookCAPIService (event building, hashing)     │  │
│  │  - PixelService (multi-pixel management)             │  │
│  │  - UTMTrackingService (campaign attribution)         │  │
│  │  - ProductFeedService (catalog generation)           │  │
│  └──────────────────────────────────────────────────────┘  │
│                                                             │
│  ┌──────────────────────────────────────────────────────┐  │
│  │ API Routes                                           │  │
│  │  - /api/events/track (event ingestion)               │  │
│  │  - /api/facebook/connect (OAuth)                     │  │
│  │  - /api/feed/products (catalog feed)                 │  │
│  └──────────────────────────────────────────────────────┘  │
│                                                             │
│  ┌──────────────────────────────────────────────────────┐  │
│  │ Webhooks                                             │  │
│  │  - orders/create → Purchase event to CAPI            │  │
│  │  - orders/paid → Purchase confirmation               │  │
│  │  - app/uninstalled → Cleanup                         │  │
│  └──────────────────────────────────────────────────────┘  │
└────────────────────┬────────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────────┐
│         Facebook Conversion API (Graph API v18.0)           │
│                                                             │
│  - Receives server-side events                              │
│  - Deduplicates with browser events (event_id)              │
│  - Matches users with hashed PII                            │
│  - Powers ad optimization and attribution                   │
└─────────────────────────────────────────────────────────────┘
```

---

## Project Structure

```
fluxify-labs-facebook-pixel/
├── app/
│   ├── routes/
│   │   ├── app._index.tsx          # Dashboard
│   │   ├── app.onboarding.tsx      # Setup wizard
│   │   ├── app.pixels._index.tsx   # Pixel management
│   │   ├── api.events.track.tsx    # Event tracking API
│   │   ├── api.facebook.connect.tsx # Facebook OAuth
│   │   ├── api.feed.products.tsx   # Product feed
│   │   └── webhooks.tsx            # Shopify webhooks
│   ├── services/
│   │   ├── facebook/
│   │   │   ├── capi.server.ts      # CAPI client
│   │   │   └── graph.server.ts     # Graph API client
│   │   ├── pixel.server.ts         # Pixel management
│   │   ├── utm.server.ts           # UTM tracking
│   │   └── events/
│   │       └── purchase.server.ts  # Purchase event handler
│   ├── db.server.ts                # Prisma client
│   └── shopify.server.ts           # Shopify app setup
├── extensions/
│   └── fluxify-pixel/              # Theme app extension
│       ├── assets/
│       │   └── fluxify-pixel.js    # Client-side tracking
│       └── blocks/
│           └── pixel-embed.liquid  # Pixel embed block
├── prisma/
│   └── schema.prisma               # Database schema
├── tests/
│   └── capi.test.ts                # CAPI tests
├── package.json
├── tsconfig.json
└── README.md
```

---

## Usage

### For Merchants

#### 1. Install the App

Install the app on a Shopify store from the Shopify App Store (or install via development link).

#### 2. Complete Onboarding

The app will guide you through a 4-step setup:

**Step 1: Welcome**
- Introduction to the app and features

**Step 2: Connect Facebook**
- Click "Connect Facebook" to authorize the app
- Grant permissions for Business Management and Ads Management

**Step 3: Select Pixel**
- Choose your Meta Pixel from the dropdown
- The app will configure CAPI automatically

**Step 4: Configure Events**
- Review which events will be tracked (all enabled by default)
- Click "Complete Setup"

#### 3. Enable Theme Extension

1. Go to **Online Store** → **Themes** → **Customize**
2. Click **App embeds** in the left sidebar
3. Enable **Fluxify Labs: Facebook Pixel**
4. Save

#### 4. Verify Events

1. Go to [Facebook Events Manager](https://business.facebook.com/events_manager)
2. Select your pixel
3. Check **Test Events** tab to verify events are being received
4. Check **Event Match Quality** score (aim for "Good" or "Great")

### For Developers

#### Running Tests

```bash
# Run all tests
npm test

# Run with coverage
npm run test:coverage

# Watch mode
npm test -- --watch
```

#### Database Migrations

```bash
# Create a new migration
npm run prisma:migrate

# Reset database (WARNING: deletes all data)
npx prisma migrate reset

# Open Prisma Studio (database GUI)
npx prisma studio
```

#### Development with ngrok

```bash
# Install ngrok
npm install -g ngrok

# Start ngrok tunnel
ngrok http 3000

# Copy the HTTPS URL (e.g., https://abc123.ngrok.io)
# Update .env with:
SHOPIFY_APP_URL=https://abc123.ngrok.io
HOST=abc123.ngrok.io

# Restart dev server
npm run dev
```

#### Deploying to Production

##### Option 1: Fly.io

```bash
# Install Fly CLI
curl -L https://fly.io/install.sh | sh

# Login
fly auth login

# Launch app
fly launch

# Set environment variables
fly secrets set SHOPIFY_API_KEY=xxx SHOPIFY_API_SECRET=xxx ...

# Deploy
fly deploy
```

##### Option 2: Railway

```bash
# Install Railway CLI
npm install -g railway

# Login
railway login

# Initialize project
railway init

# Add PostgreSQL
railway add --plugin postgresql

# Set environment variables in Railway dashboard

# Deploy
railway up
```

##### Option 3: Vercel

```bash
# Install Vercel CLI
npm install -g vercel

# Deploy
vercel

# Set environment variables in Vercel dashboard
```

---

## API Reference

### Event Tracking API

**Endpoint**: `POST /api/events/track`

**Description**: Receives client-side events and forwards to Facebook CAPI

**Request Body**:
```json
{
  "shop": "example.myshopify.com",
  "event_name": "AddToCart",
  "event_id": "evt_1234567890_abc123",
  "event_source_url": "https://example.com/products/test",
  "user_data": {
    "fbp": "_fb.1.1234567890.1234567890",
    "fbc": "fb.1.1234567890.AbCdEfGhIjKlMnOpQrStUvWxYz",
    "client_user_agent": "Mozilla/5.0..."
  },
  "custom_data": {
    "content_ids": ["variant_123"],
    "value": 29.99,
    "currency": "USD"
  },
  "session_id": "sess_1234567890_xyz",
  "utm_params": {
    "utm_source": "facebook",
    "utm_medium": "cpc",
    "utm_campaign": "summer_sale"
  }
}
```

**Response**:
```json
{
  "success": true,
  "event_id": "evt_1234567890_abc123",
  "message": "Event tracked successfully"
}
```

### Product Feed API

**Endpoint**: `GET /api/feed/products?shop=example.myshopify.com`

**Description**: Generates CSV product feed for Facebook Catalog

**Response**: CSV file with Facebook Catalog format

---

## Database Schema

### Key Models

#### Shop
Stores Shopify store information and access tokens.

#### FacebookConnection
Stores Facebook Business Manager connection details and OAuth tokens.

#### Pixel
Manages multiple Meta Pixels per shop with event configuration.

#### Settings
App-wide settings per shop (onboarding, tracking preferences, privacy).

#### UTMData
Tracks UTM parameters and associates them with orders for attribution.

#### EventLog
Audit log of all events sent to Facebook CAPI.

See `prisma/schema.prisma` for complete schema.

---

## Event Matching & Attribution

### How Event Deduplication Works

1. **Client-side**: Browser generates unique `event_id`
2. **Browser sends to Facebook Pixel** with `eventID` parameter
3. **Browser sends to server** via `/api/events/track` with same `event_id`
4. **Server sends to CAPI** with same `event_id`
5. **Facebook deduplicates** events with matching `event_id` within 48 hours

### Improving Event Match Quality (EMQ)

The app maximizes EMQ by including:

- **Email** (hashed with SHA-256)
- **Phone** (hashed with SHA-256)
- **First Name** (hashed)
- **Last Name** (hashed)
- **City, State, Zip, Country** (hashed)
- **External ID** (Shopify customer ID, hashed)
- **Client IP Address**
- **Client User Agent**
- **FBC** (Facebook Click ID cookie)
- **FBP** (Facebook Browser ID cookie)

All PII is hashed according to Facebook's specifications before transmission.

---

## Troubleshooting

### Events Not Showing in Facebook

1. **Check Facebook Connection**: Go to Dashboard → ensure "Connected" badge is green
2. **Check Pixel Status**: Go to Pixels → verify pixel is "Active"
3. **Check Theme Extension**: Online Store → Themes → Customize → App Embeds → Enable "Fluxify Labs"
4. **Check Test Events**: Use Test Events Code in pixel settings to see real-time events

### Low Event Match Quality

1. **Enable Advanced Matching**: Settings → ensure "Enable Advanced Matching" is ON
2. **Collect Customer Data**: Make sure you're collecting email at checkout
3. **Check Event Logs**: App → Events → look for failed events
4. **Review User Data**: Ensure customer data is being sent with events

### CAPI Events Failing

1. **Check Access Token**: Pixel settings → verify CAPI access token is valid
2. **Check Permissions**: Facebook app needs `ads_management` permission
3. **Review Error Logs**: App → Events → filter by "Failed"
4. **Test Connection**: Pixel settings → "Test Connection" button

### Theme Extension Not Loading

1. **Check App Embed**: Theme Customizer → App Embeds → Enable the app
2. **Check Console**: Browser DevTools → Console → look for JavaScript errors
3. **Verify Pixel IDs**: Check that pixel IDs are set in shop metafields
4. **Clear Cache**: Try clearing browser cache and hard refresh

---

## Security & Privacy

### Data Protection

- All tokens encrypted at rest in database
- PII hashed before transmission to Facebook
- HTTPS enforced for all communications
- Webhook signature verification
- GDPR-compliant data handling

### Privacy Features

- **GDPR Mode**: Anonymizes tracking for EU visitors
- **DNT Respect**: Honors Do Not Track browser settings
- **IP Anonymization**: Option to anonymize IP addresses
- **Data Retention**: Configurable UTM session cleanup

### Compliance

- No storage of unencrypted PII
- Data deletion on app uninstall
- CCPA/GDPR-ready architecture
- Transparent data usage

---

## Extending the App

### Adding Custom Events

1. Create event builder in `app/services/facebook/capi.server.ts`:

```typescript
export function buildCustomEvent(params: {
  eventId: string;
  eventName: string;
  userData: FacebookUserData;
  customData?: Record<string, any>;
}): FacebookEvent {
  return {
    event_name: params.eventName,
    event_time: Math.floor(Date.now() / 1000),
    event_id: params.eventId,
    action_source: 'website',
    user_data: params.userData,
    custom_data: params.customData,
  };
}
```

2. Add tracking in your theme extension or webhook handler

3. Test in Facebook Events Manager

### Adding More Pixels

Merchants can add multiple pixels via:
- Dashboard → Pixels → Add Pixel
- Select different pixel from same or different ad account
- Configure which events each pixel tracks

### Custom Product Feed Fields

Modify `app/routes/api.feed.products.tsx` to add custom fields:

```typescript
const row = [
  variant.id,
  product.title,
  // Add custom fields
  product.tags.join(','),
  product.published_at,
  // etc.
];
```

---

## Support

### Documentation

- [Facebook Conversion API Docs](https://developers.facebook.com/docs/marketing-api/conversions-api)
- [Meta Pixel Documentation](https://developers.facebook.com/docs/meta-pixel)
- [Shopify App Development](https://shopify.dev/docs/apps)

### Issues & Feature Requests

Submit issues and feature requests on [GitHub Issues](https://github.com/your-org/fluxify-labs-facebook-pixel/issues)

### Contact

For support inquiries, email: support@fluxifylabs.com

---

## License

Copyright © 2024 Fluxify Labs. All rights reserved.

This is proprietary software. Unauthorized copying, modification, distribution, or use of this software is strictly prohibited without explicit written permission from Fluxify Labs.

---

## Changelog

### v1.0.0 (2024-01-15)

- Initial release
- Meta Pixel + CAPI dual tracking
- Multi-pixel management
- UTM tracking and attribution
- Product feed for Facebook Catalog
- 4-step onboarding wizard
- Event logging and debugging
- Theme app extension for Online Store 2.0

---

## Credits

Built with:
- [Shopify Remix App Template](https://github.com/Shopify/shopify-app-template-remix)
- [Shopify Polaris](https://polaris.shopify.com)
- [Prisma ORM](https://www.prisma.io)
- [Facebook Marketing API](https://developers.facebook.com/docs/marketing-apis)

---

**Made with ❤️ by Fluxify Labs**

*Helping merchants maximize ROAS with advanced Facebook tracking*
