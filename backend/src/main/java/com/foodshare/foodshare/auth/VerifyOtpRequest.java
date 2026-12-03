package com.foodshare.foodshare.auth;

import com.foodshare.foodshare.contact.MobileNumbers;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record VerifyOtpRequest(
        @NotBlank @Pattern(regexp = MobileNumbers.FORMAT) String mobileNumber,
        @NotBlank @Pattern(regexp = "^[0-9]{4,8}$") String otp,
        @Size(max = 70) String displayName
) {
}
