package com.example.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

/** The "migrate" profile is the step the deploy pipeline runs before it starts the new version. */
@SpringBootTest
@ActiveProfiles("e2e")
class MigrateIT {

    @Autowired
    JdbcTemplate jdbc;

    private void migrate(String... arguments) {
        new SpringApplicationBuilder(Application.class)
                .profiles("migrate", "e2e")
                .run(arguments)
                .close();
    }

    private Integer count(String sql) {
        return jdbc.queryForObject(sql, Integer.class);
    }

    @Test
    void appliesTheMigrationsOnceAndStopsOnABrokenOne() {
        jdbc.execute("DROP SCHEMA public CASCADE");
        jdbc.execute("CREATE SCHEMA public");

        // A migration that fails is rolled back and the step fails, so the deploy stops.
        assertThatThrownBy(() -> migrate("--spring.flyway.locations=classpath:db/broken"))
                .isInstanceOf(Exception.class);
        assertThat(count("SELECT count(*) FROM information_schema.tables WHERE table_name IN ('half_done', 'item')"))
                .isZero();

        // An empty database gets V1.
        migrate();
        assertThat(count("SELECT count(*) FROM item")).isZero();
        int applied = count("SELECT count(*) FROM flyway_schema_history");
        assertThat(applied).isEqualTo(1);

        // Running it again changes nothing.
        migrate();
        assertThat(count("SELECT count(*) FROM flyway_schema_history")).isEqualTo(applied);
    }
}
