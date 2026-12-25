ALTER TABLE warehouse_documents ADD COLUMN recipient_department varchar(200);

UPDATE warehouse_documents w SET recipient_department=d.name
FROM account_profiles p JOIN employee_departments d ON d.id=p.department_id
WHERE w.recipient_username=p.username;
