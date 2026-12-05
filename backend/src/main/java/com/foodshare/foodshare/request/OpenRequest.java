package com.foodshare.foodshare.request;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/**
 * An open request as a cook sees it: the requester's first name only (no phone number until they choose
 * this cook), how many offers it has, and this cook's own offer, if any.
 */
public record OpenRequest(UUID id, String requesterName, String text, int servings, Instant neededBy, BigDecimal budget,
                          String notes, Instant createdAt, int offerCount, RequestOffer myOffer) {
}
