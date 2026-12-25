ALTER TABLE warehouse_documents ADD COLUMN voucher_id bigint REFERENCES warehouse_documents(id);
CREATE INDEX warehouse_documents_voucher_lines ON warehouse_documents(voucher_id,id) WHERE voucher_id IS NOT NULL;
