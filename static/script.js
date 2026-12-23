"use strict";

/* ==========================================
   OLD ELECTRONIC MARKETPLACE
   Complete Main JavaScript
========================================== */

const API = "";

let currentUser = null;
let allProducts = [];
let myProducts = [];
let cartItems = [];
let wishlistItems = [];
let activeCategory = "";
let searchText = "";
let currentDetailProduct = null;

let activeChatUser = "";
let activeChatListing = "";
let chatRefreshTimer = null;

const $ = id => document.getElementById(id);

/* ==========================================
   API REQUEST
========================================== */

async function request(url, options = {}) {
    const config = {
        method: options.method || "GET",
        credentials: "same-origin",
        headers: { ...(options.headers || {}) }
    };

    if (options.body !== undefined) {
        if (options.body instanceof FormData) {
            config.body = options.body;
        } else {
            config.body = JSON.stringify(options.body);
            config.headers["Content-Type"] = "application/json";
        }
    }

    let response;

    try {
        response = await fetch(API + url, config);
    } catch {
        throw new Error("Network error. Check your internet connection.");
    }

    const text = await response.text();
    let data = {};

    try {
        data = text ? JSON.parse(text) : {};
    } catch {
        data = { error: text || "Invalid server response" };
    }

    if (!response.ok) {
        throw new Error(
            data.error || data.message || `Server error (${response.status})`
        );
    }

    return data;
}

/* ==========================================
   HELPERS
========================================== */

function getArray(data, keys = []) {
    if (Array.isArray(data)) return data;

    for (const key of keys) {
        if (Array.isArray(data?.[key])) return data[key];
    }

    return [];
}

function showMessage(id, text, error = false) {
    const element = $(id);
    if (!element) return;

    element.textContent = text;
    element.style.color = error ? "#dc2626" : "#16a34a";
}

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

function getImages(product) {
    if (Array.isArray(product.images)) {
        return product.images.filter(Boolean);
    }

    if (product.image_url) {
        try {
            const parsed = JSON.parse(product.image_url);
            if (Array.isArray(parsed)) return parsed.filter(Boolean);
        } catch {
            return [product.image_url];
        }

        return [product.image_url];
    }

    return [];
}

function getImage(product) {
    return getImages(product)[0] || "";
}

function getCurrentUserId() {
    return currentUser?.id || currentUser?.user_id || "";
}

function setButtonLoading(button, loading, originalText) {
    if (!button) return;

    button.disabled = loading;
    button.textContent = loading ? "Please wait..." : originalText;
}

function stopChatRefresh() {
    if (chatRefreshTimer) {
        clearInterval(chatRefreshTimer);
        chatRefreshTimer = null;
    }
}

/* ==========================================
   COMMON DESIGN
========================================== */

function installMarketplaceStyles() {
    if ($("marketplaceDynamicStyles")) return;

    const style = document.createElement("style");
    style.id = "marketplaceDynamicStyles";

    style.textContent = `
        .product-card {
            background:#fff;
            border:1px solid #e2e8f0;
            border-radius:16px;
            padding:15px;
            margin:12px 0;
            box-shadow:0 4px 14px rgba(0,0,0,.06);
            overflow:hidden;
        }

        .product-card img {
            width:100%;
            max-height:240px;
            object-fit:contain;
            border-radius:12px;
            background:#f1f5f9;
        }

        .product-card button {
            border:0;
            border-radius:9px;
            padding:11px 14px;
            margin:5px 4px 5px 0;
            background:#1769aa;
            color:white;
            font-weight:700;
            cursor:pointer;
        }

        .product-card button:active,
        .detail-actions button:active {
            transform:scale(.98);
        }

        #productDetailsModal {
            position:fixed;
            inset:0;
            z-index:99999;
            width:100%;
            height:100%;
            overflow-y:auto;
            background:#f1f5f9;
            color:#172033;
        }

        #productDetailsModal * {
            box-sizing:border-box;
        }

        .detail-header {
            position:sticky;
            top:0;
            z-index:5;
            display:flex;
            justify-content:space-between;
            align-items:center;
            padding:15px;
            background:#10243e;
            color:white;
            box-shadow:0 2px 10px #0002;
        }

        .detail-header strong {
            font-size:19px;
        }

        .detail-close {
            background:#dc2626;
            color:white;
            border:0;
            padding:11px 16px;
            border-radius:10px;
            font-weight:bold;
            cursor:pointer;
        }

        .detail-content {
            max-width:850px;
            margin:auto;
            padding:18px;
        }

        .detail-title {
            font-size:25px;
            color:#10243e;
            overflow-wrap:anywhere;
        }

        .detail-price {
            color:#15803d;
            font-size:28px;
            font-weight:800;
            margin:14px 0;
        }

        .detail-images {
            display:grid;
            grid-template-columns:1fr;
            gap:12px;
        }

        .detail-images img {
            width:100%;
            max-height:420px;
            object-fit:contain;
            background:white;
            border-radius:14px;
            border:1px solid #e2e8f0;
        }

        .detail-info {
            background:white;
            padding:18px;
            margin-top:16px;
            border-radius:14px;
            line-height:1.8;
            box-shadow:0 2px 10px #0001;
            overflow-wrap:anywhere;
        }

        .detail-actions {
            display:grid;
            grid-template-columns:1fr;
            gap:12px;
            margin:22px 0 35px;
        }

        .detail-actions button {
            width:100%;
            min-height:54px;
            border:0;
            border-radius:12px;
            color:white;
            font-size:16px;
            font-weight:700;
            cursor:pointer;
        }

        .detail-cart { background:#0284c7; }
        .detail-wishlist { background:#9333ea; }
        .detail-chat { background:#16a34a; }

        @media(min-width:650px) {
            .detail-actions {
                grid-template-columns:repeat(3,1fr);
            }
        }

        .chat-panel {
            background:white;
            border-radius:14px;
            padding:15px;
        }

        .chat-panel input {
            border:1px solid #cbd5e1;
            border-radius:8px;
        }
    `;

    document.head.appendChild(style);
}

/* ==========================================
   AUTH SCREENS
========================================== */

function showAuth() {
    stopChatRefresh();

    if ($("authScreen")) {
        $("authScreen").style.display = "block";
        $("authScreen").classList.remove("hidden");
    }

    if ($("appScreen")) {
        $("appScreen").style.display = "none";
        $("appScreen").classList.add("hidden");
    }
}

function showApp() {
    if ($("authScreen")) {
        $("authScreen").style.display = "none";
        $("authScreen").classList.add("hidden");
    }

    if ($("appScreen")) {
        $("appScreen").style.display = "block";
        $("appScreen").classList.remove("hidden");
    }
}

/* ==========================================
   PAGE NAVIGATION
========================================== */

function showPage(page) {
    document.querySelectorAll("[id^='page-']").forEach(element => {
        element.style.display = "none";
        element.classList.add("hidden");
    });

    const selected = $("page-" + page);

    if (selected) {
        selected.style.display = "block";
        selected.classList.remove("hidden");
    }

    document.querySelectorAll("[data-page]").forEach(button => {
        button.classList.toggle("active", button.dataset.page === page);
    });

    $("sidebar")?.classList.remove("open");

    if (page !== "chat") stopChatRefresh();

    if (page === "home") renderProducts();
    if (page === "listings") loadMyListings();
    if (page === "profile") loadProfile();
    if (page === "cart") loadCart();
    if (page === "wishlist") loadWishlist();
    if (page === "orders") loadOrders();
    if (page === "chat") showChatInterface();
    if (page === "reviews") showReviewsNotice();
}

/* ==========================================
   SESSION
========================================== */

async function checkSession() {
    try {
        const data = await request("/api/session");

        if (data.logged_in && data.user) {
            currentUser = data.user;
            showApp();
            await loadProducts();
            showPage("home");
        } else {
            currentUser = null;
            showAuth();
        }
    } catch (error) {
        console.error("Session:", error);
        currentUser = null;
        showAuth();
    }
}

/* ==========================================
   LOGIN
========================================== */

async function loginUser(event) {
    event?.preventDefault();

    const email = $("loginEmail")?.value.trim();
    const password = $("loginPassword")?.value;

    if (!email || !password) {
        showMessage("authMessage", "Enter your email and password.", true);
        return;
    }

    const button = $("loginButton");
    setButtonLoading(button, true, "Login");

    try {
        const data = await request("/api/login", {
            method:"POST",
            body:{ email, password }
        });

        currentUser = data.user || null;

        if (!currentUser) {
            throw new Error("Login response did not contain user information.");
        }

        showApp();
        await loadProducts();
        showPage("home");

    } catch (error) {
        showMessage("authMessage", error.message, true);
    } finally {
        setButtonLoading(button, false, "Login");
    }
}

/* ==========================================
   SIGNUP
========================================== */

async function signupUser(event) {
    event?.preventDefault();

    const name = $("signupName")?.value.trim();
    const email = $("signupEmail")?.value.trim();
    const password = $("signupPassword")?.value;

    if (!name || !email || !password) {
        showMessage("authMessage", "Please complete all required fields.", true);
        return;
    }

    const button = $("signupButton");
    setButtonLoading(button, true, "Sign Up");

    try {
        const data = await request("/api/signup", {
            method:"POST",
            body:{
                name,
                display_name:name,
                email,
                password
            }
        });

        if (data.user && data.session) {
            currentUser = data.user;
            showApp();
            await loadProducts();
            showPage("home");
        } else {
            showMessage(
                "authMessage",
                data.message || "Account created. Please log in."
            );
        }

    } catch (error) {
        showMessage("authMessage", error.message, true);
    } finally {
        setButtonLoading(button, false, "Sign Up");
    }
}

/* ==========================================
   LOGOUT
========================================== */

async function logoutUser() {
    stopChatRefresh();

    try {
        await request("/api/logout", { method:"POST" });
    } catch (error) {
        console.error("Logout:", error);
    }

    currentUser = null;
    allProducts = [];
    myProducts = [];
    cartItems = [];
    wishlistItems = [];
    activeChatUser = "";
    activeChatListing = "";

    document.body.style.overflow = "";
    showAuth();
}

/* ==========================================
   PRODUCTS
========================================== */

async function loadProducts() {
    const container = $("productGrid");

    if (container) container.textContent = "Loading products...";

    try {
        const data = await request("/api/listings");
        allProducts = getArray(data, ["listings", "data"]);
        renderProducts();
    } catch (error) {
        console.error("Products:", error);

        if (container) {
            container.textContent = "Unable to load products: " + error.message;
        }
    }
}

/* ==========================================
   PRODUCT FILTERING
========================================== */

function getFilteredProducts() {
    return allProducts.filter(product => {
        const categoryMatch =
            !activeCategory || product.category === activeCategory;

        const combinedText = [
            product.title,
            product.description,
            product.category,
            product.location
        ].join(" ").toLowerCase();

        const searchMatch =
            !searchText || combinedText.includes(searchText);

        return categoryMatch && searchMatch;
    });
}

/* ==========================================
   PRODUCT DISPLAY
========================================== */

function renderProducts(
    products = getFilteredProducts(),
    containerId = "productGrid"
) {
    const container = $(containerId);
    if (!container) return;

    container.innerHTML = "";

    if (!products.length) {
        container.textContent = "No products found.";
        return;
    }

    products.forEach(product => {
        const card = document.createElement("article");
        card.className = "product-card";

        const image = document.createElement("img");
        image.src = getImage(product) ||
            "https://placehold.co/400x300?text=No+Image";
        image.alt = product.title || "Product";
        image.loading = "lazy";

        image.addEventListener("error", () => {
            image.onerror = null;
            image.src = "https://placehold.co/400x300?text=No+Image";
        });

        const title = document.createElement("h3");
        title.textContent = product.title || "Untitled Product";

        const price = document.createElement("p");
        price.textContent = "₹" + (product.price ?? "");

        const category = document.createElement("p");
        category.textContent = product.category || "";

        const location = document.createElement("p");
        location.textContent = product.location || "";

        const view = document.createElement("button");
        view.type = "button";
        view.textContent = "View Details";
        view.addEventListener("click", () => showProductDetails(product.id));

        const cart = document.createElement("button");
        cart.type = "button";
        cart.textContent = "Add to Cart";
        cart.addEventListener("click", () => addToCart(product.id));

        const wishlist = document.createElement("button");
        wishlist.type = "button";
        wishlist.textContent = "Add to Wishlist";
        wishlist.addEventListener("click", () => addToWishlist(product.id));

        const chat = document.createElement("button");
        chat.type = "button";
        chat.textContent = "Chat with Seller";
        chat.addEventListener("click", () => startProductChat(product));

        card.append(
            image, title, price, category, location,
            view, cart, wishlist, chat
        );

        container.appendChild(card);
    });
}

/* ==========================================
   FULL SCREEN PRODUCT DETAILS
========================================== */

function showProductDetails(id) {
    const product = allProducts.find(
        item => String(item.id) === String(id)
    );

    if (!product) {
        alert("Product not found.");
        return;
    }

    currentDetailProduct = product;

    let modal = $("productDetailsModal");

    if (!modal) {
        modal = document.createElement("div");
        modal.id = "productDetailsModal";
        document.body.appendChild(modal);
    }

    const images = getImages(product);

    modal.innerHTML = `
        <div class="detail-header">
            <strong>Product Details</strong>
            <button type="button"
                class="detail-close"
                id="closeProductDetails">
                ✕ Close
            </button>
        </div>

        <div class="detail-content">

            <h1 class="detail-title">
                ${escapeHTML(product.title)}
            </h1>

            <div class="detail-price">
                ₹${escapeHTML(product.price)}
            </div>

            <div class="detail-images">
                ${
                    images.length
                    ? images.map(image => `
                        <img src="${escapeHTML(image)}"
                             alt="Product image">
                    `).join("")
                    : "<p>No product images available.</p>"
                }
            </div>

            <div class="detail-info">
                <p><strong>Category:</strong>
                    ${escapeHTML(product.category)}
                </p>

                <p><strong>Condition:</strong>
                    ${escapeHTML(product.condition)}
                </p>

                <p><strong>Location:</strong>
                    ${escapeHTML(product.location)}
                </p>

                <p><strong>Description:</strong><br>
                    ${escapeHTML(product.description)}
                </p>

                <p><strong>Seller phone:</strong>
                    ${escapeHTML(product.phone)}
                </p>
            </div>

            ${
                product.video_url
                ? `
                    <div class="detail-info">
                        <strong>Product Video</strong>
                        <video controls
                            style="width:100%;margin-top:10px;border-radius:12px;">
                            <source src="${escapeHTML(product.video_url)}">
                        </video>
                    </div>
                `
                : ""
            }

            <div class="detail-actions">
                <button type="button"
                    class="detail-cart"
                    id="detailAddCart">
                    🛒 Add to Cart
                </button>

                <button type="button"
                    class="detail-wishlist"
                    id="detailAddWishlist">
                    ♥ Add to Wishlist
                </button>

                <button type="button"
                    class="detail-chat"
                    id="detailChatSeller">
                    💬 Chat with Seller
                </button>
            </div>
        </div>
    `;

    modal.style.display = "block";
    document.body.style.overflow = "hidden";

    $("closeProductDetails").onclick = () => {
        modal.style.display = "none";
        document.body.style.overflow = "";
    };

    $("detailAddCart").onclick = () => addToCart(product.id);

    $("detailAddWishlist").onclick = () => addToWishlist(product.id);

    $("detailChatSeller").onclick = () => {
        modal.style.display = "none";
        document.body.style.overflow = "";
        startProductChat(product);
    };
}

/* ==========================================
   SEARCH
========================================== */

function searchProducts() {
    searchText = ($("searchInput")?.value || "").trim().toLowerCase();
    renderProducts();
}

/* ==========================================
   CATEGORY
========================================== */

function filterCategory(category) {
    activeCategory = category || "";
    searchText = "";

    if ($("searchInput")) $("searchInput").value = "";

    showPage("home");
    renderProducts();
}

/* ==========================================
   PUBLISH PRODUCT
========================================== */

async function publishProduct(event) {
    event?.preventDefault();

    const title = $("productTitle")?.value.trim();
    const price = $("productPrice")?.value;
    const category = $("productCategory")?.value;
    const condition = $("productCondition")?.value;
    const location = $("productLocation")?.value.trim();
    const phone = $("productPhone")?.value.trim();
    const description = $("productDescription")?.value.trim();

    if (!title || !price || !category || !description) {
        showMessage("sellMessage", "Please complete all required fields.", true);
        return;
    }

    const formData = new FormData();

    formData.append("title", title);
    formData.append("price", price);
    formData.append("category", category);
    formData.append("condition", condition || "");
    formData.append("location", location || "");
    formData.append("phone", phone || "");
    formData.append("description", description);

    const images = $("productImages")?.files || [];
    const video = $("productVideo")?.files?.[0];
    const documents = $("productDocuments")?.files || [];

    for (const image of images) {
        formData.append("images", image);
    }

    if (video) formData.append("video", video);

    for (const file of documents) {
        formData.append("documents", file);
    }

    const button = $("publishButton");
    setButtonLoading(button, true, "Publish Product");

    try {
        await request("/api/listings", {
            method:"POST",
            body:formData
        });

        showMessage("sellMessage", "Product published successfully!");

        [
            "productTitle",
            "productPrice",
            "productLocation",
            "productPhone",
            "productDescription",
            "productImages",
            "productVideo",
            "productDocuments"
        ].forEach(id => {
            if ($(id)) $(id).value = "";
        });

        if ($("productCategory")) $("productCategory").selectedIndex = 0;
        if ($("productCondition")) $("productCondition").selectedIndex = 0;

        await loadProducts();
        await loadMyListings();

    } catch (error) {
        showMessage("sellMessage", error.message, true);
    } finally {
        setButtonLoading(button, false, "Publish Product");
    }
}

/* ==========================================
   MY LISTINGS
========================================== */

async function loadMyListings() {
    const container = $("myListingsGrid");
    if (!container) return;

    container.textContent = "Loading your listings...";

    try {
        const data = await request("/api/my-listings");
        myProducts = getArray(data, ["listings", "data"]);

        container.innerHTML = "";

        if (!myProducts.length) {
            container.textContent = "You have not listed any products yet.";
            return;
        }

        myProducts.forEach(product => {
            const card = document.createElement("div");
            card.className = "product-card";

            const image = document.createElement("img");
            image.src = getImage(product) ||
                "https://placehold.co/400x300?text=No+Image";
            image.alt = product.title || "Product";

            const title = document.createElement("h3");
            title.textContent = product.title || "";

            const price = document.createElement("p");
            price.textContent = "₹" + (product.price ?? "");

            const deleteButton = document.createElement("button");
            deleteButton.type = "button";
            deleteButton.textContent = "Delete Listing";

            deleteButton.addEventListener("click", async () => {
                if (!confirm("Are you sure you want to delete this listing?")) {
                    return;
                }

                try {
                    await request(
                        "/api/listings/" + encodeURIComponent(product.id),
                        { method:"DELETE" }
                    );

                    await loadMyListings();
                    await loadProducts();

                } catch (error) {
                    alert(error.message);
                }
            });

            card.append(image, title, price, deleteButton);
            container.appendChild(card);
        });

    } catch (error) {
        container.textContent = error.message;
    }
}

/* ==========================================
   PROFILE
========================================== */

async function loadProfile() {
    try {
        const data = await request("/api/profile");
        const profile = data.profile || data;

        if ($("profileName")) {
            $("profileName").value = profile.display_name || "";
        }

        if ($("profilePhone")) {
            $("profilePhone").value = profile.phone || "";
        }

        if ($("profileLocation")) {
            $("profileLocation").value = profile.location || "";
        }

    } catch (error) {
        console.error("Profile:", error);
    }
}

async function saveProfile(event) {
    event?.preventDefault();

    const profile = {
        display_name:$("profileName")?.value.trim() || "",
        phone:$("profilePhone")?.value.trim() || "",
        location:$("profileLocation")?.value.trim() || ""
    };

    try {
        await request("/api/profile", {
            method:"POST",
            body:profile
        });

        showMessage("profileMessage", "Profile saved successfully.");

    } catch (error) {
        showMessage("profileMessage", error.message, true);
    }
}

/* ==========================================
   CART
========================================== */

async function addToCart(listingId) {
    try {
        await request("/api/cart", {
            method:"POST",
            body:{
                listing_id:listingId,
                quantity:1
            }
        });

        alert("Product added to cart.");
        await loadCart();

    } catch (error) {
        alert(error.message);
    }
}

async function loadCart() {
    const container = $("cartContent");
    if (!container) return;

    container.textContent = "Loading cart...";

    try {
        const data = await request("/api/cart");
        cartItems = getArray(data, ["cart", "items", "data"]);

        container.innerHTML = "";

        if (!cartItems.length) {
            container.textContent = "Your cart is empty.";
            return;
        }

        cartItems.forEach(item => {
            const product = item.listing || item.product || item;

            const row = document.createElement("div");
            row.className = "product-card";

            const title = document.createElement("h3");
            title.textContent = product.title || "Product";

            const price = document.createElement("p");
            price.textContent = "₹" + (product.price ?? "");

            const quantity = document.createElement("p");
            quantity.textContent = "Quantity: " + (item.quantity || 1);

            row.append(title, price, quantity);
            container.appendChild(row);
        });

    } catch (error) {
        container.textContent = error.message;
    }
}

/* ==========================================
   WISHLIST
========================================== */

async function addToWishlist(listingId) {
    try {
        await request("/api/wishlist", {
            method:"POST",
            body:{ listing_id:listingId }
        });

        alert("Product added to wishlist.");
        await loadWishlist();

    } catch (error) {
        alert("Wishlist is not available yet: " + error.message);
    }
}

async function loadWishlist() {
    const container = $("wishlistContent");
    if (!container) return;

    container.textContent = "Loading wishlist...";

    try {
        const data = await request("/api/wishlist");
        wishlistItems = getArray(data, ["wishlist", "items", "data"]);

        container.innerHTML = "";

        if (!wishlistItems.length) {
            container.textContent = "Your wishlist is empty.";
            return;
        }

        wishlistItems.forEach(item => {
            const product = item.listing || item.product || item;

            const row = document.createElement("div");
            row.className = "product-card";

            const title = document.createElement("h3");
            title.textContent = product.title || "Product";

            const price = document.createElement("p");
            price.textContent = "₹" + (product.price ?? "");

            row.append(title, price);
            container.appendChild(row);
        });

    } catch (error) {
        container.textContent = "Wishlist is not connected to the server yet.";
    }
}

/* ==========================================
   ORDERS
========================================== */

async function loadOrders() {
    const container = $("ordersContent");
    if (!container) return;

    container.textContent = "Loading orders...";

    try {
        const data = await request("/api/orders");
        const orders = getArray(data, ["orders", "data"]);

        container.innerHTML = "";

        if (!orders.length) {
            container.textContent = "No orders found.";
            return;
        }

        orders.forEach(order => {
            const row = document.createElement("div");
            row.className = "product-card";

            const title = document.createElement("h3");
            title.textContent = "Order #" + (order.id || "");

            const status = document.createElement("p");
            status.textContent = "Status: " + (order.status || "Pending");

            row.append(title, status);
            container.appendChild(row);
        });

    } catch (error) {
        container.textContent = "Orders are not connected to the server yet.";
    }
}

/* ==========================================
   CHAT - START FROM PRODUCT
========================================== */

function startProductChat(product) {
    if (!currentUser) {
        alert("Please log in first.");
        return;
    }

    const sellerId = product.User_id || product.user_id;

    if (!sellerId) {
        alert("Seller information is not available.");
        return;
    }

    if (String(sellerId) === String(getCurrentUserId())) {
        alert("You cannot chat with yourself about your own listing.");
        return;
    }

    activeChatUser = String(sellerId);
    activeChatListing = String(product.id);

    showPage("chat");
    showChatInterface();
    loadChatMessages();
}

/* ==========================================
   CHAT - INTERFACE
========================================== */

function showChatInterface() {
    const container = $("chatContent");
    if (!container) return;

    container.innerHTML = `
        <div class="chat-panel">
            <h3>Messages</h3>

            <p>
                Start a conversation from a product using
                the "Chat with Seller" button.
            </p>

            <div style="margin:12px 0;">
                <label for="chatUserId">Other user's ID</label>
                <input id="chatUserId"
                    type="text"
                    placeholder="Enter seller or buyer user ID"
                    style="width:100%;padding:12px;">
            </div>

            <div style="margin:12px 0;">
                <label for="chatListingId">Listing ID (optional)</label>
                <input id="chatListingId"
                    type="text"
                    placeholder="Enter product listing ID"
                    style="width:100%;padding:12px;">
            </div>

            <button type="button" id="openChatButton">
                Open Conversation
            </button>

            <hr>

            <div id="chatConversation">
                Select a product to start chatting.
            </div>
        </div>
    `;

    $("openChatButton")?.addEventListener("click", () => {
        const userId = $("chatUserId")?.value.trim();
        const listingId = $("chatListingId")?.value.trim();

        if (!userId) {
            alert("Please enter the other user's ID.");
            return;
        }

        if (userId === String(getCurrentUserId())) {
            alert("You cannot chat with yourself.");
            return;
        }

        activeChatUser = userId;
        activeChatListing = listingId;

        loadChatMessages();
    });

    if (activeChatUser) $("chatUserId").value = activeChatUser;
    if (activeChatListing) $("chatListingId").value = activeChatListing;
}

/* ==========================================
   CHAT - LOAD MESSAGES
========================================== */

async function loadChatMessages() {
    const conversation = $("chatConversation");
    if (!conversation) return;

    if (!activeChatUser && !activeChatListing) {
        conversation.textContent = "Select a product to start a conversation.";
        return;
    }

    conversation.textContent = "Loading messages...";

    try {
        const params = new URLSearchParams();

        if (activeChatListing) {
            params.set("listing_id", activeChatListing);
        }

        if (activeChatUser) {
            params.set("user_id", activeChatUser);
        }

        const data = await request("/api/chat?" + params.toString());
        const messages = getArray(data, ["messages", "data"]);

        renderChatMessages(messages);

        stopChatRefresh();

        chatRefreshTimer = setInterval(() => {
            if ($("page-chat")?.style.display !== "none") {
                refreshChatMessages();
            }
        }, 8000);

    } catch (error) {
        conversation.textContent = "Unable to load messages: " + error.message;
    }
}

/* ==========================================
   CHAT - DISPLAY MESSAGES
========================================== */

function renderChatMessages(messages) {
    const conversation = $("chatConversation");
    if (!conversation) return;

    const oldInput = $("chatMessageInput");
    const draft = oldInput?.value || "";

    conversation.innerHTML = "";

    const messageArea = document.createElement("div");

    messageArea.style.cssText = `
        max-height:350px;
        overflow-y:auto;
        padding:10px;
        border:1px solid #ddd;
        border-radius:8px;
        margin:10px 0;
    `;

    if (!messages.length) {
        const empty = document.createElement("p");
        empty.textContent = "No messages yet. Send the first message.";
        messageArea.appendChild(empty);
    }

    messages.forEach(message => {
        const item = document.createElement("div");

        const senderId = message.sender_id || message.senderId;
        const mine = String(senderId) === String(getCurrentUserId());

        item.style.cssText = `
            margin:8px 0;
            padding:10px;
            border-radius:8px;
            max-width:85%;
            ${mine
                ? "margin-left:auto;background:#dbeafe;"
                : "margin-right:auto;background:#f1f5f9;"}
        `;

        const text = document.createElement("p");
        text.textContent = message.message || "";

        const date = document.createElement("small");

        if (message.created_at) {
            const parsedDate = new Date(message.created_at);
            date.textContent = Number.isNaN(parsedDate.getTime())
                ? ""
                : parsedDate.toLocaleString();
        }

        item.append(text, date);
        messageArea.appendChild(item);
    });

    const form = document.createElement("form");
    form.id = "chatSendForm";
    form.style.cssText = "display:flex;gap:8px;margin-top:10px;";

    const input = document.createElement("input");
    input.id = "chatMessageInput";
    input.type = "text";
    input.placeholder = "Type your message...";
    input.required = true;
    input.maxLength = 4000;
    input.value = draft;
    input.style.cssText = "flex:1;min-width:0;padding:12px;";

    const send = document.createElement("button");
    send.type = "submit";
    send.textContent = "Send";

    form.append(input, send);
    conversation.append(messageArea, form);

    messageArea.scrollTop = messageArea.scrollHeight;

    form.addEventListener("submit", sendChatMessage);
}

/* ==========================================
   CHAT - REFRESH
========================================== */

async function refreshChatMessages() {
    if (!activeChatUser && !activeChatListing) return;

    try {
        const params = new URLSearchParams();

        if (activeChatListing) {
            params.set("listing_id", activeChatListing);
        }

        if (activeChatUser) {
            params.set("user_id", activeChatUser);
        }

        const data = await request("/api/chat?" + params.toString());
        const messages = getArray(data, ["messages", "data"]);

        renderChatMessages(messages);

    } catch (error) {
        console.error("Chat refresh:", error);
    }
}

/* ==========================================
   CHAT - SEND MESSAGE
========================================== */

async function sendChatMessage(event) {
    event?.preventDefault();

    const input = $("chatMessageInput");
    const message = input?.value.trim();

    if (!message) return;

    if (!activeChatUser && !activeChatListing) {
        alert("Please select a conversation first.");
        return;
    }

    const sendButton = $("chatSendForm")?.querySelector("button");
    setButtonLoading(sendButton, true, "Send");

    try {
        const body = { message };

        if (activeChatUser) {
            body.receiver_id = activeChatUser;
        }

        if (activeChatListing) {
            body.listing_id = activeChatListing;
        }

        await request("/api/chat", {
            method:"POST",
            body
        });

        await refreshChatMessages();

    } catch (error) {
        alert("Message could not be sent: " + error.message);
    } finally {
        const button = $("chatSendForm")?.querySelector("button");

        if (button) {
            button.disabled = false;
            button.textContent = "Send";
        }
    }
}

/* ==========================================
   REVIEWS
========================================== */

function showReviewsNotice() {
    const container = $("reviewsContent");
    if (!container) return;

    container.textContent =
        "Reviews are not connected to the backend yet.";
}

/* ==========================================
   LANGUAGE
========================================== */

function setupLanguage() {
    const selector = $("languageSelect");
    if (!selector) return;

    const saved = localStorage.getItem("oldElectronicLanguage");

    if (saved) selector.value = saved;

    selector.addEventListener("change", () => {
        localStorage.setItem(
            "oldElectronicLanguage",
            selector.value
        );

        alert("Language preference saved.");
    });
}

/* ==========================================
   NAVIGATION EVENTS
========================================== */

function setupNavigation() {
    document.querySelectorAll("[data-page]").forEach(button => {
        button.addEventListener("click", () => {
            showPage(button.dataset.page);
        });
    });

    document.querySelectorAll("[data-category]").forEach(button => {
        button.addEventListener("click", () => {
            filterCategory(button.dataset.category);
        });
    });

    $("menuButton")?.addEventListener("click", () => {
        $("sidebar")?.classList.toggle("open");
    });
}

/* ==========================================
   EVENT SETUP
========================================== */

function setupEvents() {
    if ($("loginForm")) {
        $("loginForm").addEventListener("submit", loginUser);
    } else {
        $("loginButton")?.addEventListener("click", loginUser);
    }

    if ($("signupForm")) {
        $("signupForm").addEventListener("submit", signupUser);
    } else {
        $("signupButton")?.addEventListener("click", signupUser);
    }

    $("logoutButton")?.addEventListener("click", logoutUser);

    $("publishButton")?.addEventListener("click", publishProduct);

    $("saveProfileButton")?.addEventListener("click", saveProfile);

    $("searchButton")?.addEventListener("click", searchProducts);

    $("searchInput")?.addEventListener("input", searchProducts);

    $("showSignup")?.addEventListener("click", () => {
        if ($("loginForm")) $("loginForm").style.display = "none";
        if ($("signupForm")) $("signupForm").style.display = "block";
    });

    $("showLogin")?.addEventListener("click", () => {
        if ($("signupForm")) $("signupForm").style.display = "none";
        if ($("loginForm")) $("loginForm").style.display = "block";
    });
}

/* ==========================================
   START APPLICATION
========================================== */

document.addEventListener("DOMContentLoaded", () => {
    installMarketplaceStyles();
    setupEvents();
    setupNavigation();
    setupLanguage();
    checkSession();
});
