CREATE TABLE account_profiles (
    username varchar(100) PRIMARY KEY REFERENCES app_users(username) ON DELETE CASCADE,
    full_name varchar(200),
    phone varchar(40),
    email varchar(254),
    gender varchar(16) CHECK (gender IN ('FEMALE', 'MALE', 'OTHER', 'UNDISCLOSED')),
    address varchar(500),
    birth_date date,
    education varchar(120),
    avatar bytea,
    avatar_version uuid,
    employee_code varchar(40) UNIQUE,
    department varchar(100),
    job_title varchar(100),
    hired_on date,
    CHECK ((avatar IS NULL) = (avatar_version IS NULL))
);
