/**
 * LOG-008: allowed admin order status transitions.
 *   pending -> processing | cancelled
 *   processing -> shipped | cancelled
 *   shipped -> delivered            (shipped -> shipped is allowed only to correct the delivery person's number)
 *   delivered, cancelled -> final
 * A shipped order cannot be cancelled here: stock would be restored while the goods are in transit.
 */
export const ORDER_STATUS_FLOW = {
  pending: ['processing', 'cancelled'],
  processing: ['shipped', 'cancelled'],
  shipped: ['shipped', 'delivered'],
  delivered: [],
  cancelled: []
};

export const canTransitionOrderStatus = (from, to) => (ORDER_STATUS_FLOW[from] || []).includes(to);
