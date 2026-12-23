CREATE SEQUENCE employee_code_seq;

CREATE INDEX account_profiles_employee_code_upper_idx
    ON account_profiles (upper(employee_code)) WHERE employee_code IS NOT NULL;

CREATE FUNCTION assign_employee_code(account_username varchar) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
    serial_text text;
    candidate varchar(40);
BEGIN
    INSERT INTO account_profiles(username) VALUES (account_username)
    ON CONFLICT (username) DO NOTHING;

    PERFORM 1 FROM account_profiles
    WHERE username = account_username AND employee_code IS NULL FOR UPDATE;
    IF NOT FOUND THEN
        RETURN;
    END IF;

    LOOP
        serial_text := nextval('employee_code_seq')::text;
        candidate := 'NV-' || lpad(serial_text, greatest(6, length(serial_text)), '0');

        IF EXISTS (SELECT 1 FROM account_profiles WHERE employee_code IS NOT NULL AND upper(employee_code) = candidate) THEN
            CONTINUE;
        END IF;

        UPDATE account_profiles SET employee_code = candidate WHERE username = account_username;
        RETURN;
    END LOOP;
END;
$$;

CREATE FUNCTION assign_employee_code_on_role() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    PERFORM assign_employee_code(NEW.username);
    RETURN NEW;
END;
$$;

CREATE TRIGGER app_user_roles_assign_employee_code
AFTER INSERT ON app_user_roles
FOR EACH ROW WHEN (NEW.role_code <> 'CUSTOMER')
EXECUTE FUNCTION assign_employee_code_on_role();

SELECT assign_employee_code(username)
FROM (
    SELECT DISTINCT username FROM app_user_roles WHERE role_code <> 'CUSTOMER'
) staff
ORDER BY username;
