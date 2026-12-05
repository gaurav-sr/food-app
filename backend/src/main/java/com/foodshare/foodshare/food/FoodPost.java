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
        FoodPostStatus status,
        // Set when this is the private dish behind an accepted craving request; such dishes stay off the feed.
        UUID requestId
) {
}
