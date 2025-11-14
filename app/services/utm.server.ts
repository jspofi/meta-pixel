/**
 * UTM Tracking Service
 *
 * Handles UTM parameter capture, persistence, and association with orders
 */

import { prisma } from '~/db.server';

export interface UTMParams {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  utm_term?: string;
}

export interface UTMSessionData extends UTMParams {
  sessionId: string;
  referrer?: string;
  landingPage?: string;
  ipAddress?: string;
  userAgent?: string;
}

/**
 * Create or update UTM tracking session
 */
export async function trackUTMSession(
  shopId: string,
  sessionData: UTMSessionData
): Promise<void> {
  const { sessionId, ...data } = sessionData;

  // Check if session already exists
  const existing = await prisma.uTMData.findUnique({
    where: { sessionId },
  });

  if (existing) {
    // Update last seen time
    await prisma.uTMData.update({
      where: { sessionId },
      data: {
        lastSeenAt: new Date(),
        // Update UTM params if provided (user might have arrived from a different campaign)
        ...(data.utm_source && { utmSource: data.utm_source }),
        ...(data.utm_medium && { utmMedium: data.utm_medium }),
        ...(data.utm_campaign && { utmCampaign: data.utm_campaign }),
        ...(data.utm_content && { utmContent: data.utm_content }),
        ...(data.utm_term && { utmTerm: data.utm_term }),
      },
    });
  } else {
    // Create new session
    await prisma.uTMData.create({
      data: {
        shopId,
        sessionId,
        utmSource: data.utm_source,
        utmMedium: data.utm_medium,
        utmCampaign: data.utm_campaign,
        utmContent: data.utm_content,
        utmTerm: data.utm_term,
        referrer: data.referrer,
        landingPage: data.landingPage,
        ipAddress: data.ipAddress,
        userAgent: data.userAgent,
      },
    });
  }
}

/**
 * Get UTM data for a session
 */
export async function getUTMDataBySession(sessionId: string) {
  return await prisma.uTMData.findUnique({
    where: { sessionId },
  });
}

/**
 * Associate UTM session with a customer
 */
export async function associateUTMWithCustomer(
  sessionId: string,
  customerId: string
): Promise<void> {
  await prisma.uTMData.updateMany({
    where: { sessionId },
    data: { customerId },
  });
}

/**
 * Mark session as converted (order placed)
 */
export async function markSessionConverted(params: {
  sessionId: string;
  orderId: string;
  value: number;
  currency: string;
}): Promise<void> {
  await prisma.uTMData.updateMany({
    where: { sessionId },
    data: {
      hasConverted: true,
      orderId: params.orderId,
      conversionValue: params.value,
      conversionCurrency: params.currency,
      convertedAt: new Date(),
    },
  });
}

/**
 * Get UTM data for an order
 */
export async function getUTMDataByOrder(orderId: string) {
  return await prisma.uTMData.findFirst({
    where: { orderId },
  });
}

/**
 * Get recent UTM sessions with conversion data
 */
export async function getRecentUTMSessions(shopId: string, limit: number = 50) {
  return await prisma.uTMData.findMany({
    where: { shopId },
    orderBy: { lastSeenAt: 'desc' },
    take: limit,
  });
}

/**
 * Get UTM attribution report
 * Groups by campaign and shows conversion metrics
 */
export async function getUTMAttributionReport(
  shopId: string,
  dateFrom?: Date,
  dateTo?: Date
) {
  const where: any = { shopId };

  if (dateFrom || dateTo) {
    where.createdAt = {};
    if (dateFrom) where.createdAt.gte = dateFrom;
    if (dateTo) where.createdAt.lte = dateTo;
  }

  const sessions = await prisma.uTMData.findMany({
    where,
    select: {
      utmSource: true,
      utmMedium: true,
      utmCampaign: true,
      hasConverted: true,
      conversionValue: true,
      conversionCurrency: true,
    },
  });

  // Group by campaign
  const report = sessions.reduce((acc, session) => {
    const key = `${session.utmSource || 'none'}_${session.utmMedium || 'none'}_${session.utmCampaign || 'none'}`;

    if (!acc[key]) {
      acc[key] = {
        source: session.utmSource || 'Direct',
        medium: session.utmMedium || 'None',
        campaign: session.utmCampaign || 'None',
        sessions: 0,
        conversions: 0,
        revenue: 0,
        currency: session.conversionCurrency || 'USD',
      };
    }

    acc[key].sessions += 1;

    if (session.hasConverted) {
      acc[key].conversions += 1;
      acc[key].revenue += session.conversionValue || 0;
    }

    return acc;
  }, {} as Record<string, any>);

  // Convert to array and calculate conversion rate
  return Object.values(report).map((item: any) => ({
    ...item,
    conversionRate: item.sessions > 0 ? (item.conversions / item.sessions) * 100 : 0,
    averageOrderValue: item.conversions > 0 ? item.revenue / item.conversions : 0,
  }));
}

/**
 * Clean up old UTM sessions (data retention)
 * Remove sessions older than specified days that haven't converted
 */
export async function cleanupOldUTMSessions(shopId: string, daysToKeep: number = 90): Promise<number> {
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - daysToKeep);

  const result = await prisma.uTMData.deleteMany({
    where: {
      shopId,
      hasConverted: false,
      lastSeenAt: {
        lt: cutoffDate,
      },
    },
  });

  return result.count;
}

/**
 * Parse UTM parameters from URL
 */
export function parseUTMFromURL(url: string): UTMParams {
  try {
    const urlObj = new URL(url);
    const params: UTMParams = {};

    const utmSource = urlObj.searchParams.get('utm_source');
    const utmMedium = urlObj.searchParams.get('utm_medium');
    const utmCampaign = urlObj.searchParams.get('utm_campaign');
    const utmContent = urlObj.searchParams.get('utm_content');
    const utmTerm = urlObj.searchParams.get('utm_term');

    if (utmSource) params.utm_source = utmSource;
    if (utmMedium) params.utm_medium = utmMedium;
    if (utmCampaign) params.utm_campaign = utmCampaign;
    if (utmContent) params.utm_content = utmContent;
    if (utmTerm) params.utm_term = utmTerm;

    return params;
  } catch {
    return {};
  }
}
