package com.foodshare.foodshare.auth;

import com.foodshare.foodshare.contact.MobileNumbers;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

public record OtpRequest(@NotBlank @Pattern(regexp = MobileNumbers.FORMAT) String mobileNumber) {
}
