import type { Timestamp } from 'firebase/firestore';

export type ProductCategory = string;

export const PRODUCT_CATEGORIES: ProductCategory[] = [
  'Rice & Grains',
  'Atta & Flours',
  'Cold-Pressed Oils',
  'Pulses & Lentils',
  'Dairy & Ghee',
  'Pantry Essentials',
];

export interface Category {
  categoryId: string;
  name: string;
  active: boolean;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export type GroupOrderStatus = 'ACTIVE' | 'TARGET_REACHED' | 'FULFILLED' | 'CANCELLED';
export type OrderStatus = 'CONFIRMED' | 'PACKED' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'CANCELLED';
export type PaymentStatus = 'PENDING' | 'COLLECTED' | 'VOIDED';
export type CodCollectionStatus = 'AWAITING_DELIVERY' | 'COLLECTED' | 'CANCELLED';
export type WorkOrderStatus = 'PENDING' | 'APPROVED' | 'DISPATCHED' | 'COMPLETED';
export type DeliveryStatus = 'SCHEDULED' | 'DISPATCHED' | 'DELIVERED' | 'CANCELLED';
export type CouponDiscountType = 'PERCENT' | 'FLAT';

export type ProductUnitType = 'g' | 'kg' | 'ml' | 'L' | 'Qty' | 'Pack';
export type DietaryType = 'VEG' | 'NON_VEG';

export const PRODUCT_UNIT_OPTIONS: {
  value: ProductUnitType;
  label: string;
  presets: number[];
}[] = [
  { value: 'g', label: 'Gram (g)', presets: [50, 100, 250, 500] },
  { value: 'kg', label: 'Kilogram (kg)', presets: [1, 2, 5, 10] },
  { value: 'ml', label: 'Millilitre (ml)', presets: [100, 250, 500, 750] },
  { value: 'L', label: 'Litre (L)', presets: [1, 2, 5] },
  { value: 'Qty', label: 'Quantity / Pieces (Qty)', presets: [1, 6, 12, 24] },
  { value: 'Pack', label: 'Pack (Pack)', presets: [1, 2, 4, 6] },
];

/**
 * Verbatim validation constants synchronized with firebase-blueprint.json
 */
export const SCHEMA_LIMITS = {
  ID_MAX: 128,
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  COUPON_CODE_PATTERN: /^[A-Z0-9_-]{3,32}$/,
  DISPLAY_NAME_MAX: 100,
  EMAIL_MAX: 160,
  PHONE_MAX: 20,
  PHONE_PATTERN: /^[0-9+\-\s]*$/,
  PHONE_REQUIRED_PATTERN: /^[0-9+\-\s]+$/,
  FLAT_NUMBER_MAX: 40,
  SOCIETY_NAME_MAX: 120,
  PRODUCT_NAME_MAX: 140,
  SHORT_DESCRIPTION_MAX: 200,
  DESCRIPTION_MAX: 600,
  IMAGE_URL_MAX: 150000,
  MAX_PRODUCT_IMAGES: 5,
  BARCODE_MAX: 64,
  CATEGORY_NAME_MAX: 60,
  UNIT_MAX: 40,
  PINCODE_PATTERN: /^[0-9]{6}$/,
  SOCIETY_CODE_PATTERN: /^HSC[0-9]{3,}$/,
  MAP_URL_MAX: 500,
} as const;

export type CustomerAccountStatus = 'ACTIVE' | 'HIDDEN' | 'BLOCKED';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  phone: string;
  tower?: string;
  flatNumber: string;
  societyId: string;
  societyName: string;
  accountStatus?: CustomerAccountStatus;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface AdminProfile {
  uid: string;
  email: string;
  displayName: string;
  role: 'SUPER_ADMIN';
  phone?: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface Society {
  societyId: string;
  societyCode: string;
  name: string;
  area: string;
  city: string;
  district: string;
  state: string;
  pincode: string;
  totalTowers: number;
  totalUnits: number;
  deliverySchedule: string;
  deliveryCharge?: number | null;
  mapLocationUrl: string;
  active: boolean;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface Product {
  productId: string;
  name: string;
  imageUrl: string;
  imageUrls?: string[];
  barcode?: string;
  shortDescription: string;
  description: string;
  category: ProductCategory;
  dietaryType: DietaryType;
  unitType: ProductUnitType;
  packQuantity: number;
  mrp: number;
  bulkPrice: number;
  minGroupTarget: number;
  maxOrderQty: number;
  availableStock: number;
  deliveryCharge?: number | null;
  unit: string;
  societyId?: string;
  societyName?: string;
  active: boolean;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface GroupOrder {
  groupOrderId: string;
  societyId: string;
  societyName: string;
  productId: string;
  productName: string;
  productImage: string;
  shortDescription?: string;
  dietaryType?: DietaryType;
  category: string;
  unit: string;
  mrp: number;
  bulkPrice: number;
  deliveryCharge?: number;
  targetOrders: number;
  currentOrders: number;
  remainingOrders: number;
  maxOrderQty: number;
  maxCapacity: number;
  status: GroupOrderStatus;
  deliveryDateLabel: string;
  lastOrderId: string;
  workOrderId: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface CustomerOrder {
  orderId: string;
  idempotencyKey: string;
  userId: string;
  customerName: string;
  customerPhone: string;
  flatNumber: string;
  societyId: string;
  societyName: string;
  groupOrderId: string;
  productId: string;
  productName: string;
  productImage: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  mrpUnitPrice: number;
  totalAmount: number;
  savingsAmount: number;
  couponCode?: string;
  discountAmount?: number;
  deliveryCharge?: number;
  paymentMethod: 'COD';
  paymentStatus: PaymentStatus;
  codCollectionStatus: CodCollectionStatus;
  orderStatus: OrderStatus;
  transactionId: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface Coupon {
  couponId: string;
  code: string;
  description: string;
  discountType: CouponDiscountType;
  discountValue: number;
  minOrderAmount: number;
  maxDiscount: number;
  usageCount: number;
  usageLimit: number;
  societyId: string;
  active: boolean;
  expiryDate: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface WorkOrder {
  workOrderId: string;
  groupOrderId: string;
  societyId: string;
  societyName: string;
  productId: string;
  productName: string;
  unit: string;
  totalQuantity: number;
  bulkUnitPrice: number;
  estimatedTotalValue: number;
  status: WorkOrderStatus;
  vendorDispatchLocked: boolean;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface TransactionRecord {
  transactionId: string;
  orderId: string;
  userId: string;
  societyId: string;
  totalAmount: number;
  paymentMethod: 'COD';
  paymentStatus: PaymentStatus;
  codCollectionStatus: CodCollectionStatus;
  collectedBy: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface DeliveryRecord {
  deliveryId: string;
  orderId: string;
  groupOrderId: string;
  userId: string;
  societyId: string;
  flatNumber: string;
  scheduledSlot: string;
  deliveryStatus: DeliveryStatus;
  codCollected: boolean;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface AppSetting {
  settingId: string;
  brandName: string;
  tagline?: string;
  codEnabled: boolean;
  freeDeliveryThreshold: number;
  cancellationCutoffNote: string;
  supportPhone: string;
  whatsappNumber?: string;
  supportEmail?: string;
  officeAddress?: string;
  privacyPolicy?: string;
  termsAndConditions?: string;
  phase: string;
  updatedAt: Timestamp | null;
}
