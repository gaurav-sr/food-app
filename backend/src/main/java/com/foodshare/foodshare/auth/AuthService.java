package com.foodshare.foodshare.auth;

import com.foodshare.foodshare.contact.MobileNumbers;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.dao.EmptyResultDataAccessException;

import java.util.Locale;
import java.util.UUID;

@Service
public class AuthService {
    private final JdbcTemplate jdbcTemplate;
    private final AuthTokenService tokenService;
    private final OtpService otpService;

    public AuthService(JdbcTemplate jdbcTemplate, AuthTokenService tokenService, OtpService otpService) {
        this.jdbcTemplate = jdbcTemplate;
        this.tokenService = tokenService;
        this.otpService = otpService;
    }

    public OtpChallengeResponse requestOtp(OtpRequest request) {
        String mobile = MobileNumbers.normalize(request.mobileNumber());
        otpService.issue(mobile);
        return new OtpChallengeResponse(mobile, findByMobile(mobile) == null, OtpService.LIFETIME.toSeconds());
    }

    public AuthResponse verifyOtp(VerifyOtpRequest request) {
        String mobile = MobileNumbers.normalize(request.mobileNumber());
        UserAccount account = findByMobile(mobile);
        String displayName = request.displayName() == null ? "" : request.displayName().trim();
        if (account == null && displayName.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Enter your name to create an account.");
        }
        if (!otpService.verify(mobile, request.otp())) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "The code is incorrect or has expired.");
        }
        if (account == null) {
            account = new UserAccount(UUID.randomUUID(), displayName, mobile, null);
            int inserted = jdbcTemplate.update("""
                            INSERT INTO users (id, display_name, mobile_number)
                            VALUES (?, ?, ?)
                            ON CONFLICT(mobile_number) DO NOTHING
                            """,
                    account.id().toString(), account.displayName(), account.mobileNumber());
            if (inserted == 0) {
                // Another request created the account concurrently.
                account = findByMobile(mobile);
            }
        }
        // The number is now verified, so earlier guest orders placed with it belong to this account.
        jdbcTemplate.update("UPDATE food_orders SET customer_id = ? WHERE customer_id IS NULL AND mobile_number = ?",
                account.id().toString(), mobile);
        return createAuthResponse(account);
    }

    public AuthenticatedUser currentUser(UUID id) {
        return jdbcTemplate.query("""
                SELECT id, display_name, mobile_number, email FROM users WHERE id = ?
                """, (row, index) -> new AuthenticatedUser(UUID.fromString(row.getString("id")),
                row.getString("display_name"), row.getString("mobile_number"), row.getString("email")),
                id.toString()).stream().findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Account not found"));
    }

    public AuthenticatedUser updateProfile(UUID id, UpdateProfileRequest request) {
        String email = request.email().trim().toLowerCase(Locale.ROOT);
        int updated = jdbcTemplate.update("UPDATE OR IGNORE users SET email = ? WHERE id = ?", email, id.toString());
        if (updated == 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "An account with this email already exists.");
        }
        return currentUser(id);
    }

    private UserAccount findByMobile(String mobile) {
        try {
            return jdbcTemplate.queryForObject("""
                            SELECT id, display_name, mobile_number, email
                            FROM users WHERE mobile_number = ?
                            """,
                    (resultSet, rowNumber) -> new UserAccount(
                            UUID.fromString(resultSet.getString("id")),
                            resultSet.getString("display_name"),
                            resultSet.getString("mobile_number"),
                            resultSet.getString("email")),
                    mobile);
        } catch (EmptyResultDataAccessException exception) {
            return null;
        }
    }

    private AuthResponse createAuthResponse(UserAccount account) {
        AuthenticatedUser user = account.toAuthenticatedUser();
        return new AuthResponse(tokenService.createToken(user), user);
    }
}
