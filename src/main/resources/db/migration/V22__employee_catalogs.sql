CREATE TABLE employee_departments (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name varchar(100) NOT NULL CHECK (btrim(name) <> '')
);
CREATE UNIQUE INDEX employee_departments_name_uidx ON employee_departments (lower(name));

CREATE TABLE employee_job_titles (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name varchar(100) NOT NULL CHECK (btrim(name) <> '')
);
CREATE UNIQUE INDEX employee_job_titles_name_uidx ON employee_job_titles (lower(name));

INSERT INTO employee_departments(name)
SELECT min(btrim(department)) FROM account_profiles
WHERE btrim(department) <> '' GROUP BY lower(btrim(department));

INSERT INTO employee_job_titles(name)
SELECT min(btrim(job_title)) FROM account_profiles
WHERE btrim(job_title) <> '' GROUP BY lower(btrim(job_title));

ALTER TABLE account_profiles
    ADD COLUMN department_id bigint REFERENCES employee_departments(id),
    ADD COLUMN job_title_id bigint REFERENCES employee_job_titles(id);

UPDATE account_profiles p SET department_id=d.id FROM employee_departments d
WHERE lower(btrim(p.department))=lower(d.name);
UPDATE account_profiles p SET job_title_id=j.id FROM employee_job_titles j
WHERE lower(btrim(p.job_title))=lower(j.name);

ALTER TABLE account_profiles DROP COLUMN department, DROP COLUMN job_title;

CREATE INDEX account_profiles_department_idx ON account_profiles(department_id) WHERE department_id IS NOT NULL;
CREATE INDEX account_profiles_job_title_idx ON account_profiles(job_title_id) WHERE job_title_id IS NOT NULL;

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE FUNCTION employee_search_normalize(value text) RETURNS text
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    RETURN lower(translate(regexp_replace(normalize(value, NFD), '[̀-ͯ]', '', 'g'), 'Đđ', 'Dd'));

ALTER TABLE account_profiles ADD COLUMN employee_search text GENERATED ALWAYS AS (
    employee_search_normalize(coalesce(full_name,'') || ' ' || username || ' ' ||
        coalesce(employee_code,'') || ' ' || coalesce(phone,'') || ' ' ||
        coalesce(email,'') || ' ' || coalesce(address,''))
) STORED;

CREATE INDEX account_profiles_employee_search_idx ON account_profiles USING gin(employee_search gin_trgm_ops);
