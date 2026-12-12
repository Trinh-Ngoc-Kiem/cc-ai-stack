package com.example.api.observability;

import static org.assertj.core.api.Assertions.assertThat;

import io.sentry.Sentry;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;

@SpringBootTest(properties = "sentry.dsn=")
class SentryOffTest {

    @Test
    void staysOffWhileTheDsnIsEmpty() {
        assertThat(Sentry.isEnabled()).isFalse();
    }
}
