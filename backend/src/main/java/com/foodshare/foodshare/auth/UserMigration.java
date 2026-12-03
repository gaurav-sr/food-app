package com.foodshare.foodshare.auth;

import jakarta.annotation.PostConstruct;
import org.springframework.boot.sql.init.dependency.DependsOnDatabaseInitialization;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.HashSet;
import java.util.Set;

@Component
@DependsOnDatabaseInitialization
/**
 * Brings the users table to the current shape: a required, unique mobile number (backfilled for old
 * accounts), an optional email, and no password column now that sign-in uses one-time codes.
 */
class UserMigration {
    private final JdbcTemplate jdbc;
    private final TransactionTemplate transaction;

    UserMigration(JdbcTemplate jdbc, TransactionTemplate transaction) {
        this.jdbc = jdbc;
        this.transaction = transaction;
    }

    @PostConstruct
    void migrate() {
        transaction.executeWithoutResult(ignored -> {
            var columns = jdbc.queryForList("PRAGMA table_info(users)");
            boolean hasMobile = columns.stream().anyMatch(column -> "mobile_number".equals(column.get("name")));
            boolean emailNullable = columns.stream().anyMatch(column ->
                    "email".equals(column.get("name")) && ((Number) column.get("notnull")).intValue() == 0);
            boolean hasPassword = columns.stream().anyMatch(column -> "password_hash".equals(column.get("name")));
            if (hasMobile && emailNullable && !hasPassword && Boolean.FALSE.equals(jdbc.queryForObject("""
                    SELECT EXISTS (SELECT 1 FROM users WHERE mobile_number IS NULL OR TRIM(mobile_number) = '')
                    """, Boolean.class))) {
                return;
            }

            jdbc.execute("""
                    CREATE TABLE users_with_mobile (
                        id TEXT PRIMARY KEY,
                        display_name TEXT NOT NULL,
                        email TEXT UNIQUE,
                        mobile_number TEXT NOT NULL UNIQUE
                    )
                    """);
            Set<String> assigned = new HashSet<>();
            if (hasMobile) {
                jdbc.update("""
                        INSERT INTO users_with_mobile (id, display_name, email, mobile_number)
                        SELECT id, display_name, email, mobile_number FROM users
                        WHERE mobile_number IS NOT NULL AND TRIM(mobile_number) <> ''
                        """);
                assigned.addAll(jdbc.queryForList("SELECT mobile_number FROM users_with_mobile", String.class));
            }

            String unassigned = hasMobile ? "WHERE mobile_number IS NULL OR TRIM(mobile_number) = ''" : "";
            long nextMobile = 9850980580L;
            for (String id : jdbc.queryForList("SELECT id FROM users " + unassigned + " ORDER BY rowid", String.class)) {
                String mobile;
                do {
                    mobile = Long.toString(nextMobile++);
                } while (!assigned.add(mobile));
                jdbc.update("""
                        INSERT INTO users_with_mobile (id, display_name, email, mobile_number)
                        SELECT id, display_name, email, ? FROM users WHERE id = ?
                        """, mobile, id);
            }
            jdbc.execute("DROP TABLE users");
            jdbc.execute("ALTER TABLE users_with_mobile RENAME TO users");
        });
    }
}
