const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

const statusLabels = {
  pending: "Đang ở Nhật",
  shipping: "Đang bay",
  delivered: "Đã về VN"
};

const dbToStatus = {
  "Đang ở Nhật": "pending",
  "Đang bay": "shipping",
  "Đã về VN": "delivered",

  // Tương thích dữ liệu cũ
  "Chờ giao": "pending",
  "Chờ giao hàng": "pending",
  "Đang giao": "shipping",
  "Đang giao hàng": "shipping",
  "Đã giao": "delivered",
  "Đã giao thành công": "delivered",
  "Đã hủy": "cancelled"
};

const statusToDb = {
  pending: "Đang ở Nhật",
  shipping: "Đang bay",
  delivered: "Đã về VN"
};

let orders = [];
let activeView = "dashboard";
let toastTimer = null;
let refreshTimer = null;
let loadingOrders = false;
let detailOrderId = null;


// =====================================================
// HÀM TIỆN ÍCH
// =====================================================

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
  return name.trim()
    .split(/\s+/)
    .slice(-2)
    .map(part => part[0] || "")
    .join("")
    .toUpperCase() || "KH";
}

function displayOrderId(id) {
  return "CDM-" +
    String(id).replaceAll("-", "").slice(0, 7).toUpperCase();
}

function statusBadge(status) {
  return `<span class="status ${status}">
    ${statusLabels[status] || "Chưa xác định"}
  </span>`;
}

function showToast(message) {
  const toast = $("#toast");

  if (!toast) return;

  toast.textContent = message;
  toast.classList.add("show");

  clearTimeout(toastTimer);

  toastTimer = setTimeout(() => {
    toast.classList.remove("show");
  }, 2600);
}


// =====================================================
// HIỂN THỊ KHÁCH HÀNG TRONG BẢNG ĐƠN HÀNG
// =====================================================

function customerMarkup(name, note = "", address = "", phone = "") {
  return `
    <div class="customer-cell">
      <span class="avatar">
        ${escapeHTML(initials(name))}
      </span>

      <div>
        <button
          type="button"
          class="customer-name-button"
          data-customer="${escapeHTML(name)}"
        >
          ${escapeHTML(name)}
        </button>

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


// =====================================================
// TẠO DÒNG ĐƠN HÀNG
// =====================================================

function orderRow(order, showActions = true) {
  const actionButtons = showActions
    ? `
      <div class="row-actions">
        <button
          class="small-action"
          data-action="edit"
          data-id="${escapeHTML(order.id)}"
        >
          Sửa
        </button>

        <button
          class="small-action"
          data-action="delete"
          data-id="${escapeHTML(order.id)}"
        >
          Xóa
        </button>
      </div>
    `
    : `
      <button
        class="small-action"
        data-action="detail"
        data-id="${escapeHTML(order.id)}"
      >
        Chi tiết
      </button>
    `;

  return `
    <tr
      class="order-row-clickable"
      data-order-row="${escapeHTML(order.id)}"
      style="cursor:pointer"
    >
      <td data-label="Mã đơn">
        <span class="order-id">
          ${escapeHTML(displayOrderId(order.id))}
        </span>
      </td>

      <td data-label="Khách hàng">
        ${customerMarkup(
          order.customer,
          order.note,
          order.deliveryAddress,
          order.customerPhone
        )}
      </td>

      <td data-label="Đơn giá">
        <span class="price">
          ${money(order.price)}
        </span>
      </td>

      <td data-label="Ngày tạo">
        ${formatDate(order.date)}
      </td>

      <td data-label="Tình trạng">
        ${statusBadge(order.status)}
      </td>

      <td data-label="Thao tác">
        ${actionButtons}
      </td>
    </tr>
  `;
}


// =====================================================
// DASHBOARD
// =====================================================

function renderDashboard() {
  const total = orders.length;

  $("#statTotal").textContent = total;

  $("#statPending").textContent =
    orders.filter(o => o.status === "pending").length;

  $("#statShipping").textContent =
    orders.filter(o => o.status === "shipping").length;

  $("#statDelivered").textContent =
    orders.filter(o => o.status === "delivered").length;

  $("#navOrderCount").textContent = total;

  const latest = [...orders]
    .sort((a, b) =>
      (b.createdAt || "").localeCompare(a.createdAt || "")
    )
    .slice(0, 5);

  $("#recentOrdersBody").innerHTML =
    latest.map(o => orderRow(o, false)).join("");

  $("#dashboardEmpty").classList.toggle(
    "hidden",
    total > 0
  );

  const tableWrap = $(".panel .table-wrap");

  if (tableWrap) {
    tableWrap.classList.toggle("hidden", total === 0);
  }
}


// =====================================================
// DANH SÁCH ĐƠN HÀNG
// =====================================================

function renderOrders() {
  const query = $("#orderSearch").value
    .trim()
    .toLocaleLowerCase("vi");

  const status = $("#statusFilter").value;

  const filtered = [...orders]
    .filter(order => {
      const text = `
        ${displayOrderId(order.id)}
        ${order.customer}
      `.toLocaleLowerCase("vi");

      return text.includes(query) &&
        (!status || order.status === status);
    })
    .sort((a, b) =>
      (b.createdAt || "").localeCompare(a.createdAt || "")
    );

  $("#ordersBody").innerHTML =
    filtered.map(o => orderRow(o, true)).join("");

  $("#ordersEmpty").classList.toggle(
    "hidden",
    filtered.length > 0
  );

  $("#ordersView .table-wrap").classList.toggle(
    "hidden",
    filtered.length === 0
  );
}


// =====================================================
// DANH SÁCH KHÁCH HÀNG
// =====================================================

function renderCustomers() {
  const query = $("#customerSearch").value
    .trim()
    .toLocaleLowerCase("vi");

  const grouped = new Map();

  orders.forEach(order => {
    const key = order.customer
      .trim()
      .toLocaleLowerCase("vi");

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
    .filter(c =>
      c.name.toLocaleLowerCase("vi").includes(query)
    )
    .sort((a, b) =>
      a.name.localeCompare(b.name, "vi")
    );

  $("#customerCount").textContent =
    `${customers.length} khách hàng`;

  $("#customerGrid").innerHTML = customers.map(c => {
    const latest = [...c.orders].sort((a, b) =>
      b.date.localeCompare(a.date)
    )[0];

    return `
      <article
        class="customer-card customer-card-clickable"
        data-customer="${escapeHTML(c.name)}"
        role="button"
        tabindex="0"
      >
        <div class="customer-card-top">
          <span class="avatar">
            ${escapeHTML(initials(c.name))}
          </span>

          <div>
            <h3>${escapeHTML(c.name)}</h3>
            <small>${c.orders.length} đơn hàng</small>
          </div>
        </div>

        <div class="customer-meta">
          <div>
            Tổng đơn giá
            <strong>${money(c.total)}</strong>
          </div>

          <div>
            Đơn gần nhất
            <strong>${formatDate(latest.date)}</strong>
          </div>
        </div>

        <div class="customer-card-hint">
          Xem thông tin khách hàng →
        </div>
      </article>
    `;
  }).join("");

  $("#customersEmpty").classList.toggle(
    "hidden",
    customers.length > 0
  );
}


// =====================================================
// XEM CHI TIẾT KHÁCH HÀNG
// =====================================================

function openCustomerDetail(customerName) {
  const customerOrders = orders
    .filter(order =>
      order.customer.trim().toLocaleLowerCase("vi") ===
      customerName.trim().toLocaleLowerCase("vi")
    )
    .sort((a, b) =>
      b.date.localeCompare(a.date)
    );

  if (customerOrders.length === 0) {
    showToast("Không tìm thấy thông tin khách hàng.");
    return;
  }

  const latest = customerOrders[0];

  const total = customerOrders.reduce(
    (sum, order) =>
      sum + (Number(order.price) || 0),
    0
  );

  $("#customerDetailName").textContent =
    latest.customer;

  $("#customerDetailOrderCount").textContent =
    `${customerOrders.length} đơn hàng`;

  $("#customerDetailPhone").textContent =
    customerOrders.find(o => o.customerPhone)?.customerPhone ||
    "Chưa có thông tin";

  $("#customerDetailAddress").textContent =
    customerOrders.find(o => o.deliveryAddress)?.deliveryAddress ||
    "Chưa có thông tin";

  $("#customerDetailTotal").textContent =
    money(total);

  $("#customerDetailOrders").innerHTML =
    customerOrders.map(order => `
      <tr>
        <td>
          <span class="order-id">
            ${escapeHTML(displayOrderId(order.id))}
          </span>
        </td>

        <td>${formatDate(order.date)}</td>

        <td>${statusBadge(order.status)}</td>

        <td>${money(order.price)}</td>

        <td>
          <button
            type="button"
            class="small-action"
            data-customer-order="${escapeHTML(order.id)}"
          >
            Chi tiết
          </button>
        </td>
      </tr>
    `).join("");

  $("#customerDetailModal").classList.remove("hidden");
}

function closeCustomerDetail() {
  $("#customerDetailModal").classList.add("hidden");
}


// =====================================================
// RENDER TOÀN BỘ
// =====================================================

function renderAll() {
  renderDashboard();
  renderOrders();
  renderCustomers();
}


// =====================================================
// CHUYỂN TRANG
// =====================================================

function switchView(view) {
  activeView = view;

  $$(".view").forEach(section => {
    section.classList.toggle(
      "active",
      section.id === `${view}View`
    );
  });

  $$(".nav-item").forEach(button => {
    button.classList.toggle(
      "active",
      button.dataset.view === view
    );
  });

  const titles = {
    dashboard: "Tổng quan",
    orders: "Đơn hàng",
    customers: "Khách hàng"
  };

  $("#pageTitle").textContent =
    titles[view] || "Tổng quan";

  $(".page-heading .eyebrow").textContent =
    view === "dashboard"
      ? "BẢNG ĐIỀU KHIỂN"
      : view === "orders"
        ? "QUẢN LÝ BÁN HÀNG"
        : "DỮ LIỆU KHÁCH HÀNG";

  renderAll();
}


// =====================================================
// MODAL TẠO / SỬA ĐƠN HÀNG
// =====================================================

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

  $("#modalTitle").textContent =
    order ? "Chỉnh sửa đơn hàng" : "Tạo đơn hàng mới";

  $("#saveOrderButton").textContent =
    order ? "Lưu thay đổi" : "Lưu đơn hàng";

  $("#orderModal").classList.remove("hidden");

  setTimeout(() => {
    $("#customerName").focus();
  }, 50);
}

function closeModal() {
  $("#orderModal").classList.add("hidden");
}


// =====================================================
// MODAL CHI TIẾT ĐƠN HÀNG
// =====================================================

function openDetailModal(order) {
  detailOrderId = order.id;

  $("#detailOrderId").textContent =
    displayOrderId(order.id);

  $("#detailCustomerName").textContent =
    order.customer || "—";

  $("#detailCustomerPhone").textContent =
    order.customerPhone || "Chưa có thông tin";

  $("#detailAddress").textContent =
    order.deliveryAddress || "Chưa có thông tin";

  $("#detailDate").textContent =
    formatDate(order.date);

  $("#detailStatus").textContent =
    statusLabels[order.status] || "Chưa xác định";

  $("#detailPrice").textContent =
    money(order.price);

  $("#detailNote").textContent =
    order.note || "Không có ghi chú";

  $("#detailNoteBox").hidden = !order.note;

  $("#detailModal").classList.remove("hidden");
}

function closeDetailModal() {
  const modal = $("#detailModal");

  if (modal) {
    modal.classList.add("hidden");
  }

  detailOrderId = null;
}


// =====================================================
// CHUYỂN DỮ LIỆU SUPABASE
// =====================================================

function mapDatabaseOrder(row) {
  return {
    id: row.id,
    customer: row.customer_name,
    customerPhone: row.customer_phone || "",
    price: Number(row.price),
    date: row.order_date ||
      row.created_at?.slice(0, 10) ||
      todayISO(),
    status: dbToStatus[row.delivery_status] || "pending",
    note: row.note || "",
    deliveryAddress: row.delivery_address || "",
    createdAt: row.created_at || ""
  };
}


// =====================================================
// TẢI ĐƠN HÀNG TỪ SUPABASE
// =====================================================

async function loadOrdersFromCloud(showError = true) {
  if (loadingOrders) return;

  loadingOrders = true;

  try {
    const {
      data: { session },
      error: sessionError
    } = await supabaseClient.auth.getSession();

    if (sessionError) throw sessionError;
    if (!session) return;

    const { data, error } = await supabaseClient
      .from("orders")
      .select(`
        id,
        user_id,
        customer_name,
        customer_phone,
        price,
        delivery_status,
        note,
        delivery_address,
        order_date,
        created_at
      `)
      .order("created_at", {
        ascending: false
      });

    if (error) throw error;

    orders = (data || []).map(mapDatabaseOrder);

    renderAll();

  } catch (error) {
    console.error("Lỗi tải đơn hàng:", error);

    if (showError) {
      showToast(
        "Không tải được đơn hàng. Kiểm tra kết nối và quyền Supabase."
      );
    }
  } finally {
    loadingOrders = false;
  }
}


// =====================================================
// LƯU ĐƠN HÀNG
// =====================================================

async function saveOrder(event) {
  event.preventDefault();

  const id = $("#editOrderId").value;

  const existing = orders.find(
    order => String(order.id) === String(id)
  );

  const customer = $("#customerName").value.trim();
  const customerPhone = $("#customerPhone").value.trim();
  const price = Number($("#orderPrice").value);
  const date = $("#orderDate").value || todayISO();
  const status = $("#deliveryStatus").value;
  const note = $("#orderNote").value.trim();
  const deliveryAddress = $("#deliveryAddress").value.trim();

  if (
    !customer ||
    !Number.isFinite(price) ||
    price < 0
  ) {
    showToast("Vui lòng kiểm tra tên khách và đơn giá.");
    return;
  }

  const {
    data: { user },
    error: userError
  } = await supabaseClient.auth.getUser();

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

    if (result.error) {
      throw result.error;
    }

    closeModal();

    await loadOrdersFromCloud(false);

    showToast(
      existing
        ? "Đã cập nhật đơn hàng."
        : "Đã lưu đơn hàng lên đám mây."
    );

  } catch (error) {
    console.error("Lỗi lưu đơn hàng:", error);

    showToast(
      "Không lưu được đơn hàng. Kiểm tra cột và quyền trong Supabase."
    );

  } finally {
    saveButton.disabled = false;
  }
}


// =====================================================
// XỬ LÝ CLICK TRONG BẢNG ĐƠN HÀNG
// =====================================================

async function handleTableAction(event) {

  // Kiểm tra có bấm nút Sửa / Xóa / Chi tiết không
  const button = event.target.closest("[data-action]");

  if (button) {
    const order = orders.find(
      item => String(item.id) === String(button.dataset.id)
    );

    if (!order) return;

    // Nút xem chi tiết
    if (button.dataset.action === "detail") {
      openDetailModal(order);
      return;
    }

    // Nút sửa
    if (button.dataset.action === "edit") {
      openModal(order);
      return;
    }

    // Nút xóa
    if (button.dataset.action === "delete") {
      const confirmed = confirm(
        `Bạn có chắc muốn xóa đơn ${displayOrderId(order.id)} của ${order.customer}?`
      );

      if (!confirmed) return;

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

    return;
  }

  // Không bấm nút thì kiểm tra dòng đơn hàng
  const row = event.target.closest("tr[data-order-row]");

  if (!row) return;

  const order = orders.find(
    item => String(item.id) === String(row.dataset.orderRow)
  );

  if (order) {
    openDetailModal(order);
  }
}


// =====================================================
// XỬ LÝ CLICK TRONG DANH SÁCH KHÁCH HÀNG
// =====================================================

function handleCustomerGridClick(event) {
  const card = event.target.closest("[data-customer]");

  if (!card) return;

  openCustomerDetail(card.dataset.customer);
}

function handleCustomerGridKeydown(event) {
  if (
    event.key !== "Enter" &&
    event.key !== " "
  ) {
    return;
  }

  const card = event.target.closest("[data-customer]");

  if (!card) return;

  event.preventDefault();

  openCustomerDetail(card.dataset.customer);
}


// =====================================================
// CLICK CHI TIẾT ĐƠN TRONG MODAL KHÁCH HÀNG
// =====================================================

function handleCustomerOrderClick(event) {
  const button = event.target.closest("[data-customer-order]");

  if (!button) return;

  const order = orders.find(
    item => String(item.id) ===
      String(button.dataset.customerOrder)
  );

  if (!order) return;

  closeCustomerDetail();
  openDetailModal(order);
}


// =====================================================
// ĐĂNG NHẬP
// =====================================================

$("#loginForm").addEventListener("submit", async event => {
  event.preventDefault();

  const message = $("#loginMessage");
  const button = event.submitter;

  const email = $("#loginEmail").value.trim();
  const password = $("#loginPassword").value;

  message.textContent = "Đang đăng nhập...";

  if (button) {
    button.disabled = true;
  }

  try {
    const { error } =
      await supabaseClient.auth.signInWithPassword({
        email,
        password
      });

    if (error) throw error;

    $("#loginForm").reset();
    message.textContent = "";

  } catch (error) {
    console.error("Lỗi đăng nhập:", error);

    message.textContent =
      "Đăng nhập thất bại. Kiểm tra email, mật khẩu và trạng thái xác nhận email.";

  } finally {
    if (button) {
      button.disabled = false;
    }
  }
});


// =====================================================
// TRẠNG THÁI ĐĂNG NHẬP
// =====================================================

function showLoginState(session) {
  $("#loginSection").hidden = Boolean(session);
  $("#appShell").hidden = !session;

  if (session) {
    loadOrdersFromCloud();

    if (refreshTimer) {
      clearInterval(refreshTimer);
    }

    // Đồng bộ dữ liệu mỗi 15 giây
    refreshTimer = setInterval(() => {
      if (!document.hidden) {
        loadOrdersFromCloud(false);
      }
    }, 15000);

  } else {
    orders = [];

    renderAll();

    if (refreshTimer) {
      clearInterval(refreshTimer);
    }

    refreshTimer = null;
  }
}


// =====================================================
// ĐĂNG XUẤT
// =====================================================

$("#logoutButton").addEventListener("click", async () => {
  const { error } =
    await supabaseClient.auth.signOut();

  if (error) {
    console.error(error);
    showToast("Không thể đăng xuất.");
  }
});


// =====================================================
// ĐĂNG KÝ SỰ KIỆN SUPABASE
// =====================================================

supabaseClient.auth.onAuthStateChange((event, session) => {
  showLoginState(session);
});


// =====================================================
// ĐỒNG BỘ KHI QUAY LẠI TRANG
// =====================================================

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    loadOrdersFromCloud(false);
  }
});

window.addEventListener("focus", () => {
  loadOrdersFromCloud(false);
});


// =====================================================
// CÁC SỰ KIỆN GIAO DIỆN
// =====================================================

// Chuyển trang
$$(".nav-item").forEach(button => {
  button.addEventListener("click", () => {
    switchView(button.dataset.view);
  });
});


// Mở modal tạo đơn hàng
[
  "#openAddModal",
  "#emptyAddButton",
  "#ordersAddButton"
].forEach(selector => {
  const button = $(selector);

  if (button) {
    button.addEventListener("click", () => {
      openModal();
    });
  }
});


// Đóng modal tạo / sửa đơn hàng
$("#closeModal").addEventListener("click", closeModal);
$("#cancelModal").addEventListener("click", closeModal);

$("#orderModal").addEventListener("click", event => {
  if (event.target === $("#orderModal")) {
    closeModal();
  }
});


// Đóng modal khi nhấn Escape
document.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    closeModal();
    closeDetailModal();
    closeCustomerDetail();
  }
});


// Lưu đơn hàng
$("#orderForm").addEventListener("submit", saveOrder);


// =====================================================
// CLICK BẢNG ĐƠN HÀNG
// =====================================================

// Chỉ dùng MỘT event handler cho mỗi bảng.
// Click dòng mở chi tiết.
// Click nút Sửa / Xóa vẫn xử lý riêng.
$("#recentOrdersBody").addEventListener(
  "click",
  handleTableAction
);

$("#ordersBody").addEventListener(
  "click",
  handleTableAction
);


// =====================================================
// TÌM KIẾM VÀ LỌC
// =====================================================

$("#orderSearch").addEventListener("input", renderOrders);

$("#statusFilter").addEventListener("change", renderOrders);

$("#customerSearch").addEventListener("input", renderCustomers);


// Xem tất cả đơn hàng
$("#seeAllOrders").addEventListener("click", () => {
  switchView("orders");
});


// =====================================================
// CLICK TỔNG ĐƠN HÀNG
// =====================================================

const totalOrdersCard = $("#totalOrdersCard");

if (totalOrdersCard) {
  totalOrdersCard.addEventListener("click", () => {
    switchView("orders");
  });

  totalOrdersCard.addEventListener("keydown", event => {
    if (
      event.key === "Enter" ||
      event.key === " "
    ) {
      event.preventDefault();
      switchView("orders");
    }
  });
}


// =====================================================
// CLICK DANH SÁCH KHÁCH HÀNG
// =====================================================

$("#customerGrid").addEventListener(
  "click",
  handleCustomerGridClick
);

$("#customerGrid").addEventListener(
  "keydown",
  handleCustomerGridKeydown
);


// =====================================================
// MODAL KHÁCH HÀNG
// =====================================================

$("#closeCustomerDetail").addEventListener(
  "click",
  closeCustomerDetail
);

$("#closeCustomerDetailButton").addEventListener(
  "click",
  closeCustomerDetail
);

$("#customerDetailModal").addEventListener("click", event => {
  if (event.target === $("#customerDetailModal")) {
    closeCustomerDetail();
  }
});


// Click nút Chi tiết trong lịch sử đơn hàng của khách
$("#customerDetailOrders").addEventListener(
  "click",
  handleCustomerOrderClick
);


// =====================================================
// MODAL CHI TIẾT ĐƠN HÀNG
// =====================================================

const closeDetailModalButton = $("#closeDetailModal");
const closeDetailButton = $("#closeDetailButton");
const detailModalElement = $("#detailModal");
const editDetailButton = $("#editDetailButton");

if (closeDetailModalButton) {
  closeDetailModalButton.addEventListener("click", event => {
    event.preventDefault();
    closeDetailModal();
  });
}

if (closeDetailButton) {
  closeDetailButton.addEventListener("click", event => {
    event.preventDefault();
    closeDetailModal();
  });
}

if (detailModalElement) {
  detailModalElement.addEventListener("click", event => {
    if (event.target === detailModalElement) {
      closeDetailModal();
    }
  });
}


// Nút Sửa trong modal chi tiết đơn hàng
if (editDetailButton) {
  editDetailButton.addEventListener("click", () => {
    const order = orders.find(
      item => String(item.id) === String(detailOrderId)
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


// =====================================================
// NGÀY HIỆN TẠI VÀ NĂM
// =====================================================

$("#todayLabel").textContent =
  new Intl.DateTimeFormat("vi-VN", {
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    year: "numeric"
  }).format(new Date());

$("#yearLabel").textContent =
  new Date().getFullYear();


// =====================================================
// KHỞI TẠO ỨNG DỤNG
// =====================================================

async function initializeApp() {
  $("#loginSection").hidden = false;
  $("#appShell").hidden = true;

  const {
    data,
    error
  } = await supabaseClient.auth.getSession();

  if (error) {
    console.error(
      "Không kiểm tra được phiên đăng nhập:",
      error
    );

    $("#loginMessage").textContent =
      "Không thể kết nối Supabase. Hãy tải lại trang.";

    return;
  }

  showLoginState(data.session);
}

initializeApp();