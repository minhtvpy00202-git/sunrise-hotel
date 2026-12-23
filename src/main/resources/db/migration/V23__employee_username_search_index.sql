CREATE INDEX app_users_username_search_idx ON app_users
    USING gin(employee_search_normalize(username) gin_trgm_ops);
