package com.foodshare.foodshare.order;

import java.util.UUID;

public record OrderTracking(UUID trackingToken, String foodName, int orderCount, OrderStatus status) {
}
