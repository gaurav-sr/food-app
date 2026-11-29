package com.foodshare.foodshare.order;

import com.foodshare.foodshare.contact.MobileNumbers;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

public record GuestOrderRequest(
        @NotBlank @Pattern(regexp = MobileNumbers.FORMAT) String mobileNumber,
        @NotNull @Min(1) @Max(2) Integer orderCount
) {
}
