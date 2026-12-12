package com.example.api.config;

import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * DATABASE_URL stays in the common postgresql://user:password@host:port/database?options form, shared with the
 * compose files and the deploy scripts. The JDBC driver wants the URL, the user and the password apart.
 */
public record DatabaseUrl(String jdbcUrl, String username, String password) {

    private static final Pattern URL =
            Pattern.compile("^(?:postgres|postgresql)://([^/?#]*)(?:/([^?#]*))?(?:\\?(.*))?$");
    private static final Pattern HOST = Pattern.compile("^(\\[[^\\]]+\\]|[^:]+)(?::(\\d+))?$");

    public static DatabaseUrl parse(String url) {
        Matcher matcher = URL.matcher(url.strip());
        if (!matcher.matches()) {
            throw new IllegalArgumentException(
                    "DATABASE_URL must look like postgresql://user:password@host:5432/database");
        }
        String authority = matcher.group(1);
        int at = authority.lastIndexOf('@');
        String userInfo = at < 0 ? null : authority.substring(0, at);
        Matcher host = HOST.matcher(authority.substring(at + 1));
        if (!host.matches()) {
            throw new IllegalArgumentException("DATABASE_URL has no valid host and port");
        }
        String port = host.group(2) == null ? "5432" : host.group(2);
        String database = matcher.group(2) == null ? "" : matcher.group(2);
        String options = matcher.group(3) == null || matcher.group(3).isEmpty() ? "" : "?" + matcher.group(3);

        String username = null;
        String password = null;
        if (userInfo != null) {
            int colon = userInfo.indexOf(':');
            username = decode(colon < 0 ? userInfo : userInfo.substring(0, colon));
            password = colon < 0 ? null : decode(userInfo.substring(colon + 1));
        }
        return new DatabaseUrl(
                "jdbc:postgresql://" + host.group(1) + ":" + port + "/" + database + options, username, password);
    }

    /** Percent-decoding, where a plus sign stays a plus sign. A stray "%" is kept as it is. */
    private static String decode(String value) {
        try {
            return URLDecoder.decode(value.replace("+", "%2B"), StandardCharsets.UTF_8);
        } catch (IllegalArgumentException error) {
            return value;
        }
    }
}
