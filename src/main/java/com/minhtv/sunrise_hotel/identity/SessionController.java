package com.minhtv.sunrise_hotel.identity;

import java.util.Map;
import org.springframework.security.core.Authentication;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class SessionController {
    @GetMapping("/api/v1/session/csrf")
    public Map<String, String> csrf(CsrfToken token) {
        return Map.of("token", token.getToken(), "headerName", token.getHeaderName());
    }

    @GetMapping("/api/v1/session")
    public Map<String, Object> session(Authentication authentication) {
        return Map.of("username", authentication.getName(), "authorities", authentication.getAuthorities());
    }
}
