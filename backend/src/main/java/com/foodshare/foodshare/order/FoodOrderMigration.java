package com.foodshare.foodshare.order;

import jakarta.annotation.PostConstruct;
import org.springframework.boot.sql.init.dependency.DependsOnDatabaseInitialization;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

@Component
@DependsOnDatabaseInitialization
class FoodOrderMigration {
    private final JdbcTemplate jdbc;
    private final TransactionTemplate transaction;

    FoodOrderMigration(JdbcTemplate jdbc, TransactionTemplate transaction) {
        this.jdbc = jdbc;
        this.transaction = transaction;
    }

    @PostConstruct
    void migrate() {
        transaction.executeWithoutResult(ignored -> {
            var columns = jdbc.query("PRAGMA table_info(food_orders)", (row, index) -> row.getString("name"));
            if (!columns.contains("tracking_token")) {
                jdbc.execute("ALTER TABLE food_orders RENAME TO legacy_food_orders");
                jdbc.execute("""
                        CREATE TABLE food_orders (
                            id TEXT PRIMARY KEY,
                            food_id TEXT NOT NULL REFERENCES food_posts(id),
                            customer_id TEXT REFERENCES users(id),
                            status TEXT NOT NULL CHECK (status IN ('PENDING', 'APPROVED', 'DECLINED', 'IN_PROGRESS', 'READY')),
                            created_at TEXT NOT NULL,
                            mobile_number TEXT,
                            order_count INTEGER NOT NULL DEFAULT 1 CHECK (order_count BETWEEN 1 AND 2),
                            tracking_token TEXT UNIQUE,
                            CHECK (customer_id IS NOT NULL OR mobile_number IS NOT NULL)
                        )
                        """);
                jdbc.update("""
                        INSERT INTO food_orders (id, food_id, customer_id, status, created_at)
                        SELECT id, food_id, customer_id, status, created_at FROM legacy_food_orders
                        """);
                jdbc.execute("DROP TABLE legacy_food_orders");
                jdbc.execute("CREATE INDEX idx_food_orders_food_customer ON food_orders(food_id, customer_id)");
                jdbc.execute("CREATE INDEX idx_food_orders_food_mobile ON food_orders(food_id, mobile_number)");
            }
        });
    }
}
