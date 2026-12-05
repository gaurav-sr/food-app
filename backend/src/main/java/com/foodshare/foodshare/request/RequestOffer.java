package com.foodshare.foodshare.request;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/** A cook's offer to make a request, as the person who asked sees it. */
public record RequestOffer(UUID id, String cookName, BigDecimal price, Instant readyAt, String note,
                           OfferStatus status, UUID orderId) {
}
