package com.foodshare.foodshare.food;

import jakarta.annotation.PostConstruct;
import org.springframework.boot.sql.init.dependency.DependsOnDatabaseInitialization;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;

@Component
@DependsOnDatabaseInitialization
class FoodPostMigration {
    private final JdbcTemplate jdbc;
    private final TransactionTemplate transaction;

    FoodPostMigration(JdbcTemplate jdbc, TransactionTemplate transaction) {
        this.jdbc = jdbc;
        this.transaction = transaction;
    }

    @PostConstruct
    void migrate() {
        transaction.executeWithoutResult(ignored -> {
            List<String> columns = jdbc.query("PRAGMA table_info(food_posts)",
                    (row, index) -> row.getString("name"));
            if (!columns.contains("servings_per_order")) {
                jdbc.execute("ALTER TABLE food_posts ADD COLUMN servings_per_order INTEGER");
                jdbc.execute("ALTER TABLE food_posts ADD COLUMN order_accept_until INTEGER");
                jdbc.execute("ALTER TABLE food_posts ADD COLUMN price_cents INTEGER");
                jdbc.execute("ALTER TABLE food_posts ADD COLUMN url TEXT");
                jdbc.execute("""
                        ALTER TABLE food_posts ADD COLUMN status TEXT NOT NULL DEFAULT 'ACTIVE'
                        CHECK (status IN ('ACTIVE', 'INACTIVE', 'DELETED'))
                        """);
                jdbc.update("UPDATE food_posts SET url = '/api/food-posts/' || id");
            }
            if (!columns.contains("max_orders")) {
                jdbc.execute("""
                        ALTER TABLE food_posts ADD COLUMN max_orders INTEGER NOT NULL DEFAULT 1
                        CHECK (max_orders BETWEEN 1 AND 1000)
                        """);
                jdbc.update("""
                        UPDATE food_posts SET max_orders = MAX(1, servings / servings_per_order)
                        WHERE servings_per_order IS NOT NULL
                        """);
            }
            if (!columns.contains("request_id")) {
                // Set on the private dish created when a neighbour accepts a cook's offer; kept off the public feed.
                jdbc.execute("ALTER TABLE food_posts ADD COLUMN request_id TEXT");
            }
        });
    }
}
