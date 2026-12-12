package com.example.api.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;

class DatabaseUrlTest {

    @Test
    void splitsAUrlWithEveryPart() {
        DatabaseUrl url = DatabaseUrl.parse("postgresql://app:secret@db.internal:6543/shop?sslmode=require");
        assertThat(url.jdbcUrl()).isEqualTo("jdbc:postgresql://db.internal:6543/shop?sslmode=require");
        assertThat(url.username()).isEqualTo("app");
        assertThat(url.password()).isEqualTo("secret");
    }

    @Test
    void defaultsThePort() {
        assertThat(DatabaseUrl.parse("postgres://app:app@localhost/app").jdbcUrl())
                .isEqualTo("jdbc:postgresql://localhost:5432/app");
    }

    @Test
    void decodesAPasswordWithSpecialCharacters() {
        DatabaseUrl url = DatabaseUrl.parse("postgresql://app:p%40ss%3Aw%25rd%2B1@localhost:5432/app");
        assertThat(url.password()).isEqualTo("p@ss:w%rd+1");
    }

    @Test
    void keepsAPlusSignAndAStrayPercent() {
        assertThat(DatabaseUrl.parse("postgresql://app:a+b@localhost/app").password())
                .isEqualTo("a+b");
        assertThat(DatabaseUrl.parse("postgresql://app:100%@localhost/app").password())
                .isEqualTo("100%");
    }

    @Test
    void acceptsARawAtSignInThePassword() {
        DatabaseUrl url = DatabaseUrl.parse("postgresql://app:p@ss:word@localhost:5432/app");
        assertThat(url.password()).isEqualTo("p@ss:word");
        assertThat(url.jdbcUrl()).isEqualTo("jdbc:postgresql://localhost:5432/app");
    }

    @Test
    void worksWithoutCredentialsAndWithAnIpv6Host() {
        DatabaseUrl url = DatabaseUrl.parse("postgresql://[::1]:5432/app");
        assertThat(url.jdbcUrl()).isEqualTo("jdbc:postgresql://[::1]:5432/app");
        assertThat(url.username()).isNull();
        assertThat(url.password()).isNull();
        assertThat(DatabaseUrl.parse("postgresql://app@localhost/app").password())
                .isNull();
    }

    @Test
    void dropsAnEmptyQuery() {
        assertThat(DatabaseUrl.parse("postgresql://app:app@localhost/app?").jdbcUrl())
                .isEqualTo("jdbc:postgresql://localhost:5432/app");
    }

    @Test
    void refusesAnythingThatIsNotAPostgresUrl() {
        assertThatThrownBy(() -> DatabaseUrl.parse("mysql://app:app@localhost/app"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> DatabaseUrl.parse("postgresql://app:app@:5432/app"))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
