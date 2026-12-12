package com.example.api.config;

import java.util.HashMap;
import java.util.Map;
import org.springframework.boot.EnvironmentPostProcessor;
import org.springframework.boot.SpringApplication;
import org.springframework.core.Ordered;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.MapPropertySource;
import org.springframework.core.env.Profiles;

/**
 * Turns DATABASE_URL into the datasource properties. The "e2e" profile reads DATABASE_URL_TEST instead, and refuses a
 * database whose name does not end with "_test": the e2e tests delete data.
 */
public class DatabaseUrlEnvironmentPostProcessor implements EnvironmentPostProcessor, Ordered {

    @Override
    public void postProcessEnvironment(ConfigurableEnvironment environment, SpringApplication application) {
        boolean e2e = environment.acceptsProfiles(Profiles.of("e2e"));
        String variable = e2e ? "DATABASE_URL_TEST" : "DATABASE_URL";
        String value = environment.getProperty(variable);
        if (value == null || value.isBlank()) {
            throw new IllegalStateException(variable + " is not set. Set it in .env or in the environment, e.g. "
                    + "postgresql://app:app@localhost:5432/app");
        }
        DatabaseUrl url = DatabaseUrl.parse(value);
        if (e2e && !url.jdbcUrl().replaceFirst("\\?.*$", "").endsWith("_test")) {
            throw new IllegalStateException(
                    "DATABASE_URL_TEST must point to a database whose name ends with \"_test\"");
        }
        Map<String, Object> properties = new HashMap<>();
        properties.put("spring.datasource.url", url.jdbcUrl());
        if (url.username() != null) {
            properties.put("spring.datasource.username", url.username());
        }
        if (url.password() != null) {
            properties.put("spring.datasource.password", url.password());
        }
        environment.getPropertySources().addFirst(new MapPropertySource("databaseUrl", properties));
    }

    /** After the configuration files, so that DATABASE_URL may come from .env. */
    @Override
    public int getOrder() {
        return Ordered.LOWEST_PRECEDENCE;
    }
}
