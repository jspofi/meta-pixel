/**
 * Tests for Facebook CAPI Client
 *
 * Tests hashing, event building, and validation
 */

import { describe, it, expect } from 'vitest';
import {
  hashPII,
  hashPhone,
  generateEventId,
  buildUserData,
  buildPageViewEvent,
  buildViewContentEvent,
  buildAddToCartEvent,
  buildInitiateCheckoutEvent,
  buildPurchaseEvent,
} from '../app/services/facebook/capi.server';

describe('PII Hashing', () => {
  it('should hash email correctly', () => {
    const email = 'test@example.com';
    const hashed = hashPII(email);

    expect(hashed).toBe('973dfe463ec85785f5f95af5ba3906eedb2d931c24e69824a89ea65dba4e813b');
    expect(hashed).toHaveLength(64); // SHA-256 produces 64 hex characters
  });

  it('should lowercase and trim before hashing', () => {
    const email1 = hashPII('  TEST@EXAMPLE.COM  ');
    const email2 = hashPII('test@example.com');

    expect(email1).toBe(email2);
  });

  it('should return undefined for empty strings', () => {
    expect(hashPII('')).toBeUndefined();
    expect(hashPII('   ')).toBeUndefined();
    expect(hashPII(null)).toBeUndefined();
    expect(hashPII(undefined)).toBeUndefined();
  });

  it('should hash phone numbers correctly', () => {
    const phone1 = hashPhone('+1-555-123-4567');
    const phone2 = hashPhone('15551234567');
    const phone3 = hashPhone('+15551234567');

    // All should normalize to +15551234567
    expect(phone1).toBe(phone2);
    expect(phone2).toBe(phone3);
  });

  it('should handle phone numbers without country code', () => {
    const phone = hashPhone('5551234567');
    expect(phone).toBeDefined();
    expect(phone).toHaveLength(64);
  });
});

describe('Event ID Generation', () => {
  it('should generate unique event IDs', () => {
    const id1 = generateEventId();
    const id2 = generateEventId();

    expect(id1).not.toBe(id2);
    expect(id1).toMatch(/^evt_\d+_[a-z0-9]+$/);
  });

  it('should use custom prefix', () => {
    const id = generateEventId('purchase');
    expect(id).toMatch(/^purchase_\d+_[a-z0-9]+$/);
  });
});

describe('User Data Builder', () => {
  it('should build user data with hashed PII', () => {
    const userData = buildUserData({
      email: 'test@example.com',
      phone: '+15551234567',
      firstName: 'John',
      lastName: 'Doe',
      clientIpAddress: '192.168.1.1',
      clientUserAgent: 'Mozilla/5.0',
    });

    expect(userData.em).toBeDefined();
    expect(userData.ph).toBeDefined();
    expect(userData.fn).toBeDefined();
    expect(userData.ln).toBeDefined();
    expect(userData.client_ip_address).toBe('192.168.1.1');
    expect(userData.client_user_agent).toBe('Mozilla/5.0');

    // Check that PII is hashed (should be 64 chars)
    expect(userData.em).toHaveLength(64);
    expect(userData.ph).toHaveLength(64);
  });

  it('should handle missing fields gracefully', () => {
    const userData = buildUserData({
      email: 'test@example.com',
    });

    expect(userData.em).toBeDefined();
    expect(userData.ph).toBeUndefined();
    expect(userData.fn).toBeUndefined();
  });
});

describe('Event Builders', () => {
  const mockUserData = {
    em: 'hashed_email',
    client_ip_address: '192.168.1.1',
    client_user_agent: 'Mozilla/5.0',
  };

  it('should build PageView event', () => {
    const event = buildPageViewEvent({
      eventId: 'test_123',
      eventSourceUrl: 'https://example.com',
      userData: mockUserData,
    });

    expect(event.event_name).toBe('PageView');
    expect(event.event_id).toBe('test_123');
    expect(event.event_source_url).toBe('https://example.com');
    expect(event.action_source).toBe('website');
    expect(event.user_data).toEqual(mockUserData);
  });

  it('should build ViewContent event', () => {
    const event = buildViewContentEvent({
      eventId: 'test_123',
      eventSourceUrl: 'https://example.com/products/test',
      userData: mockUserData,
      contentId: 'product_123',
      contentName: 'Test Product',
      value: 29.99,
      currency: 'USD',
    });

    expect(event.event_name).toBe('ViewContent');
    expect(event.custom_data?.content_ids).toEqual(['product_123']);
    expect(event.custom_data?.content_name).toBe('Test Product');
    expect(event.custom_data?.value).toBe(29.99);
    expect(event.custom_data?.currency).toBe('USD');
  });

  it('should build AddToCart event', () => {
    const event = buildAddToCartEvent({
      eventId: 'test_123',
      eventSourceUrl: 'https://example.com',
      userData: mockUserData,
      contentId: 'variant_456',
      contentName: 'Test Variant',
      value: 49.99,
      currency: 'USD',
      quantity: 2,
    });

    expect(event.event_name).toBe('AddToCart');
    expect(event.custom_data?.contents).toHaveLength(1);
    expect(event.custom_data?.contents?.[0]).toEqual({
      id: 'variant_456',
      quantity: 2,
      item_price: 49.99,
    });
  });

  it('should build InitiateCheckout event', () => {
    const event = buildInitiateCheckoutEvent({
      eventId: 'test_123',
      eventSourceUrl: 'https://example.com/checkout',
      userData: mockUserData,
      value: 149.99,
      currency: 'USD',
      contentIds: ['variant_1', 'variant_2'],
      numItems: 3,
    });

    expect(event.event_name).toBe('InitiateCheckout');
    expect(event.custom_data?.value).toBe(149.99);
    expect(event.custom_data?.content_ids).toEqual(['variant_1', 'variant_2']);
    expect(event.custom_data?.num_items).toBe(3);
  });

  it('should build Purchase event with UTM data', () => {
    const event = buildPurchaseEvent({
      eventId: 'test_123',
      userData: mockUserData,
      value: 299.99,
      currency: 'USD',
      contents: [
        { id: 'variant_1', quantity: 1, item_price: 149.99 },
        { id: 'variant_2', quantity: 2, item_price: 75.00 },
      ],
      contentIds: ['variant_1', 'variant_2'],
      numItems: 3,
      utmData: {
        utm_source: 'facebook',
        utm_medium: 'cpc',
        utm_campaign: 'summer_sale',
      },
    });

    expect(event.event_name).toBe('Purchase');
    expect(event.custom_data?.value).toBe(299.99);
    expect(event.custom_data?.contents).toHaveLength(2);
    expect(event.custom_data?.utm_source).toBe('facebook');
    expect(event.custom_data?.utm_medium).toBe('cpc');
    expect(event.custom_data?.utm_campaign).toBe('summer_sale');
  });

  it('should use current timestamp if not provided', () => {
    const before = Math.floor(Date.now() / 1000);

    const event = buildPageViewEvent({
      eventId: 'test',
      eventSourceUrl: 'https://example.com',
      userData: mockUserData,
    });

    const after = Math.floor(Date.now() / 1000);

    expect(event.event_time).toBeGreaterThanOrEqual(before);
    expect(event.event_time).toBeLessThanOrEqual(after);
  });
});

describe('Event Validation', () => {
  it('should include required fields in events', () => {
    const event = buildPageViewEvent({
      eventId: 'test',
      eventSourceUrl: 'https://example.com',
      userData: { client_ip_address: '192.168.1.1' },
    });

    expect(event).toHaveProperty('event_name');
    expect(event).toHaveProperty('event_time');
    expect(event).toHaveProperty('event_id');
    expect(event).toHaveProperty('action_source');
    expect(event).toHaveProperty('user_data');
  });

  it('should set default currency to USD if not provided', () => {
    const event = buildViewContentEvent({
      eventId: 'test',
      eventSourceUrl: 'https://example.com',
      userData: {},
      contentId: 'test',
      value: 10,
    });

    expect(event.custom_data?.currency).toBe('USD');
  });
});
