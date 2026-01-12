// ==================== GLOBAL VARIABLES ====================
let products = [];
let editingProductId = null;
let searchTimeout = null;
let users = [];
let editingUserId = null;
let currentEditingUserId = null;

function openUserModal(userId = null) {
  const modal = document.getElementById("addUserModal");
  const title = document.getElementById("userFormTitle");
  const submitBtn = document.getElementById("userSubmitBtn");
  const form = document.getElementById("userForm");
  const passwordField = document.getElementById("userPassword");

  currentEditingUserId = userId;

  if (userId) {
    // Edit mode
    title.textContent = "Edit User";
    submitBtn.textContent = "Update User";
    passwordField.required = false; // Password optional for edits
    passwordField.previousElementSibling.querySelector("small").textContent =
      "Leave blank to keep current password";

    // Fetch user data
    fetch(`/api/users/${userId}`, {
      headers: {
        Authorization: `Bearer ${getToken()}`,
      },
    })
      .then((res) => {
        if (!res.ok) throw new Error("Failed to fetch user");
        return res.json();
      })
      .then((user) => {
        document.getElementById("userUsername").value = user.username;
        document.getElementById("userRole").value = user.role;
        passwordField.value = "";
      })
      .catch((err) => {
        console.error("Error fetching user:", err);
        showAlert("Error loading user data", "error");
      });
  } else {
    // Add mode
    title.textContent = "Register New User";
    submitBtn.textContent = "Save User";
    passwordField.required = true;
    passwordField.previousElementSibling.querySelector("small").textContent =
      "Minimum 6 characters";
    form.reset();
  }

  modal.style.display = "block";
}

function closeUserModal() {
  document.getElementById("addUserModal").style.display = "none";
  currentEditingUserId = null;
  document.getElementById("userForm").reset();
}

// Save/Update user
async function saveUser(event) {
  event.preventDefault();

  const username = document.getElementById("userUsername").value.trim();
  const password = document.getElementById("userPassword").value;
  const role = document.getElementById("userRole").value;

  if (!username) {
    showAlert("Username is required", "error");
    return;
  }

  if (!currentEditingUserId && !password) {
    showAlert("Password is required for new users", "error");
    return;
  }

  if (password && password.length < 6) {
    showAlert("Password must be at least 6 characters", "error");
    return;
  }

  const userData = { username, role };
  if (password) userData.password = password;

  const url = currentEditingUserId
    ? `/api/users/${currentEditingUserId}`
    : "/api/users/create";

  const method = currentEditingUserId ? "PUT" : "POST";

  try {
    const response = await fetch(url, {
      method: method,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${getToken()}`,
      },
      body: JSON.stringify(userData),
    });

    const data = await response.json();

    if (response.ok) {
      showAlert(
        currentEditingUserId
          ? "User updated successfully!"
          : "User created successfully!",
        "success"
      );
      closeUserModal();
      loadUsers(); // Refresh user list
    } else {
      showAlert(data.message || "Error saving user", "error");
    }
  } catch (error) {
    console.error("Error:", error);
    showAlert("Failed to save user", "error");
  }
}

// Load users table
async function loadUsers(searchTerm = "") {
  try {
    const response = await fetch(
      `/api/users?search=${encodeURIComponent(searchTerm)}`,
      {
        headers: {
          Authorization: `Bearer ${getToken()}`,
        },
      }
    );

    if (!response.ok) throw new Error("Failed to fetch users");

    const users = await response.json();
    const tbody = document.getElementById("usersTableBody");
    tbody.innerHTML = "";

    if (users.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="6" class="text-center">No users found</td>
        </tr>
      `;
      return;
    }

    users.forEach((user) => {
      const row = document.createElement("tr");
      row.innerHTML = `
        <td>${user.username}</td>
        <td><span class="role-badge ${user.role}">${user.role}</span></td>
        <td><span class="status-badge ${user.status}">${user.status}</span></td>
        <td>${
          user.lastLogin
            ? new Date(user.lastLogin).toLocaleString()
            : "Never"
        }</td>
        <td>${new Date(user.createdAt).toLocaleDateString()}</td>
        <td>
          <div class="action-buttons">
            <button class="btn-icon" onclick="openUserModal('${
              user._id
            }')" title="Edit">
              <i class="fas fa-edit"></i>
            </button>
            <button class="btn-icon btn-danger" onclick="deleteUser('${
              user._id
            }')" title="Delete" ${
        user._id === currentUser.id ? "disabled" : ""
      }>
              <i class="fas fa-trash"></i>
            </button>
            <button class="btn-icon ${
              user.status === "active" ? "btn-warning" : "btn-success"
            }" onclick="toggleUserStatus('${user._id}', '${
        user.status
      }')" title="${user.status === "active" ? "Deactivate" : "Activate"}" ${
        user._id === currentUser.id ? "disabled" : ""
      }>
              <i class="fas fa-${
                user.status === "active" ? "ban" : "check"
              }"></i>
            </button>
          </div>
        </td>
      `;
      tbody.appendChild(row);
    });
  } catch (error) {
    console.error("Error loading users:", error);
    showAlert("Failed to load users", "error");
  }
}

// Search users
function searchUsers(term) {
  loadUsers(term);
}

// Delete user
async function deleteUser(userId) {
  if (!confirm("Are you sure you want to delete this user?")) return;

  try {
    const response = await fetch(`/api/users/${userId}`, {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${getToken()}`,
      },
    });

    const data = await response.json();

    if (response.ok) {
      showAlert("User deleted successfully!", "success");
      loadUsers();
    } else {
      showAlert(data.message || "Error deleting user", "error");
    }
  } catch (error) {
    console.error("Error:", error);
    showAlert("Failed to delete user", "error");
  }
}

// Toggle user status
async function toggleUserStatus(userId, currentStatus) {
  const newStatus = currentStatus === "active" ? "inactive" : "active";
  const action = newStatus === "active" ? "activate" : "deactivate";

  if (
    !confirm(
      `Are you sure you want to ${action} this user? They will ${
        newStatus === "active"
          ? "be able to log in again"
          : "not be able to log in"
      }.`
    )
  )
    return;

  try {
    const response = await fetch(`/api/users/${userId}/status`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${getToken()}`,
      },
      body: JSON.stringify({ status: newStatus }),
    });

    const data = await response.json();

    if (response.ok) {
      showAlert(`User ${action}d successfully!`, "success");
      loadUsers();
    } else {
      showAlert(data.message || "Error updating user status", "error");
    }
  } catch (error) {
    console.error("Error:", error);
    showAlert("Failed to update user status", "error");
  }
}

// Helper function to get token from cookie
function getToken() {
  return document.cookie
    .split("; ")
    .find((row) => row.startsWith("token="))
    ?.split("=")[1];
}

// Alert function
function showAlert(message, type = "info") {
  const alertDiv = document.createElement("div");
  alertDiv.className = `alert alert-${type}`;
  alertDiv.textContent = message;
  alertDiv.style.cssText = `
    position: fixed;
    top: 20px;
    right: 20px;
    padding: 15px 20px;
    border-radius: 5px;
    color: white;
    z-index: 9999;
    animation: slideIn 0.3s ease;
    ${type === "success" ? "background: #28a745;" : ""}
    ${type === "error" ? "background: #dc3545;" : ""}
    ${type === "warning" ? "background: #ffc107; color: #000;" : ""}
  `;

  document.body.appendChild(alertDiv);

  setTimeout(() => {
    alertDiv.style.animation = "slideOut 0.3s ease";
    setTimeout(() => document.body.removeChild(alertDiv), 300);
  }, 3000);
}

// ==================== SALES DATA ====================
let salesData = {
  dailyBreakdown: [
    { day: 'Monday', orders: 12, revenue: 1300, avgOrder: 108.33 },
    { day: 'Tuesday', orders: 18, revenue: 2000, avgOrder: 111.11 },
    { day: 'Wednesday', orders: 9, revenue: 1000, avgOrder: 111.11 },
    { day: 'Thursday', orders: 14, revenue: 1500, avgOrder: 107.14 },
    { day: 'Friday', orders: 22, revenue: 2500, avgOrder: 113.64 },
    { day: 'Saturday', orders: 25, revenue: 3000, avgOrder: 120.00 },
    { day: 'Sunday', orders: 15, revenue: 1700, avgOrder: 113.33 }
  ],
  topCategories: [
    { category: 'Rice Meals', revenue: 8500, percentage: 46 },
    { category: 'Drinks', revenue: 4200, percentage: 23 },
    { category: 'Sizzling', revenue: 3200, percentage: 17 },
    { category: 'Snacks', revenue: 1560, percentage: 8 },
    { category: 'Others', revenue: 1000, percentage: 5 }
  ],
  // REMOVED "Card" and "Others" from payment methods
  paymentMethods: [
    { method: 'Cash', orders: 95, percentage: 84 },
    { method: 'GCash', orders: 18, percentage: 16 }
  ],
  orderTypes: [
    { type: 'Dine In', orders: 68, percentage: 60 },
    { type: 'Take Out', orders: 45, percentage: 40 }
  ]
};

// ==================== UTILITY FUNCTIONS ====================
function escapeHTML(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function sanitizeInput(input) {
  return input.toString().replace(/[&<>"'`]/g, function(match) {
    return {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#x27;',
      '`': '&#x60;'
    }[match];
  });
}

function validateProduct(data) {
  const errors = [];
  
  if (!data.name || data.name.trim().length < 2) {
    errors.push('Product name must be at least 2 characters');
  }
  
  if (!data.price || data.price <= 0) {
    errors.push('Price must be greater than 0');
  }
  
  if (!data.category) {
    errors.push('Category is required');
  }
  
  if (data.stock < 0 || isNaN(data.stock)) {
    errors.push('Stock must be a positive number');
  }
  
  return errors;
}

// ==================== UI UTILITIES ====================
function showLoading(show = true) {
  const overlay = document.getElementById('loadingOverlay');
  if (overlay) {
    overlay.style.display = show ? 'flex' : 'none';
  }
}

function showToast(message, type = 'success', duration = 3000) {
  const container = document.getElementById('toastContainer');
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  toast.setAttribute('role', 'alert');
  
  container.appendChild(toast);
  
  setTimeout(() => {
    toast.style.animation = 'slideOut 0.3s ease forwards';
    setTimeout(() => toast.remove(), 300);
  }, duration);
}

// ==================== SECTION MANAGEMENT ====================
function showSection(sectionId) {
  document.querySelectorAll('.section-content').forEach(section => {
    section.classList.remove('active-section');
  });
  
  document.querySelectorAll('.dashboard-menu a').forEach(link => {
    link.classList.remove('active');
  });
  
  const activeSection = document.getElementById(sectionId + 'Section');
  const activeLink = document.querySelector(`.dashboard-menu a[onclick*="${sectionId}"]`);
  
  if (activeSection) {
    activeSection.classList.add('active-section');
  }
  
  if (activeLink) {
    activeLink.classList.add('active');
  }
  
  switch(sectionId) {
    case 'dashboard':
      updateDashboardStats();
      updateInventory();
      updateOrders();
      updateTopSelling();
      break;
    case 'inventory':
      loadInventorySection();
      break;
    case 'menu':
      loadProducts();
      break;
    case 'settings':
      loadSettingsSection();
      break;
    case 'staff':
      loadStaffList();
      break;
    case 'sales':
      loadSalesData();
      break;
  }
}

// ==================== DASHBOARD FUNCTIONS ====================
function updateDashboardStats() {
  const totalProductsEl = document.getElementById('totalProducts');
  const totalOrdersEl = document.getElementById('totalOrders');
  
  if (totalProductsEl) {
    totalProductsEl.textContent = products.length;
  }
  
  if (totalOrdersEl) {
    // Calculate total orders from sales data
    const totalOrders = salesData.dailyBreakdown.reduce((sum, day) => sum + day.orders, 0);
    totalOrdersEl.textContent = totalOrders;
  }
}

function updateInventory() {
  const inventoryBody = document.getElementById('inventoryBody');
  if (!inventoryBody) return;
  
  if (products.length === 0) {
    inventoryBody.innerHTML = '<tr><td colspan="3" style="text-align: center;">No inventory items</td></tr>';
    return;
  }
  
  // Get low stock items (less than 5)
  const inventoryItems = products.map(product => {
    let status = 'sufficient';
    if (product.stock === 0) status = 'out';
    else if (product.stock < 3) status = 'restock';
    else if (product.stock < 5) status = 'low';
    
    return {
      item: escapeHTML(product.name),
      stock: `${product.stock} pcs`,
      status: status
    };
  }).slice(0, 5);
  
  inventoryBody.innerHTML = inventoryItems.map(item => `
    <tr onclick="alert('Inventory details for: ${item.item}')">
      <td>${item.item}</td>
      <td>${item.stock}</td>
      <td><span class="status ${item.status}">${getStatusText(item.status)}</span></td>
    </tr>
  `).join('');
}

function updateOrders() {
  const ordersBody = document.getElementById('ordersBody');
  if (!ordersBody) return;
  
  // Use sales data for recent orders
  const recentOrders = salesData.dailyBreakdown
    .slice()
    .sort(() => 0.5 - Math.random())
    .slice(0, 5)
    .map((day, index) => ({
      id: '0000' + (52 - index),
      time: ['11:20 AM', '11:10 AM', '07:52 AM', '09:03 AM', '03:55 AM'][index],
      customer: ['Mark V.', 'Anna S.', 'Ellen G.', 'Ellen E.', 'Ellen G.'][index],
      total: day.revenue
    }));
  
  ordersBody.innerHTML = recentOrders.map(order => `
    <tr onclick="viewOrderDetails('${order.id}')">
      <td>${order.id}</td>
      <td>${order.time}</td>
      <td>${order.customer}</td>
      <td>₱${order.total}</td>
    </tr>
  `).join('');
}

function updateTopSelling() {
  const topSellingBody = document.getElementById('topSellingBody');
  if (!topSellingBody) return;
  
  if (products.length === 0) {
    topSellingBody.innerHTML = '<tr><td colspan="3" style="text-align: center;">No sales data</td></tr>';
    return;
  }
  
  const topProducts = [...products]
    .sort((a, b) => (b.sold || 0) - (a.sold || 0))
    .slice(0, 3)
    .map(product => {
      let status = 'sufficient';
      if (product.stock === 0) status = 'out';
      else if (product.stock < 3) status = 'restock';
      
      return {
        name: escapeHTML(product.name),
        sold: product.sold || 0,
        status: status
      };
    });
  
  topSellingBody.innerHTML = topProducts.map(product => `
    <tr onclick="alert('Sales details for: ${product.name}')">
      <td>${product.name}</td>
      <td>${product.sold}</td>
      <td><span class="status ${product.status}">${getStatusText(product.status)}</span></td>
    </tr>
  `).join('');
}

function getStatusText(status) {
  const statusMap = {
    sufficient: "Sufficient",
    low: "Low Stock",
    restock: "Need Restock",
    out: "Out of Stock"
  };
  return statusMap[status] || status;
}

// ==================== SALES REPORTS ====================
function loadSalesData() {
  const timePeriod = document.getElementById('timePeriod')?.value || 'today';
  
  // Update the update time
  const now = new Date();
  const updateTime = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const updateTimeEl = document.getElementById('updateTime');
  if (updateTimeEl) updateTimeEl.textContent = updateTime;
  
  // Calculate weekly total from daily breakdown
  const weeklyTotal = salesData.dailyBreakdown.reduce((sum, day) => sum + day.revenue, 0);
  const weeklyTotalEl = document.getElementById('weeklyTotal');
  if (weeklyTotalEl) {
    weeklyTotalEl.textContent = weeklyTotal.toLocaleString('en-US', { 
      minimumFractionDigits: 2,
      maximumFractionDigits: 2 
    });
  }
  
  // Update tables if they exist
  updateSalesTables();
  
  // Update revenue based on selected time period
  updateRevenueForPeriod(timePeriod);
}

function updateSalesTables() {
  // Update daily breakdown table
  const dailyBreakdownBody = document.getElementById('dailyBreakdownBody');
  if (dailyBreakdownBody) {
    dailyBreakdownBody.innerHTML = salesData.dailyBreakdown.map(day => `
      <tr>
        <td>${day.day}</td>
        <td>${day.orders}</td>
        <td>₱${day.revenue.toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
        <td>₱${day.avgOrder.toFixed(2)}</td>
      </tr>
    `).join('');
  }
  
  // Update top categories table
  const topCategoriesBody = document.getElementById('topCategoriesBody');
  if (topCategoriesBody) {
    topCategoriesBody.innerHTML = salesData.topCategories.map(category => `
      <tr>
        <td>${category.category}</td>
        <td>₱${category.revenue.toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
        <td>${category.percentage}%</td>
      </tr>
    `).join('');
  }
  
  // Update payment methods table (REMOVED Card and Others)
  const paymentMethodsBody = document.getElementById('paymentMethodsBody');
  if (paymentMethodsBody) {
    paymentMethodsBody.innerHTML = salesData.paymentMethods.map(payment => `
      <tr>
        <td>${payment.method}</td>
        <td>${payment.orders}</td>
        <td>${payment.percentage}%</td>
      </tr>
    `).join('');
  }
  
  // Update order types table
  const orderTypesBody = document.getElementById('orderTypesBody');
  if (orderTypesBody) {
    orderTypesBody.innerHTML = salesData.orderTypes.map(orderType => `
      <tr>
        <td>${orderType.type}</td>
        <td>${orderType.orders}</td>
        <td>${orderType.percentage}%</td>
      </tr>
    `).join('');
  }
}

function updateRevenueForPeriod(period) {
  let totalRevenue = 0;
  let yesterdayRevenue = 0;
  
  switch(period) {
    case 'today':
      totalRevenue = 3686.80;
      yesterdayRevenue = 2630.80;
      break;
    case 'yesterday':
      totalRevenue = 2630.80;
      yesterdayRevenue = 2100.50;
      break;
    case 'week':
      totalRevenue = salesData.dailyBreakdown.reduce((sum, day) => sum + day.revenue, 0);
      yesterdayRevenue = totalRevenue * 0.75;
      break;
    case 'month':
      totalRevenue = 45280.50;
      yesterdayRevenue = 44224.50;
      break;
    case 'year':
      totalRevenue = 542366.00;
      yesterdayRevenue = 500210.00;
      break;
  }
  
  // Update display
  const totalRevenueEl = document.getElementById('totalRevenueDisplay');
  if (totalRevenueEl) {
    totalRevenueEl.textContent = totalRevenue.toLocaleString('en-US', { minimumFractionDigits: 2 });
  }
  
  // Calculate and update change
  const change = totalRevenue - yesterdayRevenue;
  const changeElement = document.querySelector('.revenue-change');
  if (changeElement) {
    if (change >= 0) {
      changeElement.className = 'revenue-change positive';
      changeElement.innerHTML = `<i class="fas fa-arrow-up"></i><span>+₱${Math.abs(change).toLocaleString('en-US', { minimumFractionDigits: 2 })} Since ${period === 'today' ? 'Yesterday' : 'Previous Period'}</span>`;
    } else {
      changeElement.className = 'revenue-change negative';
      changeElement.innerHTML = `<i class="fas fa-arrow-down"></i><span>-₱${Math.abs(change).toLocaleString('en-US', { minimumFractionDigits: 2 })} Since ${period === 'today' ? 'Yesterday' : 'Previous Period'}</span>`;
    }
  }
}

function exportSalesReport() {
  showLoading(true);
  
  setTimeout(() => {
    const timePeriod = document.getElementById('timePeriod')?.value || 'today';
    const periodText = timePeriod.charAt(0).toUpperCase() + timePeriod.slice(1);
    
    showToast(`${periodText} sales report exported successfully!`, 'success');
    showLoading(false);
  }, 1000);
}

// ==================== PRODUCT MANAGEMENT ====================
function loadProducts() {
  const menuContainer = document.getElementById('menuContainer');
  if (!menuContainer) return;
  
  try {
    const savedProducts = localStorage.getItem('cafe_products');
    if (savedProducts) {
      products = JSON.parse(savedProducts);
    }
  } catch (error) {
    console.error('Error loading products:', error);
    products = [];
  }
  
  if (products.length === 0) {
    menuContainer.innerHTML = '<p class="no-products">No products found. Add your first product!</p>';
    return;
  }
  
  renderProducts();
}

function renderProducts() {
  const menuContainer = document.getElementById('menuContainer');
  if (!menuContainer) return;
  
  menuContainer.innerHTML = products.map(product => `
    <div class="product-item" data-id="${product.id}">
      <div class="product-image">
        <img src="${product.image || 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjAwIiBoZWlnaHQ9IjIwMCIgdmlld0JveD0iMCAwIDIwMCAyMDAiIGZpbGw9Im5vbmUiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PHJlY3Qgd2lkdGg9IjIwMCIgaGVpZ2h0PSIyMDAiIGZpbGw9IiNGMEYwRjAiLz48cGF0aCBkPSJNNzUgNzVMMTI1IDEyNUwxMjUgNzVMNzUgMTI1WiIgZmlsbD0iI0NDQyIvPjxjaXJjbGUgY3g9IjEwMCIgY3k9IjYwIiByPSIxNSIgZmlsbD0iI0NDQyIvPjwvc3ZnPg=='}" alt="${escapeHTML(product.name)}">
      </div>
      <div class="product-info">
        <div class="product-name">${escapeHTML(product.name)}</div>
        <div class="product-category">${product.category}</div>
        <div class="product-price">₱${product.price.toFixed(2)}</div>
        <div class="product-stock">Stock: ${product.stock}</div>
      </div>
      <div class="product-actions">
        <button class="btn-small" onclick="showEditProductModal('${product.id}')">
          <i class="fas fa-edit"></i>
        </button>
        <button class="btn-small delete" onclick="deleteProduct('${product.id}')">
          <i class="fas fa-trash"></i>
        </button>
        <button class="btn-small info" onclick="viewProductDetails('${product.id}')">
          <i class="fas fa-info"></i>
        </button>
      </div>
    </div>
  `).join('');
}

function showAddProductModal() {
  editingProductId = null;
  const productModal = document.getElementById('productModal');
  const productForm = document.getElementById('productForm');
  
  if (productForm) {
    productForm.reset();
  }
  
  const modalHeader = document.querySelector('.modal-header h3');
  if (modalHeader) {
    modalHeader.textContent = 'Add New Product';
  }
  
  const submitBtn = document.getElementById('submitBtn');
  if (submitBtn) {
    submitBtn.textContent = 'Save Product';
  }
  
  if (productModal) {
    productModal.classList.add('active');
  }
}

function showEditProductModal(productId) {
  const product = products.find(p => p.id === productId);
  if (!product) {
    showToast('Product not found', 'error');
    return;
  }
  
  editingProductId = productId;
  document.getElementById('productName').value = escapeHTML(product.name);
  document.getElementById('productPrice').value = product.price;
  document.getElementById('productCategory').value = product.category;
  document.getElementById('productDescription').value = escapeHTML(product.description || '');
  document.getElementById('productStock').value = product.stock;
  document.getElementById('productSold').value = product.sold || 0;
  document.getElementById('productImage').value = product.image || '';
  
  document.querySelector('.modal-header h3').textContent = 'Edit Product';
  document.getElementById('submitBtn').textContent = 'Update Product';
  
  const productModal = document.getElementById('productModal');
  if (productModal) {
    productModal.classList.add('active');
  }
}

function closeProductModal() {
  const productModal = document.getElementById('productModal');
  if (productModal) {
    productModal.classList.remove('active');
  }
  editingProductId = null;
}

function saveProduct(event) {
  event.preventDefault();
  
  const productData = {
    name: document.getElementById('productName')?.value?.trim() || '',
    price: parseFloat(document.getElementById('productPrice')?.value || 0),
    category: document.getElementById('productCategory')?.value || '',
    description: document.getElementById('productDescription')?.value?.trim() || '',
    stock: parseInt(document.getElementById('productStock')?.value || 0),
    sold: parseInt(document.getElementById('productSold')?.value || 0),
    image: document.getElementById('productImage')?.value?.trim() || ''
  };
  
  // Validate data
  const errors = validateProduct(productData);
  if (errors.length > 0) {
    showToast(errors[0], 'error');
    return;
  }
  
  showLoading(true);
  
  setTimeout(() => {
    try {
      const product = {
        id: editingProductId || Date.now().toString(),
        ...productData,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      
      if (!product.image) {
        product.image = 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjAwIiBoZWlnaHQ9IjIwMCIgdmlld0JveD0iMCAwIDIwMCAyMDAiIGZpbGw9Im5vbmUiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PHJlY3Qgd2lkdGg9IjIwMCIgaGVpZ2h0PSIyMDAiIGZpbGw9IiNGMEYwRjAiLz48cGF0aCBkPSJNNzUgNzVMMTI1IDEyNUwxMjUgNzVMNzUgMTI1WiIgZmlsbD0iI0NDQyIvPjxjaXJjbGUgY3g9IjEwMCIgY3k9IjYwIiByPSIxNSIgZmlsbD0iI0NDQyIvPjwvc3ZnPg==';
      }
      
      if (editingProductId) {
        const index = products.findIndex(p => p.id === editingProductId);
        if (index !== -1) {
          products[index] = product;
          showToast('Product updated successfully!', 'success');
        }
      } else {
        products.push(product);
        showToast('Product added successfully!', 'success');
      }
      
      localStorage.setItem('cafe_products', JSON.stringify(products));
      localStorage.setItem('cafe_last_update', new Date().toISOString());
      
      closeProductModal();
      loadProducts();
      updateDashboardStats();
      updateInventory();
      updateTopSelling();
      
    } catch (error) {
      showToast('Error saving product: ' + error.message, 'error');
      console.error('Save error:', error);
    } finally {
      showLoading(false);
    }
  }, 500);
}

function deleteProduct(productId) {
  if (!confirm('Are you sure you want to delete this product? This action cannot be undone.')) {
    return;
  }
  
  showLoading(true);
  
  setTimeout(() => {
    try {
      const originalLength = products.length;
      products = products.filter(p => p.id !== productId);
      
      if (products.length < originalLength) {
        localStorage.setItem('cafe_products', JSON.stringify(products));
        showToast('Product deleted successfully!', 'success');
        loadProducts();
        updateDashboardStats();
        updateInventory();
        updateTopSelling();
      } else {
        showToast('Product not found', 'error');
      }
    } catch (error) {
      showToast('Error deleting product', 'error');
      console.error('Delete error:', error);
    } finally {
      showLoading(false);
    }
  }, 300);
}

// ==================== INVENTORY MANAGEMENT ====================
function loadInventorySection() {
  const inventoryGrid = document.getElementById('inventoryGrid');
  if (!inventoryGrid) return;
  
  if (products.length === 0) {
    inventoryGrid.innerHTML = '<p class="no-products">No inventory items found.</p>';
    return;
  }
  
  // Update summary cards
  const totalItems = products.length;
  const lowStock = products.filter(p => p.stock < 5 && p.stock > 0).length;
  const outOfStock = products.filter(p => p.stock === 0).length;
  const totalValue = products.reduce((sum, p) => sum + (p.price * p.stock), 0);
  
  const totalItemsEl = document.getElementById('totalInventoryItems');
  const lowStockEl = document.getElementById('lowStockCount');
  const outOfStockEl = document.getElementById('outOfStockCount');
  const inventoryValueEl = document.getElementById('inventoryValue');
  
  if (totalItemsEl) totalItemsEl.textContent = totalItems;
  if (lowStockEl) lowStockEl.textContent = lowStock;
  if (outOfStockEl) outOfStockEl.textContent = outOfStock;
  if (inventoryValueEl) inventoryValueEl.textContent = `₱${totalValue.toFixed(2)}`;
  
  // Load inventory items
  filterInventory();
}

function filterInventory() {
  const statusFilter = document.getElementById('statusFilter')?.value || 'all';
  const categoryFilter = document.getElementById('categoryFilter')?.value || 'all';
  
  let filteredProducts = [...products];
  
  // Filter by status
  if (statusFilter !== 'all') {
    filteredProducts = filteredProducts.filter(product => {
      let status = 'sufficient';
      if (product.stock === 0) status = 'out';
      else if (product.stock < 3) status = 'critical';
      else if (product.stock < 5) status = 'low';
      
      return status === statusFilter;
    });
  }
  
  // Filter by category
  if (categoryFilter !== 'all') {
    filteredProducts = filteredProducts.filter(product => product.category === categoryFilter);
  }
  
  displayInventoryItems(filteredProducts);
}

function displayInventoryItems(items) {
  const inventoryGrid = document.getElementById('inventoryGrid');
  if (!inventoryGrid) return;
  
  if (items.length === 0) {
    inventoryGrid.innerHTML = '<p class="no-products">No items match your filters.</p>';
    return;
  }
  
  inventoryGrid.innerHTML = items.map(product => {
    // Determine status
    let status = 'sufficient';
    let statusClass = '';
    let statusText = 'Sufficient';
    
    if (product.stock === 0) {
      status = 'out';
      statusClass = 'out-of-stock';
      statusText = 'Out of Stock';
    } else if (product.stock < 3) {
      status = 'critical';
      statusClass = 'low-stock';
      statusText = 'Critical';
    } else if (product.stock < 5) {
      status = 'low';
      statusClass = 'low-stock';
      statusText = 'Low Stock';
    }
    
    // Calculate value
    const itemValue = product.price * product.stock;
    
    return `
      <div class="inventory-item ${statusClass}" onclick="showRestockModal('${product.id}')">
        <div class="inventory-header">
          <div class="inventory-name">${escapeHTML(product.name)}</div>
          <div class="inventory-status status-${status}">${statusText}</div>
        </div>
        
        <div class="inventory-details">
          <div class="detail-item">
            <span class="detail-label">Category</span>
            <span class="detail-value">${product.category}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Current Stock</span>
            <span class="detail-value">${product.stock} units</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Price</span>
            <span class="detail-value">₱${product.price.toFixed(2)}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Item Value</span>
            <span class="detail-value">₱${itemValue.toFixed(2)}</span>
          </div>
        </div>
        
        <div class="inventory-actions">
          <button class="btn-small edit" onclick="event.stopPropagation(); showEditProductModal('${product.id}')">
            <i class="fas fa-edit"></i> Edit
          </button>
          <button class="btn-small" onclick="event.stopPropagation(); adjustStock('${product.id}', 10)">
            <i class="fas fa-plus"></i> Add 10
          </button>
          <button class="btn-small delete" onclick="event.stopPropagation(); setZeroStock('${product.id}')">
            <i class="fas fa-times"></i> Set Zero
          </button>
        </div>
      </div>
    `;
  }).join('');
}

function showRestockModal(productId = null) {
  const modal = document.getElementById('restockModal');
  const content = document.getElementById('restockContent');
  
  if (!modal || !content) return;
  
  if (productId) {
    // Restock specific product
    const product = products.find(p => p.id === productId);
    if (!product) return;
    
    content.innerHTML = `
      <h4>Restock: ${escapeHTML(product.name)}</h4>
      <div class="form-group">
        <label>Current Stock: ${product.stock} units</label>
        <input type="number" id="restockQuantity" min="1" max="1000" value="10" placeholder="Quantity to add">
      </div>
      <div class="form-group">
        <label>New Total Stock: <span id="newTotal">${product.stock + 10}</span> units</label>
      </div>
      <div class="form-actions">
        <button class="btn-secondary" onclick="closeRestockModal()">Cancel</button>
        <button class="btn-primary" onclick="restockProduct('${productId}', document.getElementById('restockQuantity').value)">
          Confirm Restock
        </button>
      </div>
    `;
    
    // Update new total when quantity changes
    document.getElementById('restockQuantity').addEventListener('input', function(e) {
      const quantity = parseInt(e.target.value) || 0;
      document.getElementById('newTotal').textContent = product.stock + quantity;
    });
  } else {
    // Bulk restock
    content.innerHTML = `
      <h4>Bulk Restock</h4>
      <p>Select products to restock:</p>
      <div style="max-height: 300px; overflow-y: auto;">
        ${products.map(product => `
          <div class="restock-item">
            <label style="display: flex; align-items: center; gap: 10px; margin: 10px 0;">
              <input type="checkbox" value="${product.id}" ${product.stock < 5 ? 'checked' : ''}>
              <span>${escapeHTML(product.name)} (Current: ${product.stock})</span>
            </label>
            <input type="number" id="qty_${product.id}" min="1" max="100" value="10" style="width: 80px; margin-left: 30px;" 
                   ${product.stock < 5 ? '' : 'disabled'}>
          </div>
        `).join('')}
      </div>
      <div class="form-actions">
        <button class="btn-secondary" onclick="closeRestockModal()">Cancel</button>
        <button class="btn-primary" onclick="bulkRestock()">
          Restock Selected
        </button>
      </div>
    `;
    
    // Enable/disable quantity inputs based on checkbox
    content.querySelectorAll('input[type="checkbox"]').forEach(checkbox => {
      checkbox.addEventListener('change', function() {
        const qtyInput = document.getElementById(`qty_${this.value}`);
        if (qtyInput) qtyInput.disabled = !this.checked;
      });
    });
  }
  
  modal.classList.add('active');
}

function closeRestockModal() {
  const modal = document.getElementById('restockModal');
  if (modal) {
    modal.classList.remove('active');
  }
}

function restockProduct(productId, quantity) {
  const product = products.find(p => p.id === productId);
  if (!product) return;
  
  const qty = parseInt(quantity);
  if (isNaN(qty) || qty <= 0) {
    showToast('Please enter a valid quantity', 'error');
    return;
  }
  
  product.stock += qty;
  product.updatedAt = new Date().toISOString();
  
  localStorage.setItem('cafe_products', JSON.stringify(products));
  showToast(`Added ${qty} units to ${product.name}`, 'success');
  
  closeRestockModal();
  loadInventorySection();
  updateInventory();
  loadProducts();
}

function bulkRestock() {
  const checkboxes = document.querySelectorAll('#restockContent input[type="checkbox"]:checked');
  let updatedCount = 0;
  
  checkboxes.forEach(checkbox => {
    const productId = checkbox.value;
    const qtyInput = document.getElementById(`qty_${productId}`);
    const qty = parseInt(qtyInput?.value) || 0;
    
    if (qty > 0) {
      const product = products.find(p => p.id === productId);
      if (product) {
        product.stock += qty;
        product.updatedAt = new Date().toISOString();
        updatedCount++;
      }
    }
  });
  
  if (updatedCount > 0) {
    localStorage.setItem('cafe_products', JSON.stringify(products));
    showToast(`Restocked ${updatedCount} products`, 'success');
    
    closeRestockModal();
    loadInventorySection();
    updateInventory();
    loadProducts();
  } else {
    showToast('No products selected or invalid quantities', 'error');
  }
}

function adjustStock(productId, amount) {
  const product = products.find(p => p.id === productId);
  if (!product) return;
  
  product.stock += amount;
  if (product.stock < 0) product.stock = 0;
  
  product.updatedAt = new Date().toISOString();
  localStorage.setItem('cafe_products', JSON.stringify(products));
  
  showToast(`Stock adjusted by ${amount} for ${product.name}`, 'success');
  loadInventorySection();
  updateInventory();
  loadProducts();
}

function setZeroStock(productId) {
  if (!confirm('Set stock to zero? This will mark the item as out of stock.')) return;
  
  const product = products.find(p => p.id === productId);
  if (!product) return;
  
  product.stock = 0;
  product.updatedAt = new Date().toISOString();
  localStorage.setItem('cafe_products', JSON.stringify(products));
  
  showToast(`${product.name} marked as out of stock`, 'warning');
  loadInventorySection();
  updateInventory();
  loadProducts();
}

function exportInventory() {
  const inventoryData = products.map(product => ({
    name: product.name,
    category: product.category,
    price: product.price,
    stock: product.stock,
    sold: product.sold || 0,
    value: product.price * product.stock,
    status: product.stock === 0 ? 'Out of Stock' : product.stock < 5 ? 'Low Stock' : 'Sufficient'
  }));
  
  const csvContent = [
    ['Name', 'Category', 'Price', 'Stock', 'Sold', 'Value', 'Status'],
    ...inventoryData.map(item => [
      item.name,
      item.category,
      `₱${item.price.toFixed(2)}`,
      item.stock,
      item.sold,
      `₱${item.value.toFixed(2)}`,
      item.status
    ])
  ].map(row => row.join(',')).join('\n');
  
  const blob = new Blob([csvContent], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `inventory_${new Date().toISOString().slice(0,10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  
  showToast('Inventory exported to CSV', 'success');
}

// ==================== SETTINGS MANAGEMENT ====================
function loadSettingsSection() {
  loadUsers();
  loadSystemSettings();
  updateUserStats();
  displayUsers();
}

function loadUsers() {
  try {
    const savedUsers = localStorage.getItem('cafe_users');
    if (savedUsers) {
      users = JSON.parse(savedUsers);
    }
    
    // If no users, create default admin
    if (users.length === 0) {
      const defaultAdmin = {
        id: 'admin_001',
        username: 'admin',
        role: 'admin',
        createdAt: new Date().toISOString(),
        lastLogin: null,
        isActive: true,
        password: 'admin123'
      };
      users.push(defaultAdmin);
      localStorage.setItem('cafe_users', JSON.stringify(users));
    }
  } catch (error) {
    console.error('Error loading users:', error);
    users = [];
  }
}

function loadSystemSettings() {
  // Load system settings from localStorage or use defaults
  const systemSettings = JSON.parse(localStorage.getItem('cafe_system_settings') || '{}');
  
  const defaults = {
    businessName: "G'ray Countryside Cafe",
    businessAddress: "JD Building, Crossing, Norzagaray, Bulacan",
    businessContact: "0997-4600154",
    taxRate: 10,
    currency: "₱",
    businessHours: "8:00 AM - 10:00 PM",
    autoLogoutMinutes: 30,
    receiptFooter: "Thank you for your order! Please come again.",
    lowStockThreshold: 5,
    criticalStockThreshold: 2
  };
  
  const settings = { ...defaults, ...systemSettings };
  
  // Display current settings - check if elements exist first
  const businessNameEl = document.getElementById('businessName');
  if (businessNameEl) businessNameEl.value = settings.businessName;
  
  const businessAddressEl = document.getElementById('businessAddress');
  if (businessAddressEl) businessAddressEl.value = settings.businessAddress;
  
  const businessContactEl = document.getElementById('businessContact');
  if (businessContactEl) businessContactEl.value = settings.businessContact;
  
  const taxRateEl = document.getElementById('taxRate');
  if (taxRateEl) taxRateEl.value = settings.taxRate;
  
  const currencyEl = document.getElementById('currency');
  if (currencyEl) currencyEl.value = settings.currency;
  
  const businessHoursEl = document.getElementById('businessHours');
  if (businessHoursEl) businessHoursEl.value = settings.businessHours;
  
  const autoLogoutEl = document.getElementById('autoLogout');
  if (autoLogoutEl) autoLogoutEl.value = settings.autoLogoutMinutes;
  
  const receiptFooterEl = document.getElementById('receiptFooter');
  if (receiptFooterEl) receiptFooterEl.value = settings.receiptFooter;
  
  const lowStockThresholdEl = document.getElementById('lowStockThreshold');
  if (lowStockThresholdEl) lowStockThresholdEl.value = settings.lowStockThreshold;
  
  const criticalStockThresholdEl = document.getElementById('criticalStockThreshold');
  if (criticalStockThresholdEl) criticalStockThresholdEl.value = settings.criticalStockThreshold;
}

function updateUserStats() {
  const totalUsers = users.length;
  const activeUsers = users.filter(u => u.isActive).length;
  const inactiveUsers = totalUsers - activeUsers;
  
  const totalUsersEl = document.getElementById('totalUsersCount');
  const activeUsersEl = document.getElementById('activeUsersCount');
  const inactiveUsersEl = document.getElementById('inactiveUsersCount');
  
  if (totalUsersEl) totalUsersEl.textContent = totalUsers;
  if (activeUsersEl) activeUsersEl.textContent = activeUsers;
  if (inactiveUsersEl) inactiveUsersEl.textContent = inactiveUsers;
}

function displayUsers() {
  const usersTableBody = document.getElementById('usersTableBody');
  if (!usersTableBody) return;
  
  if (users.length === 0) {
    usersTableBody.innerHTML = `
      <tr>
        <td colspan="6" style="text-align: center; padding: 20px;">
          No users found. Add your first user!
        </td>
      </tr>
    `;
    return;
  }
  
  usersTableBody.innerHTML = users.map(user => `
    <tr>
      <td>${escapeHTML(user.username)}</td>
      <td><span class="badge ${user.role === 'admin' ? 'badge-admin' : 'badge-staff'}">${user.role}</span></td>
      <td>${user.isActive ? '<span class="status active">Active</span>' : '<span class="status inactive">Inactive</span>'}</td>
      <td>${user.lastLogin ? new Date(user.lastLogin).toLocaleDateString() : 'Never'}</td>
      <td>${new Date(user.createdAt).toLocaleDateString()}</td>
      <td class="action-buttons">
        <button class="btn-small" onclick="resetUserPassword('${user.id}')" title="Reset Password">
          <i class="fas fa-key"></i>
        </button>
        <button class="btn-small edit" onclick="editUser('${user.id}')" title="Edit User">
          <i class="fas fa-edit"></i>
        </button>
        <button class="btn-small ${user.isActive ? 'deactivate' : 'activate'}" 
                onclick="${user.isActive ? 'deactivateUser' : 'activateUser'}('${user.id}')"
                title="${user.isActive ? 'Deactivate' : 'Activate'}">
          <i class="fas fa-${user.isActive ? 'user-slash' : 'user-check'}"></i>
        </button>
        <button class="btn-small delete" onclick="deleteUser('${user.id}')" title="Delete User">
          <i class="fas fa-trash"></i>
        </button>
      </td>
    </tr>
  `).join('');
}

function showAddUserModal() {
  editingUserId = null;
  const userForm = document.getElementById('userForm');
  if (userForm) userForm.reset();
  
  const userPassword = document.getElementById('userPassword');
  if (userPassword) {
    userPassword.removeAttribute('disabled');
    userPassword.required = true;
  }
  
  const userFormTitle = document.getElementById('userFormTitle');
  if (userFormTitle) userFormTitle.textContent = 'Add New User';
  
  const userSubmitBtn = document.getElementById('userSubmitBtn');
  if (userSubmitBtn) userSubmitBtn.textContent = 'Save User';
  
  const addUserModal = document.getElementById('addUserModal');
  if (addUserModal) addUserModal.classList.add('active');
}

function showEditUserModal(userId) {
  const user = users.find(u => u.id === userId);
  if (!user) {
    showToast('User not found', 'error');
    return;
  }
  
  editingUserId = userId;
  document.getElementById('userUsername').value = escapeHTML(user.username);
  document.getElementById('userRole').value = user.role;
  document.getElementById('userPassword').value = '';
  document.getElementById('userPassword').setAttribute('disabled', 'true');
  document.getElementById('userPassword').removeAttribute('required');
  document.getElementById('userFormTitle').textContent = 'Edit User';
  document.getElementById('userSubmitBtn').textContent = 'Update User';
  
  const addUserModal = document.getElementById('addUserModal');
  if (addUserModal) addUserModal.classList.add('active');
}

function closeAddUserModal() {
  const addUserModal = document.getElementById('addUserModal');
  if (addUserModal) {
    addUserModal.classList.remove('active');
  }
  editingUserId = null;
}

function saveUserLocal(event) {
  event.preventDefault();
  
  const userData = {
    username: document.getElementById('userUsername')?.value?.trim() || '',
    role: document.getElementById('userRole')?.value || 'staff',
    password: document.getElementById('userPassword')?.value || ''
  };
  
  // Validation
  if (!userData.username || userData.username.length < 3) {
    showToast('Username must be at least 3 characters', 'error');
    return;
  }
  
  if (!userData.role) {
    showToast('Please select a role', 'error');
    return;
  }
  
  // Check if username already exists (for new users only)
  if (!editingUserId) {
    const existingUser = users.find(u => u.username.toLowerCase() === userData.username.toLowerCase());
    if (existingUser) {
      showToast('Username already exists', 'error');
      return;
    }
    
    if (!userData.password || userData.password.length < 6) {
      showToast('Password must be at least 6 characters', 'error');
      return;
    }
  }
  
  showLoading(true);
  
  setTimeout(() => {
    try {
      if (editingUserId) {
        // Update existing user
        const index = users.findIndex(u => u.id === editingUserId);
        if (index !== -1) {
          users[index].username = userData.username;
          users[index].role = userData.role;
          users[index].updatedAt = new Date().toISOString();
          
          // Only update password if provided
          if (userData.password) {
            users[index].password = userData.password;
          }
        }
        showToast('User updated successfully!', 'success');
      } else {
        // Add new user
        const newUser = {
          id: 'user_' + Date.now().toString(),
          username: userData.username,
          role: userData.role,
          password: userData.password,
          createdAt: new Date().toISOString(),
          lastLogin: null,
          isActive: true
        };
        users.push(newUser);
        showToast('User added successfully!', 'success');
      }
      
      localStorage.setItem('cafe_users', JSON.stringify(users));
      
      closeAddUserModal();
      loadSettingsSection();
      
    } catch (error) {
      showToast('Error saving user: ' + error.message, 'error');
      console.error('Save user error:', error);
    } finally {
      showLoading(false);
    }
  }, 500);
}

function searchUsersLocal(searchTerm) {
  const filteredUsers = users.filter(user => 
    user.username.toLowerCase().includes(searchTerm.toLowerCase()) ||
    user.role.toLowerCase().includes(searchTerm.toLowerCase())
  );
  
  const usersTableBody = document.getElementById('usersTableBody');
  if (!usersTableBody) return;
  
  if (filteredUsers.length === 0) {
    usersTableBody.innerHTML = `
      <tr>
        <td colspan="6" style="text-align: center; padding: 20px;">
          No users found matching "${searchTerm}"
        </td>
      </tr>
    `;
    return;
  }
  
  usersTableBody.innerHTML = filteredUsers.map(user => `
    <tr>
      <td>${escapeHTML(user.username)}</td>
      <td><span class="badge ${user.role === 'admin' ? 'badge-admin' : 'badge-staff'}">${user.role}</span></td>
      <td>${user.isActive ? '<span class="status active">Active</span>' : '<span class="status inactive">Inactive</span>'}</td>
      <td>${user.lastLogin ? new Date(user.lastLogin).toLocaleDateString() : 'Never'}</td>
      <td>${new Date(user.createdAt).toLocaleDateString()}</td>
      <td class="action-buttons">
        <button class="btn-small" onclick="resetUserPassword('${user.id}')" title="Reset Password">
          <i class="fas fa-key"></i>
        </button>
        <button class="btn-small edit" onclick="editUser('${user.id}')" title="Edit User">
          <i class="fas fa-edit"></i>
        </button>
        <button class="btn-small ${user.isActive ? 'deactivate' : 'activate'}" 
                onclick="${user.isActive ? 'deactivateUser' : 'activateUser'}('${user.id}')"
                title="${user.isActive ? 'Deactivate' : 'Activate'}">
          <i class="fas fa-${user.isActive ? 'user-slash' : 'user-check'}"></i>
        </button>
        <button class="btn-small delete" onclick="deleteUserLocal('${user.id}')" title="Delete User">
          <i class="fas fa-trash"></i>
        </button>
      </td>
    </tr>
  `).join('');
}

function resetUserPassword(userId) {
  const user = users.find(u => u.id === userId);
  if (!user) return;
  
  const newPassword = prompt(`Reset password for ${user.username}:`, '');
  if (newPassword && newPassword.length >= 6) {
    user.password = newPassword;
    localStorage.setItem('cafe_users', JSON.stringify(users));
    showToast('Password reset successfully', 'success');
    loadSettingsSection();
  }
}

function editUser(userId) {
  showEditUserModal(userId);
}

function deactivateUser(userId) {
  const user = users.find(u => u.id === userId);
  if (user && confirm(`Deactivate user ${user.username}?`)) {
    user.isActive = false;
    localStorage.setItem('cafe_users', JSON.stringify(users));
    showToast('User deactivated', 'success');
    loadSettingsSection();
  }
}

function activateUser(userId) {
  const user = users.find(u => u.id === userId);
  if (user && confirm(`Activate user ${user.username}?`)) {
    user.isActive = true;
    localStorage.setItem('cafe_users', JSON.stringify(users));
    showToast('User activated', 'success');
    loadSettingsSection();
  }
}

function deleteUserLocal(userId) {
  const user = users.find(u => u.id === userId);
  if (user && confirm(`Delete user ${user.username} permanently? This cannot be undone.`)) {
    users = users.filter(u => u.id !== userId);
    localStorage.setItem('cafe_users', JSON.stringify(users));
    showToast('User deleted', 'success');
    loadSettingsSection();
  }
}

function saveSystemSettings() {
  const settings = {
    businessName: document.getElementById('businessName')?.value || '',
    businessAddress: document.getElementById('businessAddress')?.value || '',
    businessContact: document.getElementById('businessContact')?.value || '',
    taxRate: parseFloat(document.getElementById('taxRate')?.value) || 10,
    currency: document.getElementById('currency')?.value || '',
    businessHours: document.getElementById('businessHours')?.value || '',
    autoLogoutMinutes: parseInt(document.getElementById('autoLogout')?.value) || 30,
    receiptFooter: document.getElementById('receiptFooter')?.value || '',
    lowStockThreshold: parseInt(document.getElementById('lowStockThreshold')?.value) || 5,
    criticalStockThreshold: parseInt(document.getElementById('criticalStockThreshold')?.value) || 2
  };
  
  localStorage.setItem('cafe_system_settings', JSON.stringify(settings));
  showToast('Settings saved successfully!', 'success');
}

// ==================== STAFF MANAGEMENT ====================
function showAddStaffModal() {
  const modal = document.getElementById('addStaffModal');
  if (modal) {
    modal.style.display = 'block';
  }
}

function closeAddStaffModal() {
  const modal = document.getElementById('addStaffModal');
  if (modal) {
    modal.style.display = 'none';
  }
  const form = document.getElementById('addStaffForm');
  if (form) {
    form.reset();
  }
}

async function registerStaff(event) {
  event.preventDefault();
  
  const username = document.getElementById('staffUsername')?.value || '';
  const password = document.getElementById('staffPassword')?.value || '';
  const confirmPassword = document.getElementById('staffConfirmPassword')?.value || '';
  const role = document.getElementById('staffRole')?.value || 'staff';
  
  // Validation
  if (password !== confirmPassword) {
    return;
  }
  
  if (password.length < 6) {
    showToast('Password must be at least 6 characters', 'error');
    return;
  }
  
  try {
    showLoading(true);
    
    // For now, use localStorage since we don't have backend
    const newUser = {
      id: 'staff_' + Date.now().toString(),
      username: username,
      role: role,
      password: password,
      createdAt: new Date().toISOString(),
      lastLogin: null,
      isActive: true
    };
    
    users.push(newUser);
    localStorage.setItem('cafe_users', JSON.stringify(users));
    
    showToast('Staff member added successfully!', 'success');
    closeAddStaffModal();
    loadStaffList();
    
  } catch (error) {
    showToast('Error: ' + error.message, 'error');
  } finally {
    showLoading(false);
  }
}

async function loadStaffList() {
  // Load from localStorage
  loadUsers();
  
  const tbody = document.getElementById('staffListBody');
  if (!tbody) return;
  
  if (users.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="5" style="text-align: center; padding: 20px;">
          No staff members found.
        </td>
      </tr>
    `;
    return;
  }
  
  tbody.innerHTML = users.map(user => {
    const statusClass = user.isActive ? 'status-active' : 'status-inactive';
    const statusText = user.isActive ? 'Active' : 'Inactive';
    const roleClass = user.role === 'admin' ? 'role-admin' : 'role-staff';
    
    return `
      <tr>
        <td>${escapeHTML(user.username)}</td>
        <td><span class="role-badge ${roleClass}">${user.role}</span></td>
        <td>${user.createdAt ? new Date(user.createdAt).toLocaleDateString() : 'N/A'}</td>
        <td><span class="status-badge ${statusClass}">${statusText}</span></td>
        <td>
          <button class="btn-sm btn-primary" onclick="editStaff('${user.id}')">Edit</button>
          <button class="btn-sm btn-danger" onclick="deleteStaff('${user.id}', '${escapeHTML(user.username)}')">Delete</button>
        </td>
      </tr>
    `;
  }).join('');
  
  // Update counts
  const totalStaffEl = document.getElementById('totalStaffCount');
  const activeStaffEl = document.getElementById('activeStaffCount');
  const adminCountEl = document.getElementById('adminCount');
  const staffMemberCountEl = document.getElementById('staffMemberCount');
  
  if (totalStaffEl) totalStaffEl.textContent = users.length;
  if (activeStaffEl) activeStaffEl.textContent = users.filter(s => s.isActive).length;
  if (adminCountEl) adminCountEl.textContent = users.filter(s => s.role === 'admin').length;
  if (staffMemberCountEl) staffMemberCountEl.textContent = users.filter(s => s.role === 'staff').length;
}

function editStaff(userId) {
  showEditUserModal(userId);
}

function deleteStaff(userId, username) {
  if (confirm(`Delete staff member ${username}? This action cannot be undone.`)) {
    users = users.filter(u => u.id !== userId);
    localStorage.setItem('cafe_users', JSON.stringify(users));
    showToast('Staff member deleted', 'success');
    loadStaffList();
  }
}

function searchStaff(searchTerm) {
  const filteredUsers = users.filter(user => 
    user.username.toLowerCase().includes(searchTerm.toLowerCase()) ||
    user.role.toLowerCase().includes(searchTerm.toLowerCase())
  );
  
  const staffListBody = document.getElementById('staffListBody');
  if (!staffListBody) return;
  
  if (filteredUsers.length === 0) {
    staffListBody.innerHTML = `
      <tr>
        <td colspan="5" style="text-align: center; padding: 20px;">
          No staff members found matching "${searchTerm}"
        </td>
      </tr>
    `;
    return;
  }
  
  staffListBody.innerHTML = filteredUsers.map(user => {
    const statusClass = user.isActive ? 'status-active' : 'status-inactive';
    const statusText = user.isActive ? 'Active' : 'Inactive';
    const roleClass = user.role === 'admin' ? 'role-admin' : 'role-staff';
    
    return `
      <tr>
        <td>${escapeHTML(user.username)}</td>
        <td><span class="role-badge ${roleClass}">${user.role}</span></td>
        <td>${user.createdAt ? new Date(user.createdAt).toLocaleDateString() : 'N/A'}</td>
        <td><span class="status-badge ${statusClass}">${statusText}</span></td>
        <td>
          <button class="btn-sm btn-primary" onclick="editStaff('${user.id}')">Edit</button>
          <button class="btn-sm btn-danger" onclick="deleteStaff('${user.id}', '${escapeHTML(user.username)}')">Delete</button>
        </td>
      </tr>
    `;
  }).join('');
}

// ==================== HELPER FUNCTIONS ====================
function debounceSearch(query) {
  clearTimeout(searchTimeout);
  searchTimeout = setTimeout(() => searchFood(query), 300);
}

function searchFood(query) {
  const searchTerm = query.toLowerCase().trim();
  const productItems = document.querySelectorAll('.product-item');
  
  if (!searchTerm) {
    productItems.forEach(item => item.style.display = 'flex');
    return;
  }
  
  let found = false;
  productItems.forEach(item => {
    const name = item.querySelector('.product-name')?.textContent?.toLowerCase() || '';
    const category = item.querySelector('.product-category')?.textContent?.toLowerCase() || '';
    
    if (name.includes(searchTerm) || category.includes(searchTerm)) {
      item.style.display = 'flex';
      found = true;
    } else {
      item.style.display = 'none';
    }
  });
}

function showDaySales(day) {
  const daySales = {
    monday: 1300,
    tuesday: 2000,
    wednesday: 1000,
    thursday: 1500,
    friday: 2500,
    saturday: 3000,
    sunday: 1700
  };
  
  alert(`Sales for ${day.charAt(0).toUpperCase() + day.slice(1)}:\n₱${daySales[day.toLowerCase()] || 0}\n\nClick OK to view detailed breakdown.`);
}

function viewAllOrders() {
  showToast('Opening all orders view...', 'info');
}

function viewOrderDetails(orderId) {
  alert(`Order Details for ${orderId}\n\nStatus: Completed\nPayment: Cash\nItems: 3 products\nClick OK to view receipt.`);
}

function viewProductDetails(productId) {
  const product = products.find(p => p.id === productId);
  if (!product) return;
  
  const details = `
    Product: ${escapeHTML(product.name)}
    Price: ₱${product.price.toFixed(2)}
    Category: ${product.category}
    Stock: ${product.stock}
    Sold: ${product.sold || 0}
    Revenue: ₱${((product.price || 0) * (product.sold || 0)).toFixed(2)}
    Added: ${new Date(product.createdAt).toLocaleDateString()}
  `;
  
  alert(details);
}

function handleLogout() {
  if (confirm('Are you sure you want to logout?')) {
    showLoading(true);
    setTimeout(() => {
      showToast('Logged out successfully!', 'success');
      showLoading(false);
      setTimeout(() => {
        window.location.href = '/login.html';
      }, 1000);
    }, 1000);
  }
}

// ==================== INITIALIZATION ====================
// Initialize on page load
document.addEventListener("DOMContentLoaded", function () {
  // Load users when admin dashboard loads
  if (window.location.pathname.includes("admindashboard")) {
    loadUsers();

    // Close modals when clicking outside
    window.onclick = function (event) {
      const modals = document.querySelectorAll(".modal, .product-modal");
      modals.forEach((modal) => {
        if (event.target === modal) {
          modal.style.display = "none";
        }
      });
    };

    // Escape key to close modals
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        closeUserModal();
        closeProductModal();
        closeAddStaffModal();
      }
    });
  }
});

// Add CSS for animations
const style = document.createElement("style");
style.textContent = `
  @keyframes slideIn {
    from { transform: translateX(100%); opacity: 0; }
    to { transform: translateX(0); opacity: 1; }
  }
  
  @keyframes slideOut {
    from { transform: translateX(0); opacity: 1; }
    to { transform: translateX(100%); opacity: 0; }
  }
  
  .role-badge {
    padding: 4px 8px;
    border-radius: 4px;
    font-size: 12px;
    font-weight: 500;
  }
  
  .role-badge.admin {
    background: #dc3545;
    color: white;
  }
  
  .role-badge.staff {
    background: #007bff;
    color: white;
  }
  
  .status-badge {
    padding: 4px 8px;
    border-radius: 4px;
    font-size: 12px;
    font-weight: 500;
  }
  
  .status-badge.active {
    background: #28a745;
    color: white;
  }
  
  .status-badge.inactive {
    background: #6c757d;
    color: white;
  }
  
  .btn-icon {
    padding: 5px 10px;
    border: none;
    border-radius: 4px;
    cursor: pointer;
    background: #f8f9fa;
    color: #495057;
  }
  
  .btn-icon:hover {
    background: #e9ecef;
  }
  
  .btn-danger {
    background: #dc3545;
    color: white;
  }
  
  .btn-danger:hover {
    background: #c82333;
  }
  
  .btn-warning {
    background: #ffc107;
    color: #000;
  }
  
  .btn-warning:hover {
    background: #e0a800;
  }
  
  .btn-success {
    background: #28a745;
    color: white;
  }
  
  .btn-success:hover {
    background: #218838;
  }
  
  .btn-icon:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`;
document.head.appendChild(style);

document.addEventListener('DOMContentLoaded', function() {
  // Initialize with sample data if empty
  try {
    const savedProducts = localStorage.getItem('cafe_products');
    if (!savedProducts || JSON.parse(savedProducts).length === 0) {
      const sampleProducts = [
        {
          id: '1',
          name: 'Korean Spicy Bulgogi',
          price: 120,
          category: 'food',
          description: 'Spicy Korean-style pork bulgogi with rice',
          stock: 15,
          sold: 45,
          image: '',
          createdAt: '2024-01-15T10:30:00Z',
          updatedAt: '2024-01-15T10:30:00Z'
        },
        {
          id: '2',
          name: 'Iced Coffee',
          price: 75,
          category: 'drinks',
          description: 'Cold brewed coffee with milk',
          stock: 30,
          sold: 28,
          image: '',
          createdAt: '2024-01-15T10:30:00Z',
          updatedAt: '2024-01-15T10:30:00Z'
        },
        {
          id: '3',
          name: 'French Fries',
          price: 65,
          category: 'snacks',
          description: 'Crispy golden fries with ketchup',
          stock: 2,
          sold: 32,
          image: '',
          createdAt: '2024-01-15T10:30:00Z',
          updatedAt: '2024-01-15T10:30:00Z'
        }
      ];
      localStorage.setItem('cafe_products', JSON.stringify(sampleProducts));
    }
  } catch (error) {
    console.error('Error initializing sample data:', error);
  }
  
  // Load initial data
  loadProducts();
  loadUsers(); // Load users on initialization
  updateDashboardStats();
  updateInventory();
  updateOrders();
  updateTopSelling();
  loadSalesData();
  
  // Add keyboard shortcuts
  document.addEventListener('keydown', function(e) {
    if ((e.ctrlKey || e.metaKey) && e.key === 'n') {
      e.preventDefault();
      showAddProductModal();
    }
    
    if (e.key === 'Escape') {
      closeProductModal();
      closeRestockModal();
      closeUserModal();
      closeAddStaffModal();
    }
  });
  
  // Show welcome message
  setTimeout(() => {
    showToast('Welcome to Admin Dashboard!', 'info', 2000);
  }, 500);
});