/**
 * Fluxify Labs: Facebook Pixel & CAPI - Client-Side Tracking
 *
 * This script handles browser-side Meta Pixel events and sends
 * events to both Facebook directly and to our server for CAPI forwarding
 */

(function () {
  'use strict';

  // Configuration - injected by Liquid
  const CONFIG = window.FluxifyConfig || {};
  const PIXEL_IDS = CONFIG.pixelIds || [];
  const API_ENDPOINT = CONFIG.apiEndpoint || '/api/events/track';
  const SHOP_DOMAIN = CONFIG.shopDomain || '';

  if (PIXEL_IDS.length === 0) {
    console.log('[Fluxify] No pixels configured');
    return;
  }

  // Session management
  let sessionId = getOrCreateSessionId();
  let utmParams = captureUTMParams();

  /**
   * Generate unique session ID
   */
  function getOrCreateSessionId() {
    const key = 'fluxify_session_id';
    let sid = localStorage.getItem(key);

    if (!sid) {
      sid = 'sess_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
      localStorage.setItem(key, sid);
    }

    return sid;
  }

  /**
   * Capture UTM parameters from URL
   */
  function captureUTMParams() {
    const params = new URLSearchParams(window.location.search);
    const utm = {
      utm_source: params.get('utm_source'),
      utm_medium: params.get('utm_medium'),
      utm_campaign: params.get('utm_campaign'),
      utm_content: params.get('utm_content'),
      utm_term: params.get('utm_term'),
    };

    // Only return if at least one UTM param exists
    if (Object.values(utm).some(v => v !== null)) {
      // Store in localStorage for session persistence
      localStorage.setItem('fluxify_utm', JSON.stringify(utm));
      return utm;
    }

    // Try to get from localStorage
    const stored = localStorage.getItem('fluxify_utm');
    return stored ? JSON.parse(stored) : {};
  }

  /**
   * Get Facebook browser cookies (fbp, fbc)
   */
  function getFacebookCookies() {
    const cookies = document.cookie.split(';').reduce((acc, cookie) => {
      const [key, value] = cookie.trim().split('=');
      acc[key] = value;
      return acc;
    }, {});

    return {
      fbp: cookies._fbp || null,
      fbc: cookies._fbc || null,
    };
  }

  /**
   * Generate event ID for deduplication
   */
  function generateEventId(prefix = 'evt') {
    return prefix + '_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
  }

  /**
   * Initialize Meta Pixel
   */
  function initPixel(pixelId) {
    if (window.fbq) return; // Already initialized

    // Facebook Pixel Base Code
    !function(f,b,e,v,n,t,s)
    {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
    n.callMethod.apply(n,arguments):n.queue.push(arguments)};
    if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
    n.queue=[];t=b.createElement(e);t.async=!0;
    t.src=v;s=b.getElementsByTagName(e)[0];
    s.parentNode.insertBefore(t,s)}(window, document,'script',
    'https://connect.facebook.net/en_US/fbevents.js');

    // Init each pixel
    PIXEL_IDS.forEach(function(pid) {
      fbq('init', pid);
    });

    console.log('[Fluxify] Meta Pixel initialized:', PIXEL_IDS);
  }

  /**
   * Track event to Facebook Pixel and server
   */
  function trackEvent(eventName, eventData = {}, eventId = null) {
    eventId = eventId || generateEventId();

    // Track to Facebook Pixel (browser)
    if (window.fbq) {
      fbq('track', eventName, eventData, { eventID: eventId });
      console.log('[Fluxify] Browser event tracked:', eventName, eventId);
    }

    // Also send to server for CAPI
    sendToServer(eventName, eventData, eventId);
  }

  /**
   * Send event to server for CAPI forwarding
   */
  function sendToServer(eventName, customData, eventId) {
    const fbCookies = getFacebookCookies();

    const payload = {
      shop: SHOP_DOMAIN,
      event_name: eventName,
      event_id: eventId,
      event_source_url: window.location.href,
      user_data: {
        fbp: fbCookies.fbp,
        fbc: fbCookies.fbc,
        client_user_agent: navigator.userAgent,
      },
      custom_data: customData,
      session_id: sessionId,
      utm_params: utmParams,
    };

    // Send async (don't block page)
    fetch(API_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(function(err) {
      console.error('[Fluxify] Failed to send server event:', err);
    });
  }

  /**
   * Track PageView
   */
  function trackPageView() {
    trackEvent('PageView', {});
  }

  /**
   * Track ViewContent (Product Page)
   */
  function trackViewContent(product) {
    if (!product) return;

    trackEvent('ViewContent', {
      content_ids: [product.variant_id || product.id],
      content_type: 'product',
      content_name: product.title,
      value: parseFloat(product.price) / 100, // Shopify price is in cents
      currency: CONFIG.currency || 'USD',
    });
  }

  /**
   * Track AddToCart
   */
  function trackAddToCart(item) {
    if (!item) return;

    trackEvent('AddToCart', {
      content_ids: [item.variant_id || item.id],
      content_type: 'product',
      content_name: item.title || item.product_title,
      value: (parseFloat(item.price) / 100) * (item.quantity || 1),
      currency: CONFIG.currency || 'USD',
      quantity: item.quantity || 1,
    });
  }

  /**
   * Track InitiateCheckout
   */
  function trackInitiateCheckout(cart) {
    if (!cart) return;

    const contentIds = cart.items.map(item => item.variant_id || item.id);
    const numItems = cart.items.reduce((sum, item) => sum + item.quantity, 0);

    trackEvent('InitiateCheckout', {
      content_ids: contentIds,
      content_type: 'product',
      value: parseFloat(cart.total_price) / 100,
      currency: CONFIG.currency || 'USD',
      num_items: numItems,
    });
  }

  // Initialize pixel
  initPixel();

  // Track PageView on load
  trackPageView();

  // Track ViewContent on product pages
  if (window.meta && window.meta.product) {
    trackViewContent(window.meta.product);
  }

  // Listen for Shopify cart events (AddToCart)
  document.addEventListener('click', function(e) {
    const button = e.target.closest('[name="add"], .product-form__submit, [type="submit"][name="add"]');
    if (button && button.form) {
      // Get product data from form
      setTimeout(function() {
        fetch('/cart.js')
          .then(res => res.json())
          .then(cart => {
            if (cart.items && cart.items.length > 0) {
              const lastItem = cart.items[cart.items.length - 1];
              trackAddToCart(lastItem);
            }
          })
          .catch(err => console.error('[Fluxify] Failed to track add to cart:', err));
      }, 300);
    }
  });

  // Track InitiateCheckout when visiting checkout
  if (window.location.pathname.includes('/checkout') || window.location.pathname.includes('/cart')) {
    fetch('/cart.js')
      .then(res => res.json())
      .then(cart => {
        if (cart.item_count > 0) {
          trackInitiateCheckout(cart);
        }
      })
      .catch(err => console.error('[Fluxify] Failed to track checkout:', err));
  }

  // Purchase tracking happens server-side via webhooks
  // But we can also track on thank-you page if available
  if (window.Shopify && window.Shopify.checkout) {
    const checkout = window.Shopify.checkout;
    if (checkout.order_id) {
      // Order completed - Purchase event is handled server-side
      console.log('[Fluxify] Order completed:', checkout.order_id);
    }
  }

  // Expose API for custom tracking
  window.FluxifyPixel = {
    track: trackEvent,
    trackPageView: trackPageView,
    trackViewContent: trackViewContent,
    trackAddToCart: trackAddToCart,
    trackInitiateCheckout: trackInitiateCheckout,
  };

  console.log('[Fluxify] Tracking initialized for shop:', SHOP_DOMAIN);
})();
