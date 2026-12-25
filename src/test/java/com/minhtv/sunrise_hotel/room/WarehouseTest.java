package com.minhtv.sunrise_hotel.room;

import java.math.BigDecimal;
import java.security.Principal;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest
@Transactional
class WarehouseTest {
    @Autowired WarehouseController warehouse;
    @Autowired JdbcTemplate jdbc;
    @Autowired StayController stays;
    @Autowired SaleCatalogController sales;

    @BeforeEach
    void addRecipient() {
        jdbc.update("insert into app_users(username,password_hash) values ('stock-recipient','unused')");
        jdbc.update("insert into app_user_roles values ('stock-recipient','RECEPTIONIST')");
        long department = jdbc.queryForObject(
            "insert into employee_departments(name) values ('Bộ phận kho thử') returning id", Long.class);
        jdbc.update("update account_profiles set full_name='Quầy thử',department_id=? where username='stock-recipient'", department);
    }

    @Test
    void multipleLinesShareOneReceiptAndOneIssueVoucher() {
        Principal actor = () -> "warehouse-tester";
        long unit = warehouse.addReference("units", new WarehouseController.Reference("Cái phiếu nhóm", null));
        long category = warehouse.addReference("categories", new WarehouseController.Reference("Loại phiếu nhóm", null));
        long brand = warehouse.addReference("brands", new WarehouseController.Reference("Nhãn phiếu nhóm", null));
        long supplier = warehouse.addReference("suppliers", new WarehouseController.Reference("Nguồn phiếu nhóm", null));
        long first = warehouse.defineProduct(new WarehouseController.ProductDefinition("Vật tư một", unit, category, brand), actor);
        long second = warehouse.defineProduct(new WarehouseController.ProductDefinition("Vật tư hai", unit, category, brand), actor);
        long receipt = warehouse.receiveVoucher(new WarehouseController.ReceiptVoucher(supplier, List.of(
            new WarehouseController.ReceiptLine(first, BigDecimal.TEN, BigDecimal.valueOf(1000), null, unit),
            new WarehouseController.ReceiptLine(second, BigDecimal.valueOf(5), BigDecimal.valueOf(2000), null, unit))), actor);
        assertThat(warehouse.documentLines(receipt)).extracting(row -> row.get("item_id")).containsExactly(first, second);
        assertThat(warehouse.documents("IN", "vat tu hai", 0, 30).content()).singleElement().satisfies(row ->
            assertThat(row).containsEntry("id", receipt).containsEntry("line_count", 2L));
        long issue = warehouse.issueVoucher(new WarehouseController.IssueVoucher(null, "stock-recipient", List.of(
            new WarehouseController.IssueLine(first, BigDecimal.ONE, unit, false),
            new WarehouseController.IssueLine(second, BigDecimal.valueOf(2), unit, false))), actor);
        assertThat(warehouse.documentLines(issue)).extracting(row -> row.get("item_id")).containsExactly(first, second);
        assertThat(jdbc.queryForList("select stock from sale_catalog where id in (?,?) order by id", BigDecimal.class, first, second))
            .containsExactly(new BigDecimal("9.000"), new BigDecimal("3.000"));
    }

    @Test
    void definingProductMakesItSelectableWithoutReceivingStock() {
        Principal actor = () -> "warehouse-tester";
        long unit = warehouse.addReference("units", new WarehouseController.Reference("Chai khai báo", null));
        long category = warehouse.addReference("categories", new WarehouseController.Reference("Đồ uống khai báo", null));
        long brand = warehouse.addReference("brands", new WarehouseController.Reference("Nhãn khai báo", null));
        long id = warehouse.defineProduct(new WarehouseController.ProductDefinition("Nước khai báo", unit, category, brand), actor);
        assertThat(warehouse.productOptions()).filteredOn(row -> row.get("id").equals(id)).singleElement().satisfies(row -> {
            assertThat(row).containsEntry("unit_id", unit).containsEntry("category_id", category)
                .containsEntry("brand_id", brand).containsEntry("for_sale", false);
            assertThat((BigDecimal) row.get("stock")).isZero();
        });
        assertThat(jdbc.queryForObject("select count(*) from warehouse_documents where item_id=?", Long.class, id)).isZero();
        assertThat(jdbc.queryForObject("select count(*) from warehouse_lots where item_id=?", Long.class, id)).isZero();

        long supplier = warehouse.addReference("suppliers", new WarehouseController.Reference("Nhà cung cấp khai báo", null));
        warehouse.receive(id, new WarehouseController.Entry(supplier, BigDecimal.TEN, BigDecimal.valueOf(5000), null), actor);
        assertThat(jdbc.queryForObject("select stock from sale_catalog where id=?", BigDecimal.class, id)).isEqualByComparingTo("10");
        assertThat(jdbc.queryForObject("select count(*) from warehouse_documents where item_id=?", Long.class, id)).isEqualTo(1L);
    }

    @Test
    void receiptsAndIssuesKeepDocumentsAndLotsConsistentWithSales() {
        Principal actor = () -> "warehouse-tester";
        long unit = warehouse.addReference("units", new WarehouseController.Reference("Két thử", null));
        long category = warehouse.addReference("categories", new WarehouseController.Reference("Đồ uống thử", null));
        long supplier = warehouse.addReference("suppliers", new WarehouseController.Reference("Nhà cung cấp thử", null));
        var item = new WarehouseController.Item("Nước thử", unit, category, null, BigDecimal.valueOf(20000), true);
        var price = BigDecimal.valueOf(12000);
        long receipt = warehouse.createProduct(new WarehouseController.NewProduct(item,
            new WarehouseController.Entry(supplier, BigDecimal.valueOf(5), price, BigDecimal.TEN)), actor);
        long id = jdbc.queryForObject("select item_id from warehouse_documents where id=?", Long.class, receipt);
        warehouse.receive(id, new WarehouseController.Entry(supplier, BigDecimal.TEN, price, null), actor);
        long floor = jdbc.queryForObject("insert into floors(code,name) values ('LOT','Tầng kho thử') returning id", Long.class);
        long type = jdbc.queryForObject("insert into room_types(code,name) values ('LOT','Loại phòng thử') returning id", Long.class);
        long room = jdbc.queryForObject("""
            insert into rooms(code,number,floor_id,room_type_id) values ('LOT','901',?,?) returning id
            """, Long.class, floor, type);
        long stay = jdbc.queryForObject("""
            insert into stays(room_id,expected_out,rental_mode,guests,rate_snapshot,actor)
            values (?,now()+interval '1 day','DAY','[]','{}',?) returning id
            """, Long.class, room, actor.getName());
        var keeper = org.springframework.security.authentication.UsernamePasswordAuthenticationToken.authenticated(
            "warehouse-tester", "", List.of(new org.springframework.security.core.authority.SimpleGrantedAuthority("ROLE_WAREHOUSE_KEEPER")));
        warehouse.editItem(id, new WarehouseController.Item("Nước thử", unit, category, null, BigDecimal.ONE,
            true, true, false, BigDecimal.valueOf(5)), keeper);
        assertThat(jdbc.queryForObject("select price from sale_catalog where id=?", BigDecimal.class, id)).isEqualByComparingTo("20000");
        assertThat(warehouse.items("", "PRODUCT", "", category, null, supplier, "INPUT", 0, 30)
            .content()).singleElement().satisfies(row -> {
                assertThat((BigDecimal) row.get("import_price")).isEqualByComparingTo("12000");
                assertThat(row.get("supplier_ids").toString()).contains(Long.toString(supplier));
            });
        long issue = warehouse.issue(id, new WarehouseController.Issue(room, "stock-recipient", BigDecimal.valueOf(6)), actor);
        assertThat(sales.sale(room, "", "PRODUCT", 0, 30).content()).filteredOn(row -> row.get("id").equals(id))
            .singleElement().satisfies(row -> assertThat((BigDecimal) row.get("stock")).isEqualByComparingTo("6"));

        var charge = new StayController.Charge(id, "Nước thử", "Két thử", BigDecimal.valueOf(2), price, UUID.randomUUID(), stay);
        stays.charge(room, charge, actor);
        stays.charge(room, charge, actor);

        assertThat(jdbc.queryForList("select remaining from warehouse_lots where item_id=? order by id", BigDecimal.class, id))
            .isEqualTo(List.of(new BigDecimal("0.000"), new BigDecimal("9.000")));
        assertThat(jdbc.queryForList("select remaining from warehouse_room_lots where item_id=? order by lot_id", BigDecimal.class, id))
            .isEqualTo(List.of(new BigDecimal("3.000"), new BigDecimal("1.000")));
        assertThat(warehouse.inventory(actor).rows()).filteredOn(row -> row.get("id").equals(id)).singleElement()
            .satisfies(row -> assertThat((BigDecimal) row.get("stock")).isEqualByComparingTo("9"));
        assertThat(warehouse.roomInventory(room, actor).rows()).singleElement().satisfies(row -> {
            assertThat(row).containsEntry("room_number", "901");
            assertThat((BigDecimal) row.get("stock")).isEqualByComparingTo("4");
        });
        assertThat(sales.roomStock().products()).filteredOn(row -> row.get("id").equals(id)).singleElement()
            .satisfies(row -> assertThat((BigDecimal) row.get("room_stock_threshold")).isEqualByComparingTo("5"));
        assertThat(sales.roomStock().balances()).filteredOn(row -> row.get("room_id").equals(room) && row.get("item_id").equals(id))
            .singleElement().satisfies(row -> assertThat((BigDecimal) row.get("stock")).isEqualByComparingTo("4"));
        assertThat(jdbc.queryForObject("select unit_price from stay_charges where stay_id=?", BigDecimal.class, stay))
            .isEqualByComparingTo("20000");
        assertThat(warehouse.items("nuoc thu", "PRODUCT", "YES", category, 0, 30).content()).hasSize(1);
        assertThat(warehouse.documents("OUT", "quay thu", 0, 30).content()).singleElement().satisfies(row ->
            assertThat(row).containsEntry("id", issue).containsEntry("actor", actor.getName()).containsEntry("room_name", "901").containsKey("recorded_at"));
        assertThat(warehouse.issueRecipients()).anySatisfy(recipient ->
            assertThat(recipient).containsEntry("username", "stock-recipient").containsEntry("name", "Quầy thử").containsEntry("department", "Bộ phận kho thử"));
        assertThat(warehouse.roomTopUp(id, room).needed()).isEqualByComparingTo("1");
        long topUp = warehouse.issue(id, new WarehouseController.Issue(room, "stock-recipient", BigDecimal.ONE, unit, true), actor);
        assertThat(jdbc.queryForMap("select recipient,recipient_username,recipient_department from warehouse_documents where id=?", topUp))
            .containsEntry("recipient", "Quầy thử").containsEntry("recipient_username", "stock-recipient").containsEntry("recipient_department", "Bộ phận kho thử");
        assertThat(warehouse.roomTopUp(id, room).needed()).isZero();
        assertThatThrownBy(() -> warehouse.issue(id, new WarehouseController.Issue(room, "stock-recipient", BigDecimal.ONE, unit, true), actor))
            .isInstanceOf(ResponseStatusException.class).hasMessageContaining("tính lại");
        assertThatThrownBy(() -> warehouse.issue(id, new WarehouseController.Issue(room, "stock-recipient", BigDecimal.TEN), actor))
            .isInstanceOf(ResponseStatusException.class).hasMessageContaining("vượt tồn");
        assertThat(jdbc.queryForObject("select count(*) from warehouse_documents where item_id=?", Long.class, id))
            .isEqualTo(4L);
    }

    @Test
    void convertsPackageMovementsAndKeepsTheVoucherUnit() {
        Principal actor = () -> "warehouse-tester";
        long box = warehouse.addReference("units", new WarehouseController.Reference("Thùng 24", null, "QA-24", null, null));
        long bottle = warehouse.addReference("units", new WarehouseController.Reference("Chai", null, "QA-CHAI24",
            box, BigDecimal.valueOf(24)));
        long otherBox = warehouse.addReference("units", new WarehouseController.Reference("Thùng 20", null, "QA-20", null, null));
        warehouse.addReference("units", new WarehouseController.Reference("Chai", null, "QA-CHAI20", otherBox, BigDecimal.valueOf(20)));
        long supplier = warehouse.addReference("suppliers", new WarehouseController.Reference("Nhà cung cấp quy đổi", null));
        var item = new WarehouseController.Item("Nước suối thử", box, null, null, BigDecimal.valueOf(5000), true);
        long receipt = warehouse.createProduct(new WarehouseController.NewProduct(item,
            new WarehouseController.Entry(supplier, BigDecimal.valueOf(2), BigDecimal.valueOf(120000), null, box)), actor);
        var document = jdbc.queryForMap("select * from warehouse_documents where id=?", receipt);
        long product = (Long) document.get("item_id");
        assertThat(document).containsEntry("unit", "Thùng 24").containsEntry("stock_unit", "Chai");
        assertThat((BigDecimal) document.get("quantity")).isEqualByComparingTo("2");
        assertThat((BigDecimal) document.get("stock_quantity")).isEqualByComparingTo("48");
        assertThat(jdbc.queryForObject("select unit_id from sale_catalog where id=?", Long.class, product)).isEqualTo(bottle);

        long floor = jdbc.queryForObject("insert into floors(code,name) values ('CONV','Tầng quy đổi') returning id", Long.class);
        long type = jdbc.queryForObject("insert into room_types(code,name) values ('CONV','Phòng quy đổi') returning id", Long.class);
        long room = jdbc.queryForObject("""
            insert into rooms(code,number,floor_id,room_type_id) values ('CONV','902',?,?) returning id
            """, Long.class, floor, type);
        warehouse.issue(product, new WarehouseController.Issue(room, "stock-recipient", BigDecimal.ONE, box), actor);
        warehouse.issue(product, new WarehouseController.Issue(room, "stock-recipient", BigDecimal.ONE, bottle), actor);
        assertThat(warehouse.roomInventory(room, actor).rows()).singleElement()
            .satisfies(row -> assertThat((BigDecimal) row.get("stock")).isEqualByComparingTo("25"));
        assertThat(jdbc.queryForObject("select stock from sale_catalog where id=?", BigDecimal.class, product))
            .isEqualByComparingTo("23");
        assertThatThrownBy(() -> warehouse.issue(product, new WarehouseController.Issue(room, "stock-recipient", BigDecimal.ONE, otherBox), actor))
            .isInstanceOf(ResponseStatusException.class).hasMessageContaining("không quy đổi");
    }
}
