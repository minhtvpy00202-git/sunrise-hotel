package com.minhtv.sunrise_hotel.room;

import java.math.BigDecimal;
import java.util.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.transaction.annotation.Transactional;

@RestController
@RequestMapping("/api/v1")
public class SaleCatalogController {
    private final JdbcTemplate jdbc;
    public SaleCatalogController(JdbcTemplate jdbc) { this.jdbc=jdbc; }
    public record Item(@NotBlank @Size(max=200) String name, @NotBlank @Size(max=40) String unit,
        @NotNull @Pattern(regexp="PRODUCT|SERVICE") String kind,
        @NotNull @DecimalMin("0") @Digits(integer=15,fraction=0) BigDecimal price,
        boolean forSale, @DecimalMin("0") @Digits(integer=9,fraction=3) BigDecimal stock) {}
    @GetMapping({"/reception/catalog", "/reception/rooms/{roomId}/catalog"})
    public RoomCatalogController.CatalogPage<Map<String,Object>> sale(
            @PathVariable(required=false) Long roomId,
            @RequestParam(defaultValue="") String query, @RequestParam(defaultValue="") String kind,
            @RequestParam(defaultValue="0") int page,
            @RequestParam(defaultValue="30") @Min(1) @Max(200) int size) {
        var rows = jdbc.queryForList("""
            select i.id,i.name,coalesce(u.name,i.unit) as unit,i.kind,i.price,
                case when cast(? as bigint) is null then i.stock else coalesce(position.stock,0) end as stock,
                i.room_stock_threshold
            from sale_catalog i left join warehouse_references u on u.id=i.unit_id
            left join (
                select item_id,sum(remaining) as stock from warehouse_room_lots where room_id=? and remaining>0 group by item_id
            ) position on position.item_id=i.id
            where i.for_sale and not i.archived and (i.kind='SERVICE' or i.sold_in_room)
                and i.kind=coalesce(nullif(?,''),i.kind)
                and strpos(translate(regexp_replace(normalize(lower(i.name), NFD), '[̀-ͯ]', '', 'g'), 'đ', 'd'),?)>0
            order by i.name,i.id limit ? offset ?
            """, roomId, roomId, kind, query, size + 1, Math.max(0L, (long) page * size));
        return new RoomCatalogController.CatalogPage<>(rows.size() > size ? rows.subList(0, size) : rows, rows.size() > size);
    }

    public record RoomStock(List<Map<String,Object>> rooms, List<Map<String,Object>> products,
        List<Map<String,Object>> balances) {}

    @GetMapping("/reception/room-stock")
    @Transactional(readOnly=true, isolation=org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    public RoomStock roomStock() {
        return new RoomStock(
            jdbc.queryForList("""
                select r.id,r.number,f.name as floor from rooms r join floors f on f.id=r.floor_id
                where r.active order by f.sort_order,f.id,r.number,r.id
                """),
            jdbc.queryForList("""
                select i.id,i.name,coalesce(u.name,i.unit) as unit,i.room_stock_threshold
                from sale_catalog i left join warehouse_references u on u.id=i.unit_id
                where i.kind='PRODUCT' and i.sold_in_room and not i.archived order by lower(i.name),i.id
                """),
            jdbc.queryForList("""
                select l.room_id,l.item_id,sum(l.remaining) as stock from warehouse_room_lots l
                join sale_catalog i on i.id=l.item_id join rooms r on r.id=l.room_id
                where l.remaining>0 and r.active and i.sold_in_room and not i.archived
                group by l.room_id,l.item_id
                """));
    }

    @GetMapping("/warehouse/catalog")
    public List<Map<String,Object>> all(@RequestParam(defaultValue="0") int page) {
        return jdbc.queryForList("""
            select id,name,unit,kind,price,for_sale,stock from sale_catalog where not archived order by id desc limit 30 offset ?
            """, Math.max(0L, (long) page * 30));
    }
    @PostMapping("/warehouse/catalog")
    @Transactional
    public void create(@Valid @RequestBody Item item, java.security.Principal actor) {
        if (item.kind().equals("PRODUCT") && item.stock() == null) {
            throw new org.springframework.web.server.ResponseStatusException(
                org.springframework.http.HttpStatus.BAD_REQUEST, "Hàng hóa cần số lượng nhập");
        }
        jdbc.update("insert into sale_catalog(name,unit,kind,price,for_sale,stock,created_by,sold_in_room) values (?,?,?,?,?,?,?,?)",
            item.name().trim(), item.unit().trim(), item.kind(), WarehouseController.salePrice(item.price(), BigDecimal.ZERO, item.kind(), actor), item.forSale(), item.kind().equals("SERVICE") ? BigDecimal.ZERO : item.stock(), actor.getName(), item.kind().equals("PRODUCT") && item.forSale());
    }
}
