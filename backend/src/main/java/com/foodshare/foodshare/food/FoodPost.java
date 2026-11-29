package com.foodshare.foodshare.food;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public record FoodPost(
        UUID id,
        String foodName,
        String description,
        int maxOrders,
        int remainingOrders,
        UUID ownerId,
        String ownerName,
        Instant createdAt,
        Integer servingsPerOrder,
        Instant orderAcceptUntil,
        BigDecimal price,
        String url,
        FoodPostStatus status
) {
}
