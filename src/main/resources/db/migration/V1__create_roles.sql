CREATE TABLE roles (
    code VARCHAR(40) PRIMARY KEY,
    name VARCHAR(100) NOT NULL
);
INSERT INTO roles (code, name) VALUES
    ('CUSTOMER', 'Khách hàng'),
    ('RECEPTIONIST', 'Lễ tân'),
    ('HOUSEKEEPING', 'Buồng phòng'),
    ('MANAGER', 'Quản lý'),
    ('WAREHOUSE_KEEPER', 'Thủ kho'),
    ('OWNER', 'Chủ khách sạn');
