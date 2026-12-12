package com.example.api.observability;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import io.sentry.Hint;
import io.sentry.ITransportFactory;
import io.sentry.RequestDetails;
import io.sentry.Sentry;
import io.sentry.SentryEnvelope;
import io.sentry.SentryEnvelopeItem;
import io.sentry.SentryItemType;
import io.sentry.SentryOptions;
import io.sentry.transport.ITransport;
import io.sentry.transport.RateLimiter;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@SpringBootTest(properties = "sentry.dsn=https://publickey@sentry.invalid/1")
@AutoConfigureMockMvc
@Import(SentryReportingTest.Fake.class)
class SentryReportingTest {

    static final List<String> EVENTS = new CopyOnWriteArrayList<>();

    @TestConfiguration
    static class Fake {

        @Bean
        ITransportFactory transportFactory() {
            return (SentryOptions options, RequestDetails details) -> new ITransport() {
                @Override
                public void send(SentryEnvelope envelope, Hint hint) {
                    for (SentryEnvelopeItem item : envelope.getItems()) {
                        if (item.getHeader().getType() == SentryItemType.Event) {
                            try {
                                EVENTS.add(new String(item.getData(), StandardCharsets.UTF_8));
                            } catch (Exception error) {
                                throw new IllegalStateException(error);
                            }
                        }
                    }
                }

                @Override
                public boolean isHealthy() {
                    return true;
                }

                @Override
                public void flush(long timeoutMillis) {}

                @Override
                public RateLimiter getRateLimiter() {
                    return null;
                }

                @Override
                public void close() {}

                @Override
                public void close(boolean isRestarting) {}
            };
        }

        @RestController
        static class Boom {
            @GetMapping("/boom")
            String boom() {
                Sentry.addBreadcrumb("private-note");
                throw new IllegalStateException("test error");
            }
        }
    }

    @Autowired
    MockMvc mvc;

    @BeforeEach
    @AfterEach
    void clear() {
        EVENTS.clear();
    }

    @Test
    void sendsAnUnhandledErrorOnceWithoutHeadersBodiesOrBreadcrumbs() throws Exception {
        // MockMvc hands the unhandled error to the test; a server would answer 500.
        assertThatThrownBy(() -> mvc.perform(get("/boom")
                        .header("Cookie", "session=private-cookie")
                        .header("Authorization", "Bearer private-token")))
                .hasMessageContaining("test error");
        Sentry.flush(2000);
        assertThat(EVENTS).hasSize(1);
        assertThat(EVENTS.get(0)).contains("test error");
        assertThat(EVENTS.get(0)).doesNotContain("private-cookie", "private-token", "private-note");
    }

    @Test
    void doesNotSendInvalidInput() throws Exception {
        mvc.perform(post("/api/items").contentType(MediaType.APPLICATION_JSON).content("{\"title\":\"\"}"))
                .andExpect(status().isBadRequest());
        mvc.perform(post("/api/items").contentType(MediaType.APPLICATION_JSON).content("not json"))
                .andExpect(status().isBadRequest());
        Sentry.flush(2000);
        assertThat(EVENTS).isEmpty();
    }
}
