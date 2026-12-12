package com.example.api.health;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

class CorsConfigTest {

    @WebMvcTest(controllers = HealthController.class, properties = "CORS_ORIGINS=http://localhost:8081/, *, ")
    @Nested
    class WithOrigins {

        @Autowired
        MockMvc mvc;

        @MockitoBean
        JdbcTemplate jdbc;

        @Test
        void allowsTheListedOriginOnly() throws Exception {
            mvc.perform(get("/api/health").header("Origin", "http://localhost:8081"))
                    .andExpect(header().string("Access-Control-Allow-Origin", "http://localhost:8081"));
            mvc.perform(get("/api/health").header("Origin", "http://evil.example"))
                    .andExpect(status().isForbidden());
        }
    }

    @WebMvcTest(HealthController.class)
    @Nested
    class WithoutOrigins {

        @Autowired
        MockMvc mvc;

        @MockitoBean
        JdbcTemplate jdbc;

        @Test
        void sendsNoCorsHeader() throws Exception {
            mvc.perform(get("/api/health").header("Origin", "http://localhost:8081"))
                    .andExpect(header().doesNotExist("Access-Control-Allow-Origin"));
        }
    }
}
