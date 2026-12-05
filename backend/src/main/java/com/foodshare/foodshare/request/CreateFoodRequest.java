package com.foodshare.foodshare.request;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Future;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;

/** "I want roti, dal and a simple veg sabzi, for 2, by 8pm." Budget and notes (e.g. allergies) are optional. */
public record CreateFoodRequest(
        @NotBlank @Size(min = 3, max = 160) String text,
        @NotNull @Min(1) @Max(20) Integer servings,
        @NotNull @Future Instant neededBy,
        @DecimalMin("0") @Digits(integer = 7, fraction = 2) BigDecimal budget,
        @Size(max = 300) String notes
) {
}
