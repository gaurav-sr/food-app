package com.foodshare.foodshare.auth;

/**
 * Returned after a one-time code is sent. {@code newUser} tells the client whether it must also
 * collect a display name before verifying.
 */
public record OtpChallengeResponse(String mobileNumber, boolean newUser, long expiresInSeconds) {
}
