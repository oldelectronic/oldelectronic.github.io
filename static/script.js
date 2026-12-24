"use strict";

/* =========================================
   OLD ELECTRONIC MARKETPLACE
   HTML: templates/index.html
   Backend: Flask / Supabase
========================================= */

const API = "";

let currentUser = null;
let currentPage = "home";
let allProducts = [];
let myProducts = [];
let activeProduct = null;
let activeChat = null;
let chatRefreshTimer = null;
let profileMessageTimer = null;

const $ = (id) => document.getElementById(id);

const CATEGORY_VALUES = [
  "मोबाइल",
  "कंप्यूटर",
  "इलेक्ट्रॉनिक पार्ट्स",
  "टूल्स व मशीनें",
  "ऑटोमोबाइल पार्ट्स",
  "अन्य"
];

/* =========================================
   COMMON HELPERS
========================================= */

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function money(value) {
  const number = Number(value || 0);
  return "₹" + number.toLocaleString("en-IN");
}

function showMessage(element, message, success = true) {
  if (!element) return;

  element.textContent = message;
  element.style.display = "block";
  element.style.color = success ? "#a7f3d0" : "#fecaca";

  clearTimeout(element._messageTimer);

  element._messageTimer = setTimeout(() => {
    element.style.display = "none";
  }, 4000);
}

async function apiRequest(path, options = {}) {
  const config = {
    credentials: "same-origin",
    ...options,
    headers: {
      ...(options.headers || {})
    }
  };

  if (
    config.body &&
    !(config.body instanceof FormData) &&
    typeof config.body !== "string"
  ) {
    config.headers["Content-Type"] = "application/json";
    config.body = JSON.stringify(config.body);
  }

  const response = await fetch(API + path, config);

  let data = {};

  try {
    data = await response.json();
  } catch {
    data = {};
  }

  if (!response.ok) {
    const error = new Error(
      data.error || data.message || `Request failed (${response.status})`
    );

    error.status = response.status;
    error.data = data;

    throw error;
  }

  return data;
}

function getArray(data, keys = []) {
  if (Array.isArray(data)) return data;

  for (const key of keys) {
    if (Array.isArray(data?.[key])) return data[key];
  }

  return [];
}

function getUserId(user = currentUser) {
  return user?.id || user?.user_id || user?.uid || null;
}

function getProductId(product) {
  return product?.id || product?.listing_id || null;
}

function getProductOwner(product) {
  return product?.User_id ||
    product?.user_id ||
    product?.seller_id ||
    null;
}

function isMyProduct(product) {
  return String(getProductOwner(product)) === String(getUserId());
}

function getProductImages(product) {
  if (Array.isArray(product?.images)) {
    return product.images.filter(Boolean);
  }

  if (Array.isArray(product?.image_url)) {
    return product.image_url.filter(Boolean);
  }

  if (typeof product?.image_url === "string" && product.image_url) {
    try {
      const parsed = JSON.parse(product.image_url);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      return [product.image_url];
    }
  }

  if (product?.image_url) return [product.image_url];

  return [];
}

function getMainImage(product) {
  return getProductImages(product)[0] ||
    "https://placehold.co/600x400?text=No+Image";
}

/* =========================================
   AUTHENTICATION
========================================= */

function showAuth() {
  $("authScreen").style.display = "flex";
  $("appScreen").style.display = "none";
}

function showApp() {
  $("authScreen").style.display = "none";
  $("appScreen").style.display = "block";
}

async function checkSession() {
  try {
    const data = await apiRequest("/api/session");

    currentUser = data.user || data;

    if (currentUser && getUserId(currentUser)) {
      showApp();
      await initializeMarketplace();
    } else {
      showAuth();
    }
  } catch {
    showAuth();
  }
}

async function handleLogin(event) {
  event.preventDefault();

  const email = $("loginEmail").value.trim();
  const password = $("loginPassword").value;

  const button = event.submitter;
  if (button) button.disabled = true;

  try {
    const data = await apiRequest("/api/login", {
      method: "POST",
      body: { email, password }
    });

    currentUser = data.user || data;

    if (!getUserId(currentUser)) {
      await checkSession();
    } else {
      showApp();
      await initializeMarketplace();
    }

    $("loginForm").reset();
  } catch (error) {
    showMessage($("authMessage"), error.message, false);
  } finally {
    if (button) button.disabled = false;
  }
}

async function handleSignup(event) {
  event.preventDefault();

  const name = $("signupName").value.trim();
  const email = $("signupEmail").value.trim();
  const password = $("signupPassword").value;

  const button = event.submitter;
  if (button) button.disabled = true;

  try {
    const data = await apiRequest("/api/signup", {
      method: "POST",
      body: {
        name,
        display_name: name,
        email,
        password
      }
    });

    if (data.user && getUserId(data.user)) {
      currentUser = data.user;
      showApp();
      await initializeMarketplace();
    } else {
      showMessage(
        $("authMessage"),
        data.message || "Account created. Please verify your email and login.",
        true
      );

      $("signupForm").reset();
      $("signupSection").style.display = "none";
      $("loginSection").style.display = "block";
    }
  } catch (error) {
    showMessage($("authMessage"), error.message, false);
  } finally {
    if (button) button.disabled = false;
  }
}

async function logout() {
  try {
    await apiRequest("/api/logout", { method: "POST" });
  } catch (error) {
    console.error("Logout:", error);
  }

  currentUser = null;
  allProducts = [];
  myProducts = [];
  activeChat = null;

  clearInterval(chatRefreshTimer);

  showAuth();
}

/* =========================================
   NAVIGATION
========================================= */

function showPage(pageName) {
  const page = $("page-" + pageName);

  if (!page) return;

  document.querySelectorAll(".page").forEach(item => {
    item.style.display = "none";
  });

  page.style.display = "block";
  currentPage = pageName;

  document.querySelectorAll("[data-page]").forEach(button => {
    button.classList.toggle(
      "active",
      button.dataset.page === pageName
    );
  });

  document.body.classList.toggle(
    "chat-open",
    pageName === "chat"
  );

  if (pageName === "home") loadProducts();
  if (pageName === "listings") loadMyListings();
  if (pageName === "profile") loadProfile();
  if (pageName === "cart") loadCart();
  if (pageName === "wishlist") loadWishlist();
  if (pageName === "orders") loadOrders();
  if (pageName === "reviews") loadReviews();
  if (pageName === "chat") loadConversations();
}

function setupNavigation() {
  document.querySelectorAll("[data-page]").forEach(button => {
    button.addEventListener("click", () => {
      showPage(button.dataset.page);
    });
  });
}

/* =========================================
   MARKETPLACE INITIALIZATION
========================================= */

async function initializeMarketplace() {
  showApp();

  setupNavigation();

  await loadProducts();
  await loadProfile();

  showPage("home");
}

/* =========================================
   PRODUCTS
========================================= */

async function loadProducts() {
  const grid = $("productGrid");
  if (!grid) return;

  grid.innerHTML = '<p class="muted">Loading products...</p>';

  try {
    const data = await apiRequest("/api/listings");

    allProducts = getArray(data, ["listings", "products", "data"]);

    renderProducts(allProducts, grid);
  } catch (error) {
    grid.innerHTML =
      `<p class="muted">${escapeHTML(error.message)}</p>`;
  }
}

function renderProducts(products, container) {
  if (!container) return;

  const available = products.filter(product =>
    String(product.status || "active").toLowerCase() !== "sold"
  );

  if (!available.length) {
    container.innerHTML =
      '<p class="muted">No products found.</p>';
    return;
  }

  container.innerHTML = available.map(product => {
    const id = getProductId(product);

    return `
      <article class="product-card">
        <img
          src="${escapeHTML(getMainImage(product))}"
          alt="${escapeHTML(product.title)}"
          loading="lazy"
        >

        <div class="product-card-body">
          <h3>${escapeHTML(product.title)}</h3>

          <div class="product-price">
            ${money(product.price)}
          </div>

          <p class="muted">
            ${escapeHTML(product.category || "")}
          </p>

          <p class="muted">
            ${escapeHTML(product.location || "")}
          </p>

          <button
            type="button"
            data-view-product="${escapeHTML(id)}"
          >
            View Product
          </button>
        </div>
      </article>
    `;
  }).join("");

  container.querySelectorAll("[data-view-product]").forEach(button => {
    button.addEventListener("click", () => {
      const product = products.find(item =>
        String(getProductId(item)) === button.dataset.viewProduct
      );

      if (product) openProductDetails(product);
    });
  });
}

/* =========================================
   SEARCH AND CATEGORY FILTER
========================================= */

function filterProducts() {
  const query = $("searchInput").value.trim().toLowerCase();

  const filtered = allProducts.filter(product => {
    const searchable = [
      product.title,
      product.description,
      product.category,
      product.location
    ].join(" ").toLowerCase();

    return searchable.includes(query);
  });

  renderProducts(filtered, $("productGrid"));
}

function filterByCategory(category) {
  const filtered = allProducts.filter(product =>
    product.category === category
  );

  showPage("home");
  renderProducts(filtered, $("productGrid"));
}

/* =========================================
   PRODUCT DETAILS
========================================= */

function createProductModal() {
  if ($("productDetailModal")) return;

  const modal = document.createElement("div");

  modal.id = "productDetailModal";

  modal.style.cssText = `
    position:fixed;
    inset:0;
    z-index:999;
    background:#0b1220;
    overflow-y:auto;
    display:none;
    padding:20px;
  `;

  modal.innerHTML = `
    <div style="max-width:850px;margin:auto;">
      <button id="closeProductModal"
        style="padding:12px 18px;background:#334155;color:white;border:0;border-radius:8px;">
        Back
      </button>

      <div id="productDetailContent" style="margin-top:20px;"></div>
    </div>
  `;

  document.body.appendChild(modal);

  $("closeProductModal").addEventListener("click", () => {
    modal.style.display = "none";
  });
}

function openProductDetails(product) {
  activeProduct = product;

  createProductModal();

  const images = getProductImages(product);

  const owner = getProductOwner(product);
  const mine = isMyProduct(product);
  const sold = String(product.status || "").toLowerCase() === "sold";

  $("productDetailContent").innerHTML = `
    <h1>${escapeHTML(product.title)}</h1>

    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;margin:20px 0;">
      ${images.length
        ? images.map(image => `
          <img
            src="${escapeHTML(image)}"
            style="width:100%;height:220px;object-fit:contain;background:#172337;border-radius:10px;"
          >
        `).join("")
        : `<img src="${escapeHTML(getMainImage(product))}" style="width:100%;height:220px;object-fit:contain;">`
      }
    </div>

    <h2 style="color:#b58a45;">${money(product.price)}</h2>

    <p style="margin:15px 0;">
      ${escapeHTML(product.description || "No description available.")}
    </p>

    <div class="content-box">
      <p><b>Category:</b> ${escapeHTML(product.category || "")}</p>
      <p><b>Condition:</b> ${escapeHTML(product.condition || "")}</p>
      <p><b>Location:</b> ${escapeHTML(product.location || "")}</p>
      <p><b>Seller:</b> ${escapeHTML(product.seller_name || "Seller")}</p>
      <p><b>Status:</b> ${sold ? "Sold" : "Available"}</p>
    </div>

    <div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:20px;">

      ${!mine && !sold ? `
        <button class="action-btn" id="detailAddCart">Add to Cart</button>
        <button class="action-btn" id="detailAddWishlist">Add to Wishlist</button>
        <button class="action-btn" id="detailChatSeller">Chat with Seller</button>
      ` : ""}

      ${mine ? `
        <button class="action-btn" id="detailSoldButton">
          ${sold ? "Mark as Unsold" : "Mark as Sold"}
        </button>
      ` : ""}

    </div>

    <div id="detailMessage" class="profile-message"></div>
  `;

  $("productDetailModal").style.display = "block";

  $("detailAddCart")?.addEventListener("click", () => addToCart(product));

  $("detailAddWishlist")?.addEventListener("click", () =>
    addToWishlist(product)
  );

  $("detailChatSeller")?.addEventListener("click", () =>
    startChatWithSeller(product)
  );

  $("detailSoldButton")?.addEventListener("click", () =>
    toggleProductStatus(product)
  );
}

/* =========================================
   ADD TO CART
========================================= */

async function addToCart(product) {
  try {
    await apiRequest("/api/cart", {
      method: "POST",
      body: {
        listing_id: getProductId(product),
        product_id: getProductId(product)
      }
    });

    showMessage($("detailMessage"), "Product added to cart.");
  } catch (error) {
    showMessage($("detailMessage"), error.message, false);
  }
}

/* =========================================
   CART
========================================= */

async function loadCart() {
  const box = $("cartContent");
  if (!box) return;

  box.innerHTML = "Loading cart...";

  try {
    const data = await apiRequest("/api/cart");

    const items = getArray(data, ["cart", "items", "data"]);

    if (!items.length) {
      box.innerHTML = '<p class="muted">Your cart is empty.</p>';
      return;
    }

    box.innerHTML = items.map(item => {
      const listing = item.listing || item.product || item;
      const id = item.id || item.listing_id || listing.id;

      return `
        <div style="padding:14px;border-bottom:1px solid #334155;">
          <h3>${escapeHTML(listing.title || "Product")}</h3>
          <p>${money(listing.price)}</p>

          <button class="action-btn"
            data-remove-cart="${escapeHTML(id)}">
            Remove
          </button>
        </div>
      `;
    }).join("");

    box.querySelectorAll("[data-remove-cart]").forEach(button => {
      button.addEventListener("click", async () => {
        await removeCartItem(button.dataset.removeCart);
      });
    });

  } catch (error) {
    box.textContent = error.message;
  }
}

async function removeCartItem(id) {
  try {
    await apiRequest("/api/cart/" + encodeURIComponent(id), {
      method: "DELETE"
    });

    await loadCart();
  } catch (error) {
    alert(error.message);
  }
}

/* =========================================
   WISHLIST
========================================= */

async function addToWishlist(product) {
  try {
    await apiRequest("/api/wishlist", {
      method: "POST",
      body: {
        listing_id: getProductId(product),
        product_id: getProductId(product)
      }
    });

    showMessage($("detailMessage"), "Added to wishlist.");
  } catch (error) {
    showMessage(
      $("detailMessage"),
      error.status === 501
        ? "Wishlist backend is not implemented yet."
        : error.message,
      false
    );
  }
}

async function loadWishlist() {
  const box = $("wishlistContent");

  try {
    const data = await apiRequest("/api/wishlist");

    const items = getArray(data, ["wishlist", "items", "data"]);

    if (!items.length) {
      box.innerHTML = '<p class="muted">Your wishlist is empty.</p>';
      return;
    }

    box.innerHTML = items.map(item => `
      <div style="padding:12px;border-bottom:1px solid #334155;">
        ${escapeHTML(item.title || item.listing?.title || "Wishlist item")}
      </div>
    `).join("");

  } catch (error) {
    box.innerHTML = error.status === 501
      ? '<p class="muted">Wishlist feature needs backend implementation.</p>'
      : escapeHTML(error.message);
  }
}

/* =========================================
   ORDERS
========================================= */

async function loadOrders() {
  const box = $("ordersContent");

  try {
    const data = await apiRequest("/api/orders");

    const orders = getArray(data, ["orders", "data"]);

    box.innerHTML = orders.length
      ? orders.map(order => `
        <div style="padding:12px;border-bottom:1px solid #334155;">
          ${escapeHTML(order.title || order.id || "Order")}
        </div>
      `).join("")
      : '<p class="muted">No orders found.</p>';

  } catch (error) {
    box.innerHTML = error.status === 501
      ? '<p class="muted">Orders feature needs backend implementation.</p>'
      : escapeHTML(error.message);
  }
}

/* =========================================
   REVIEWS
========================================= */

async function loadReviews() {
  const box = $("reviewsContent");

  try {
    const data = await apiRequest("/api/reviews");

    const reviews = getArray(data, ["reviews", "data"]);

    box.innerHTML = reviews.length
      ? reviews.map(review => `
        <div style="padding:12px;border-bottom:1px solid #334155;">
          ${escapeHTML(review.comment || review.message || "")}
        </div>
      `).join("")
      : '<p class="muted">No reviews yet.</p>';

  } catch (error) {
    box.innerHTML = error.status === 501
      ? '<p class="muted">Reviews feature needs backend implementation.</p>'
      : escapeHTML(error.message);
  }
}

/* =========================================
   SELL PRODUCT
========================================= */

async function publishProduct(event) {
  event.preventDefault();

  const button = $("publishButton");
  button.disabled = true;
  button.textContent = "Publishing...";

  try {
    const formData = new FormData();

    formData.append("title", $("productTitle").value.trim());
    formData.append("price", $("productPrice").value);
    formData.append("category", $("productCategory").value);
    formData.append("condition", $("productCondition").value);
    formData.append("location", $("productLocation").value.trim());
    formData.append("phone", $("productPhone").value.trim());
    formData.append("description", $("productDescription").value.trim());

    const images = $("productImages").files;

    for (const image of images) {
      formData.append("images", image);
    }

    const video = $("productVideo").files[0];

    if (video) {
      formData.append("video", video);
    }

    const documents = $("productDocuments").files;

    for (const document of documents) {
      formData.append("documents", document);
    }

    await apiRequest("/api/listings", {
      method: "POST",
      body: formData
    });

    $("sellForm").reset();

    showMessage($("sellMessage"), "Product published successfully.");

    await loadProducts();
    await loadMyListings();

  } catch (error) {
    showMessage($("sellMessage"), error.message, false);
  } finally {
    button.disabled = false;
    button.textContent = "Publish Product";
  }
}

/* =========================================
   MY LISTINGS
========================================= */

async function loadMyListings() {
  const grid = $("myListingsGrid");

  if (!grid) return;

  grid.innerHTML = '<p class="muted">Loading your listings...</p>';

  try {
    const data = await apiRequest("/api/my-listings");

    myProducts = getArray(data, ["listings", "products", "data"]);

    if (!myProducts.length) {
      grid.innerHTML = '<p class="muted">You have not listed any products.</p>';
      return;
    }

    grid.innerHTML = myProducts.map(product => `
      <article class="product-card">
        <img src="${escapeHTML(getMainImage(product))}" alt="Product">

        <div class="product-card-body">
          <h3>${escapeHTML(product.title)}</h3>

          <div class="product-price">${money(product.price)}</div>

          <p class="muted">
            Status: ${escapeHTML(product.status || "active")}
          </p>

          <button data-my-product="${escapeHTML(getProductId(product))}">
            View Product
          </button>
        </div>
      </article>
    `).join("");

    grid.querySelectorAll("[data-my-product]").forEach(button => {
      button.addEventListener("click", () => {
        const product = myProducts.find(item =>
          String(getProductId(item)) === button.dataset.myProduct
        );

        if (product) openProductDetails(product);
      });
    });

  } catch (error) {
    grid.innerHTML = escapeHTML(error.message);
  }
}

/* =========================================
   SOLD / UNSOLD
========================================= */

async function toggleProductStatus(product) {
  const id = getProductId(product);
  const sold = String(product.status || "").toLowerCase() === "sold";

  const endpoint = sold
    ? `/api/listings/${encodeURIComponent(id)}/unsold`
    : `/api/listings/${encodeURIComponent(id)}/sold`;

  try {
    await apiRequest(endpoint, {
      method: "POST"
    });

    product.status = sold ? "active" : "sold";

    $("productDetailModal").style.display = "none";

    await loadProducts();
    await loadMyListings();

    if (currentPage === "listings") {
      showPage("listings");
    }

    alert(sold ? "Product marked as available." : "Product marked as sold.");

  } catch (error) {
    alert(error.message);
  }
}

/* =========================================
   PROFILE
========================================= */

async function loadProfile() {
  try {
    const data = await apiRequest("/api/profile");

    const profile = data.profile || data;

    if ($("profileName")) {
      $("profileName").value =
        profile.display_name || profile.name || "";
    }

    if ($("profilePhone")) {
      $("profilePhone").value = profile.phone || "";
    }

    if ($("profileLocation")) {
      $("profileLocation").value = profile.location || "";
    }

    if (profile.avatar_url && $("profileAvatarPreview")) {
      $("profileAvatarPreview").src = profile.avatar_url;
    }

  } catch (error) {
    console.error("Profile load:", error);
  }
}

async function saveProfile() {
  const button = $("saveProfileButton");

  button.disabled = true;
  button.textContent = "Saving...";

  try {
    const profileData = {
      display_name: $("profileName").value.trim(),
      phone: $("profilePhone").value.trim(),
      location: $("profileLocation").value.trim()
    };

    await apiRequest("/api/profile", {
      method: "POST",
      body: profileData
    });

    showMessage(
      $("profileMessage"),
      "Profile saved successfully.",
      true
    );

  } catch (error) {
    showMessage(
      $("profileMessage"),
      error.message,
      false
    );
  } finally {
    button.disabled = false;
    button.textContent = "Save Profile";
  }
}

/* =========================================
   PROFILE PICTURE PREVIEW
========================================= */

function setupProfilePicture() {
  const input = $("profilePictureInput");
  const preview = $("profileAvatarPreview");

  if (!input || !preview) return;

  input.addEventListener("change", () => {
    const file = input.files?.[0];

    if (!file) return;

    if (!file.type.startsWith("image/")) {
      alert("Please select an image.");
      input.value = "";
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      alert("Please select an image smaller than 5 MB.");
      input.value = "";
      return;
    }

    const reader = new FileReader();

    reader.onload = event => {
      preview.src = event.target.result;
    };

    reader.readAsDataURL(file);
  });
}

/* =========================================
   DIRECT CHAT WITH SELLER
========================================= */

async function startChatWithSeller(product) {
  const sellerId = getProductOwner(product);

  if (!sellerId) {
    alert("Seller information is unavailable.");
    return;
  }

  if (String(sellerId) === String(getUserId())) {
    alert("You cannot chat with yourself.");
    return;
  }

  activeChat = {
    listing_id: getProductId(product),
    peer_id: sellerId,
    product: product
  };

  $("productDetailModal").style.display = "none";

  showPage("chat");

  await openChat(activeChat);
}

/* =========================================
   CHAT INBOX
========================================= */

async function loadConversations() {
  const box = $("chatContent");

  if (!box) return;

  clearInterval(chatRefreshTimer);

  box.innerHTML = `
    <div id="chatInbox">
      <p class="muted">Loading conversations...</p>
    </div>

    <div id="chatConversation" style="display:none;height:100%;flex-direction:column;">
      <div id="chatMessages" style="flex:1;overflow-y:auto;"></div>

      <form id="chatSendForm" class="market-chat-compose">
        <input id="chatMessageInput" type="text"
          placeholder="Type your message..." required>
        <button type="submit">Send</button>
      </form>
    </div>
  `;

  try {
    const data = await apiRequest("/api/chat/conversations");

    const conversations = getArray(
      data,
      ["conversations", "messages", "data"]
    );

    const inbox = $("chatInbox");

    if (!conversations.length) {
      inbox.innerHTML =
        '<p class="muted">No conversations yet. Open a product and select Chat with Seller.</p>';
      return;
    }

    inbox.innerHTML = `
      <h3 style="margin:12px 0;">Your Conversations</h3>
      ${conversations.map(conversation => {
        const peer = conversation.peer_id ||
          conversation.user_id ||
          conversation.other_user_id ||
          conversation.sender_id ||
          conversation.receiver_id;

        return `
          <button
            type="button"
            data-chat-peer="${escapeHTML(peer)}"
            data-chat-listing="${escapeHTML(conversation.listing_id || "")}"
            style="display:block;width:100%;text-align:left;padding:15px;margin-bottom:8px;background:#1e293b;color:white;border:1px solid #334155;border-radius:8px;"
          >
            <b>${escapeHTML(conversation.display_name || conversation.name || "Conversation")}</b>
            <br>
            <span class="muted">${escapeHTML(conversation.last_message || conversation.message || "Open chat")}</span>
          </button>
        `;
      }).join("")}
    `;

    inbox.querySelectorAll("[data-chat-peer]").forEach(button => {
      button.addEventListener("click", () => {
        activeChat = {
          peer_id: button.dataset.chatPeer,
          listing_id: button.dataset.chatListing || null
        };

        openChat(activeChat);
      });
    });

  } catch (error) {
    $("chatInbox").innerHTML = `
      <p class="muted">
        ${escapeHTML(error.message)}
      </p>
    `;
  }
}

/* =========================================
   OPEN CHAT
========================================= */

async function openChat(chat) {
  activeChat = chat;

  const inbox = $("chatInbox");
  const conversation = $("chatConversation");

  if (!conversation) return;

  if (inbox) inbox.style.display = "none";

  conversation.style.display = "flex";

  if (chat.product) {
    const header = document.createElement("div");
    header.style.padding = "10px";
    header.style.borderBottom = "1px solid #334155";
    header.innerHTML = `
      <b>${escapeHTML(chat.product.title)}</b>
      <button type="button" id="backToChatInbox"
        style="float:right;background:#334155;color:white;border:0;padding:7px;border-radius:6px;">
        Conversations
      </button>
    `;

    conversation.prepend(header);

    $("backToChatInbox").addEventListener("click", () => {
      activeChat = null;
      loadConversations();
    });
  }

  $("chatSendForm").onsubmit = sendChatMessage;

  await loadChatMessages();

  clearInterval(chatRefreshTimer);

  chatRefreshTimer = setInterval(() => {
    if (currentPage === "chat" && activeChat) {
      loadChatMessages();
    }
  }, 5000);
}

/* =========================================
   CHAT MESSAGES
========================================= */

async function loadChatMessages() {
  if (!activeChat) return;

  const query = new URLSearchParams();

  if (activeChat.listing_id) {
    query.set("listing_id", activeChat.listing_id);
  }

  if (activeChat.peer_id) {
    query.set("peer_id", activeChat.peer_id);
  }

  try {
    const data = await apiRequest("/api/chat?" + query.toString());

    const messages = getArray(data, ["messages", "data"]);

    const box = $("chatMessages");

    if (!box) return;

    box.innerHTML = messages.map(message => {
      const mine =
        String(message.sender_id) === String(getUserId());

      return `
        <div style="display:flex;justify-content:${mine ? "flex-end" : "flex-start"};margin:10px 0;">
          <div style="max-width:80%;padding:11px 14px;border-radius:12px;background:${mine ? "#334155" : "#263449"};">
            ${escapeHTML(message.message || message.text || "")}
            <div style="font-size:10px;color:#94a3b8;margin-top:5px;">
              ${escapeHTML(message.created_at || "")}
            </div>
          </div>
        </div>
      `;
    }).join("");

    box.scrollTop = box.scrollHeight;

  } catch (error) {
    console.error("Chat messages:", error);
  }
}

/* =========================================
   SEND CHAT MESSAGE
========================================= */

async function sendChatMessage(event) {
  event.preventDefault();

  if (!activeChat) return;

  const input = $("chatMessageInput");
  const message = input.value.trim();

  if (!message) return;

  const button = event.submitter;
  if (button) button.disabled = true;

  try {
    await apiRequest("/api/chat", {
      method: "POST",
      body: {
        listing_id: activeChat.listing_id,
        receiver_id: activeChat.peer_id,
        message: message
      }
    });

    input.value = "";

    await loadChatMessages();

  } catch (error) {
    alert(error.message);
  } finally {
    if (button) button.disabled = false;
  }
}

/* =========================================
   LANGUAGE SETTING
========================================= */

function setupLanguage() {
  const select = $("languageSelect");

  if (!select) return;

  const saved = localStorage.getItem("marketplaceLanguage") || "en";

  select.value = saved;

  select.addEventListener("change", () => {
    localStorage.setItem("marketplaceLanguage", select.value);

    if (select.value !== "en") {
      alert("Language selection saved. Full translations require translation support.");
    }
  });
}

/* =========================================
   EVENT LISTENERS
========================================= */

function setupEventListeners() {

  $("loginForm")?.addEventListener("submit", handleLogin);

  $("signupForm")?.addEventListener("submit", handleSignup);

  $("logoutButton")?.addEventListener("click", logout);

  $("searchButton")?.addEventListener("click", filterProducts);

  $("searchInput")?.addEventListener("input", filterProducts);

  $("sellForm")?.addEventListener("submit", publishProduct);

  $("saveProfileButton")?.addEventListener("click", saveProfile);

  document.querySelectorAll("[data-category]").forEach(button => {
    button.addEventListener("click", () => {
      filterByCategory(button.dataset.category);
    });
  });

  $("chatBackButton")?.addEventListener("click", () => {
    clearInterval(chatRefreshTimer);
    activeChat = null;
    showPage("home");
  });
}

/* =========================================
   START APPLICATION
========================================= */

document.addEventListener("DOMContentLoaded", async () => {

  setupEventListeners();
  setupNavigation();
  setupProfilePicture();
  setupLanguage();

  await checkSession();

});
