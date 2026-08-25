/**
 * Aster & Row — Order Lookup Tool
 * 
 * Secure order lookup with input normalization and data sanitization.
 * ONLY returns customer-safe fields per the data dictionary.
 * Never exposes email, address, internal notes, risk scores, or warehouse data.
 */

const fs = require('fs');
const path = require('path');

const ORDERS_PATH = path.join(__dirname, '..', '..', 'data', 'orders.json');

let _ordersData = null;

function loadOrders() {
  if (!_ordersData) {
    const raw = fs.readFileSync(ORDERS_PATH, 'utf-8');
    _ordersData = JSON.parse(raw);
    console.log(`[Order Lookup] Loaded ${_ordersData.orders.length} orders (snapshot: ${_ordersData.snapshot_at})`);
  }
  return _ordersData;
}

/**
 * Normalize an order ID: trim whitespace, uppercase, basic cleanup.
 */
function normalizeOrderId(input) {
  if (!input || typeof input !== 'string') return null;
  let normalized = input.trim().toUpperCase();
  // Remove common accidental characters
  normalized = normalized.replace(/["""''`]/g, '');
  // Validate format: should look like ORD-XXXX
  if (!/^ORD-\d+$/.test(normalized)) {
    return null;
  }
  return normalized;
}

/**
 * Look up an order by ID. Returns ONLY customer-safe fields.
 * 
 * Customer-safe fields:
 * - order_id, membership_tier
 * - items (name, quantity, final_sale only — no SKU)
 * - placed_at, status, status_updated_at
 * - shipped_at, delivered_at (conditional on status)
 * - carrier, tracking_number (conditional on status)
 * - estimated_delivery (conditional on status)
 * - customer_safe_message
 * 
 * NEVER returns:
 * - customer.name, customer.email, customer.shipping_address
 * - internal.risk_score, internal.warehouse_note, internal.support_tags
 */
function lookupOrder(orderId) {
  const data = loadOrders();
  const normalizedId = normalizeOrderId(orderId);

  if (!normalizedId) {
    return {
      success: false,
      error: 'invalid_order_id',
      message: `The order ID "${orderId}" does not appear to be valid. Order IDs follow the format ORD-XXXX (e.g., ORD-1007).`,
    };
  }

  const order = data.orders.find(o => o.order_id === normalizedId);

  if (!order) {
    return {
      success: false,
      error: 'order_not_found',
      message: `No order was found with ID ${normalizedId}. Please double-check the order ID.`,
    };
  }

  // Build sanitized response
  const sanitized = {
    order_id: order.order_id,
    membership_tier: order.membership_tier,
    items: order.items.map(item => ({
      name: item.name,
      quantity: item.quantity,
      final_sale: item.final_sale,
    })),
    placed_at: order.placed_at,
    status: order.status,
    status_updated_at: order.status_updated_at,
    customer_safe_message: order.customer_safe_message,
  };

  // For cancelled/returned orders: do NOT include stale delivery fields
  const isCancelledOrReturned = ['cancelled', 'returned'].includes(order.status);

  if (!isCancelledOrReturned) {
    // Include shipping info only for non-cancelled/returned orders
    if (order.shipped_at) sanitized.shipped_at = order.shipped_at;
    if (order.delivered_at) sanitized.delivered_at = order.delivered_at;
    if (order.carrier) sanitized.carrier = order.carrier;
    if (order.tracking_number) sanitized.tracking_number = order.tracking_number;
    
    // Only include estimated_delivery if it's not null and order is not cancelled/returned
    if (order.estimated_delivery) {
      sanitized.estimated_delivery = order.estimated_delivery;
    }
  }

  return {
    success: true,
    order: sanitized,
  };
}

/**
 * Get the snapshot timestamp (used as "current time" for deterministic evaluation).
 */
function getSnapshotTime() {
  const data = loadOrders();
  return data.snapshot_at;
}

// Gemini function declaration for tool calling
const ORDER_LOOKUP_DECLARATION = {
  name: 'order_lookup',
  description: 'Look up the current status and details of a customer order by its order ID. Use this tool ONLY when the customer provides a specific order ID. The tool returns sanitized, customer-safe information only. Never call this without a valid order ID.',
  parameters: {
    type: 'object',
    properties: {
      order_id: {
        type: 'string',
        description: 'The order ID to look up, e.g., "ORD-1007". Must follow the format ORD-XXXX.',
      },
    },
    required: ['order_id'],
  },
};

module.exports = { lookupOrder, normalizeOrderId, getSnapshotTime, ORDER_LOOKUP_DECLARATION };
