package com.minhtv.sunrise_hotel.identity;

import java.util.Map;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class SessionController {
    private final JdbcTemplate jdbc;

    public SessionController(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    private record Greeting(String name, String avatarVersion) {}

    @GetMapping("/api/v1/session/csrf")
    public Map<String, String> csrf(CsrfToken token) {
        return Map.of("token", token.getToken(), "headerName", token.getHeaderName());
    }

    @GetMapping("/api/v1/session")
    public Map<String, Object> session(Authentication authentication, HttpServletRequest request) {
        var greeting = jdbc.query("""
            select coalesce(full_name,''),coalesce(avatar_version::text,'') from account_profiles where username=?
            """, (row, index) -> new Greeting(row.getString(1), row.getString(2)), authentication.getName())
            .stream().findFirst().orElse(new Greeting("", ""));
        var session = request.getSession(false);
        var deadline = session == null ? null : session.getAttribute(SecurityConfiguration.SESSION_DEADLINE);
        return Map.of("expiresAt", deadline == null ? 0L : deadline, "username", authentication.getName(), "authorities", authentication.getAuthorities(),
            "displayName", greeting.name(), "avatarVersion", greeting.avatarVersion());
    }
}
