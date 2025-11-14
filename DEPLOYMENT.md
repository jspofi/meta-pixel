# Deployment Guide

## Pre-Deployment Checklist

- [ ] All environment variables configured
- [ ] Database migrations applied
- [ ] Tests passing (`npm test`)
- [ ] Build successful (`npm run build`)
- [ ] Shopify app created in Partners dashboard
- [ ] Facebook app created and configured
- [ ] Domain/hosting configured

---

## Deployment Options

### 1. Fly.io (Recommended)

**Pros**: Easy setup, includes PostgreSQL, good pricing
**Cost**: ~$5-15/month

```bash
# Install Fly CLI
curl -L https://fly.io/install.sh | sh

# Login
fly auth login

# Create app (follow prompts)
fly launch

# Add PostgreSQL
fly postgres create

# Attach database
fly postgres attach <postgres-app-name>

# Set secrets
fly secrets set \
  SHOPIFY_API_KEY=xxx \
  SHOPIFY_API_SECRET=xxx \
  FACEBOOK_APP_ID=xxx \
  FACEBOOK_APP_SECRET=xxx \
  SESSION_SECRET=xxx

# Deploy
fly deploy

# Open app
fly open
```

**Post-Deployment**:
1. Update Shopify app URLs to Fly.io URL
2. Update Facebook redirect URI to Fly.io URL
3. Test installation on development store

---

### 2. Railway

**Pros**: Simple deployment, automatic SSL
**Cost**: ~$5-10/month

```bash
# Install Railway CLI
npm install -g railway

# Login
railway login

# Initialize
railway init

# Add PostgreSQL
railway add --plugin postgresql

# Link to project
railway link

# Deploy
railway up
```

**Environment Variables**:
Set in Railway dashboard → Variables

**Custom Domain**:
Railway dashboard → Settings → Domains

---

### 3. Vercel + Supabase

**Pros**: Excellent DX, free tier available
**Cost**: Free - $20/month

```bash
# Install Vercel CLI
npm install -g vercel

# Deploy
vercel

# Production deployment
vercel --prod
```

**Database**: Use Supabase (PostgreSQL)
1. Create project at [supabase.com](https://supabase.com)
2. Get connection string
3. Add to Vercel environment variables

---

### 4. DigitalOcean App Platform

**Pros**: Managed hosting, predictable pricing
**Cost**: ~$12-25/month

1. Push code to GitHub
2. Create new app in DigitalOcean
3. Connect GitHub repository
4. Configure environment variables
5. Add PostgreSQL database
6. Deploy

---

## Environment-Specific Configuration

### Production

```env
NODE_ENV=production
SHOPIFY_APP_URL=https://your-production-domain.com
HOST=your-production-domain.com
DATABASE_URL=postgresql://...
```

### Staging

```env
NODE_ENV=staging
SHOPIFY_APP_URL=https://staging.your-domain.com
HOST=staging.your-domain.com
DATABASE_URL=postgresql://...
```

### Development

```env
NODE_ENV=development
SHOPIFY_APP_URL=https://your-app.ngrok.io
HOST=your-app.ngrok.io
DATABASE_URL=postgresql://localhost:5432/fluxify_dev
```

---

## Post-Deployment Steps

### 1. Verify Shopify App Configuration

- [ ] App URL matches deployment URL
- [ ] Redirect URLs configured correctly
- [ ] Webhooks subscriptions active

### 2. Test Facebook Integration

- [ ] OAuth flow works
- [ ] Can fetch businesses/pixels
- [ ] Test event sends successfully

### 3. Test on Development Store

- [ ] Install app
- [ ] Complete onboarding
- [ ] Verify theme extension loads
- [ ] Test event tracking
- [ ] Check Events Manager

### 4. Monitor

- [ ] Set up error tracking (Sentry)
- [ ] Configure logging
- [ ] Set up uptime monitoring
- [ ] Database backups enabled

---

## Troubleshooting

### Build Fails

```bash
# Clear node modules and reinstall
rm -rf node_modules
npm install

# Clear build cache
rm -rf build .cache

# Try build again
npm run build
```

### Database Connection Issues

```bash
# Test connection
npx prisma db pull

# Run migrations
npx prisma migrate deploy

# Generate Prisma Client
npx prisma generate
```

### Environment Variables Not Loading

- Check platform-specific env var configuration
- Verify no trailing spaces in values
- Ensure secrets are properly set (not just env vars)

---

## Security Checklist

- [ ] All secrets stored as environment variables (not in code)
- [ ] HTTPS enforced
- [ ] Database connection uses SSL
- [ ] Webhook signatures verified
- [ ] Rate limiting configured
- [ ] CORS properly configured
- [ ] Helmet.js middleware added (optional)

---

## Scaling Considerations

### When to Scale

- Traffic > 10,000 requests/day
- Multiple concurrent webhook deliveries
- Large product catalogs (>10,000 products)

### Scaling Options

1. **Horizontal Scaling**: Add more instances
2. **Database**: Upgrade to larger PostgreSQL instance
3. **Caching**: Add Redis for session storage
4. **Job Queue**: Use BullMQ for async event processing
5. **CDN**: Use CDN for theme extension assets

---

## Maintenance

### Regular Tasks

- **Weekly**: Check error logs
- **Monthly**: Review database performance
- **Quarterly**: Update dependencies
- **As needed**: Rotate secrets/tokens

### Updates

```bash
# Update dependencies
npm update

# Check for security vulnerabilities
npm audit

# Fix vulnerabilities
npm audit fix
```

---

## Rollback Procedure

### Fly.io

```bash
# List releases
fly releases

# Rollback to previous
fly releases rollback <version>
```

### Railway

Use Railway dashboard → Deployments → Rollback

### Vercel

Use Vercel dashboard → Deployments → Promote to Production

---

## Support & Resources

- [Shopify App Deployment Guide](https://shopify.dev/docs/apps/deployment)
- [Fly.io Docs](https://fly.io/docs/)
- [Railway Docs](https://docs.railway.app/)
- [Vercel Docs](https://vercel.com/docs)
