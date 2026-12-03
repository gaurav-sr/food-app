package com.foodshare.foodshare.order;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public record OrderTracking(UUID trackingToken, String foodName, int orderCount, OrderStatus status,
                            String cookName, Instant orderedAt, BigDecimal totalPrice) {
}
