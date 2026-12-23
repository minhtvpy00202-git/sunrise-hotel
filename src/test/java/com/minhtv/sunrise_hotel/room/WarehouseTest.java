package com.minhtv.sunrise_hotel.room;

import java.math.BigDecimal;
import java.security.Principal;
import java.util.List;
import java.util.UUID;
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
        long issue = warehouse.issue(id, new WarehouseController.Issue(room, "Quầy thử", BigDecimal.valueOf(6)), actor);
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
        assertThat(warehouse.items("nuoc thu", "PRODUCT", "YES", category, 0, 30).content()).hasSize(1);
        assertThat(warehouse.documents("OUT", "quay thu", 0, 30).content()).singleElement().satisfies(row ->
            assertThat(row).containsEntry("id", issue).containsEntry("actor", actor.getName()).containsEntry("room_name", "901").containsKey("recorded_at"));
        assertThatThrownBy(() -> warehouse.issue(id, new WarehouseController.Issue(room, "Quầy thử", BigDecimal.TEN), actor))
            .isInstanceOf(ResponseStatusException.class).hasMessageContaining("vượt tồn");
        assertThat(jdbc.queryForObject("select count(*) from warehouse_documents where item_id=?", Long.class, id))
            .isEqualTo(3L);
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
        warehouse.issue(product, new WarehouseController.Issue(room, "Lễ tân", BigDecimal.ONE, box), actor);
        warehouse.issue(product, new WarehouseController.Issue(room, "Lễ tân", BigDecimal.ONE, bottle), actor);
        assertThat(warehouse.roomInventory(room, actor).rows()).singleElement()
            .satisfies(row -> assertThat((BigDecimal) row.get("stock")).isEqualByComparingTo("25"));
        assertThat(jdbc.queryForObject("select stock from sale_catalog where id=?", BigDecimal.class, product))
            .isEqualByComparingTo("23");
        assertThatThrownBy(() -> warehouse.issue(product, new WarehouseController.Issue(room, "Lễ tân", BigDecimal.ONE, otherBox), actor))
            .isInstanceOf(ResponseStatusException.class).hasMessageContaining("không quy đổi");
    }
}
