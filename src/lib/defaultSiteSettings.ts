import type { AppSetting } from '../types/models';

export const DEFAULT_PRIVACY_POLICY = `1. Overview
Happiiz Bulk ("we", "our", "us") respects your privacy and is committed to protecting the personal information you share while registering, browsing live group deals, and placing bulk grocery orders on our platform.

2. Information We Collect
When you register or place an order, we collect only the information needed to deliver your groceries smoothly:
- Full Name and Email Address for account sign-in and order receipts.
- Mobile / Contact Number for delivery coordination and order status updates.
- Residential Society, Tower, and Flat / House Number for doorstep delivery.
- Order history and Cash on Delivery (COD) payment status.

3. How We Use Your Information
We use your data strictly to:
- Pool community group orders and notify you when batch targets unlock.
- Schedule and complete doorstep grocery deliveries at your society.
- Provide customer support, handle cancellations, and prevent misuse.
We never sell, rent, or trade your personal contact details to third-party advertisers.

4. Data Security & Access Control
All customer accounts, order records, and delivery details are stored securely using Firebase Authentication and role-isolated database rules. Only authorized operations administrators can view order fulfillment details required for dispatch.

5. Your Choices & Account Control
You may update your name, phone number, society, or flat number anytime from your My Profile page. If you wish to request account removal or have any privacy question, please contact our support team using the phone number or email listed in the footer.`;

export const DEFAULT_TERMS_AND_CONDITIONS = `1. Platform Scope
Happiiz Bulk is a community group-buying grocery platform that pools household orders to unlock direct-from-mill wholesale pricing on daily pantry staples.

2. Group Deals & Target Unlocking
- Each live group deal displays its wholesale bulk price, retail MRP comparison, and minimum batch target.
- Orders placed while a campaign is ACTIVE are reserved with zero advance payment.
- Once the batch target is met, the campaign locks for vendor procurement and scheduled dispatch.

3. Pricing & Cash on Delivery (COD)
- All product prices are inclusive of applicable taxes unless stated otherwise.
- Cash on Delivery (Cash or UPI at doorstep) is available for eligible orders. Please verify product packs and quantities at the time of delivery.

4. Cancellations & Returns
- Free cancellation is available anytime while a group deal is still collecting orders (before target lock).
- Once a batch target is locked for vendor procurement, cancellations may not be processed.
- If any item arrives damaged, leaked, or incorrect, report it immediately at delivery or contact customer support within 24 hours for a prompt replacement or adjustment.

5. Account Responsibility
Customers agree to provide accurate contact numbers and flat/society delivery details. Accounts found placing repeated fraudulent or non-genuine COD bookings may be restricted by platform administrators.`;

export interface ResolvedSiteSettings {
  brandName: string;
  tagline: string;
  supportPhone: string;
  whatsappNumber: string;
  supportEmail: string;
  officeAddress: string;
  codEnabled: boolean;
  freeDeliveryThreshold: number;
  cancellationCutoffNote: string;
  phase: string;
  privacyPolicy: string;
  termsAndConditions: string;
}

export const DEFAULT_SITE_SETTINGS: ResolvedSiteSettings = {
  brandName: 'Happiiz Bulk',
  tagline: 'Buy Together. Save Together.',
  supportPhone: '+91 80 4719 2240',
  whatsappNumber: '+91 98450 11240',
  supportEmail: 'support@happiizbulk.in',
  officeAddress: 'Happiiz Bulk Distribution Hub, Whitefield Main Road, Bengaluru, Karnataka 560066',
  codEnabled: true,
  freeDeliveryThreshold: 0,
  cancellationCutoffNote:
    'Free cancellation anytime while your group deal is still collecting orders. Once a campaign reaches its target, procurement locks for vendor dispatch.',
  phase: 'Phase 1 · Community Group Buying',
  privacyPolicy: DEFAULT_PRIVACY_POLICY,
  termsAndConditions: DEFAULT_TERMS_AND_CONDITIONS,
};

export function resolveSiteSettings(
  appSetting: AppSetting | null | undefined
): ResolvedSiteSettings {
  return {
    brandName:
      appSetting?.brandName?.trim() || DEFAULT_SITE_SETTINGS.brandName,
    tagline: appSetting?.tagline?.trim() || DEFAULT_SITE_SETTINGS.tagline,
    supportPhone:
      appSetting?.supportPhone?.trim() || DEFAULT_SITE_SETTINGS.supportPhone,
    whatsappNumber:
      appSetting?.whatsappNumber?.trim() || DEFAULT_SITE_SETTINGS.whatsappNumber,
    supportEmail:
      appSetting?.supportEmail?.trim() || DEFAULT_SITE_SETTINGS.supportEmail,
    officeAddress:
      appSetting?.officeAddress?.trim() || DEFAULT_SITE_SETTINGS.officeAddress,
    codEnabled:
      typeof appSetting?.codEnabled === 'boolean'
        ? appSetting.codEnabled
        : DEFAULT_SITE_SETTINGS.codEnabled,
    freeDeliveryThreshold:
      typeof appSetting?.freeDeliveryThreshold === 'number'
        ? appSetting.freeDeliveryThreshold
        : DEFAULT_SITE_SETTINGS.freeDeliveryThreshold,
    cancellationCutoffNote:
      appSetting?.cancellationCutoffNote?.trim() ||
      DEFAULT_SITE_SETTINGS.cancellationCutoffNote,
    phase: appSetting?.phase?.trim() || DEFAULT_SITE_SETTINGS.phase,
    privacyPolicy:
      appSetting?.privacyPolicy?.trim() || DEFAULT_SITE_SETTINGS.privacyPolicy,
    termsAndConditions:
      appSetting?.termsAndConditions?.trim() ||
      DEFAULT_SITE_SETTINGS.termsAndConditions,
  };
}
