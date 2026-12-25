package com.minhtv.sunrise_hotel.room;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.security.Principal;
import java.time.Instant;
import java.util.*;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/warehouse")
public class WarehouseController {
    private static final String ITEM_FIELDS = """
        select i.id,i.name,i.kind,i.price,i.for_sale,i.sold_in_room,i.production_output,i.room_stock_threshold,%s,i.unit_id,i.category_id,i.brand_id,
            coalesce(u.name,i.unit) as unit,c.name as category,b.name as brand
        from sale_catalog i left join warehouse_references u on u.id=i.unit_id
            left join warehouse_references c on c.id=i.category_id left join warehouse_references b on b.id=i.brand_id
        """;
    private static final String WAREHOUSE_ITEMS = ITEM_FIELDS.formatted("i.stock");
    private static final String ISSUE_RECIPIENTS = """
        select u.username,coalesce(nullif(btrim(p.full_name),''),u.username) as name,d.name as department
        from app_users u left join account_profiles p on p.username=u.username
        left join employee_departments d on d.id=p.department_id
        where u.enabled and exists (select 1 from app_user_roles roles
            where roles.username=u.username and roles.role_code in ('RECEPTIONIST','HOUSEKEEPING','MANAGER','OWNER'))
        """;
    private final JdbcTemplate jdbc;

    public WarehouseController(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public record Reference(@NotBlank @Size(max=200) String name, @Size(max=200) String contact,
        @Size(max=40) String code, @Positive Long parentId,
        @DecimalMin("0.000001") @Digits(integer=9,fraction=6) BigDecimal conversion,
        @Pattern(regexp="(?:0[0-9]{0,10})?", message="Số điện thoại phải bắt đầu bằng 0 và tối đa 11 chữ số.") String phone) {
        public Reference(String name, String contact, String code, Long parentId, BigDecimal conversion) {
            this(name, contact, code, parentId, conversion, null);
        }
        public Reference(String name, String contact) { this(name, contact, null, null, null); }
    }
    public record Item(@NotBlank @Size(max=200) String name, @NotNull @Positive Long unitId,
        @Positive Long categoryId, @Positive Long brandId,
        @NotNull @DecimalMin("0") @Digits(integer=15,fraction=0) BigDecimal price, Boolean forSale,
        Boolean soldInRoom, Boolean productionOutput,
        @DecimalMin("0") @Digits(integer=9,fraction=3) BigDecimal roomStockThreshold) {
        public Item(String name, Long unitId, Long categoryId, Long brandId, BigDecimal price, Boolean forSale) {
            this(name, unitId, categoryId, brandId, price, forSale, null, null, null);
        }
    }
    public record ProductDefinition(@NotBlank @Size(max=200) String name, @NotNull @Positive Long unitId,
        @NotNull @Positive Long categoryId, @Positive Long brandId, Boolean productionOutput, Boolean soldInRoom,
        @DecimalMin("0") @Digits(integer=9,fraction=3) BigDecimal roomStockThreshold) {
        public ProductDefinition(String name, Long unitId, Long categoryId, Long brandId) {
            this(name, unitId, categoryId, brandId, false, false, null);
        }
    }
    public record Entry(@NotNull @Positive Long supplierId,
        @NotNull @DecimalMin("0.001") @Digits(integer=9,fraction=3) BigDecimal quantity,
        @NotNull @DecimalMin("0") @Digits(integer=15,fraction=0) BigDecimal unitPrice,
        @DecimalMin("0") @DecimalMax("100") @Digits(integer=3,fraction=2) BigDecimal vatPercent, @Positive Long unitId) {
        public Entry(Long supplierId, BigDecimal quantity, BigDecimal unitPrice, BigDecimal vatPercent) {
            this(supplierId, quantity, unitPrice, vatPercent, null);
        }
    }
    public record NewProduct(@NotNull @Valid Item item, @NotNull @Valid Entry entry) {}
    public record Issue(@Positive Long roomId, @NotBlank @Size(max=100) String recipient,
        @NotNull @DecimalMin("0.001") @Digits(integer=9,fraction=3) BigDecimal quantity, @Positive Long unitId,
        boolean fillThreshold) {
        public Issue(Long roomId, String recipient, BigDecimal quantity, Long unitId) {
            this(roomId, recipient, quantity, unitId, false);
        }
        public Issue(Long roomId, String recipient, BigDecimal quantity) { this(roomId, recipient, quantity, null, false); }
    }
    public record ReceiptLine(@NotNull @Positive Long itemId,
        @NotNull @DecimalMin("0.001") @Digits(integer=9,fraction=3) BigDecimal quantity,
        @NotNull @DecimalMin("0") @Digits(integer=15,fraction=0) BigDecimal unitPrice,
        @DecimalMin("0") @DecimalMax("100") @Digits(integer=3,fraction=2) BigDecimal vatPercent, @Positive Long unitId) {}
    public record IssueLine(@NotNull @Positive Long itemId,
        @NotNull @DecimalMin("0.001") @Digits(integer=9,fraction=3) BigDecimal quantity,
        @Positive Long unitId, boolean fillThreshold) {}
    public record ReceiptVoucher(@NotNull @Positive Long supplierId,
        @NotEmpty @Size(max=100) List<@NotNull @Valid ReceiptLine> lines) {}
    public record IssueVoucher(@Positive Long roomId, @NotBlank @Size(max=100) String recipient,
        @NotEmpty @Size(max=100) List<@NotNull @Valid IssueLine> lines) {}
    public record RoomTopUp(BigDecimal needed, BigDecimal warehouseStock) {}
    private record StockAmount(String unit, BigDecimal quantity) {}
    public record Inventory(Instant at, String actor, List<Map<String,Object>> rows) {}

    @GetMapping("/rooms")
    public List<Map<String,Object>> rooms() {
        return jdbc.queryForList("select id,number,active from rooms order by number,id");
    }

    @GetMapping("/issue-recipients")
    public List<Map<String,Object>> issueRecipients() {
        return jdbc.queryForList(ISSUE_RECIPIENTS + " order by lower(coalesce(p.full_name,u.username)),u.username");
    }

    @GetMapping("/items/{id}/room-top-up")
    public RoomTopUp roomTopUp(@PathVariable long id, @RequestParam @Positive long roomId) {
        var rows = jdbc.queryForList("""
            select i.stock, greatest(i.room_stock_threshold - %s, 0) as needed
            from sale_catalog i join rooms r on r.id=? and r.active
            where i.id=? and i.kind='PRODUCT' and i.sold_in_room and not i.archived
            """.formatted(roomBalanceSql("r.id", "i.id")), roomId, id);
        if (rows.isEmpty()) throw missing();
        var row = rows.getFirst();
        return new RoomTopUp((BigDecimal) row.get("needed"), stock(row));
    }

    private static String roomBalanceSql(String roomId, String itemId) {
        return """
            (select coalesce(sum(l.remaining),0) from warehouse_room_lots l
             where l.room_id=%s and l.item_id=%s and l.remaining>0)
            """.formatted(roomId, itemId);
    }

    @GetMapping("/product-options")
    public List<Map<String,Object>> productOptions() {
        return jdbc.queryForList(WAREHOUSE_ITEMS + " where i.kind='PRODUCT' and not i.archived order by lower(i.name),i.id");
    }

    @GetMapping("/references")
    public List<Map<String,Object>> references() {
        return jdbc.queryForList("select id,kind,name,contact,code,parent_id,conversion,phone from warehouse_references order by lower(name),id");
    }

    @PostMapping("/references/{kind}")
    @Transactional
    public Long addReference(@PathVariable String kind, @Valid @RequestBody Reference input) {
        referenceKind(kind);
        validateReference(kind, null, input);
        String code = input.code() == null || input.code().isBlank() ? null : input.code().strip();
        if ("units".equals(kind) && code == null) {
            do {
                code = jdbc.queryForObject("select 'DVT' || nextval('warehouse_unit_code_seq')", String.class);
            } while (Boolean.TRUE.equals(jdbc.queryForObject(
                "select exists(select 1 from warehouse_references where lower(code)=lower(?))", Boolean.class, code)));
        }
        return jdbc.queryForObject("""
            insert into warehouse_references(kind,name,contact,code,parent_id,conversion,phone) values (?,?,?,?,?,?,nullif(?,'')) returning id
            """, Long.class, kind, input.name().strip(), input.contact(), code, input.parentId(), input.conversion(), input.phone());
    }

    @PutMapping("/references/{kind}/{id}")
    @Transactional
    public void editReference(@PathVariable String kind, @PathVariable long id, @Valid @RequestBody Reference input) {
        referenceKind(kind);
        validateReference(kind, id, input);
        lockReference(id, kind, true);
        String code = input.code() == null || input.code().isBlank() ? null : input.code().strip();
        jdbc.update("""
            update warehouse_references set name=?,contact=?,code=coalesce(?,code),parent_id=?,conversion=?,phone=nullif(?,'') where id=?
            """, input.name().strip(), input.contact(), code, input.parentId(), input.conversion(), input.phone(), id);
    }

    @DeleteMapping("/references/{kind}/{id}")
    public void deleteReference(@PathVariable String kind, @PathVariable long id) {
        try {
            if (jdbc.update("delete from warehouse_references where id=? and kind=?", id, referenceKind(kind)) == 0) throw missing();
        } catch (DataIntegrityViolationException inUse) {
            throw conflict("Danh mục đang được sử dụng.");
        }
    }

    public RoomCatalogController.CatalogPage<Map<String,Object>> items(String query, String kind, String sale,
            Long categoryId, int page, int size) {
        return items(query, kind, sale, categoryId, null, null, "", page, size);
    }

    @GetMapping("/items")
    public RoomCatalogController.CatalogPage<Map<String,Object>> items(@RequestParam(defaultValue="") String query,
            @RequestParam(defaultValue="") @Pattern(regexp="|PRODUCT|SERVICE") String kind,
            @RequestParam(defaultValue="") @Pattern(regexp="|YES|NO") String sale,
            @RequestParam(required=false) Long categoryId, @RequestParam(required=false) Long brandId,
            @RequestParam(required=false) Long supplierId,
            @RequestParam(defaultValue="") @Pattern(regexp="|INPUT|OUTPUT") String use,
            @RequestParam(defaultValue="0") @Min(0) int page,
            @RequestParam(defaultValue="30") @Min(1) @Max(200) int size) {
        var rows = jdbc.queryForList("""
            select matched.*, recent.unit_price as import_price,recent.unit as import_unit,
                (select coalesce(json_agg(distinct d.supplier_id),'[]')::text from warehouse_documents d
                    where d.item_id=matched.id and d.kind='IN' and d.supplier_id is not null) as supplier_ids
            from (
            """ + WAREHOUSE_ITEMS + """
            where not i.archived and i.kind=coalesce(nullif(?,''),i.kind)
                and case ? when 'YES' then i.for_sale when 'NO' then not i.for_sale else true end
                and case ? when 'INPUT' then not i.production_output when 'OUTPUT' then i.production_output else true end
                and (cast(? as bigint) is null or i.category_id=?)
                and (cast(? as bigint) is null or i.brand_id=?)
                and (cast(? as bigint) is null or exists (select 1 from warehouse_documents d
                    where d.item_id=i.id and d.kind='IN' and d.supplier_id=?))
                and strpos(employee_search_normalize(concat_ws(' ',i.name,coalesce(u.name,i.unit),c.name,b.name)),
                    employee_search_normalize(?))>0
            order by lower(i.name),i.id limit ? offset ?
            ) matched
            left join lateral (select unit_price,unit from warehouse_documents d where d.item_id=matched.id
                and d.kind='IN' order by id desc limit 1) recent on true
            order by lower(matched.name),matched.id
            """, kind, sale, use, categoryId, categoryId, brandId, brandId, supplierId, supplierId, query.strip(),
            size + 1, (long) page * size);
        return page(rows, size);
    }

    @PostMapping("/product-definitions")
    @Transactional
    public Long defineProduct(@Valid @RequestBody ProductDefinition input, Principal actor) {
        lockReference(input.unitId(), "units", false);
        if (Boolean.TRUE.equals(jdbc.queryForObject(
                "select exists(select 1 from warehouse_references where parent_id=?)", Boolean.class, input.unitId()))) {
            throw bad("Hãy chọn đơn vị lẻ để theo dõi tồn kho.");
        }
        long id = createItem(new Item(input.name(), input.unitId(), input.categoryId(), input.brandId(),
            BigDecimal.ZERO, false), "PRODUCT", actor);
        boolean roomSale = Boolean.TRUE.equals(input.soldInRoom());
        boolean output = Boolean.TRUE.equals(input.productionOutput());
        if (roomSale && output) throw bad("Hàng sản xuất và hàng bán theo phòng phải được phân loại riêng.");
        jdbc.update("update sale_catalog set production_output=?,sold_in_room=?,room_stock_threshold=? where id=?",
            output, roomSale, roomSale ? Objects.requireNonNullElse(input.roomStockThreshold(), BigDecimal.ZERO) : BigDecimal.ZERO, id);
        return id;
    }

    @PostMapping("/products")
    @Transactional
    public Long createProduct(@Valid @RequestBody NewProduct input, Principal actor) {
        var item = input.item();
        var entry = input.entry();
        var children = jdbc.queryForList("select id from warehouse_references where kind='units' and parent_id=? order by id",
            Long.class, item.unitId());
        if (!children.isEmpty()) {
            Long selected = entry.unitId();
            if (children.size() > 1 && (selected == null || !children.contains(selected))) {
                throw bad("Đơn vị cha có nhiều quy cách. Hãy chọn đơn vị con dùng để theo dõi tồn.");
            }
            Long stockUnit = children.size() == 1 ? children.getFirst() : selected;
            if (entry.unitId() == null) {
                entry = new Entry(entry.supplierId(), entry.quantity(), entry.unitPrice(), entry.vatPercent(), item.unitId());
            }
            item = new Item(item.name(), stockUnit, item.categoryId(), item.brandId(), item.price(), item.forSale());
        }
        long id = createItem(item, "PRODUCT", actor);
        return receive(id, entry, actor);
    }

    @PostMapping("/services")
    @Transactional
    public Long createService(@Valid @RequestBody Item input, Principal actor) {
        return createItem(input, "SERVICE", actor);
    }

    private long createItem(Item input, String kind, Principal actor) {
        var unit = validateItem(input);
        return jdbc.queryForObject("""
            insert into sale_catalog(name,unit,unit_id,category_id,brand_id,kind,price,for_sale,created_by,sold_in_room)
            values (?,?,?,?,?,?,?,?,?,?) returning id
            """, Long.class, input.name().strip(), unit, input.unitId(), input.categoryId(), input.brandId(),
            kind, salePrice(input.price(), BigDecimal.ZERO, kind, actor), Boolean.TRUE.equals(input.forSale()), actor.getName(),
            kind.equals("PRODUCT") && Boolean.TRUE.equals(input.forSale()));
    }

    @PutMapping("/items/{id}")
    @Transactional
    public void editItem(@PathVariable long id, @Valid @RequestBody Item input, Principal actor) {
        var row = lockItem(id);
        if ("PRODUCT".equals(row.get("kind")) && hasStock(row) && row.get("unit_id") != null
                && !Objects.equals(row.get("unit_id"), input.unitId())) {
            throw conflict("Hàng còn tồn trong kho hoặc tại phòng. Không thể đổi đơn vị tính.");
        }
        var unit = validateItem(input);
        String kind = (String) row.get("kind");
        boolean goods = kind.equals("PRODUCT");
        boolean roomSale = goods && (input.soldInRoom() == null ? Boolean.TRUE.equals(row.get("sold_in_room")) : input.soldInRoom());
        boolean output = goods && (input.productionOutput() == null ? Boolean.TRUE.equals(row.get("production_output")) : input.productionOutput());
        if (roomSale && output) throw bad("Hàng sản xuất và hàng bán theo phòng phải được phân loại riêng.");
        if (!roomSale && Boolean.TRUE.equals(row.get("sold_in_room")) && Boolean.TRUE.equals(jdbc.queryForObject(
                "select exists(select 1 from warehouse_room_lots where item_id=? and remaining>0)", Boolean.class, id))) {
            throw conflict("Hàng vẫn còn tồn tại phòng.");
        }
        var threshold = roomSale ? Objects.requireNonNullElse(input.roomStockThreshold(), (BigDecimal) row.get("room_stock_threshold")) : BigDecimal.ZERO;
        jdbc.update("""
            update sale_catalog set name=?,unit=?,unit_id=?,category_id=?,brand_id=?,price=?,for_sale=?,
                sold_in_room=?,production_output=?,room_stock_threshold=? where id=?
            """, input.name().strip(), unit, input.unitId(), input.categoryId(), input.brandId(),
            salePrice(input.price(), (BigDecimal) row.get("price"), kind, actor),
            Boolean.TRUE.equals(input.forSale()) && (!goods || roomSale), roomSale, output, threshold, id);
    }

    static BigDecimal salePrice(BigDecimal requested, BigDecimal current, String kind, Principal actor) {
        if (kind.equals("PRODUCT") && actor instanceof org.springframework.security.core.Authentication auth
                && auth.getAuthorities().stream().noneMatch(role -> role.getAuthority().equals("ROLE_OWNER"))) {
            return current;
        }
        return requested;
    }

    @DeleteMapping("/items/{id}")
    @Transactional
    public void archiveItem(@PathVariable long id) {
        if (hasStock(lockItem(id))) throw conflict("Hàng còn tồn trong kho hoặc tại phòng. Không thể xóa.");
        jdbc.update("update sale_catalog set archived=true,for_sale=false where id=?", id);
    }

    @PostMapping("/vouchers/receive")
    @Transactional
    public Long receiveVoucher(@Valid @RequestBody ReceiptVoucher input, Principal actor) {
        lockVoucherProducts(input.lines().stream().map(ReceiptLine::itemId).toList());
        Long voucher = null;
        for (var line : input.lines()) {
            long id = receive(line.itemId(), new Entry(input.supplierId(), line.quantity(), line.unitPrice(),
                line.vatPercent(), line.unitId()), actor);
            voucher = attachLine(voucher, id);
        }
        return voucher;
    }

    @PostMapping("/vouchers/issue")
    @Transactional
    public Long issueVoucher(@Valid @RequestBody IssueVoucher input, Principal actor) {
        if (input.roomId() != null && jdbc.queryForList(
                "select id from rooms where id=? and active for share", Long.class, input.roomId()).isEmpty()) {
            throw bad("Phòng nhận hàng không còn hoạt động.");
        }
        var products = lockVoucherProducts(input.lines().stream().map(IssueLine::itemId).toList());
        Long voucher = null;
        for (var line : input.lines()) {
            Long room = Boolean.TRUE.equals(products.get(line.itemId()).get("sold_in_room")) ? input.roomId() : null;
            long id = issue(line.itemId(), new Issue(room, input.recipient(), line.quantity(),
                line.unitId(), line.fillThreshold()), actor);
            voucher = attachLine(voucher, id);
        }
        return voucher;
    }

    private Map<Long, Map<String,Object>> lockVoucherProducts(List<Long> ids) {
        if (new HashSet<>(ids).size() != ids.size()) throw bad("Mỗi mặt hàng chỉ xuất hiện một lần trên phiếu.");
        var products = new HashMap<Long, Map<String,Object>>();
        for (Long id : ids.stream().sorted().toList()) products.put(id, lockProduct(id));
        return products;
    }

    private long attachLine(Long voucher, long line) {
        if (voucher == null) return line;
        jdbc.update("update warehouse_documents set voucher_id=? where id=?", voucher, line);
        return voucher;
    }

    @GetMapping("/documents/{id}/lines")
    public List<Map<String,Object>> documentLines(@PathVariable long id) {
        var lines = jdbc.queryForList("""
            select * from warehouse_documents where (id=? and voucher_id is null) or voucher_id=? order by id
            """, id, id);
        if (lines.isEmpty()) throw missing();
        return lines;
    }

    @PostMapping("/items/{id}/receive")
    @Transactional
    public Long receive(@PathVariable long id, @Valid @RequestBody Entry input, Principal actor) {
        var row = lockProduct(id);
        var supplier = lockReference(input.supplierId(), "suppliers", false);
        var moved = stockAmount(row, input.unitId(), input.quantity());
        var updated = stock(row).add(moved.quantity());
        if (updated.compareTo(new BigDecimal("999999999.999")) > 0) throw conflict("Số lượng vượt mức tồn tối đa.");
        long document = document("IN", row, input.quantity(), input.unitPrice(), input.vatPercent(),
            input.supplierId(), supplier, null, moved, actor);
        jdbc.update("insert into warehouse_lots(item_id,document_id,remaining) values (?,?,?)", id, document, moved.quantity());
        jdbc.update("update sale_catalog set stock=? where id=?", updated, id);
        return document;
    }

    @PostMapping("/items/{id}/issue")
    @Transactional
    public Long issue(@PathVariable long id, @Valid @RequestBody Issue input, Principal actor) {
        var rooms = input.roomId() == null ? List.<String>of()
            : jdbc.queryForList("select number from rooms where id=? and active for share", String.class, input.roomId());
        if (input.roomId() != null && rooms.isEmpty()) throw bad("Phòng nhận hàng không còn hoạt động.");
        var row = lockProduct(id);
        if (Boolean.TRUE.equals(row.get("sold_in_room")) != (input.roomId() != null)) {
            throw bad(Boolean.TRUE.equals(row.get("sold_in_room")) ? "Hãy chọn phòng nhận hàng." : "Mặt hàng này không xuất vào phòng để bán.");
        }
        var moved = stockAmount(row, input.unitId(), input.quantity());
        if (stock(row).compareTo(moved.quantity()) < 0) throw conflict("Số lượng xuất vượt tồn kho.");
        if (input.fillThreshold()) {
            if (input.roomId() == null) throw bad("Hãy chọn phòng nhận hàng để xuất đủ ngưỡng.");
            var balance = jdbc.queryForObject("select " + roomBalanceSql("?", "?"), BigDecimal.class, input.roomId(), id);
            var needed = ((BigDecimal) row.get("room_stock_threshold")).subtract(balance).max(BigDecimal.ZERO);
            if (needed.compareTo(moved.quantity()) != 0) {
                throw conflict("Tồn phòng hoặc ngưỡng đã thay đổi. Hãy bấm Xuất đủ ngưỡng để tính lại.");
            }
        }
        String username = input.recipient().strip();
        var recipients = jdbc.queryForList(ISSUE_RECIPIENTS + " and u.username=? for share of u", username);
        if (recipients.isEmpty()) throw bad("Tài khoản người nhận không còn hợp lệ.");
        String recipient = (String) recipients.getFirst().get("name");
        long document = document("OUT", row, input.quantity(), null, null, null, null, recipient, moved, actor);
        jdbc.update("update warehouse_documents set recipient_username=?,recipient_department=? where id=?",
            username, recipients.getFirst().get("department"), document);
        if (input.roomId() != null) {
            jdbc.update("update warehouse_documents set room_id=?,room_name=? where id=?", input.roomId(), rooms.getFirst(), document);
            // Reserve the same FIFO slices that the warehouse decrement trigger will remove.
            jdbc.update("""
                with slices as (
                    select id,item_id,least(remaining,? - coalesce(sum(remaining) over (
                        order by id rows between unbounded preceding and 1 preceding),0)) as amount
                    from warehouse_lots where item_id=? and remaining>0
                )
                insert into warehouse_room_lots(room_id,lot_id,item_id,remaining)
                select ?,id,item_id,amount from slices where amount>0
                on conflict(room_id,lot_id) do update set remaining=warehouse_room_lots.remaining+excluded.remaining
                """, moved.quantity(), id, input.roomId());
        }
        jdbc.update("update sale_catalog set stock=stock-? where id=?", moved.quantity(), id);
        return document;
    }

    @GetMapping("/documents")
    public RoomCatalogController.CatalogPage<Map<String,Object>> documents(
            @RequestParam(defaultValue="") @Pattern(regexp="|IN|OUT") String kind,
            @RequestParam(defaultValue="") String query, @RequestParam(defaultValue="0") @Min(0) int page,
            @RequestParam(defaultValue="30") @Min(1) @Max(200) int size) {
        var rows = jdbc.queryForList("""
            select head.*, lines.item_names, lines.line_count, coalesce(lines.receiving_room,head.room_name) as receiving_room
            from warehouse_documents head
            cross join lateral (
                select string_agg(line.item_name, ', ' order by line.id) as item_names,
                    count(*) as line_count,max(line.room_name) as receiving_room
                from warehouse_documents line where line.id=head.id or line.voucher_id=head.id
            ) lines
            where head.voucher_id is null and head.kind=coalesce(nullif(?,''),head.kind)
                and strpos(employee_search_normalize(concat_ws(' ',head.id,lines.item_names,head.actor,
                    head.supplier,head.recipient,head.recipient_username,head.recipient_department,lines.receiving_room)),employee_search_normalize(?))>0
            order by head.id desc limit ? offset ?
            """, kind, query.strip(), size + 1, (long) page * size);
        return page(rows, size);
    }

    @GetMapping("/inventory")
    @Transactional(readOnly=true, isolation=Isolation.REPEATABLE_READ)
    public Inventory inventory(Principal actor) {
        var at = jdbc.queryForObject("select transaction_timestamp()", java.sql.Timestamp.class).toInstant();
        return new Inventory(at, actor.getName(), jdbc.queryForList(WAREHOUSE_ITEMS + """
            where i.kind='PRODUCT' and not i.archived and i.stock>0 order by lower(i.name),i.id
            """));
    }

    @GetMapping("/inventory/rooms")
    @Transactional(readOnly=true, isolation=Isolation.REPEATABLE_READ)
    public Inventory roomInventory(@RequestParam(required=false) Long roomId, Principal actor) {
        var at = jdbc.queryForObject("select transaction_timestamp()", java.sql.Timestamp.class).toInstant();
        return new Inventory(at, actor.getName(), jdbc.queryForList(ITEM_FIELDS.formatted(
            "position.stock,position.room_id,position.room_number") + """
            join (
                select l.item_id,r.id as room_id,r.number as room_number,sum(l.remaining) as stock
                from warehouse_room_lots l join rooms r on r.id=l.room_id
                where l.remaining>0 and (cast(? as bigint) is null or l.room_id=?)
                group by l.item_id,r.id,r.number
            ) position on position.item_id=i.id
            order by position.room_number, lower(i.name),i.id
            """, roomId, roomId));
    }

    private boolean hasStock(Map<String,Object> row) {
        return stock(row).signum() > 0 || Boolean.TRUE.equals(jdbc.queryForObject(
            "select exists(select 1 from warehouse_room_lots where item_id=? and remaining>0)", Boolean.class, row.get("id")));
    }

    private long document(String kind, Map<String,Object> item, BigDecimal quantity, BigDecimal price, BigDecimal vat,
            Long supplierId, String supplier, String recipient, StockAmount moved, Principal actor) {
        return jdbc.queryForObject("""
            insert into warehouse_documents(kind,item_id,item_name,unit,category,brand,quantity,unit_price,vat_percent,
                supplier_id,supplier,recipient,stock_quantity,stock_unit,actor) values (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) returning id
            """, Long.class, kind, item.get("id"), item.get("name"), moved.unit(), item.get("category"),
            item.get("brand"), quantity, price, vat, supplierId, supplier, recipient, moved.quantity(), item.get("unit"), actor.getName());
    }

    private String validateItem(Item item) {
        var unit = lockReference(item.unitId(), "units", false);
        if (unit.length() > 40) throw bad("Tên đơn vị tối đa 40 ký tự.");
        if (item.categoryId() != null) lockReference(item.categoryId(), "categories", false);
        if (item.brandId() != null) lockReference(item.brandId(), "brands", false);
        return unit;
    }

    private String lockReference(long id, String kind, boolean editing) {
        var matches = jdbc.queryForList("select name from warehouse_references where id=? and kind=?"
            + (editing ? " for update" : " for share"), String.class, id, kind);
        if (matches.isEmpty()) throw missing();
        return matches.getFirst();
    }

    private void validateReference(String kind, Long id, Reference input) {
        if (input.phone() != null && !"suppliers".equals(kind)) throw bad("Chỉ nhà cung cấp có số điện thoại tại danh mục kho.");
        if (!"units".equals(kind)) {
            if (input.code() != null || input.parentId() != null || input.conversion() != null) {
                throw bad("Chỉ đơn vị tính có mã và quy đổi.");
            }
            return;
        }
        if (input.name().strip().length() > 40) throw bad("Tên đơn vị tối đa 40 ký tự.");
        if ((input.parentId() == null) != (input.conversion() == null)) {
            throw bad("Cần chọn đơn vị cha và nhập hệ số quy đổi cùng nhau.");
        }
        // Serialize changes to the unit hierarchy, including concurrent attempts to create a cycle.
        jdbc.queryForList("select pg_advisory_xact_lock(98714361)");
        if (input.parentId() == null) return;
        if (input.parentId().equals(id)) throw bad("Đơn vị cha phải khác đơn vị con.");
        var parents = jdbc.queryForList("""
            select parent_id from warehouse_references where id=? and kind='units' for share
            """, input.parentId());
        if (parents.isEmpty() || parents.getFirst().get("parent_id") != null) {
            throw bad("Đơn vị cha phải là đơn vị gốc.");
        }
        if (id != null && Boolean.TRUE.equals(jdbc.queryForObject(
                "select exists(select 1 from warehouse_references where parent_id=?)", Boolean.class, id))) {
            throw bad("Đơn vị đang có đơn vị con nên không thể gán đơn vị cha.");
        }
    }

    private StockAmount stockAmount(Map<String,Object> item, Long inputUnit, BigDecimal quantity) {
        var baseUnit = (Long) item.get("unit_id");
        if (inputUnit == null || inputUnit.equals(baseUnit)) return new StockAmount((String) item.get("unit"), quantity);
        var matches = jdbc.queryForList("""
            select chosen.name,base.parent_id=chosen.id as to_parent,
                case when base.parent_id=chosen.id then base.conversion else chosen.conversion end as rate
            from warehouse_references base join warehouse_references chosen
                on base.parent_id=chosen.id or chosen.parent_id=base.id
            where base.id=? and chosen.id=? and base.kind='units' and chosen.kind='units'
            """, baseUnit, inputUnit);
        if (matches.isEmpty()) throw bad("Đơn vị chọn không quy đổi được với đơn vị tồn của mặt hàng.");
        var match = matches.getFirst();
        var rate = (BigDecimal) match.get("rate");
        try {
            var converted = Boolean.TRUE.equals(match.get("to_parent"))
                ? quantity.multiply(rate).setScale(3, RoundingMode.UNNECESSARY)
                : quantity.divide(rate, 3, RoundingMode.UNNECESSARY);
            return new StockAmount((String) match.get("name"), converted);
        } catch (ArithmeticException ex) {
            throw bad("Số lượng quy đổi phải biểu diễn chính xác với tối đa 3 chữ số thập phân theo đơn vị tồn.");
        }
    }

    private String referenceKind(String kind) {
        if (!Set.of("units","suppliers","brands","categories").contains(kind)) throw missing();
        return kind;
    }

    private Map<String,Object> lockItem(long id) {
        var rows = jdbc.queryForList(WAREHOUSE_ITEMS + " where i.id=? and not i.archived for update of i", id);
        if (rows.isEmpty()) throw missing();
        return rows.getFirst();
    }

    private Map<String,Object> lockProduct(long id) {
        var item = lockItem(id);
        if (!"PRODUCT".equals(item.get("kind"))) throw bad("Chỉ hàng hóa có thể nhập hoặc xuất kho.");
        return item;
    }

    private BigDecimal stock(Map<String,Object> row) { return (BigDecimal)row.get("stock"); }

    private RoomCatalogController.CatalogPage<Map<String,Object>> page(List<Map<String,Object>> rows, int size) {
        return new RoomCatalogController.CatalogPage<>(rows.size() > size ? rows.subList(0, size) : rows, rows.size() > size);
    }

    @ExceptionHandler(ResponseStatusException.class)
    public ProblemDetail problem(ResponseStatusException exception) { return exception.getBody(); }

    @ExceptionHandler(DuplicateKeyException.class)
    public ProblemDetail duplicate() { return conflict("Mã đơn vị hoặc tên danh mục đã tồn tại.").getBody(); }

    private ResponseStatusException missing() { return new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy dữ liệu kho."); }
    private ResponseStatusException bad(String message) { return new ResponseStatusException(HttpStatus.BAD_REQUEST, message); }
    private ResponseStatusException conflict(String message) { return new ResponseStatusException(HttpStatus.CONFLICT, message); }
}
