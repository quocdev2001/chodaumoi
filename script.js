
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

const statusLabels = {
  pending: "Chờ giao",
  shipping: "Đang giao",
  delivered: "Đã giao",
  cancelled: "Đã hủy"
};

const dbToStatus = {
  "Chờ giao": "pending",
  "Chờ giao hàng": "pending",
  "Đang giao": "shipping",
  "Đang giao hàng": "shipping",
  "Đã giao": "delivered",
  "Đã giao thành công": "delivered",
  "Đã hủy": "cancelled"
};

const statusToDb = {
  pending: "Chờ giao",
  shipping: "Đang giao",
  delivered: "Đã giao",
  cancelled: "Đã hủy"
};

let orders = [];
let activeView = "dashboard";
let toastTimer;
let refreshTimer = null;
let loadingOrders = false;

function money(value) {
  return new Intl.NumberFormat("vi-VN", {
    maximumFractionDigits: 0
  }).format(Number(value) || 0) + " ₫";
}

function formatDate(value) {
  if (!value) return "—";
  const [y, m, d] = value.split("-");
  return `${d}/${m}/${y}`;
}

function todayISO() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

function initials(name = "") {
  return name.trim().split(/\s+/)
    .slice(-2)
    .map(part => part[0] || "")
    .join("")
    .toUpperCase() || "KH";
}

function displayOrderId(id) {
  return "CDM-" + String(id).replaceAll("-", "").slice(0, 7).toUpperCase();
}

function statusBadge(status) {
  return `<span class="status ${status}">${statusLabels[status] || "Chờ giao"}</span>`;
}

function customerMarkup(name, note = "", address = "", phone = "") {
    return `
        <div class="customer-cell">
            <span class="avatar">${escapeHTML(initials(name))}</span>
            <div>
                <div class="customer-name">${escapeHTML(name)}</div>


                                ${phone ? `
                  <div class="customer-sub">
                    SĐT: ${escapeHTML(phone)}
                  </div>
                ` : ""}




                ${address ? `
                    <div class="customer-sub">
                        Địa chỉ: ${escapeHTML(address)}
                    </div>
                ` : ""}

                ${note ? `
                    <div class="customer-sub">
                        Ghi chú: ${escapeHTML(note)}
                    </div>
                ` : ""}
            </div>
        </div>
    `;
}

function orderRow(order, showActions = true) {
  const actionButtons = showActions
    ? `<div class="row-actions">
         <button class="small-action" data-action="edit" data-id="${escapeHTML(order.id)}">Sửa</button>
         <button class="small-action" data-action="delete" data-id="${escapeHTML(order.id)}">Xóa</button>
       </div>`
    : `<button class="small-action" data-action="detail" data-id="${escapeHTML(order.id)}">Chi tiết</button>`;

  return `<tr>
    <td><span class="order-id">${escapeHTML(displayOrderId(order.id))}</span></td>


        <td>${customerMarkup(
          order.customer,
          order.note,
          order.deliveryAddress,
          order.customerPhone
      )}
      </td>

    <td><span class="price">${money(order.price)}</span></td>
    <td>${formatDate(order.date)}</td>
    <td>${statusBadge(order.status)}</td>
    <td>${actionButtons}</td>
  </tr>`;
}

function renderDashboard() {
  const total = orders.length;

  $("#statTotal").textContent = total;
  $("#statPending").textContent = orders.filter(o => o.status === "pending").length;
  $("#statShipping").textContent = orders.filter(o => o.status === "shipping").length;
  $("#statDelivered").textContent = orders.filter(o => o.status === "delivered").length;
  $("#navOrderCount").textContent = total;

  const latest = [...orders]
    .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""))
    .slice(0, 5);

  $("#recentOrdersBody").innerHTML = latest.map(o => orderRow(o, false)).join("");
  $("#dashboardEmpty").classList.toggle("hidden", total > 0);
  $(".panel .table-wrap").classList.toggle("hidden", total === 0);
}

function renderOrders() {
  const query = $("#orderSearch").value.trim().toLocaleLowerCase("vi");
  const status = $("#statusFilter").value;

  const filtered = [...orders].filter(order => {
    const text = `${displayOrderId(order.id)} ${order.customer}`.toLocaleLowerCase("vi");
    return text.includes(query) && (!status || order.status === status);
  }).sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));

  $("#ordersBody").innerHTML = filtered.map(o => orderRow(o, true)).join("");
  $("#ordersEmpty").classList.toggle("hidden", filtered.length > 0);
  $("#ordersView .table-wrap").classList.toggle("hidden", filtered.length === 0);
}

function renderCustomers() {
  const query = $("#customerSearch").value.trim().toLocaleLowerCase("vi");
  const grouped = new Map();

  orders.forEach(order => {
    const key = order.customer.trim().toLocaleLowerCase("vi");

    if (!grouped.has(key)) {
      grouped.set(key, {
        name: order.customer.trim(),
        orders: [],
        total: 0
      });
    }

    const customer = grouped.get(key);
    customer.orders.push(order);
    customer.total += Number(order.price) || 0;
  });

  const customers = [...grouped.values()]
    .filter(c => c.name.toLocaleLowerCase("vi").includes(query))
    .sort((a, b) => a.name.localeCompare(b.name, "vi"));

  $("#customerCount").textContent = `${customers.length} khách hàng`;

  $("#customerGrid").innerHTML = customers.map(c => {
    const latest = [...c.orders].sort((a, b) =>
      b.date.localeCompare(a.date)
    )[0];

    return `<article class="customer-card">
      <div class="customer-card-top">
        <span class="avatar">${escapeHTML(initials(c.name))}</span>
        <div>
          <h3>${escapeHTML(c.name)}</h3>
          <small>${c.orders.length} đơn hàng</small>
        </div>
      </div>
      <div class="customer-meta">
        <div>Tổng đơn giá<strong>${money(c.total)}</strong></div>
        <div>Đơn gần nhất<strong>${formatDate(latest.date)}</strong></div>
      </div>
    </article>`;
  }).join("");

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

  $$(".view").forEach(section =>
    section.classList.toggle("active", section.id === `${view}View`)
  );

  $$(".nav-item").forEach(button =>
    button.classList.toggle("active", button.dataset.view === view)
  );

  const titles = {
    dashboard: "Tổng quan",
    orders: "Đơn hàng",
    customers: "Khách hàng"
  };

  $("#pageTitle").textContent = titles[view] || "Tổng quan";
  $(".page-heading .eyebrow").textContent =
    view === "dashboard" ? "BẢNG ĐIỀU KHIỂN" :
    view === "orders" ? "QUẢN LÝ BÁN HÀNG" :
    "DỮ LIỆU KHÁCH HÀNG";

  renderAll();
}

function openModal(order = null) {
  $("#orderForm").reset();
  $("#editOrderId").value = order?.id || "";
  $("#customerName").value = order?.customer || "";
  $("#customerPhone").value = order?.customerPhone || "";
  $("#orderPrice").value = order?.price ?? "";
  $("#orderDate").value = order?.date || todayISO();
  $("#deliveryStatus").value = order?.status || "pending";
  $("#orderNote").value = order?.note || "";
  $("#deliveryAddress").value = order?.deliveryAddress || "";
  $("#modalTitle").textContent = order ? "Chỉnh sửa đơn hàng" : "Tạo đơn hàng mới";
  $("#saveOrderButton").textContent = order ? "Lưu thay đổi" : "Lưu đơn hàng";
  $("#orderModal").classList.remove("hidden");
  setTimeout(() => $("#customerName").focus(), 50);
}

function closeModal() {
  $("#orderModal").classList.add("hidden");
}


let detailOrderId = null;

function openDetailModal(order) {
    detailOrderId = order.id;

    $("#detailOrderId").textContent = displayOrderId(order.id);
    $("#detailCustomerName").textContent = order.customer || "—";
    $("#detailCustomerPhone").textContent =
        order.customerPhone || "Chưa có thông tin";
    $("#detailAddress").textContent =
        order.deliveryAddress || "Chưa có thông tin";
    $("#detailDate").textContent = formatDate(order.date);
    $("#detailStatus").textContent =
        statusLabels[order.status] || "Chờ giao";
    $("#detailPrice").textContent = money(order.price);

    $("#detailNote").textContent = order.note || "Không có ghi chú";
    $("#detailNoteBox").hidden = !order.note;

    $("#detailModal").classList.remove("hidden");
}

    function closeDetailModal() {
        const modal = document.querySelector("#detailModal");

        if (modal) {
            modal.classList.add("hidden");
        }

        detailOrderId = null;
    }





















// Chuyển bản ghi Supabase sang cấu trúc mà giao diện đang sử dụng.
function mapDatabaseOrder(row) {
  return {
    id: row.id,
    customer: row.customer_name,
    customerPhone: row.customer_phone || "",
    price: Number(row.price),
    date: row.order_date || row.created_at?.slice(0, 10) || todayISO(),
    status: dbToStatus[row.delivery_status] || "pending",
    note: row.note || "",
    deliveryAddress: row.delivery_address || "",
    createdAt: row.created_at || ""
  };
}


async function loadOrdersFromCloud(showError = true) {
  if (loadingOrders) return;
  loadingOrders = true;

  try {
    const { data: { session }, error: sessionError } =
      await supabaseClient.auth.getSession();

    if (sessionError) throw sessionError;
    if (!session) return;

    const { data, error } = await supabaseClient
      .from("orders")
      .select("id, user_id, customer_name, customer_phone, price, delivery_status, note, delivery_address, order_date, created_at")
      .order("created_at", { ascending: false });

    if (error) throw error;

    orders = (data || []).map(mapDatabaseOrder);
    renderAll();
  } catch (error) {
    console.error("Lỗi tải đơn hàng:", error);
    if (showError) showToast("Không tải được đơn hàng. Kiểm tra kết nối và quyền Supabase.");
  } finally {
    loadingOrders = false;
  }
}

async function saveOrder(event) {
  event.preventDefault();

  const id = $("#editOrderId").value;
  const existing = orders.find(order => order.id === id);

  const customer = $("#customerName").value.trim();
  const customerPhone = $("#customerPhone").value.trim();
  const price = Number($("#orderPrice").value);
  const date = $("#orderDate").value || todayISO();
  const status = $("#deliveryStatus").value;
  const note = $("#orderNote").value.trim();
  const deliveryAddress = $("#deliveryAddress").value.trim();

  if (!customer || !Number.isFinite(price) || price < 0) {
    showToast("Vui lòng kiểm tra tên khách và đơn giá.");
    return;
  }

  const { data: { user }, error: userError } =
    await supabaseClient.auth.getUser();

  if (userError || !user) {
    showToast("Phiên đăng nhập hết hạn. Vui lòng đăng nhập lại.");
    return;
  }

  const payload = {
    customer_name: customer,
    customer_phone: customerPhone,
    price,
    order_date: date,
    delivery_status: statusToDb[status],
    note,
    delivery_address: deliveryAddress
  };

  const saveButton = $("#saveOrderButton");
  saveButton.disabled = true;

  try {
    let result;

    if (existing) {
      result = await supabaseClient
        .from("orders")
        .update(payload)
        .eq("id", id)
        .select()
        .single();
    } else {
      result = await supabaseClient
        .from("orders")
        .insert({
          ...payload,
          user_id: user.id
        })
        .select()
        .single();
    }

    if (result.error) throw result.error;

    closeModal();    
    await loadOrdersFromCloud(false);
    showToast(existing ? "Đã cập nhật đơn hàng." : "Đã lưu đơn hàng lên đám mây.");


  } catch (error) {
    console.error("Lỗi lưu đơn hàng:", error);
    showToast("Không lưu được đơn hàng. Kiểm tra cột và quyền trong Supabase.");
  } finally {
    saveButton.disabled = false;
  }
}

async function handleTableAction(event) {
  const button = event.target.closest("[data-action]");
  if (!button) return;

  const order = orders.find(item => item.id === button.dataset.id);
  if (!order) return;

    if (button.dataset.action === "detail") {
      openDetailModal(order);
      return;
  }

  if (button.dataset.action === "edit") {
    openModal(order);
    return;
  }

  if (button.dataset.action === "delete") {
    if (!confirm(`Bạn có chắc muốn xóa đơn ${displayOrderId(order.id)} của ${order.customer}?`)) {
      return;
    }

    try {
      const { error } = await supabaseClient
        .from("orders")
        .delete()
        .eq("id", order.id);

      if (error) throw error;

      await loadOrdersFromCloud(false);
      showToast("Đã xóa đơn hàng.");
    } catch (error) {
      console.error("Lỗi xóa đơn hàng:", error);
      showToast("Không xóa được đơn hàng.");
    }
  }
}

function exportCSV() {
  const headers = [
    "Mã đơn",
    "Tên khách hàng",
    "Đơn giá (VND)",
    "Ngày tạo",
    "Tình trạng giao hàng",
    "Ghi chú"
  ];

  const rows = orders.map(o => [
    displayOrderId(o.id),
    o.customer,
    o.price,
    o.date,
    statusLabels[o.status] || o.status,
    o.note
  ]);

  const csv = [headers, ...rows]
    .map(row => row.map(value =>
      `"${String(value ?? "").replace(/"/g, '""')}"`
    ).join(","))
    .join("\r\n");

  const blob = new Blob(["\ufeff" + csv], {
    type: "text/csv;charset=utf-8;"
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `cho-dau-moi-don-hang-${todayISO()}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);

  showToast("Đã xuất danh sách đơn hàng ra CSV.");
}

// Đăng nhập
$("#loginForm").addEventListener("submit", async event => {
  event.preventDefault();

  const message = $("#loginMessage");
  const button = event.submitter;
  const email = $("#loginEmail").value.trim();
  const password = $("#loginPassword").value;

  message.textContent = "Đang đăng nhập...";
  if (button) button.disabled = true;

  try {
    const { error } = await supabaseClient.auth.signInWithPassword({
      email,
      password
    });

    if (error) throw error;

    $("#loginForm").reset();
    message.textContent = "";
  } catch (error) {
    console.error("Lỗi đăng nhập:", error);
    message.textContent = "Đăng nhập thất bại. Kiểm tra email, mật khẩu và trạng thái xác nhận email.";
  } finally {
    if (button) button.disabled = false;
  }
});

function showLoginState(session) {
  $("#loginSection").hidden = Boolean(session);
  $("#appShell").hidden = !session;

  if (session) {
    loadOrdersFromCloud();
    if (refreshTimer) clearInterval(refreshTimer);

    // Đồng bộ lại định kỳ giữa các thiết bị.
    refreshTimer = setInterval(() => {
      if (!document.hidden) loadOrdersFromCloud(false);
    }, 15000);
  } else {
    orders = [];
    renderAll();
    if (refreshTimer) clearInterval(refreshTimer);
    refreshTimer = null;
  }
}

$("#logoutButton").addEventListener("click", async () => {
  const { error } = await supabaseClient.auth.signOut();

  if (error) {
    console.error(error);
    showToast("Không thể đăng xuất.");
  }
});

supabaseClient.auth.onAuthStateChange((event, session) => {
  showLoginState(session);
});

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) loadOrdersFromCloud(false);
});

window.addEventListener("focus", () => loadOrdersFromCloud(false));

// Các sự kiện giao diện hiện tại
$$(".nav-item").forEach(button =>
  button.addEventListener("click", () => switchView(button.dataset.view))
);

["#openAddModal", "#emptyAddButton", "#ordersAddButton"].forEach(selector =>
  $(selector).addEventListener("click", () => openModal())
);

$("#closeModal").addEventListener("click", closeModal);
$("#cancelModal").addEventListener("click", closeModal);

$("#orderModal").addEventListener("click", event => {
  if (event.target === $("#orderModal")) closeModal();
});

document.addEventListener("keydown", event => {
  if (event.key === "Escape") closeModal();
});

$("#orderForm").addEventListener("submit", saveOrder);
$("#recentOrdersBody").addEventListener("click", handleTableAction);
$("#ordersBody").addEventListener("click", handleTableAction);
$("#orderSearch").addEventListener("input", renderOrders);
$("#statusFilter").addEventListener("change", renderOrders);
$("#customerSearch").addEventListener("input", renderCustomers);
$("#seeAllOrders").addEventListener("click", () => switchView("orders"));
$("#exportCsv").addEventListener("click", exportCSV);

$("#todayLabel").textContent = new Intl.DateTimeFormat("vi-VN", {
  weekday: "long",
  day: "2-digit",
  month: "2-digit",
  year: "numeric"
}).format(new Date());

$("#yearLabel").textContent = new Date().getFullYear();

// Khởi tạo ứng dụng dựa trên phiên đăng nhập hiện tại.
async function initializeApp() {
  $("#loginSection").hidden = false;
  $("#appShell").hidden = true;

  const { data, error } = await supabaseClient.auth.getSession();

  if (error) {
    console.error("Không kiểm tra được phiên đăng nhập:", error);
    $("#loginMessage").textContent = "Không thể kết nối Supabase. Hãy tải lại trang.";
    return;
  }

  showLoginState(data.session);
}

initializeApp();




// Các sự kiện của cửa sổ chi tiết đơn hàng
const closeDetailModalButton = document.querySelector("#closeDetailModal");
const closeDetailButton = document.querySelector("#closeDetailButton");
const detailModalElement = document.querySelector("#detailModal");
const editDetailButton = document.querySelector("#editDetailButton");

// Nút X
if (closeDetailModalButton) {
    closeDetailModalButton.addEventListener("click", event => {
        event.preventDefault();
        closeDetailModal();
    });
}

// Nút Đóng
if (closeDetailButton) {
    closeDetailButton.addEventListener("click", event => {
        event.preventDefault();
        closeDetailModal();
    });
}

// Nhấn bên ngoài cửa sổ để đóng
if (detailModalElement) {
    detailModalElement.addEventListener("click", event => {
        if (event.target === detailModalElement) {
            closeDetailModal();
        }
    });
}

// Nút Sửa đơn hàng
if (editDetailButton) {
    editDetailButton.addEventListener("click", () => {
        const order = orders.find(
            item => item.id === detailOrderId
        );

        if (!order) {
            showToast("Không tìm thấy đơn hàng.");
            closeDetailModal();
            return;
        }

        closeDetailModal();
        openModal(order);
    });
}