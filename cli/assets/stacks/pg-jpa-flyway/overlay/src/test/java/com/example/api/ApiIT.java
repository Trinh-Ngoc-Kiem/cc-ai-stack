package com.example.api;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Instant;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

/** Runs the whole application against the test database (DATABASE_URL_TEST) with "pnpm test:e2e". */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("e2e")
class ApiIT {

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcTemplate jdbc;

    @BeforeEach
    void emptyTheTable() {
        jdbc.execute("TRUNCATE item");
    }

    private void create(String json) throws Exception {
        mvc.perform(post("/api/items").contentType(MediaType.APPLICATION_JSON).content(json));
    }

    @Test
    void reportsTheDatabaseUp() throws Exception {
        mvc.perform(get("/api/health"))
                .andExpect(status().isOk())
                .andExpect(content().json("{\"status\":\"ok\",\"database\":\"up\"}", true));
    }

    @Test
    void createsAndListsAnItem() throws Exception {
        mvc.perform(post("/api/items").contentType(MediaType.APPLICATION_JSON).content("{\"title\":\"  first  \"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.title").value("first"));
        String created = jdbc.queryForObject("SELECT title FROM item", String.class);
        org.assertj.core.api.Assertions.assertThat(created).isEqualTo("first");

        mvc.perform(get("/api/items"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].title").value("first"))
                // ISO 8601 with a time zone, and the time is now.
                .andExpect(jsonPath("$[0].createdAt")
                        .value(org.hamcrest.Matchers.matchesPattern(".*(Z|[+-]\\d\\d:\\d\\d)$")))
                .andExpect(result -> {
                    String body = result.getResponse().getContentAsString();
                    String stamp = body.replaceAll(".*\"createdAt\":\"([^\"]+)\".*", "$1");
                    org.assertj.core.api.Assertions.assertThat(
                                    java.time.Duration.between(Instant.parse(stamp), Instant.now()))
                            .isLessThan(java.time.Duration.ofMinutes(1));
                });
    }

    @Test
    void rejectsInvalidInputWith400AndStoresNothing() throws Exception {
        String[] bodies = {
            "{}",
            "{\"title\":\"   \"}",
            "{\"title\":5}",
            "{\"title\":false}",
            "{\"title\":null}",
            "{\"title\":\"" + "x".repeat(201) + "\"}",
            "{\"title\":\"a\\u0000b\"}",
            "{oops"
        };
        for (String body : bodies) {
            mvc.perform(post("/api/items")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(body))
                    .andExpect(status().isBadRequest());
        }
        org.assertj.core.api.Assertions.assertThat(jdbc.queryForObject("SELECT count(*) FROM item", Integer.class))
                .isZero();
    }

    @Test
    void servesTheOpenApiDocument() throws Exception {
        mvc.perform(get("/api/openapi.json"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.paths['/api/items']").exists())
                .andExpect(
                        jsonPath("$.paths['/api/items'].post.responses['422']").doesNotExist());
    }

    @Test
    void listsAtMost50ItemsNewestFirst() throws Exception {
        for (int i = 1; i <= 52; i++) {
            create("{\"title\":\"item " + i + "\"}");
        }
        mvc.perform(get("/api/items"))
                .andExpect(jsonPath("$.length()").value(50))
                .andExpect(jsonPath("$[0].title").value("item 52"));
    }
}
