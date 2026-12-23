"use strict";

/* ==========================================
   OLD ELECTRONIC MARKETPLACE
   Main JavaScript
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

const $ = (id) => document.getElementById(id);

/* ==========================================
   API REQUEST
========================================== */

async function request(url, options = {}) {
    const config = {
        method: options.method || "GET",
        credentials: "same-origin",
        headers: {
            ...(options.headers || {})
        }
    };

    if (options.body !== undefined) {
        if (options.body instanceof FormData) {
            config.body = options.body;
        } else if (typeof options.body === "string") {
            config.body = options.body;
            config.headers["Content-Type"] =
                config.headers["Content-Type"] || "application/json";
        } else {
            config.body = JSON.stringify(options.body);
            config.headers["Content-Type"] = "application/json";
        }
    }

    let response;

    try {
        response = await fetch(API + url, config);
    } catch {
        throw new Error("Network error. Please check your internet connection.");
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
            data.error ||
            data.message ||
            `Server error (${response.status})`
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
        if (Array.isArray(data?.[key])) {
            return data[key];
        }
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

function getImage(product) {
    if (Array.isArray(product.images) && product.images.length) {
        return product.images[0];
    }

    if (product.image_url) {
        try {
            const parsed = JSON.parse(product.image_url);

            if (Array.isArray(parsed)) {
                return parsed[0] || "";
            }
        } catch {
            return product.image_url;
        }

        return product.image_url;
    }

    return "";
}

function getImages(product) {
    if (Array.isArray(product.images)) {
        return product.images.filter(Boolean);
    }

    if (product.image_url) {
        try {
            const parsed = JSON.parse(product.image_url);

            if (Array.isArray(parsed)) {
                return parsed.filter(Boolean);
            }
        } catch {
            return [product.image_url];
        }

        return [product.image_url];
    }

    return [];
}

function setButtonLoading(button, loading, originalText) {
    if (!button) return;

    button.disabled = loading;
    button.textContent = loading ? "Please wait..." : originalText;
}

/* ==========================================
   AUTH SCREENS
========================================== */

function showAuth() {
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
        button.classList.toggle(
            "active",
            button.dataset.page === page
        );
    });

    $("sidebar")?.classList.remove("open");

    if (page === "home") {
        renderProducts();
    }

    if (page === "listings") loadMyListings();
    if (page === "profile") loadProfile();
    if (page === "cart") loadCart();
    if (page === "wishlist") loadWishlist();
    if (page === "orders") loadOrders();

    if (page === "chat") showChatNotice();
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
        showMessage(
            "authMessage",
            "Enter your email and password.",
            true
        );
        return;
    }

    const button = $("loginButton");
    setButtonLoading(button, true, "Login");

    try {
        const data = await request("/api/login", {
            method: "POST",
            body: { email, password }
        });

        currentUser = data.user || null;

        if (!currentUser) {
            throw new Error("Login response did not contain user information.");
        }

        showApp();
        showMessage("authMessage", "Login successful.");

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
        showMessage(
            "authMessage",
            "Please complete all required fields.",
            true
        );
        return;
    }

    const button = $("signupButton");
    setButtonLoading(button, true, "Sign Up");

    try {
        const data = await request("/api/signup", {
            method: "POST",
            body: {
                name,
                display_name: name,
                email,
                password
            }
        });

        if (data.user) {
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
    try {
        await request("/api/logout", {
            method: "POST"
        });
    } catch (error) {
        console.error("Logout:", error);
    }

    currentUser = null;
    allProducts = [];
    myProducts = [];
    cartItems = [];
    wishlistItems = [];

    showAuth();
}

/* ==========================================
   PRODUCTS
========================================== */

async function loadProducts() {
    const container = $("productGrid");

    if (container && !allProducts.length) {
        container.textContent = "Loading products...";
    }

    try {
        const data = await request("/api/listings");

        allProducts = getArray(data, ["listings", "data"]);

        renderProducts();

    } catch (error) {
        console.error("Products:", error);

        if (container) {
            container.textContent =
                "Unable to load products: " + error.message;
        }
    }
}

/* ==========================================
   PRODUCT FILTERING
========================================== */

function getFilteredProducts() {
    return allProducts.filter(product => {
        const categoryMatch =
            !activeCategory ||
            product.category === activeCategory;

        const combinedText = [
            product.title,
            product.description,
            product.category,
            product.location
        ].join(" ").toLowerCase();

        const searchMatch =
            !searchText ||
            combinedText.includes(searchText);

        return categoryMatch && searchMatch;
    });
}

/* ==========================================
   PRODUCT DISPLAY
========================================== */

function renderProducts(products = getFilteredProducts(), containerId = "productGrid") {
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

        // Fix: if the image URL itself is broken, fall back to a placeholder
        // instead of leaving a dead image icon on screen.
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
        view.addEventListener("click", () => {
            showProductDetails(product.id);
        });

        const cart = document.createElement("button");
        cart.type = "button";
        cart.textContent = "Add to Cart";
        cart.addEventListener("click", () => {
            addToCart(product.id);
        });

        const wishlist = document.createElement("button");
        wishlist.type = "button";
        wishlist.textContent = "Add to Wishlist";
        wishlist.addEventListener("click", () => {
            addToWishlist(product.id);
        });

        card.append(
            image,
            title,
            price,
            category,
            location,
            view,
            cart,
            wishlist
        );

        container.appendChild(card);
    });
}

/* ==========================================
   PRODUCT DETAILS
========================================== */

function showProductDetails(id) {
    const product = allProducts.find(
        item => String(item.id) === String(id)
    );

    if (!product) return;

    currentDetailProduct = product;

    let modal = $("productDetailsModal");

    if (!modal) {
        modal = document.createElement("div");
        modal.id = "productDetailsModal";
        modal.style.cssText = `
            position:fixed;
            inset:0;
            z-index:9999;
            background:rgba(0,0,0,.75);
            overflow:auto;
            padding:20px;
        `;

        document.body.appendChild(modal);
    }

    const images = getImages(product);

    modal.innerHTML = `
        <div style="
            background:white;
            color:#222;
            max-width:700px;
            margin:30px auto;
            padding:20px;
            border-radius:12px;
        ">
            <button type="button" id="closeProductDetails">
                Close
            </button>

            <h2>${escapeHTML(product.title)}</h2>

            <h3>₹${escapeHTML(product.price)}</h3>

            ${images.map(image => `
                <img
                    src="${escapeHTML(image)}"
                    alt="Product image"
                    style="width:100%;max-width:300px;margin:5px;"
                >
            `).join("")}

            <p><strong>Category:</strong>
                ${escapeHTML(product.category)}</p>

            <p><strong>Condition:</strong>
                ${escapeHTML(product.condition)}</p>

            <p><strong>Location:</strong>
                ${escapeHTML(product.location)}</p>

            <p><strong>Description:</strong><br>
                ${escapeHTML(product.description)}</p>

            <p><strong>Seller phone:</strong>
                ${escapeHTML(product.phone)}</p>

            ${product.video_url ? `
                <video controls style="width:100%;max-width:450px;">
                    <source src="${escapeHTML(product.video_url)}">
                </video>
            ` : ""}

            <button type="button" id="detailAddCart">
                Add to Cart
            </button>

            <button type="button" id="detailAddWishlist">
                Add to Wishlist
            </button>
        </div>
    `;

    modal.style.display = "block";

    $("closeProductDetails").onclick = () => {
        modal.style.display = "none";
    };

    $("detailAddCart").onclick = () => {
        addToCart(product.id);
    };

    $("detailAddWishlist").onclick = () => {
        addToWishlist(product.id);
    };
}

/* ==========================================
   SEARCH
========================================== */

function searchProducts() {
    searchText =
        ($("searchInput")?.value || "").trim().toLowerCase();

    renderProducts();
}

/* ==========================================
   CATEGORY
========================================== */

function filterCategory(category) {
    activeCategory = category || "";
    searchText = "";

    if ($("searchInput")) {
        $("searchInput").value = "";
    }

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
        showMessage(
            "sellMessage",
            "Please complete all required fields.",
            true
        );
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

    if (video) {
        formData.append("video", video);
    }

    // Fix: the loop variable here was named "document", which shadowed the
    // global `document` object (window.document) for the whole loop body.
    // Harmless today only because nothing inside the loop touched
    // `document.*`, but it's a silent bug waiting to happen on the next
    // edit. Renamed to "file" to match its actual meaning.
    for (const file of documents) {
        formData.append("documents", file);
    }

    const button = $("publishButton");
    setButtonLoading(button, true, "Publish Product");

    try {
        await request("/api/listings", {
            method: "POST",
            body: formData
        });

        showMessage(
            "sellMessage",
            "Product published successfully!"
        );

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

        if ($("productCategory")) {
            $("productCategory").selectedIndex = 0;
        }

        if ($("productCondition")) {
            $("productCondition").selectedIndex = 0;
        }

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
            container.textContent =
                "You have not listed any products yet.";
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
                        { method: "DELETE" }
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
        display_name: $("profileName")?.value.trim() || "",
        phone: $("profilePhone")?.value.trim() || "",
        location: $("profileLocation")?.value.trim() || ""
    };

    try {
        await request("/api/profile", {
            method: "POST",
            body: profile
        });

        showMessage(
            "profileMessage",
            "Profile saved successfully."
        );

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
            method: "POST",
            body: {
                listing_id: listingId,
                quantity: 1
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
            quantity.textContent =
                "Quantity: " + (item.quantity || 1);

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
            method: "POST",
            body: {
                listing_id: listingId
            }
        });

        alert("Product added to wishlist.");

        await loadWishlist();

    } catch (error) {
        alert(error.message);
    }
}

async function loadWishlist() {
    const container = $("wishlistContent");
    if (!container) return;

    container.textContent = "Loading wishlist...";

    try {
        const data = await request("/api/wishlist");

        wishlistItems = getArray(data, [
            "wishlist",
            "items",
            "data"
        ]);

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
        container.textContent = error.message;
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
            status.textContent =
                "Status: " + (order.status || "Pending");

            row.append(title, status);
            container.appendChild(row);
        });

    } catch (error) {
        container.textContent = error.message;
    }
}

/* ==========================================
   CHAT
========================================== */

function showChatNotice() {
    const container = $("chatContent");
    if (!container) return;

    container.textContent =
        "Messaging service needs its backend API and database connection.";
}

/* ==========================================
   REVIEWS
========================================== */

function showReviewsNotice() {
    const container = $("reviewsContent");
    if (!container) return;

    container.textContent =
        "Reviews service needs its backend API and database connection.";
}

/* ==========================================
   LANGUAGE
========================================== */

function setupLanguage() {
    const selector = $("languageSelect");
    if (!selector) return;

    const saved = localStorage.getItem("oldElectronicLanguage");

    if (saved) {
        selector.value = saved;
    }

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
    setupEvents();
    setupNavigation();
    setupLanguage();
    checkSession();
});
