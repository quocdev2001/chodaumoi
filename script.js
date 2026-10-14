// Chợ Đầu Mối — logic giao diện và lưu đơn hàng bằng localStorage.
const STORAGE_KEY = "choDauMoi.orders.v1";
const statusLabels = { pending: "Chờ giao", shipping: "Đang giao", delivered: "Đã giao", cancelled: "Đã hủy" };
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

let orders = loadOrders();
let activeView = "dashboard";
let toastTimer;

function loadOrders() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(saved) ? saved : [];
  } catch (error) {
    console.warn("Không thể đọc dữ liệu đã lưu:", error);
    return [];
  }
}
function persistOrders() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(orders));
    return true;
  } catch (error) {
    showToast("Không thể lưu dữ liệu. Hãy kiểm tra dung lượng trình duyệt.");
    return false;
  }
}
function money(value) {
  return new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 }).format(Number(value) || 0) + " ¥";
}
function formatDate(value) {
  if (!value) return "—";
  const [y, m, d] = value.split("-");
  return `${d}/${m}/${y}`;
}
function todayISO() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,"0")}-${String(now.getDate()).padStart(2,"0")}`;
}
function makeId() {
  return "CDM-" + Date.now().toString().slice(-7);
}
function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[char]));
}
function initials(name = "") {
  return name.trim().split(/\s+/).slice(-2).map(part => part[0] || "").join("").toUpperCase() || "KH";
}
function statusBadge(status) {
  return `<span class="status ${status}">${statusLabels[status] || "Chờ giao"}</span>`;
}
function customerMarkup(name, note = "") {
  return `<div class="customer-cell"><span class="avatar">${escapeHTML(initials(name))}</span><div><div class="customer-name">${escapeHTML(name)}</div>${note ? `<div class="customer-sub">${escapeHTML(note)}</div>` : ""}</div></div>`;
}
function orderRow(order, showActions = true) {
  const actionButtons = showActions ? `<div class="row-actions"><button class="small-action" data-action="edit" data-id="${escapeHTML(order.id)}">Sửa</button><button class="small-action" data-action="delete" data-id="${escapeHTML(order.id)}">Xóa</button></div>` : `<button class="small-action" data-action="edit" data-id="${escapeHTML(order.id)}">Chi tiết</button>`;
  return `<tr>
    <td><span class="order-id">${escapeHTML(order.id)}</span></td>
    <td>${customerMarkup(order.customer, order.note)}</td>
    <td><span class="price">${money(order.price)}</span></td>
    <td>${formatDate(order.date)}</td><td>${statusBadge(order.status)}</td><td>${actionButtons}</td>
  </tr>`;
}
function renderDashboard() {
  const total = orders.length;
  $("#statTotal").textContent = total;
  $("#statPending").textContent = orders.filter(o => o.status === "pending").length;
  $("#statShipping").textContent = orders.filter(o => o.status === "shipping").length;
  $("#statDelivered").textContent = orders.filter(o => o.status === "delivered").length;
  $("#navOrderCount").textContent = total;
  const latest = [...orders].sort((a,b) => (b.createdAt || "").localeCompare(a.createdAt || "")).slice(0,5);
  $("#recentOrdersBody").innerHTML = latest.map(order => orderRow(order, false)).join("");
  $("#dashboardEmpty").classList.toggle("hidden", total > 0);
  $(".panel .table-wrap").classList.toggle("hidden", total === 0);
}
function renderOrders() {
  const query = $("#orderSearch").value.trim().toLocaleLowerCase("vi");
  const status = $("#statusFilter").value;
  const filtered = [...orders].filter(order => {
    const matchesQuery = `${order.id} ${order.customer}`.toLocaleLowerCase("vi").includes(query);
    return matchesQuery && (!status || order.status === status);
  }).sort((a,b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
  $("#ordersBody").innerHTML = filtered.map(order => orderRow(order, true)).join("");
  $("#ordersEmpty").classList.toggle("hidden", filtered.length > 0);
  $("#ordersView .table-wrap").classList.toggle("hidden", filtered.length === 0);
}
function renderCustomers() {
  const query = $("#customerSearch").value.trim().toLocaleLowerCase("vi");
  const grouped = new Map();
  orders.forEach(order => {
    const key = order.customer.trim().toLocaleLowerCase("vi");
    if (!grouped.has(key)) grouped.set(key, { name: order.customer.trim(), orders: [], total: 0 });
    const customer = grouped.get(key);
    customer.orders.push(order);
    customer.total += Number(order.price) || 0;
  });
  const customers = [...grouped.values()].filter(c => c.name.toLocaleLowerCase("vi").includes(query)).sort((a,b) => a.name.localeCompare(b.name, "vi"));
  $("#customerCount").textContent = `${customers.length} khách hàng`;
  $("#customerGrid").innerHTML = customers.map(c => `<article class="customer-card">
    <div class="customer-card-top"><span class="avatar">${escapeHTML(initials(c.name))}</span><div><h3>${escapeHTML(c.name)}</h3><small>${c.orders.length} đơn hàng</small></div></div>
    <div class="customer-meta"><div>Tổng đơn giá<strong>${money(c.total)}</strong></div><div>Đơn gần nhất<strong>${formatDate([...c.orders].sort((a,b)=>b.date.localeCompare(a.date))[0].date)}</strong></div></div>
  </article>`).join("");
  $("#customersEmpty").classList.toggle("hidden", customers.length > 0);
}
function renderAll() {
  renderDashboard();
  renderOrders();
  renderCustomers();
}
function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2600);
}
function switchView(view) {
  activeView = view;
  $$(".view").forEach(section => section.classList.toggle("active", section.id === `${view}View`));
  $$(".nav-item").forEach(button => button.classList.toggle("active", button.dataset.view === view));
  const titles = { dashboard: "Tổng quan", orders: "Đơn hàng", customers: "Khách hàng" };
  $("#pageTitle").textContent = titles[view] || "Tổng quan";
  $(".page-heading .eyebrow").textContent = view === "dashboard" ? "BẢNG ĐIỀU KHIỂN" : view === "orders" ? "QUẢN LÝ BÁN HÀNG" : "DỮ LIỆU KHÁCH HÀNG";
  renderAll();
}
function openModal(order = null) {
  $("#orderForm").reset();
  $("#editOrderId").value = order?.id || "";
  $("#customerName").value = order?.customer || "";
  $("#orderPrice").value = order?.price ?? "";
  $("#orderDate").value = order?.date || todayISO();
  $("#deliveryStatus").value = order?.status || "pending";
  $("#orderNote").value = order?.note || "";
  $("#modalTitle").textContent = order ? "Chỉnh sửa đơn hàng" : "Tạo đơn hàng mới";
  $("#saveOrderButton").textContent = order ? "Lưu thay đổi" : "Lưu đơn hàng";
  $("#orderModal").classList.remove("hidden");
  setTimeout(() => $("#customerName").focus(), 50);
}
function closeModal() {
  $("#orderModal").classList.add("hidden");
}
function saveOrder(event) {
  event.preventDefault();
  const id = $("#editOrderId").value;
  const existing = orders.find(order => order.id === id);
  const order = {
    id: id || makeId(),
    customer: $("#customerName").value.trim(),
    price: Number($("#orderPrice").value),
    date: $("#orderDate").value || todayISO(),
    status: $("#deliveryStatus").value,
    note: $("#orderNote").value.trim(),
    createdAt: existing?.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  if (!order.customer || !Number.isFinite(order.price) || order.price < 0) {
    showToast("Vui lòng kiểm tra tên khách và đơn giá.");
    return;
  }
  if (existing) orders = orders.map(item => item.id === id ? order : item);
  else orders.push(order);
  if (!persistOrders()) return;
  closeModal();
  renderAll();
  showToast(existing ? "Đã cập nhật đơn hàng." : "Đã lưu đơn hàng mới.");
}
function handleTableAction(event) {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const order = orders.find(item => item.id === button.dataset.id);
  if (!order) return;
  if (button.dataset.action === "edit") openModal(order);
  if (button.dataset.action === "delete") {
    if (!confirm(`Bạn có chắc muốn xóa đơn ${order.id} của ${order.customer}?`)) return;
    orders = orders.filter(item => item.id !== order.id);
    persistOrders();
    renderAll();
    showToast("Đã xóa đơn hàng.");
  }
}
function exportCSV() {
  const headers = ["Mã đơn", "Tên khách hàng", "Đơn giá (JPY)", "Ngày tạo", "Tình trạng giao hàng", "Ghi chú"];
  const rows = orders.map(o => [o.id, o.customer, o.price, o.date, statusLabels[o.status] || o.status, o.note]);
  const csv = [headers, ...rows].map(row => row.map(value => `"${String(value ?? "").replace(/"/g, '""')}"`).join(",")).join("\r\n");
  const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url; link.download = `cho-dau-moi-don-hang-${todayISO()}.csv`;
  document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
  showToast("Đã xuất danh sách đơn hàng ra CSV.");
}

$$(".nav-item").forEach(button => button.addEventListener("click", () => switchView(button.dataset.view)));
["#openAddModal", "#emptyAddButton", "#ordersAddButton"].forEach(selector => $(selector).addEventListener("click", () => openModal()));
$("#closeModal").addEventListener("click", closeModal);
$("#cancelModal").addEventListener("click", closeModal);
$("#orderModal").addEventListener("click", event => { if (event.target === $("#orderModal")) closeModal(); });
document.addEventListener("keydown", event => { if (event.key === "Escape") closeModal(); });
$("#orderForm").addEventListener("submit", saveOrder);
$("#recentOrdersBody").addEventListener("click", handleTableAction);
$("#ordersBody").addEventListener("click", handleTableAction);
$("#orderSearch").addEventListener("input", renderOrders);
$("#statusFilter").addEventListener("change", renderOrders);
$("#customerSearch").addEventListener("input", renderCustomers);
$("#seeAllOrders").addEventListener("click", () => switchView("orders"));
$("#exportCsv").addEventListener("click", exportCSV);

$("#todayLabel").textContent = new Intl.DateTimeFormat("vi-VN", { weekday:"long", day:"2-digit", month:"2-digit", year:"numeric" }).format(new Date());
$("#yearLabel").textContent = new Date().getFullYear();
renderAll();
