package com.example.api.config;

import java.util.Arrays;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/** Off unless CORS_ORIGINS names origins. "*" is ignored: every origin has to be listed. */
@Configuration
class CorsConfig implements WebMvcConfigurer {

    private final String[] origins;

    CorsConfig(@Value("${CORS_ORIGINS:}") String origins) {
        this.origins = Arrays.stream(origins.split(","))
                .map(origin -> origin.strip().replaceAll("/+$", ""))
                .filter(origin -> !origin.isEmpty() && !origin.equals("*"))
                .toArray(String[]::new);
    }

    @Override
    public void addCorsMappings(CorsRegistry registry) {
        if (origins.length > 0) {
            registry.addMapping("/api/**")
                    .allowedOrigins(origins)
                    .allowedMethods("GET", "POST", "PUT", "PATCH", "DELETE");
        }
    }
}
