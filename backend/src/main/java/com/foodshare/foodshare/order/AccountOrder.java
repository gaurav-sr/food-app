package com.foodshare.foodshare.order;

import java.util.UUID;

record AccountOrder(UUID id, UUID trackingToken, String foodName, int orderCount, OrderStatus status) {
}
