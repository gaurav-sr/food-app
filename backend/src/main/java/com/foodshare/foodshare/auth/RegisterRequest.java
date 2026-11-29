package com.foodshare.foodshare.auth;

import com.foodshare.foodshare.contact.MobileNumbers;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record RegisterRequest(
        @NotBlank @Size(max = 70) String displayName,
        @NotBlank @Pattern(regexp = MobileNumbers.FORMAT) String mobileNumber,
        @NotBlank @Size(min = 8, max = 72) String password
) {
}
