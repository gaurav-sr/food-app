package com.foodshare.foodshare.auth;

import java.util.UUID;

record UserAccount(UUID id, String displayName, String mobileNumber, String email) {
    AuthenticatedUser toAuthenticatedUser() {
        return new AuthenticatedUser(id, displayName, mobileNumber, email);
    }
}
