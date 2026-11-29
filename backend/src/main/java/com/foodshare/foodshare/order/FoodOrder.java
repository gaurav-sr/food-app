package com.foodshare.foodshare.order;

import java.time.Instant;
import java.util.UUID;

public record FoodOrder(UUID id, UUID foodId, UUID customerId, OrderStatus status, Instant createdAt, String mobileNumber, int orderCount) {
}
