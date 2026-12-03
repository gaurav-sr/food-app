package com.foodshare.foodshare.order;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

record AccountOrder(UUID id, UUID trackingToken, String foodName, int orderCount, OrderStatus status,
                    String cookName, Instant orderedAt, BigDecimal totalPrice) {
}
