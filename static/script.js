"use strict";

/* OLD ELECTRONIC MARKETPLACE */

const API = "";

let currentUser = null;
let allProducts = [];
let myProducts = [];
let cartItems = [];
let wishlistItems = [];

let activeCategory = "";
let searchText = "";

let activeChatUser = "";
let activeChatListing = "";
let chatRefreshTimer = null;
let chatRequestVersion = 0;
let chatSending = false;

const $ = id => document.getElementById(id);
const AUTOMOBILE_CATEGORY = "ऑटोमोबाइल पार्ट्स";

/* API REQUEST */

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
            data.error ||
            data.message ||
            `Server error (${response.status})`
        );
    }

    return data;
}

/* HELPERS */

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
    element.style.color = error ? "#b42318" : "#18794e";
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

function getCurrentUserId() {
    return currentUser?.id || currentUser?.user_id || "";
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
    }

    return [];
}

function getImage(product) {
    return getImages(product)[0] || "";
}

function getDocuments(product) {
    if (Array.isArray(product.document_urls)) {
        return product.document_urls.filter(Boolean);
    }

    if (typeof product.document_urls === "string") {
        try {
            const parsed = JSON.parse(product.document_urls);
            return Array.isArray(parsed) ? parsed : [];
        } catch {
            return product.document_urls
                ? [product.document_urls]
                : [];
        }
    }

    return [];
}

function formatCategory(category) {
    if (category === AUTOMOBILE_CATEGORY) {
        return "Automobile Parts";
    }

    const names = {
        "मोबाइल": "Mobile",
        "कंप्यूटर": "Computer",
        "इलेक्ट्रॉनिक पार्ट्स": "Electronic Parts",
        "टूल्स व मशीनें": "Tools & Machines",
        "अन्य": "Other"
    };

    return names[category] || category || "Other";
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

/* DESIGN */

function installMarketplaceStyles() {
    if ($("marketplaceDynamicStyles")) return;

    const style = document.createElement("style");
    style.id = "marketplaceDynamicStyles";

    style.textContent = `
        .product-card {
            background:#fff;
            border:1px solid #dce2e9;
            border-radius:14px;
            padding:16px;
            margin:12px 0;
            box-shadow:0 3px 12px rgba(16,36,62,.05);
        }

        .product-card img {
            width:100%;
            height:210px;
            object-fit:contain;
            background:#f5f7fa;
            border-radius:10px;
        }

        .product-card button,
        .detail-actions button,
        .chat-panel button {
            background:#183653;
            color:#fff;
            border:1px solid #183653;
            border-radius:8px;
            padding:12px 18px;
            font-weight:600;
            cursor:pointer;
        }

        .product-card button:hover,
        .detail-actions button:hover,
        .chat-panel button:hover {
            background:#294e70;
        }

        .view-product-button {
            width:100%;
            margin-top:12px;
        }

        #productDetailsModal {
            position:fixed;
            inset:0;
            z-index:999999;
            width:100vw;
            height:100vh;
            height:100dvh;
            overflow-y:auto;
            background:#f4f6f8;
            color:#172b3e;
        }

        #productDetailsModal * {
            box-sizing:border-box;
        }

        .detail-header {
            position:sticky;
            top:0;
            z-index:10;
            display:flex;
            justify-content:space-between;
            align-items:center;
            padding:15px 20px;
            background:#102b46;
            color:white;
        }

        .detail-header strong {
            font-size:19px;
        }

        .detail-close {
            background:#fff !important;
            color:#183653 !important;
            border:0 !important;
            padding:10px 16px;
            border-radius:7px;
        }

        .detail-content {
            max-width:900px;
            margin:auto;
            padding:20px;
            padding-bottom:35px;
        }

        .detail-title {
            font-size:26px;
            overflow-wrap:anywhere;
        }

        .detail-price {
            font-size:29px;
            font-weight:800;
            color:#183653;
            margin:15px 0;
        }

        .detail-images {
            display:grid;
            grid-template-columns:1fr;
            gap:14px;
        }

        .detail-images img {
            width:100%;
            max-height:430px;
            object-fit:contain;
            background:white;
            border:1px solid #dce2e9;
            border-radius:12px;
        }

        .detail-info {
            background:white;
            padding:20px;
            margin-top:18px;
            border:1px solid #e0e5eb;
            border-radius:12px;
            line-height:1.8;
            overflow-wrap:anywhere;
        }

        .detail-actions {
            display:grid;
            grid-template-columns:1fr;
            gap:10px;
            margin:22px 0;
        }

        .detail-actions button {
            min-height:50px;
            font-size:15px;
        }

        .detail-actions .sold-button {
            background:#fff;
            color:#183653;
        }

        .detail-actions button:disabled {
            opacity:.6;
            cursor:not-allowed;
        }

        .chat-panel {
            background:white;
            padding:16px;
            border:1px solid #e0e5eb;
            border-radius:12px;
        }

        .chat-message-area {
            max-height:55vh;
            overflow-y:auto;
            padding:12px;
            border:1px solid #dce2e9;
            border-radius:8px;
            margin:12px 0;
        }

        .chat-send-form {
            display:flex;
            gap:8px;
            margin-top:10px;
        }

        .chat-send-form input {
            flex:1;
            min-width:0;
            padding:12px;
            border:1px solid #ccd5df;
            border-radius:8px;
        }

        .chat-send-form button {
            min-width:75px;
        }

        .chat-own-message {
            margin:8px 0 8px auto;
            padding:11px;
            border-radius:8px;
            max-width:85%;
            background:#e8eef4;
        }

        .chat-other-message {
            margin:8px auto 8px 0;
            padding:11px;
            border-radius:8px;
            max-width:85%;
            background:#f3f5f7;
        }

        @media(min-width:650px) {
            .detail-actions {
                grid-template-columns:repeat(2,1fr);
            }
        }
    `;

    document.head.appendChild(style);
}

/* AUTOMOBILE CATEGORY */

function setupAutomobileCategory() {
    const categorySelect = $("productCategory");

    if (categorySelect) {
        const exists = Array.from(categorySelect.options).some(option =>
            option.value === AUTOMOBILE_CATEGORY
        );

        if (!exists) {
            const option = document.createElement("option");
            option.value = AUTOMOBILE_CATEGORY;
            option.textContent = "Automobile Parts";
            categorySelect.appendChild(option);
        }
    }

    const categoryPage = $("page-categories");

    if (categoryPage) {
        const exists = Array.from(
            categoryPage.querySelectorAll("[data-category]")
        ).some(button =>
            button.dataset.category === AUTOMOBILE_CATEGORY
        );

        if (!exists) {
            const button = document.createElement("button");
            button.type = "button";
            button.dataset.category = AUTOMOBILE_CATEGORY;
            button.textContent = "Automobile Parts";

            button.addEventListener("click", () => {
                filterCategory(AUTOMOBILE_CATEGORY);
            });

            categoryPage.appendChild(button);
        }
    }
}

/* AUTH SCREENS */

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

/* NAVIGATION */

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

    if (page !== "chat") {
        stopChatRefresh();
    }

    if (page === "home") renderProducts();
    if (page === "listings") loadMyListings();
    if (page === "profile") loadProfile();
    if (page === "cart") loadCart();
    if (page === "wishlist") loadWishlist();
    if (page === "orders") loadOrders();
    if (page === "chat") showChatInterface();
    if (page === "reviews") showReviewsNotice();
}

/* SESSION */

async function checkSession() {
    try {
        const data = await request("/api/session");

        if (data.logged_in && data.user) {
            currentUser = data.user;
            window.currentUser = currentUser;

            showApp();
            await loadProducts();
            showPage("home");
        } else {
            currentUser = null;
            window.currentUser = null;
            showAuth();
        }
    } catch (error) {
        console.error(error);
        currentUser = null;
        showAuth();
    }
}

/* LOGIN */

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
            throw new Error("User information was not returned.");
        }

        window.currentUser = currentUser;

        showApp();
        await loadProducts();
        showPage("home");

    } catch (error) {
        showMessage("authMessage", error.message, true);

    } finally {
        setButtonLoading(button, false, "Login");
    }
}

/* SIGNUP */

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

        if (data.user && data.session) {
            currentUser = data.user;
            window.currentUser = currentUser;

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

/* LOGOUT */

async function logoutUser() {
    stopChatRefresh();

    try {
        await request("/api/logout", { method: "POST" });
    } catch (error) {
        console.error(error);
    }

    currentUser = null;
    window.currentUser = null;

    allProducts = [];
    myProducts = [];
    cartItems = [];
    wishlistItems = [];

    activeChatUser = "";
    activeChatListing = "";
    chatRequestVersion++;

    document.body.style.overflow = "";
    showAuth();
}

/* PRODUCTS */

async function loadProducts() {
    const container = $("productGrid");

    if (container) {
        container.textContent = "Loading products...";
    }

    try {
        const data = await request("/api/listings");

        allProducts = getArray(data, ["listings", "data"]);

        renderProducts();

    } catch (error) {
        if (container) {
            container.textContent =
                "Unable to load products: " + error.message;
        }
    }
}

function getFilteredProducts() {
    return allProducts.filter(product => {
        const categoryMatch =
            !activeCategory || product.category === activeCategory;

        const text = [
            product.title,
            product.description,
            product.category,
            product.location
        ].join(" ").toLowerCase();

        return categoryMatch &&
            (!searchText || text.includes(searchText));
    });
}

/* PRODUCT CARDS */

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

        image.onerror = () => {
            image.onerror = null;
            image.src = "https://placehold.co/400x300?text=No+Image";
        };

        const title = document.createElement("h3");
        title.textContent = product.title || "Untitled Product";

        const price = document.createElement("p");
        price.textContent = "₹" + (product.price ?? "");

        const category = document.createElement("p");
        category.textContent = formatCategory(product.category);

        const location = document.createElement("p");
        location.textContent = product.location || "";

        const status = document.createElement("p");
        status.textContent =
            product.status === "sold" ? "Sold" : "Available";

        const view = document.createElement("button");
        view.type = "button";
        view.className = "view-product-button";
        view.textContent = "View Product";

        view.addEventListener("click", () => {
            showProductDetails(product.id);
        });

        card.append(
            image,
            title,
            price,
            category,
            location,
            status,
            view
        );

        container.appendChild(card);
    });
}

/* PRODUCT DETAILS */

function showProductDetails(id) {
    const product = allProducts.find(item =>
        String(item.id) === String(id)
    );

    if (!product) {
        alert("Product not found.");
        return;
    }

    let modal = $("productDetailsModal");

    if (!modal) {
        modal = document.createElement("div");
        modal.id = "productDetailsModal";
        document.body.appendChild(modal);
    }

    const images = getImages(product);
    const documents = getDocuments(product);

    const sellerId = product.User_id || product.user_id;

    const isOwner =
        String(sellerId) === String(getCurrentUserId());

    const isSold = product.status === "sold";

    modal.innerHTML = `
        <div class="detail-header">
            <strong>Product Details</strong>

            <button
                type="button"
                class="detail-close"
                id="closeProductDetails"
            >
                Close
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
                        <img
                            src="${escapeHTML(image)}"
                            alt="Product image"
                        >
                    `).join("")
                    : "<p>No product images available.</p>"
                }
            </div>

            <div class="detail-info">
                <p>
                    <strong>Category:</strong>
                    ${escapeHTML(formatCategory(product.category))}
                </p>

                <p>
                    <strong>Condition:</strong>
                    ${escapeHTML(product.condition)}
                </p>

                <p>
                    <strong>Location:</strong>
                    ${escapeHTML(product.location)}
                </p>

                <p>
                    <strong>Description:</strong><br>
                    ${escapeHTML(product.description)}
                </p>

                <p>
                    <strong>Seller phone:</strong>
                    ${escapeHTML(product.phone)}
                </p>

                <p>
                    <strong>Status:</strong>
                    ${isSold ? "Sold" : "Available"}
                </p>
            </div>

            ${
                product.video_url
                ? `
                    <div class="detail-info">
                        <strong>Product Video</strong>

                        <video
                            controls
                            style="width:100%;margin-top:12px;"
                        >
                            <source src="${escapeHTML(product.video_url)}">
                        </video>
                    </div>
                `
                : ""
            }

            ${
                documents.length
                ? `
                    <div class="detail-info">
                        <strong>Product Documents</strong>

                        ${documents.map((url, index) => `
                            <p>
                                <a
                                    href="${escapeHTML(url)}"
                                    target="_blank"
                                    rel="noopener"
                                >
                                    View Document ${index + 1}
                                </a>
                            </p>
                        `).join("")}
                    </div>
                `
                : ""
            }

            <div class="detail-actions">

                ${
                    !isSold
                    ? `
                        <button
                            type="button"
                            id="detailAddCart"
                        >
                            Add to Cart
                        </button>
                    `
                    : ""
                }

                <button
                    type="button"
                    id="detailAddWishlist"
                >
                    Add to Wishlist
                </button>

                ${
                    !isOwner && !isSold
                    ? `
                        <button
                            type="button"
                            id="detailChatSeller"
                        >
                            Chat with Seller
                        </button>
                    `
                    : ""
                }

                ${
                    isOwner && !isSold
                    ? `
                        <button
                            type="button"
                            class="sold-button"
                            id="detailMarkSold"
                        >
                            Mark as Sold
                        </button>
                    `
                    : ""
                }

            </div>
        </div>
    `;

    modal.style.display = "block";
    document.body.style.overflow = "hidden";

    $("closeProductDetails").onclick = closeProductDetails;

    $("detailAddCart")?.addEventListener("click", () => {
        addToCart(product.id);
    });

    $("detailAddWishlist")?.addEventListener("click", () => {
        addToWishlist(product.id);
    });

    $("detailChatSeller")?.addEventListener("click", () => {
        closeProductDetails();
        startProductChat(product);
    });

    $("detailMarkSold")?.addEventListener("click", () => {
        markProductSold(product);
    });
}

function closeProductDetails() {
    const modal = $("productDetailsModal");

    if (modal) {
        modal.style.display = "none";
    }

    document.body.style.overflow = "";
}

document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
        closeProductDetails();
    }
});

/* MARK PRODUCT SOLD */

async function markProductSold(product) {
    if (!confirm("Are you sure you want to mark this product as sold?")) {
        return;
    }

    const button = $("detailMarkSold");
    setButtonLoading(button, true, "Mark as Sold");

    try {
        await request(
            "/api/listings/" +
            encodeURIComponent(product.id) +
            "/sold",
            { method: "POST" }
        );

        product.status = "sold";

        const myProduct = myProducts.find(item =>
            String(item.id) === String(product.id)
        );

        if (myProduct) {
            myProduct.status = "sold";
        }

        alert("Product marked as sold.");

        closeProductDetails();

        await loadProducts();
        await loadMyListings();

    } catch (error) {
        alert("Could not mark product as sold: " + error.message);
    }
}

/* SEARCH */

function searchProducts() {
    searchText = (
        $("searchInput")?.value || ""
    ).trim().toLowerCase();

    renderProducts();
}

/* CATEGORY FILTER */

function filterCategory(category) {
    activeCategory = category || "";
    searchText = "";

    if ($("searchInput")) {
        $("searchInput").value = "";
    }

    showPage("home");
    renderProducts();
}

/* PUBLISH PRODUCT */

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

    Array.from($("productImages")?.files || []).forEach(file => {
        formData.append("images", file);
    });

    const video = $("productVideo")?.files?.[0];

    if (video) {
        formData.append("video", video);
    }

    Array.from($("productDocuments")?.files || []).forEach(file => {
        formData.append("documents", file);
    });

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
            if ($(id)) {
                $(id).value = "";
            }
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

/* MY LISTINGS */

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

            const status = document.createElement("p");
            status.textContent =
                product.status === "sold" ? "Sold" : "Available";

            const view = document.createElement("button");
            view.textContent = "View Product";

            view.onclick = () => {
                const exists = allProducts.some(item =>
                    String(item.id) === String(product.id)
                );

                if (!exists) {
                    allProducts.push(product);
                }

                showProductDetails(product.id);
            };

            const deleteButton = document.createElement("button");
            deleteButton.textContent = "Delete Listing";
            deleteButton.style.marginTop = "10px";

            deleteButton.onclick = async () => {
                if (!confirm("Are you sure you want to delete this listing?")) {
                    return;
                }

                try {
                    await request(
                        "/api/listings/" +
                        encodeURIComponent(product.id),
                        { method: "DELETE" }
                    );

                    await loadMyListings();
                    await loadProducts();

                } catch (error) {
                    alert(error.message);
                }
            };

            card.append(
                image,
                title,
                price,
                status,
                view,
                deleteButton
            );

            container.appendChild(card);
        });

    } catch (error) {
        container.textContent = error.message;
    }
}

/* PROFILE */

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

/* CART */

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

            const remove = document.createElement("button");
            remove.textContent = "Remove from Cart";

            remove.onclick = async () => {
                try {
                    await request("/api/cart", {
                        method: "DELETE",
                        body: {
                            listing_id:
                                item.listing_id ||
                                product.id
                        }
                    });

                    await loadCart();

                } catch (error) {
                    alert(error.message);
                }
            };

            row.append(title, price, quantity, remove);
            container.appendChild(row);
        });

    } catch (error) {
        container.textContent = error.message;
    }
}

/* WISHLIST */

async function addToWishlist(listingId) {
    try {
        await request("/api/wishlist", {
            method: "POST",
            body: { listing_id: listingId }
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

    try {
        const data = await request("/api/wishlist");

        wishlistItems = getArray(
            data,
            ["wishlist", "items", "data"]
        );

        container.innerHTML = "";

        if (!wishlistItems.length) {
            container.textContent = "Your wishlist is empty.";
            return;
        }

        wishlistItems.forEach(item => {
            const product = item.listing || item.product || item;

            const card = document.createElement("div");
            card.className = "product-card";

            const title = document.createElement("h3");
            title.textContent = product.title || "Product";

            card.appendChild(title);
            container.appendChild(card);
        });

    } catch (error) {
        container.textContent =
            "Wishlist is not available yet: " + error.message;
    }
}

/* ORDERS */

async function loadOrders() {
    const container = $("ordersContent");
    if (!container) return;

    try {
        const data = await request("/api/orders");

        const orders = getArray(data, ["orders", "data"]);

        container.innerHTML = "";

        if (!orders.length) {
            container.textContent = "No orders found.";
            return;
        }

        orders.forEach(order => {
            const item = document.createElement("div");
            item.className = "product-card";

            const title = document.createElement("h3");
            title.textContent =
                order.title || order.product_name || "Order";

            const status = document.createElement("p");
            status.textContent = order.status || "Processing";

            item.append(title, status);
            container.appendChild(item);
        });

    } catch (error) {
        container.textContent =
            "Orders are not available yet: " + error.message;
    }
}

/* DIRECT CUSTOMER CHAT */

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
        alert("You cannot chat with yourself.");
        return;
    }

    if (product.status === "sold") {
        alert("This product has already been sold.");
        return;
    }

    activeChatUser = String(sellerId);
    activeChatListing = String(product.id);

    // showPage() ही chat interface और messages load करेगा।
    showPage("chat");
}

/* CHAT PAGE */

function showChatInterface() {
    const container = $("chatContent");
    if (!container) return;

    stopChatRefresh();

    // पुराने pending requests को invalidate करें।
    chatRequestVersion++;

    container.innerHTML = `
        <div class="chat-panel">

            <h3>Direct Messages</h3>

            <p id="chatProductInfo">
                ${
                    activeChatListing
                    ? "Loading conversation..."
                    : "Open a product and select Chat with Seller to start a conversation."
                }
            </p>

            <div id="chatConversation">
                ${
                    activeChatListing
                    ? "Loading messages..."
                    : "No conversation selected."
                }
            </div>

        </div>
    `;

    if (activeChatListing && activeChatUser) {
        loadChatMessages();
    }
}

/* CHAT URL */

function getChatURL() {
    const params = new URLSearchParams();

    params.set("listing_id", activeChatListing);
    params.set("user_id", activeChatUser);

    return "/api/chat?" + params.toString();
}

/* LOAD CHAT */

async function loadChatMessages() {
    if (!activeChatListing || !activeChatUser) return;

    const conversation = $("chatConversation");
    if (!conversation) return;

    const requestVersion = chatRequestVersion;

    conversation.textContent = "Loading messages...";

    try {
        const data = await request(getChatURL());

        if (requestVersion !== chatRequestVersion) return;

        const messages = getArray(data, ["messages", "data"]);

        renderChatMessages(messages);

        const product = allProducts.find(item =>
            String(item.id) === String(activeChatListing)
        );

        if ($("chatProductInfo")) {
            $("chatProductInfo").textContent =
                product
                ? "Conversation about: " + product.title
                : "Product conversation";
        }

        stopChatRefresh();

        chatRefreshTimer = setInterval(() => {
            if (
                $("page-chat") &&
                $("page-chat").style.display !== "none"
            ) {
                refreshChatMessages();
            }
        }, 8000);

    } catch (error) {
        if (requestVersion === chatRequestVersion) {
            conversation.textContent =
                "Unable to load messages: " + error.message;
        }
    }
}

/* DISPLAY CHAT MESSAGES */

function renderChatMessages(messages) {
    const conversation = $("chatConversation");
    if (!conversation) return;

    const draft = $("chatMessageInput")?.value || "";

    conversation.innerHTML = "";

    const messageArea = document.createElement("div");
    messageArea.className = "chat-message-area";

    if (!messages.length) {
        const empty = document.createElement("p");
        empty.textContent =
            "No messages yet. Send the first message.";

        messageArea.appendChild(empty);
    }

    messages.forEach(message => {
        const mine =
            String(message.sender_id) ===
            String(getCurrentUserId());

        const item = document.createElement("div");

        item.className = mine
            ? "chat-own-message"
            : "chat-other-message";

        const text = document.createElement("p");
        text.textContent = message.message || "";

        const date = document.createElement("small");

        if (message.created_at) {
            const parsed = new Date(message.created_at);

            date.textContent = Number.isNaN(parsed.getTime())
                ? ""
                : parsed.toLocaleString();
        }

        item.append(text, date);
        messageArea.appendChild(item);
    });

    const form = document.createElement("form");
    form.id = "chatSendForm";
    form.className = "chat-send-form";

    const input = document.createElement("input");

    input.id = "chatMessageInput";
    input.type = "text";
    input.placeholder = "Type your message...";
    input.required = true;
    input.maxLength = 4000;
    input.value = draft;

    const send = document.createElement("button");
    send.type = "submit";
    send.textContent = "Send";

    form.append(input, send);

    conversation.append(messageArea, form);

    messageArea.scrollTop = messageArea.scrollHeight;

    form.addEventListener("submit", sendChatMessage);
}

/* REFRESH CHAT */

async function refreshChatMessages() {
    if (!activeChatUser || !activeChatListing) return;

    const requestVersion = chatRequestVersion;

    try {
        const data = await request(getChatURL());

        if (requestVersion !== chatRequestVersion) return;

        if (!$("chatConversation")) return;

        renderChatMessages(
            getArray(data, ["messages", "data"])
        );

    } catch (error) {
        console.error("Chat refresh:", error);
    }
}

/* SEND CHAT MESSAGE */

async function sendChatMessage(event) {
    event?.preventDefault();

    if (chatSending) return;

    const input = $("chatMessageInput");
    const message = input?.value.trim();

    if (!message) return;

    if (!activeChatUser || !activeChatListing) {
        alert("Please select a product conversation first.");
        return;
    }

    const button = $("chatSendForm")?.querySelector("button");

    chatSending = true;
    setButtonLoading(button, true, "Send");

    try {
        await request("/api/chat", {
            method: "POST",
            body: {
                receiver_id: activeChatUser,
                listing_id: activeChatListing,
                message
            }
        });

        if ($("chatMessageInput")) {
            $("chatMessageInput").value = "";
        }

        await refreshChatMessages();

    } catch (error) {
        alert("Message could not be sent: " + error.message);

    } finally {
        chatSending = false;

        const sendButton =
            $("chatSendForm")?.querySelector("button");

        if (sendButton) {
            sendButton.disabled = false;
            sendButton.textContent = "Send";
        }
    }
}

/* REVIEWS */

function showReviewsNotice() {
    const container = $("reviewsContent");

    if (container) {
        container.textContent =
            "Reviews are not connected to the backend yet.";
    }
}

/* LANGUAGE */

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

/* NAVIGATION EVENTS */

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

/* EVENTS */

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

    $("publishButton")?.addEventListener(
        "click",
        publishProduct
    );

    $("saveProfileButton")?.addEventListener(
        "click",
        saveProfile
    );

    $("searchButton")?.addEventListener(
        "click",
        searchProducts
    );

    $("searchInput")?.addEventListener(
        "input",
        searchProducts
    );

    $("showSignup")?.addEventListener("click", () => {
        if ($("loginForm")) {
            $("loginForm").style.display = "none";
        }

        if ($("signupForm")) {
            $("signupForm").style.display = "block";
        }
    });

    $("showLogin")?.addEventListener("click", () => {
        if ($("signupForm")) {
            $("signupForm").style.display = "none";
        }

        if ($("loginForm")) {
            $("loginForm").style.display = "block";
        }
    });
}

/* START */

document.addEventListener("DOMContentLoaded", () => {
    installMarketplaceStyles();

    setupEvents();
    setupNavigation();
    setupLanguage();

    setupAutomobileCategory();

    checkSession();
});
