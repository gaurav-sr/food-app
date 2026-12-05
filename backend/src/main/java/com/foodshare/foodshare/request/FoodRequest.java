package com.foodshare.foodshare.request;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** A request as the person who asked sees it, with every offer made on it. */
public record FoodRequest(UUID id, String text, int servings, Instant neededBy, BigDecimal budget, String notes,
                          RequestStatus status, Instant createdAt, List<RequestOffer> offers) {
}
