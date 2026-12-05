package com.foodshare.foodshare.request;

import java.util.UUID;

/** The order created when a requester chooses a cook. */
public record AcceptedOffer(UUID orderId, UUID trackingToken) {
}
