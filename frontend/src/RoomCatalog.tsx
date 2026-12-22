import { compareFloors } from "./floorOrder";
import RoomPhotoEditor from './RoomPhotoEditor';
import type { PhotoDraft } from './RoomPhotoEditor';
import Modal from './Modal';
import RoomRate, { fields } from './RoomRate';
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";

type Floor = {
  id: number;
  code: string;
  name: string;
  sortOrder: number;
  version: number;
};
type Type = {
  id: number;
  code: string;
  name: string;
  description: string;
  active: boolean;
  version: number;
  area: number | null;
  beds: string | null;
  amenities: string | null;
};
type Room = {
  id: number;
  code: string;
  active: boolean;
  version: number;
  number: string;
  floor: Floor;
  roomType: Type;
  cleanliness: string;
  operationalStatus: string;
};
type Page<T> = { content: T[]; totalPages: number };
async function readAll<T>(path: string): Promise<T[]> {
  const result: T[] = [];
  let page = 0;
  let totalPages = 1;
  while (page < totalPages) {
    const response = await fetch(`${path}?size=100&page=${page}&sort=id`);
    if (!response.ok)
      throw new Error(
        "Không thể tải danh mục. Kiểm tra kết nối và quyền truy cập.",
      );
    const data: Page<T> = await response.json();
    result.push(...data.content);
    totalPages = data.totalPages;
    page += 1;
  }
  return result;
}
async function save(path: string, data: object | undefined, method = "POST") {
  const tokenResponse = await fetch("/api/v1/session/csrf");
  if (!tokenResponse.ok)
    throw new Error("Phiên bảo mật bị gián đoạn. Hãy tải lại trang.");
  const csrf = await tokenResponse.json();
  const response = await fetch(path, {
    method,
    headers: {
      ...(!data || data instanceof FormData ? {} : { "Content-Type": "application/json" }),
      [csrf.headerName]: csrf.token,
    },
    body: data instanceof FormData ? data : JSON.stringify(data),
  });
  if (!response.ok) {
    const problem = await response.json().catch(() => null);
    throw new Error(
      problem?.detail ||
        (response.status === 409
          ? "Dữ liệu trùng hoặc đã thay đổi. Hãy tải lại danh mục."
          : method === "DELETE" ? "Chưa xóa được mục này. Kiểm tra kết nối và quyền truy cập."
            : "Chưa lưu được dữ liệu. Kiểm tra thông tin và quyền truy cập."),
    );
  }
}
export default function RoomCatalog({ owner = false }: { owner?: boolean }) {
  const [photoDraft, setPhotoDraft] = useState<PhotoDraft[] | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [tab, setTab] = useState("types");
  const [types, setTypes] = useState<Type[]>([]);
  const [floors, setFloors] = useState<Floor[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [editing, setEditing] = useState<Type | null>(null);
  const [editingRoom, setEditingRoom] = useState<Room | null>(null);
  const [editingFloor, setEditingFloor] = useState<Floor | null>(null);
  const [query, setQuery] = useState("");
  const [floorFilter, setFloorFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [stateFilter, setStateFilter] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  function resetEditor() {
    setEditorOpen(false);
    setEditing(null);
    setEditingRoom(null);
    setEditingFloor(null);
    setPhotoDraft(null);
  }
  function focusEditor() {
    setEditorOpen(true);
  }
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  async function load() {
    const [nextTypes, nextFloors, nextRooms] = await Promise.all([
      readAll<Type>("/api/v1/room-types"),
      readAll<Floor>("/api/v1/floors"),
      readAll<Room>("/api/v1/rooms"),
    ]);
    setTypes(nextTypes);
    setFloors(nextFloors);
    setRooms(nextRooms);
  }
  useEffect(() => {
    Promise.all([
      readAll<Type>("/api/v1/room-types"),
      readAll<Floor>("/api/v1/floors"),
      readAll<Room>("/api/v1/rooms"),
    ])
      .then(([nextTypes, nextFloors, nextRooms]) => {
        setTypes(nextTypes);
        setFloors(nextFloors);
        setRooms(nextRooms);
      })
      .catch((error) => setError(error.message))
      .finally(() => setLoading(false));
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    try {
      if (tab === "types") {
        await save(
          `/api/v1/room-types${editing ? `/${editing.id}` : ""}`,
          {
            ...data,
            rate: { ...Object.fromEntries(fields.map(([key]) => [key, Number(data[key])])), version: data.rateVersion === "" ? null : Number(data.rateVersion) },
            area: data.area ? Number(data.area) : null,
            ...(editing
              ? { active: data.active === "on", version: editing.version }
              : {}),
          },
          editing ? "PUT" : "POST",
        );
      } else if (tab === "floors") {
        await save(
          `/api/v1/floors${editingFloor ? `/${editingFloor.id}` : ""}`,
          {
            name: data.name,
            sortOrder: Number(data.sortOrder),
            version: editingFloor?.version,
          },
          editingFloor ? "PUT" : "POST",
        );
      } else {
        const room = {
          number: data.number,
          floorId: Number(data.floorId),
          roomTypeId: Number(data.roomTypeId),
          cleanliness: data.cleanliness,
          operationalStatus: data.operationalStatus,
          active: data.active === "on",
          version: editingRoom?.version,
        };
        const suffix = editingRoom ? `/${editingRoom.id}` : "";
        const method = editingRoom ? "PUT" : "POST";
        if (owner && photoDraft !== null) {
          const multipart = new FormData();
          multipart.append("room", new Blob([JSON.stringify(room)], { type: "application/json" }));
          multipart.append("order", new Blob([JSON.stringify(photoDraft.map(photo => "id" in photo ? photo.id : null))],
            { type: "application/json" }));
          for (const photo of photoDraft) {
            if ("file" in photo) multipart.append("photos", photo.file);
          }
          await save(`/api/v1/owner/room-photos/rooms${suffix}`, multipart, method);
        } else {
          await save(`/api/v1/rooms${suffix}`, room, method);
        }
      }
      form.reset();
      resetEditor();
      setNotice("Đã lưu dữ liệu.");
      await load();
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const filteredRooms = rooms.filter(
    (room) =>
      (!floorFilter || String(room.floor.id) === floorFilter) &&
      (!typeFilter || String(room.roomType.id) === typeFilter) &&
      (!query ||
        `${room.number} ${room.code} ${room.roomType.name}`
          .toLocaleLowerCase("vi")
          .includes(query.toLocaleLowerCase("vi"))) &&
      (!stateFilter ||
        (stateFilter === "INACTIVE"
          ? !room.active
          : stateFilter === "MAINTENANCE"
            ? room.operationalStatus === stateFilter
            : room.cleanliness === stateFilter)),
  );
  const sortedFloors = [...floors].sort(compareFloors);
  const selected = editing || editingFloor || editingRoom;
  const deleteLabel = editingRoom ? `phòng ${editingRoom.number}`
    : editingFloor ? `tầng ${editingFloor.name}` : `loại phòng ${editing?.name ?? ""}`;

  async function confirmDelete() {
    if (!selected || busy) return;
    setBusy(true);
    setDeleteError("");
    const collection = editingRoom ? "rooms" : editingFloor ? "floors" : "room-types";
    try {
      await save(`/api/v1/${collection}/${selected.id}?version=${selected.version}`, undefined, "DELETE");
    } catch (failure) {
      setDeleteError((failure as Error).message);
      setBusy(false);
      return;
    }
    if (editingRoom) setRooms(current => current.filter(room => room.id !== selected.id));
    if (editingFloor) {
      setFloors(current => current.filter(floor => floor.id !== selected.id));
      if (floorFilter === String(selected.id)) setFloorFilter("");
    }
    if (editing) {
      setTypes(current => current.filter(type => type.id !== selected.id));
      if (typeFilter === String(selected.id)) setTypeFilter("");
    }
    setDeleting(false);
    resetEditor();
    setError("");
    setNotice(`Đã xóa ${deleteLabel}.`);
    setBusy(false);
  }
  const title =
    tab === "types" ? "Loại phòng" : tab === "floors" ? "Tầng" : "Phòng";
  return (
    <section id="content" className="management-content">
      <div className="page-heading">
        <p className="eyebrow">DANH MỤC KHÁCH SẠN</p>
        <h1>{title}</h1>
      </div>
      <nav className="catalog-tabs" aria-label="Danh mục phòng">
        {[
          ["types", "Loại phòng"],
          ["floors", "Tầng"],
          ["rooms", "Phòng"],
        ].map(([key, label]) => (
          <button
            key={key}
            disabled={busy}
            aria-pressed={tab === key}
            onClick={() => {
              setTab(key);
              resetEditor();
              setError("");
              setNotice("");
            }}
          >
            {label}
          </button>
        ))}
      </nav>
      {error && (
        <p role="alert" className="feedback">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="feedback">
          {notice}
        </p>
      )}
      {loading ? (
        <p role="status">Đang tải danh mục…</p>
      ) : (
        <div
          className="catalog-list-layout"
        >
          {editorOpen && <Modal title={deleting ? (deleteError ? "Không thể xóa" : `Xác nhận xóa ${deleteLabel}`)
            : selected ? `Sửa ${title.toLowerCase()}` : `Thêm ${title.toLowerCase()}`}
            busy={busy} wide={tab === "types" && !deleting} onClose={deleting ? () => setDeleting(false) : resetEditor}>
            <div hidden={deleting}>
            {error && <p role="alert" className="feedback">{error}</p>}
            <form
              className={tab === "types" ? "type-editor-form" : undefined}
              ref={formRef}
              key={`${tab}-${selected?.id ?? "new"}-${selected?.version ?? 0}`}
              onSubmit={submit}
            >
              {tab === "types" && (
                <>
                  {editing && (
                    <label>
                      Mã loại phòng
                      <input value={editing.code} readOnly />
                    </label>
                  )}
                  <label>
                    Tên loại phòng
                    <input
                      name="name"
                      required
                      maxLength={200}
                      defaultValue={editing?.name}
                    />
                  </label>
                  <label>
                    Mô tả
                    <textarea
                      name="description"
                      maxLength={4000}
                      defaultValue={editing?.description}
                    />
                  </label>
                  <label>
                    Diện tích (m²)
                    <input
                      name="area"
                      type="number"
                      step="0.01"
                      min="0.01"
                      max="999999.99"
                      defaultValue={editing?.area ?? ""}
                    />
                  </label>
                  <label>
                    Giường
                    <input
                      name="beds"
                      maxLength={1000}
                      defaultValue={editing?.beds ?? ""}
                      placeholder="Số lượng và kích thước giường"
                    />
                  </label>
                  <label>
                    Tiện nghi
                    <textarea
                      name="amenities"
                      maxLength={4000}
                      defaultValue={editing?.amenities ?? ""}
                    />
                  </label>
                  {editing && (
                    <label className="checkbox-label">
                      <input
                        name="active"
                        type="checkbox"
                        defaultChecked={editing.active}
                      />
                      Đang sử dụng
                    </label>
                  )}
                </>
              )}
              {tab === "floors" && (
                <>
                  <label>
                    Tên tầng
                    <input
                      name="name"
                      required
                      maxLength={100}
                      defaultValue={editingFloor?.name}
                    />
                  </label>
                  <label>
                    Thứ tự hiển thị
                    <input
                      name="sortOrder"
                      type="number"
                      step="1"
                      defaultValue={editingFloor?.sortOrder ?? 0}
                      required
                    />
                  </label>
                </>
              )}
              {tab === "rooms" && (
                <>
                  <label>
                    Số phòng
                    <input
                      name="number"
                      required
                      maxLength={40}
                      defaultValue={editingRoom?.number}
                    />
                  </label>
                  <label>
                    Tầng
                    <select
                      name="floorId"
                      required
                      defaultValue={editingRoom?.floor.id ?? ""}
                    >
                      <option value="" disabled>
                        Chọn tầng
                      </option>
                      {floors.map((floor) => (
                        <option key={floor.id} value={floor.id}>
                          {floor.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Loại phòng
                    <select
                      name="roomTypeId"
                      required
                      defaultValue={editingRoom?.roomType.id ?? ""}
                    >
                      <option value="" disabled>
                        Chọn loại phòng
                      </option>
                      {types
                        .filter(
                          (type) =>
                            type.active || type.id === editingRoom?.roomType.id,
                        )
                        .map((type) => (
                          <option key={type.id} value={type.id}>
                            {type.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label>
                    Vệ sinh
                    <select
                      name="cleanliness"
                      defaultValue={editingRoom?.cleanliness ?? "CLEAN"}
                    >
                      <option value="CLEAN">Sạch</option>
                      <option value="DIRTY">Bẩn</option>
                    </select>
                  </label>
                  <label>
                    Tình trạng phục vụ
                    <select
                      name="operationalStatus"
                      defaultValue={
                        editingRoom?.operationalStatus ?? "IN_SERVICE"
                      }
                    >
                      <option value="IN_SERVICE">Đang phục vụ</option>
                      <option value="MAINTENANCE">Đang sửa chữa</option>
                    </select>
                  </label>
                  <label className="checkbox-label">
                    <input
                      name="active"
                      type="checkbox"
                      defaultChecked={editingRoom?.active ?? true}
                    />
                    Đang sử dụng
                  </label>
                  {owner && <RoomPhotoEditor key={editingRoom?.id ?? "new"} roomId={editingRoom?.id}
                    busy={busy} onChange={setPhotoDraft} />}
                </>
              )}
              {tab === "types" && <RoomRate key={editing?.id ?? "new"} id={editing?.id} />}
              <div className="form-actions">
              {selected && <button type="button" className="catalog-delete" disabled={busy} onClick={() => {
                setDeleteError("");
                setDeleting(true);
              }}>Xóa {title.toLowerCase()}</button>}
              <button className="primary" disabled={busy}>
                {busy ? "Đang lưu…" : "Lưu"}
              </button>
              {selected && (
                <button type="button" disabled={busy} onClick={resetEditor}>
                  Hủy chỉnh sửa
                </button>
              )}
              </div>
            </form>
            </div>
            {deleting && (deleteError ? <p role="alert">{deleteError}</p> : <>
              <p>Bạn có chắc muốn xóa {deleteLabel}? Thao tác này không thể hoàn tác.</p>
              <div className="form-actions">
                <button type="button" disabled={busy} onClick={() => setDeleting(false)}>Quay lại</button>
                <button type="button" className="catalog-delete" disabled={busy} onClick={confirmDelete}>{busy ? "Đang xóa…" : "Xác nhận xóa"}</button>
              </div>
            </>)}
          </Modal>}
          <div className="list-panel">
            <div className="list-heading">
              <button type="button" className="primary" disabled={busy || loading} onClick={() => { resetEditor(); setError(""); setNotice(""); setEditorOpen(true); }}>Thêm {title.toLowerCase()}</button>
              <h2>
                {tab === "rooms"
                  ? "Sơ đồ phòng theo tầng"
                  : `Danh sách ${title.toLowerCase()}`}
              </h2>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setLoading(true);
                  resetEditor();
                  load()
                    .catch((error) => setError(error.message))
                    .finally(() => setLoading(false));
                }}
              >
                Tải lại
              </button>
            </div>
            <div className="room-list">
              {tab === "types" &&
                types.map((type) => (
                  <article key={type.id}>
                    <small className="room-code">{type.code}</small>
                    <h2>{type.name}</h2>
                    <p>{type.description}</p>
                    {type.area && <p>{type.area} m²</p>}
                    {type.beds && <p>{type.beds}</p>}
                    {type.amenities && <p>{type.amenities}</p>}
                    <p>{type.active ? "Đang sử dụng" : "Ngừng sử dụng"}</p>
                    <button
                      disabled={busy}
                      onClick={() => {
                        setEditing(type);
                        setNotice("");
                        focusEditor();
                      }}
                      aria-label={`Sửa loại phòng ${type.name}`}
                    >
                      Chỉnh sửa
                    </button>
                  </article>
                ))}
              {tab === "floors" &&
                [...floors]
                  .sort((a, b) => a.sortOrder - b.sortOrder)
                  .map((floor) => (
                    <article key={floor.id}>
                      <h2>{floor.name}</h2>
                      <p>
                        {floor.code} · Thứ tự hiển thị {floor.sortOrder}
                      </p>
                      <button
                        disabled={busy}
                        onClick={() => {
                          setEditingFloor(floor);
                          focusEditor();
                        }}
                      >
                        Chỉnh sửa
                      </button>
                    </article>
                  ))}
              {tab === "rooms" && (
                <>
                  <div className="board-filters">
                    <label>
                      Tìm phòng
                      <input
                        type="search"
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        placeholder="Số phòng, mã, loại phòng"
                      />
                    </label>
                    <label>
                      Tầng
                      <select
                        value={floorFilter}
                        onChange={(event) => setFloorFilter(event.target.value)}
                      >
                        <option value="">Tất cả tầng</option>
                        {sortedFloors.map((floor) => (
                          <option key={floor.id} value={floor.id}>
                            {floor.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Loại phòng
                      <select
                        value={typeFilter}
                        onChange={(event) => setTypeFilter(event.target.value)}
                      >
                        <option value="">Tất cả loại</option>
                        {types.map((type) => (
                          <option key={type.id} value={type.id}>
                            {type.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Tình trạng
                      <select
                        value={stateFilter}
                        onChange={(event) => setStateFilter(event.target.value)}
                      >
                        <option value="">Tất cả</option>
                        <option value="CLEAN">Sạch</option>
                        <option value="DIRTY">Bẩn</option>
                        <option value="MAINTENANCE">Sửa chữa</option>
                        <option value="INACTIVE">Ngừng sử dụng</option>
                      </select>
                    </label>
                  </div>
                  <p className="board-help">
                    Chọn phòng để xem và chỉnh sửa thông tin.
                  </p>
                  {sortedFloors
                    .filter(
                      (floor) =>
                        !floorFilter || String(floor.id) === floorFilter,
                    )
                    .map((floor) => {
                      const floorRooms = filteredRooms
                        .filter((room) => room.floor.id === floor.id)
                        .sort((a, b) =>
                          a.number.localeCompare(b.number, "vi", {
                            numeric: true,
                          }),
                        );
                      return (
                        <section className="floor-section" key={floor.id}>
                          <h3>
                            {floor.name}
                            <span>{floorRooms.length} phòng</span>
                          </h3>
                          <div className="room-board">
                            {floorRooms.map((room) => (
                              <button
                                type="button"
                                key={room.id}
                                disabled={busy}
                                onClick={() => {
                                  setEditingRoom(room);
                                  focusEditor();
                                }}
                                aria-label={`Phòng ${room.number}, ${room.roomType.name}, ${room.cleanliness === "CLEAN" ? "sạch" : "bẩn"}, chỉnh sửa`}
                                className={`room-tile ${!room.active ? "room-inactive" : room.operationalStatus === "MAINTENANCE" ? "room-maintenance" : room.cleanliness === "DIRTY" ? "room-dirty" : "room-clean"}`}
                              >
                                <span className="tile-number">
                                  {room.number}
                                </span>
                                <span className="tile-type">
                                  {room.roomType.name}
                                </span>
                                <span className="tile-state">
                                  {room.cleanliness === "CLEAN"
                                    ? "Sạch"
                                    : "Bẩn"}
                                </span>
                                <span className="tile-operation">
                                  {!room.active
                                    ? "Ngừng sử dụng"
                                    : room.operationalStatus === "MAINTENANCE"
                                      ? "Đang sửa chữa"
                                      : "Đang phục vụ"}
                                </span>
                              </button>
                            ))}
                          </div>
                          {floorRooms.length === 0 && (
                            <p className="board-help">
                              Không có phòng phù hợp.
                            </p>
                          )}
                        </section>
                      );
                    })}
                </>
              )}
              {(tab === "types" ? types : tab === "floors" ? floors : rooms)
                .length === 0 && (
                <p>Chưa có dữ liệu. Thêm bằng biểu mẫu bên cạnh.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
