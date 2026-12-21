UPDATE sale_catalog SET stock=0 WHERE kind='SERVICE';
ALTER TABLE sale_catalog ADD CONSTRAINT service_no_stock CHECK (kind <> 'SERVICE' OR stock=0);
