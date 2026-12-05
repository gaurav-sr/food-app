package com.foodshare.foodshare.request;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Future;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;

/** A cook's offer: the total price for the whole request, when it will be ready, and an optional note. */
public record CreateOffer(
        @NotNull @DecimalMin("0.50") @Digits(integer = 7, fraction = 2) BigDecimal price,
        @NotNull @Future Instant readyAt,
        @Size(max = 200) String note
) {
}
