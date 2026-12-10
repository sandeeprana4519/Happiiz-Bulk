# Happiiz Bulk — Security Specification (Phase 0 TDD)

## 1. Core Data Invariants

1. **PII Isolation**: A customer can only read or update their own `/users/{userId}` document. No customer can list other users or read another resident's email, phone number, or flat number.
2. **No Self-Assigned Roles**: `/users/{userId}` has no writable `role` or `isAdmin` fields. Admin privileges derive exclusively from verified email match or `/admins/{uid}` existence.
3. **Catalog Price Integrity**: Customers cannot create, update, or delete `/products/{productId}` or `/societies/{societyId}`.
4. **Society Isolation**: A customer cannot create a `/customerOrders/{orderId}` for a `groupOrder` whose `societyId` differs from the customer's registered `/users/{uid}.societyId`.
5. **Server-Verified Pricing**: `customerOrders/{orderId}.unitPrice` MUST equal `groupOrders/{groupOrderId}.bulkPrice` and `totalAmount` MUST equal `unitPrice * quantity`.
6. **Atomic Group Counter Binding**: A customer cannot directly increment or decrement `groupOrders/{groupOrderId}.currentOrders` outside an atomic transaction that creates or cancels their own verified `customerOrders/{orderId}` document.
7. **Oversell & Quantity Bounds**: `customerOrders.quantity` MUST be an integer between `1` and `groupOrders.maxOrderQty`, and `groupOrders.currentOrders` MUST NOT exceed `maxCapacity`.
8. **COD Honesty**: New COD orders and `/transactions/{transactionId}` MUST start with `paymentStatus: "PENDING"` and `codCollectionStatus: "AWAITING_DELIVERY"`. Customers cannot mark COD orders as `COLLECTED`.
9. **Work Order Isolation**: Only admins or privileged server functions can read, create, or modify `/workOrders/{workOrderId}`. Non-admin customers always receive `PERMISSION_DENIED`.
10. **Terminal State Locking**: Once a `customerOrder` reaches `CANCELLED` or `DELIVERED`, or a `groupOrder` reaches `TARGET_REACHED` / `FULFILLED`, customer mutations are blocked.
11. **Temporal Integrity**: All `createdAt` and `updatedAt` fields MUST equal `request.time`.
12. **Path & Size Hardening**: All document IDs match `^[a-zA-Z0-9_\-]+$` (<= 128 chars), and all strings enforce strict `.size()` bounds.

## 2. The "Dirty Dozen" Adversarial Payloads

| # | Attack Vector | Target Path | Expected Outcome |
|---|---|---|---|
| 1 | Self-assign admin role (`isAdmin: true`, `role: "admin"`) | `/users/{uid}` | `PERMISSION_DENIED` |
| 2 | Cross-user PII snooping (`get` / `list` another user's profile) | `/users/{otherUid}` | `PERMISSION_DENIED` |
| 3 | Product price tampering (`bulkPrice: 1`) | `/products/prod_basmati_5kg` | `PERMISSION_DENIED` |
| 4 | Cross-society group order joining (resident of Society A joins Society B campaign) | `/customerOrders/ord_cross_soc` | `PERMISSION_DENIED` |
| 5 | Client-side order price spoofing (`unitPrice: 10`, `totalAmount: 10`) | `/customerOrders/ord_fake_price` | `PERMISSION_DENIED` |
| 6 | Standalone group counter manipulation (`currentOrders: 100` without atomic order) | `/groupOrders/grp_1` | `PERMISSION_DENIED` |
| 7 | Overselling beyond max capacity or exceeding `maxOrderQty` | `/customerOrders/ord_oversell` | `PERMISSION_DENIED` |
| 8 | Marking own COD order as `paymentStatus: "COLLECTED"` | `/customerOrders/ord_cod_spoof` | `PERMISSION_DENIED` |
| 9 | Customer attempting to forge a Purchase Work Order | `/workOrders/WO_grp_1` | `PERMISSION_DENIED` |
| 10 | Cancelling an order after campaign already reached `TARGET_REACHED` | `/customerOrders/ord_locked` | `PERMISSION_DENIED` |
| 11 | Shadow field injection (`discountOverride: 99`) on profile update | `/users/{uid}` | `PERMISSION_DENIED` |
| 12 | Unverified email token spoofing admin email (`email_verified: false`) | `/workOrders/WO_spoof` | `PERMISSION_DENIED` |
