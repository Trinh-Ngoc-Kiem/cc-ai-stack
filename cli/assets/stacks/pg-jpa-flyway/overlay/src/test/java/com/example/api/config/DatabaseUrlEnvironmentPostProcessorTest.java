package com.example.api.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

class DatabaseUrlEnvironmentPostProcessorTest {

    private final DatabaseUrlEnvironmentPostProcessor processor = new DatabaseUrlEnvironmentPostProcessor();

    private MockEnvironment run(MockEnvironment environment) {
        processor.postProcessEnvironment(environment, null);
        return environment;
    }

    @Test
    void setsTheDatasourceFromDatabaseUrl() {
        MockEnvironment environment =
                run(new MockEnvironment().withProperty("DATABASE_URL", "postgresql://app:pw@db:5432/app"));
        assertThat(environment.getProperty("spring.datasource.url")).isEqualTo("jdbc:postgresql://db:5432/app");
        assertThat(environment.getProperty("spring.datasource.username")).isEqualTo("app");
        assertThat(environment.getProperty("spring.datasource.password")).isEqualTo("pw");
    }

    @Test
    void leavesTheCredentialsOutWhenTheUrlHasNone() {
        MockEnvironment environment =
                run(new MockEnvironment().withProperty("DATABASE_URL", "postgresql://localhost/app"));
        assertThat(environment.containsProperty("spring.datasource.username")).isFalse();
        assertThat(environment.containsProperty("spring.datasource.password")).isFalse();
    }

    @Test
    void failsClearlyWithoutDatabaseUrl() {
        assertThatThrownBy(() -> run(new MockEnvironment()))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("DATABASE_URL is not set");
        assertThatThrownBy(() -> run(new MockEnvironment().withProperty("DATABASE_URL", "  ")))
                .hasMessageContaining("DATABASE_URL is not set");
    }

    @Test
    void theE2eProfileReadsTheTestDatabase() {
        MockEnvironment environment = new MockEnvironment()
                .withProperty("DATABASE_URL", "postgresql://app:app@localhost:5432/app")
                .withProperty("DATABASE_URL_TEST", "postgresql://app:app@localhost:5433/app_test?sslmode=disable");
        environment.setActiveProfiles("e2e");
        run(environment);
        assertThat(environment.getProperty("spring.datasource.url"))
                .isEqualTo("jdbc:postgresql://localhost:5433/app_test?sslmode=disable");
    }

    @Test
    void theE2eProfileRefusesADatabaseThatIsNotATestDatabase() {
        MockEnvironment environment =
                new MockEnvironment().withProperty("DATABASE_URL_TEST", "postgresql://app:app@localhost:5432/app");
        environment.setActiveProfiles("e2e");
        assertThatThrownBy(() -> run(environment)).hasMessageContaining("ends with \"_test\"");
    }

    @Test
    void theE2eProfileNeedsItsOwnVariable() {
        MockEnvironment environment =
                new MockEnvironment().withProperty("DATABASE_URL", "postgresql://app:app@localhost:5432/app_test");
        environment.setActiveProfiles("e2e");
        assertThatThrownBy(() -> run(environment)).hasMessageContaining("DATABASE_URL_TEST is not set");
    }

    @Test
    void runsAfterTheConfigurationFiles() {
        assertThat(processor.getOrder()).isEqualTo(org.springframework.core.Ordered.LOWEST_PRECEDENCE);
    }
}
