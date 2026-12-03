package com.foodshare.foodshare.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationEnvironmentPreparedEvent;
import org.springframework.context.ApplicationListener;
import org.springframework.core.env.ConfigurableEnvironment;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;

/**
 * When {@code foodshare.reset-db=true} (see the {@code reset-db} Maven profile), deletes the SQLite
 * database file before the application context starts, so the schema scripts and migrations
 * recreate every table empty. Runs before any connection is opened.
 */
public class DatabaseReset implements ApplicationListener<ApplicationEnvironmentPreparedEvent> {
    private static final Logger log = LoggerFactory.getLogger(DatabaseReset.class);
    private static final String SQLITE_PREFIX = "jdbc:sqlite:";

    @Override
    public void onApplicationEvent(ApplicationEnvironmentPreparedEvent event) {
        ConfigurableEnvironment environment = event.getEnvironment();
        if (!environment.getProperty("foodshare.reset-db", Boolean.class, false)) {
            return;
        }
        String url = environment.getProperty("spring.datasource.url", "");
        if (!url.startsWith(SQLITE_PREFIX) || url.contains("mode=memory")) {
            log.warn("foodshare.reset-db ignored: {} is not a SQLite database file.", url);
            return;
        }
        Path database = Path.of(url.substring(SQLITE_PREFIX.length()).split("\\?")[0]).toAbsolutePath();
        try {
            for (String suffix : new String[] {"", "-wal", "-shm", "-journal"}) {
                Files.deleteIfExists(Path.of(database + suffix));
            }
        } catch (IOException exception) {
            throw new UncheckedIOException("Could not reset the database at " + database, exception);
        }
        log.warn("Database reset: deleted {}. All tables will be recreated empty.", database);
    }
}
