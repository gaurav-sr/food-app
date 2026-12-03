package com.foodshare.foodshare.auth;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;

/**
 * Issues and checks one-time sign-in codes.
 *
 * <p>No SMS provider is connected yet, so every issued code is the configured test code
 * ({@code foodshare.auth.otp.test-code}). A code is only accepted for a number that requested one,
 * within its lifetime, and for a limited number of attempts.
 */
@Service
public class OtpService {
    static final Duration LIFETIME = Duration.ofMinutes(5);
    static final int MAX_ATTEMPTS = 5;
    private static final Logger log = LoggerFactory.getLogger(OtpService.class);

    private final String testCode;
    private final ConcurrentMap<String, Challenge> challenges = new ConcurrentHashMap<>();

    public OtpService(@Value("${foodshare.auth.otp.test-code}") String testCode) {
        this.testCode = testCode;
        log.warn("OTP sign-in is using the fixed test code. Connect an SMS provider before production use.");
    }

    public void issue(String mobile) {
        challenges.put(mobile, new Challenge(testCode, Instant.now().plus(LIFETIME), 0));
        // An SMS provider would send the code to the mobile number here.
    }

    /** Returns true and consumes the challenge when the code matches. */
    public boolean verify(String mobile, String code) {
        boolean[] matched = {false};
        challenges.computeIfPresent(mobile, (key, challenge) -> {
            if (!challenge.expiresAt().isAfter(Instant.now())) {
                return null;
            }
            if (MessageDigest.isEqual(challenge.code().getBytes(StandardCharsets.UTF_8),
                    code.getBytes(StandardCharsets.UTF_8))) {
                matched[0] = true;
                return null;
            }
            int attempts = challenge.attempts() + 1;
            return attempts >= MAX_ATTEMPTS ? null : new Challenge(challenge.code(), challenge.expiresAt(), attempts);
        });
        return matched[0];
    }

    private record Challenge(String code, Instant expiresAt, int attempts) {
    }
}
