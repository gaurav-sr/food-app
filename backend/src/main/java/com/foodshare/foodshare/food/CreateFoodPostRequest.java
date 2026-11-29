package com.foodshare.foodshare.food;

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

public record CreateFoodPostRequest(
        @NotBlank @Size(max = 100) String foodName,
        @Size(max = 500) String description,
        @Min(1) @Max(1000) Integer servings,
        @Min(1) @Max(1000) Integer maxOrders,
        @NotNull @Min(1) @Max(1000) Integer servingsPerOrder,
        @NotNull @Future Instant orderAcceptUntil,
        @NotNull @DecimalMin("0") @Digits(integer = 7, fraction = 2) BigDecimal price
) {
}
