/* =========================================================
   OLD ELECTRONIC MARKETPLACE
   Complete Frontend JavaScript
   Professional Theme + Full Screen Chat + Sold/Unsold
   ========================================================= */

"use strict";

/* ---------------- CONFIGURATION ---------------- */

const API = "";

const CATEGORIES = [
    { value: "मोबाइल", label: "Mobile" },
    { value: "कंप्यूटर", label: "Computer" },
    { value: "इलेक्ट्रॉनिक पार्ट्स", label: "Electronic Parts" },
    { value: "टूल्स व मशीनें", label: "Tools & Machines" },
    { value: "ऑटोमोबाइल पार्ट्स", label: "Automobile Parts" },
    { value: "अन्य", label: "Other" }
];

let currentUser = null;
let products = [];
let activeProduct = null;
let activeChatUser = null;
let activeChatListing = null;
let chatPolling = null;
let chatRequestVersion = 0;
let chatAbortController = null;
let chatSending = false;
let currentPage = "home";
let wishlist = [];
let cart = [];
let productSearch = "";
let toastTimer = null;


/* ---------------- HELPERS ---------------- */

const $ = id => document.getElementById(id);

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
    return "₹" + Number(value || 0).toLocaleString("en-IN");
}

function getUserId() {
    return currentUser?.id || currentUser?.user?.id || null;
}

function parseJsonArray(value) {
    if (Array.isArray(value)) return value;

    if (typeof value === "string" && value.trim()) {
        try {
            const parsed = JSON.parse(value);
            return Array.isArray(parsed) ? parsed : [];
        } catch (_) {
            return [];
        }
    }

    return [];
}

function showMessage(element, message, type = "success") {
    if (!element) return;

    element.textContent = message;
    element.className = "form-message " + type;
    element.style.display = "block";
}

function toast(message, type = "success") {
    let box = $("marketToast");

    if (!box) {
        box = document.createElement("div");
        box.id = "marketToast";
        document.body.appendChild(box);
    }

    box.textContent = message;
    box.className = "market-toast " + type;
    box.style.display = "block";

    clearTimeout(toastTimer);

    toastTimer = setTimeout(() => {
        if (box) box.style.display = "none";
    }, 3000);
}

async function apiRequest(path, options = {}) {
    const isFormData = options.body instanceof FormData;

    const headers = {
        ...(isFormData ? {} : { "Content-Type": "application/json" }),
        ...(options.headers || {})
    };

    const config = {
        method: options.method || "GET",
        credentials: "same-origin",
        headers,
        signal: options.signal
    };

    if (options.body !== undefined) {
        config.body = isFormData
            ? options.body
            : JSON.stringify(options.body);
    }

    const response = await fetch(API + path, config);

    let data = {};

    try {
        data = await response.json();
    } catch (_) {
        data = {};
    }

    if (!response.ok) {
        const err = new Error(
            data.error || data.message || `Request failed (${response.status})`
        );
        err.status = response.status;
        throw err;
    }

    return data;
}

function normalizeArray(data) {
    if (Array.isArray(data)) return data;
    if (Array.isArray(data?.listings)) return data.listings;
    if (Array.isArray(data?.products)) return data.products;
    if (Array.isArray(data?.items)) return data.items;
    if (Array.isArray(data?.messages)) return data.messages;
    if (Array.isArray(data?.data)) return data.data;

    return [];
}

function getProductOwner(product) {
    return (
        product?.User_id ||
        product?.user_id ||
        product?.seller_id ||
        product?.user?.id ||
        null
    );
}

function getProductImages(product) {
    const parsed = parseJsonArray(
        product?.images ?? product?.image_urls
    );

    if (parsed.length) return parsed;

    if (product?.image_url) return [product.image_url];

    return [];
}

function getProductDocuments(product) {
    return parseJsonArray(
        product?.document_urls ?? product?.documents
    );
}

function isOwnProduct(product) {
    const userId = getUserId();
    const ownerId = getProductOwner(product);

    if (!userId || !ownerId) return false;

    return String(ownerId) === String(userId);
}

function isProductSold(product) {
    return String(product?.status || "").toLowerCase() === "sold";
}


/* ---------------- PROFESSIONAL THEME ---------------- */

function installMarketplaceStyles() {
    if ($("marketplaceDynamicStyles")) return;

    const style = document.createElement("style");
    style.id = "marketplaceDynamicStyles";

    style.textContent = `

        :root {
            --market-primary: #263747;
            --market-secondary: #344b60;
            --market-accent: #a88755;
            --market-bg: #e8edf2;
            --market-card: #f8fafc;
            --market-text: #172635;
            --market-muted: #748394;
            --market-border: #cbd4de;
            --market-danger: #a74747;
            --market-radius: 13px;
        }

        html {
            background: var(--market-bg);
        }

        body {
            background: var(--market-bg) !important;
            color: var(--market-text);
        }

        #appScreen {
            background: var(--market-bg);
            min-height: 100vh;
        }

        #page-home,
        #page-categories,
        #page-sell,
        #page-listings,
        #page-profile,
        #page-cart,
        #page-wishlist,
        #page-orders,
        #page-chat,
        #page-reviews,
        #page-settings {
            background: transparent;
        }

        .market-toast {
            position: fixed;
            bottom: 24px;
            left: 50%;
            transform: translateX(-50%);
            z-index: 999999;
            background: #263747;
            color: white;
            padding: 13px 22px;
            border-radius: 10px;
            box-shadow: 0 8px 30px #0002;
            max-width: 90%;
            font-size: 14px;
        }

        .market-toast.error {
            background: #a74747;
        }

        .form-message {
            margin-top: 10px;
            padding: 10px 13px;
            border-radius: 8px;
            font-size: 14px;
        }

        .form-message.success {
            background: #e4eee9;
            color: #245a43;
        }

        .form-message.error {
            background: #f5e7e7;
            color: #923b3b;
        }

        .market-primary-btn,
        .market-secondary-btn,
        .market-danger-btn,
        .market-upload-label,
        .market-unsold-btn {
            border: 0;
            border-radius: 9px;
            padding: 12px 17px;
            font-size: 14px;
            font-weight: 600;
            cursor: pointer;
            transition: .2s ease;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 8px;
            text-decoration: none;
        }

        .market-primary-btn {
            background: #263747;
            color: white;
        }

        .market-primary-btn:hover {
            background: #344b60;
        }

        .market-secondary-btn {
            background: #e0e7ed;
            color: #263747;
            border: 1px solid #cbd4de;
        }

        .market-secondary-btn:hover {
            background: #d4dee7;
        }

        .market-danger-btn {
            background: #f3e5e5;
            color: #963f3f;
            border: 1px solid #dfc5c5;
        }

        .market-unsold-btn {
            background: #e7eee9;
            color: #315b43;
            border: 1px solid #c5d6ca;
        }

        .market-upload-label {
            background: #e1e8ee;
            color: #263747;
            border: 1px solid #cbd4de;
            min-height: 43px;
        }

        .market-upload-label:hover {
            background: #d3dee7;
        }

        .market-upload-input {
            position: absolute !important;
            width: 1px !important;
            height: 1px !important;
            opacity: 0 !important;
            overflow: hidden !important;
            pointer-events: none !important;
        }

        .market-upload-area {
            display: flex;
            flex-wrap: wrap;
            gap: 10px;
            align-items: center;
            margin: 8px 0 14px;
        }

        .market-file-name {
            color: var(--market-muted);
            font-size: 12px;
            display: block;
            margin-top: 5px;
        }

        .market-grid {
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
            gap: 18px;
        }

        .market-product-card {
            background: #f8fafc;
            border: 1px solid #cbd4de;
            border-radius: 13px;
            overflow: hidden;
            cursor: pointer;
            transition: .2s ease;
        }

        .market-product-card:hover {
            transform: translateY(-3px);
            box-shadow: 0 9px 25px #17283d18;
        }

        .market-product-image {
            width: 100%;
            height: 185px;
            object-fit: cover;
            background: #dce4eb;
        }

        .market-product-image.is-broken {
            display: none;
        }

        .market-product-info {
            padding: 14px;
        }

        .market-product-info h3 {
            margin: 0 0 8px;
            font-size: 16px;
            color: #172635;
        }

        .market-product-price {
            font-size: 19px;
            font-weight: 700;
            color: #263747;
            margin: 8px 0;
        }

        .market-muted {
            color: #748394;
            font-size: 13px;
        }

        .market-view-button {
            display: block;
            width: 100%;
            margin-top: 12px;
        }

        .market-status-sold {
            display: inline-block;
            background: #f3e5e5;
            color: #963f3f;
            border-radius: 6px;
            padding: 6px 10px;
            font-size: 12px;
            font-weight: 700;
        }

        .market-status-available {
            display: inline-block;
            background: #e7eee9;
            color: #315b43;
            border-radius: 6px;
            padding: 6px 10px;
            font-size: 12px;
            font-weight: 700;
        }

        .market-modal {
            position: fixed;
            inset: 0;
            background: #152434e8;
            z-index: 99990;
            display: none;
            overflow-y: auto;
            padding: 20px;
        }

        .market-modal.open {
            display: block;
        }

        .market-modal-content {
            max-width: 850px;
            margin: 25px auto;
            background: #f5f8fa;
            border: 1px solid #cbd4de;
            border-radius: 15px;
            padding: 23px;
            position: relative;
        }

        .market-close {
            position: absolute;
            right: 17px;
            top: 12px;
            border: 0;
            background: #dfe7ed;
            color: #263747;
            width: 36px;
            height: 36px;
            border-radius: 50%;
            cursor: pointer;
            font-size: 20px;
        }

        .market-detail-image {
            width: 100%;
            max-height: 420px;
            object-fit: contain;
            background: #e3e9ee;
            border-radius: 10px;
            margin: 12px 0;
        }

        .market-detail-actions {
            display: flex;
            flex-wrap: wrap;
            gap: 10px;
            margin-top: 20px;
        }

        .market-detail-actions button {
            flex: 1;
        }

        .market-empty {
            text-align: center;
            padding: 35px 15px;
            color: #748394;
            background: #f5f8fa;
            border-radius: 12px;
            border: 1px solid #cbd4de;
        }

        /* FULL SCREEN CHAT */

        #page-chat {
            min-height: calc(100vh - 80px);
            width: 100%;
        }

        #chatContent {
            width: 100%;
            min-height: calc(100vh - 100px);
            height: calc(100vh - 100px);
            display: flex;
            flex-direction: column;
        }

        .market-chat-box {
            width: 100%;
            height: 100%;
            min-height: 500px;
            display: flex;
            flex-direction: column;
            border: 1px solid #cbd4de;
            border-radius: 14px;
            overflow: hidden;
            background: #f5f8fa;
            box-shadow: 0 8px 25px #17283d12;
        }

        .market-chat-header {
            flex-shrink: 0;
            background: #263747;
            color: white;
            padding: 18px 20px;
        }

        .market-chat-header strong {
            font-size: 17px;
        }

        .market-chat-header p {
            color: #d3dce5;
            margin: 5px 0 0;
        }

        .market-chat-messages {
            flex: 1;
            min-height: 0;
            overflow-y: auto;
            padding: 20px;
            background: #e8edf2;
        }

        .market-message {
            max-width: 75%;
            width: fit-content;
            padding: 12px 15px;
            border-radius: 13px;
            margin: 10px 0;
            font-size: 14px;
            overflow-wrap: anywhere;
        }

        .market-message.mine {
            background: #263747;
            color: white;
            margin-left: auto;
            border-bottom-right-radius: 3px;
        }

        .market-message.theirs {
            background: #f8fafc;
            border: 1px solid #cbd4de;
            color: #172635;
            margin-right: auto;
            border-bottom-left-radius: 3px;
        }

        .market-chat-compose {
            flex-shrink: 0;
            display: flex;
            gap: 10px;
            padding: 14px;
            background: #f5f8fa;
            border-top: 1px solid #cbd4de;
        }

        .market-chat-compose input {
            flex: 1;
            min-width: 0;
            margin: 0;
        }

        .market-chat-compose button {
            min-width: 95px;
        }

        .market-input {
            width: 100%;
            box-sizing: border-box;
            padding: 12px 14px;
            border: 1px solid #cbd4de;
            border-radius: 8px;
            margin: 5px 0 12px;
            font: inherit;
            background: #f8fafc;
            color: #172635;
        }

        .market-input:focus {
            outline: 2px solid #a88755;
            border-color: #a88755;
        }

        @media(max-width:600px) {
            .market-grid {
                grid-template-columns: repeat(2, minmax(0, 1fr));
                gap: 10px;
            }

            .market-product-image {
                height: 135px;
            }

            .market-product-info {
                padding: 10px;
            }

            .market-product-info h3 {
                font-size: 14px;
            }

            .market-product-price {
                font-size: 16px;
            }

            .market-modal {
                padding: 8px;
            }

            .market-modal-content {
                margin: 8px auto;
                padding: 18px 13px;
            }

            .market-detail-actions {
                flex-direction: column;
            }

            #page-chat {
                min-height: calc(100dvh - 65px);
            }

            #chatContent {
                height: calc(100dvh - 65px);
                min-height: calc(100dvh - 65px);
                margin: 0;
            }

            .market-chat-box {
                min-height: 0;
                height: 100%;
                border-radius: 0;
            }

            .market-chat-messages {
                padding: 12px;
            }

            .market-message {
                max-width: 88%;
            }

            .market-chat-compose {
                padding: 10px;
            }
        }
    `;

    document.head.appendChild(style);
}


/* ---------------- AUTHENTICATION ---------------- */

async function checkSession() {
    try {
        const data = await apiRequest("/api/session");
        currentUser = data.user || data;

        if (currentUser?.id) {
            showApplication();
        } else {
            showAuthentication();
        }
    } catch (_) {
        showAuthentication();
    }
}

function showAuthentication() {
    stopChatPolling();

    if ($("authScreen")) $("authScreen").style.display = "block";
    if ($("appScreen")) $("appScreen").style.display = "none";
}

function showApplication() {
    if ($("authScreen")) $("authScreen").style.display = "none";
    if ($("appScreen")) $("appScreen").style.display = "block";

    loadHome();
    loadCart();
    loadWishlist();
}

async function login(event) {
    event?.preventDefault();

    const email = $("loginEmail")?.value.trim();
    const password = $("loginPassword")?.value;

    if (!email || !password) {
        showMessage($("authMessage"), "Enter email and password.", "error");
        return;
    }

    try {
        const data = await apiRequest("/api/login", {
            method: "POST",
            body: { email, password }
        });

        currentUser = data.user || data;
        toast("Login successful.");
        showApplication();
    } catch (error) {
        showMessage($("authMessage"), error.message, "error");
    }
}

async function signup(event) {
    event?.preventDefault();

    const name = $("signupName")?.value.trim();
    const email = $("signupEmail")?.value.trim();
    const password = $("signupPassword")?.value;

    if (!name || !email || !password) {
        showMessage($("authMessage"), "Please complete all fields.", "error");
        return;
    }

    try {
        const data = await apiRequest("/api/signup", {
            method: "POST",
            body: { name, email, password }
        });

        currentUser = data.user || data;

        if (currentUser?.id) {
            toast("Account created successfully.");
            showApplication();
        } else {
            showMessage(
                $("authMessage"),
                "Account created. Please log in.",
                "success"
            );
        }
    } catch (error) {
        showMessage($("authMessage"), error.message, "error");
    }
}

async function logout() {
    try {
        await apiRequest("/api/logout", { method: "POST" });
    } catch (_) {}

    currentUser = null;
    activeChatUser = null;
    activeChatListing = null;

    stopChatPolling();
    showAuthentication();
}


/* ---------------- NAVIGATION ---------------- */

function showPage(page) {
    currentPage = page;

    document.querySelectorAll("[id^='page-']").forEach(section => {
        section.style.display =
            section.id === "page-" + page ? "block" : "none";
    });

    document.querySelectorAll("[data-page]").forEach(button => {
        button.classList.toggle(
            "active",
            button.dataset.page === page
        );
    });

    if ($("sidebar")) $("sidebar").classList.remove("open");

    if (page !== "chat") stopChatPolling();

    if (page === "home") loadHome();
    if (page === "categories") setupCategoriesPage();
    if (page === "listings") loadMyListings();
    if (page === "profile") loadProfile();
    if (page === "cart") loadCart();
    if (page === "wishlist") loadWishlist();
    if (page === "orders") loadOrders();
    if (page === "reviews") loadReviews();
    if (page === "chat") showChatInterface();
}

function setupNavigation() {
    document.querySelectorAll("[data-page]").forEach(button => {
        if (button.dataset.navBound === "true") return;

        button.dataset.navBound = "true";

        button.addEventListener("click", () => {
            showPage(button.dataset.page);
        });
    });

    const menuBtn = $("menuButton");

    if (menuBtn && menuBtn.dataset.bound !== "true") {
        menuBtn.dataset.bound = "true";

        menuBtn.addEventListener("click", () => {
            $("sidebar")?.classList.toggle("open");
        });
    }

    const logoutBtn = $("logoutButton");

    if (logoutBtn && logoutBtn.dataset.bound !== "true") {
        logoutBtn.dataset.bound = "true";
        logoutBtn.addEventListener("click", logout);
    }
}


/* ---------------- CATEGORY SYSTEM ---------------- */

function setupAutomobileCategory() {
    const select = $("productCategory");

    if (
        select &&
        !Array.from(select.options).some(
            option => option.value === "ऑटोमोबाइल पार्ट्स"
        )
    ) {
        const option = document.createElement("option");
        option.value = "ऑटोमोबाइल पार्ट्स";
        option.textContent = "Automobile Parts";
        select.appendChild(option);
    }

    setupCategoriesPage();
}

function setupCategoriesPage() {
    document.querySelectorAll("[data-category]").forEach(button => {
        const value = button.dataset.category;

        button.onclick = () => {
            productSearch = "";
            showPage("home");
            loadHome(value);
        };
    });

    const container = $("page-categories");

    if (
        !container ||
        container.querySelector("[data-category='ऑटोमोबाइल पार्ट्स']")
    ) {
        return;
    }

    const button = document.createElement("button");
    button.type = "button";
    button.className = "market-secondary-btn";
    button.dataset.category = "ऑटोमोबाइल पार्ट्स";
    button.textContent = "Automobile Parts";

    button.addEventListener("click", () => {
        productSearch = "";
        showPage("home");
        loadHome("ऑटोमोबाइल पार्ट्स");
    });

    container.appendChild(button);
}


/* ---------------- PRODUCTS ---------------- */

async function loadHome(category = "") {
    const grid = $("productGrid");
    if (!grid) return;

    grid.innerHTML = '<div class="market-empty">Loading products...</div>';

    try {
        const data = await apiRequest("/api/listings");
        products = normalizeArray(data);

        let filtered = [...products];

        if (category) {
            filtered = filtered.filter(
                item => item.category === category
            );
        }

        if (productSearch) {
            const query = productSearch.toLowerCase();

            filtered = filtered.filter(item =>
                `${item.title || ""} ${item.description || ""} ${item.category || ""}`
                    .toLowerCase()
                    .includes(query)
            );
        }

        renderProducts(filtered, grid);
    } catch (error) {
        grid.innerHTML = `
            <div class="market-empty">
                Could not load products.<br>
                ${escapeHTML(error.message)}
            </div>`;
    }
}

function renderProducts(items, container) {
    if (!container) return;

    if (!items.length) {
        container.innerHTML =
            '<div class="market-empty">No products found.</div>';
        return;
    }

    container.classList.add("market-grid");

    container.innerHTML = items.map(product => {
        const image = getProductImages(product)[0] || "";
        const sold = isProductSold(product);

        return `
            <article class="market-product-card"
                data-product-id="${escapeHTML(product.id)}">

                <img class="market-product-image"
                    src="${escapeHTML(image)}"
                    alt="${escapeHTML(product.title || "Product")}">

                <div class="market-product-info">
                    <h3>${escapeHTML(product.title || "Untitled")}</h3>

                    <div class="market-product-price">
                        ${money(product.price)}
                    </div>

                    <div class="market-muted">
                        ${escapeHTML(product.category || "")}
                    </div>

                    ${sold
                        ? '<span class="market-status-sold">SOLD</span>'
                        : ""}

                    <button class="market-primary-btn market-view-button"
                        type="button">
                        View Product
                    </button>
                </div>
            </article>`;
    }).join("");

    container.querySelectorAll("img.market-product-image").forEach(img => {
        img.addEventListener("error", () => {
            img.classList.add("is-broken");
        }, { once: true });
    });

    container.querySelectorAll("[data-product-id]").forEach(card => {
        card.addEventListener("click", () => {
            const product = items.find(
                item => String(item.id) === card.dataset.productId
            );

            if (product) openProductDetails(product);
        });
    });
}


/* ---------------- PRODUCT DETAILS ---------------- */

function ensureProductModal() {
    if ($("productModal")) return;

    const modal = document.createElement("div");
    modal.id = "productModal";
    modal.className = "market-modal";

    modal.innerHTML = `
        <div class="market-modal-content">
            <button class="market-close" id="closeProductModal"
                type="button" aria-label="Close">×</button>
            <div id="productDetailContent"></div>
        </div>
    `;

    document.body.appendChild(modal);

    $("closeProductModal").addEventListener(
        "click",
        closeProductDetails
    );

    modal.addEventListener("click", event => {
        if (event.target === modal) closeProductDetails();
    });
}

function openProductDetails(product) {
    activeProduct = product;
    ensureProductModal();

    const images = getProductImages(product);
    const own = isOwnProduct(product);
    const sold = isProductSold(product);

    const imageHTML = images.map(url => `
        <img class="market-detail-image"
            src="${escapeHTML(url)}"
            alt="${escapeHTML(product.title || "Product")}">
    `).join("");

    const videoHTML = product.video_url ? `
        <video controls style="width:100%;max-height:400px;margin:12px 0">
            <source src="${escapeHTML(product.video_url)}">
        </video>` : "";

    const documents = getProductDocuments(product);

    const documentHTML = documents.map((url, index) => `
        <p>
            <a href="${escapeHTML(url)}"
               target="_blank"
               rel="noopener noreferrer">
                View Document ${index + 1}
            </a>
        </p>
    `).join("");

    $("productDetailContent").innerHTML = `
        <h2>${escapeHTML(product.title || "Product")}</h2>

        ${sold
            ? '<span class="market-status-sold">SOLD</span>'
            : '<span class="market-status-available">AVAILABLE</span>'}

        ${imageHTML}
        ${videoHTML}

        <div class="market-product-price">
            ${money(product.price)}
        </div>

        <p><strong>Category:</strong>
            ${escapeHTML(product.category || "Other")}
        </p>

        <p><strong>Condition:</strong>
            ${escapeHTML(product.condition || "Not specified")}
        </p>

        <p><strong>Location:</strong>
            ${escapeHTML(product.location || "Not specified")}
        </p>

        <p><strong>Description:</strong></p>
        <p>${escapeHTML(product.description || "")}</p>

        ${documentHTML}

        <div id="sellerDetails" class="market-muted">
            Loading seller information...
        </div>

        <div class="market-detail-actions">

            ${!own && !sold ? `
                <button type="button"
                    class="market-primary-btn"
                    id="detailCartButton">
                    Add to Cart
                </button>

                <button type="button"
                    class="market-secondary-btn"
                    id="detailWishlistButton">
                    Add to Wishlist
                </button>

                <button type="button"
                    class="market-secondary-btn"
                    id="detailChatButton">
                    Chat with Seller
                </button>
            ` : ""}

            ${own ? `
                ${sold ? `
                    <button type="button"
                        class="market-unsold-btn"
                        id="markUnsoldButton">
                        Mark as Unsold
                    </button>
                ` : `
                    <button type="button"
                        class="market-danger-btn"
                        id="markSoldButton">
                        Mark as Sold
                    </button>
                `}
            ` : ""}

        </div>
    `;

    $("productDetailContent")
        .querySelectorAll("img.market-detail-image")
        .forEach(img => {
            img.addEventListener("error", () => {
                img.style.display = "none";
            }, { once: true });
        });

    $("productModal").classList.add("open");

    $("detailCartButton")?.addEventListener("click", () => {
        addToCart(product.id);
    });

    $("detailWishlistButton")?.addEventListener("click", () => {
        addToWishlist(product.id);
    });

    $("detailChatButton")?.addEventListener("click", () => {
        startProductChat(product);
    });

    $("markSoldButton")?.addEventListener("click", () => {
        changeProductStatus(product.id, "sold");
    });

    $("markUnsoldButton")?.addEventListener("click", () => {
        changeProductStatus(product.id, "available");
    });

    loadSellerDetails(product);
}

function closeProductDetails() {
    $("productModal")?.classList.remove("open");
    activeProduct = null;
}

async function loadSellerDetails(product) {
    const sellerId = getProductOwner(product);
    const box = $("sellerDetails");

    if (!sellerId || !box) return;

    try {
        const data = await apiRequest(
            "/api/seller/" + encodeURIComponent(sellerId)
        );

        const seller = data.seller || data.profile || data;

        box.innerHTML = `
            <hr>
            <h3>Seller Information</h3>
            <p><strong>Name:</strong>
                ${escapeHTML(seller.name || seller.full_name || "Seller")}
            </p>
            <p><strong>Location:</strong>
                ${escapeHTML(seller.location || product.location || "Not specified")}
            </p>
        `;
    } catch (_) {
        box.textContent = "Seller information unavailable.";
    }
}

/*
  NOTE:
  Sold uses the existing /sold endpoint.
  Unsold uses /unsold and requires that backend route.
*/

async function changeProductStatus(id, status) {
    const isSold = status === "sold";

    const question = isSold
        ? "Mark this product as sold?"
        : "Make this product available again?";

    if (!confirm(question)) return;

    const endpoint = isSold ? "sold" : "unsold";

    try {
        await apiRequest(
            `/api/listings/${encodeURIComponent(id)}/${endpoint}`,
            { method: "POST" }
        );

        const product = products.find(
            item => String(item.id) === String(id)
        );

        if (product) {
            product.status = isSold ? "sold" : "available";
        }

        if (activeProduct && String(activeProduct.id) === String(id)) {
            activeProduct.status = isSold ? "sold" : "available";
        }

        toast(isSold
            ? "Product marked as sold."
            : "Product is available again."
        );

        closeProductDetails();
        loadHome();
        loadMyListings();
    } catch (error) {
        toast(
            isSold
                ? error.message
                : error.message || "Unsold action needs the /api/listings/<id>/unsold backend route.",
            "error"
        );
    }
}


/* ---------------- SELL PRODUCT ---------------- */

function setupUploadButtons() {
    const fields = [
        { id: "productImages", label: "Upload Product Photos" },
        { id: "productVideo", label: "Upload Product Video" },
        { id: "productDocuments", label: "Upload PDF Documents" }
    ];

    fields.forEach(field => {
        const input = $(field.id);

        if (!input || input.dataset.uploadStyled === "true") return;

        input.dataset.uploadStyled = "true";
        input.classList.add("market-upload-input");

        const wrapper = document.createElement("div");
        wrapper.className = "market-upload-area";

        const label = document.createElement("label");
        label.className = "market-upload-label";
        label.textContent = field.label;
        label.htmlFor = field.id;

        const filename = document.createElement("span");
        filename.className = "market-file-name";
        filename.id = field.id + "FileName";
        filename.textContent = "No file selected";

        input.parentNode.insertBefore(wrapper, input);

        wrapper.appendChild(label);
        wrapper.appendChild(filename);
        wrapper.appendChild(input);

        input.addEventListener("change", () => {
            const files = Array.from(input.files || []);

            filename.textContent = files.length
                ? files.map(file => file.name).join(", ")
                : "No file selected";
        });
    });
}

function setupSellForm() {
    const button = $("publishButton");

    if (!button || button.dataset.bound === "true") return;

    button.dataset.bound = "true";
    button.addEventListener("click", publishProduct);
}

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
            $("sellMessage"),
            "Please complete the required product fields.",
            "error"
        );
        return;
    }

    const priceNumber = Number(price);

    if (!Number.isFinite(priceNumber) || priceNumber < 0) {
        showMessage($("sellMessage"), "Enter a valid price.", "error");
        return;
    }

    const form = new FormData();

    form.append("title", title);
    form.append("price", String(priceNumber));
    form.append("category", category);
    form.append("condition", condition || "");
    form.append("location", location || "");
    form.append("phone", phone || "");
    form.append("description", description);

    Array.from($("productImages")?.files || []).forEach(file => {
        form.append("images", file);
    });

    const videoFile = $("productVideo")?.files?.[0];

    if (videoFile) {
        form.append("video", videoFile);
    }

    Array.from($("productDocuments")?.files || []).forEach(file => {
        form.append("documents", file);
    });

    const button = $("publishButton");
    const originalText = button?.textContent;

    if (button) {
        button.disabled = true;
        button.textContent = "Publishing...";
    }

    try {
        await apiRequest("/api/listings", {
            method: "POST",
            body: form
        });

        showMessage(
            $("sellMessage"),
            "Product published successfully.",
            "success"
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
            const element = $(id);
            if (element) element.value = "";
        });

        [
            "productImages",
            "productVideo",
            "productDocuments"
        ].forEach(id => {
            const name = $(id + "FileName");
            if (name) name.textContent = "No file selected";
        });

        loadHome();
        loadMyListings();
    } catch (error) {
        showMessage($("sellMessage"), error.message, "error");
    } finally {
        if (button) {
            button.disabled = false;
            button.textContent = originalText || "Publish Product";
        }
    }
}


/* ---------------- MY LISTINGS ---------------- */

async function loadMyListings() {
    const container = $("myListingsGrid");
    if (!container) return;

    container.innerHTML =
        '<div class="market-empty">Loading your listings...</div>';

    try {
        const data = await apiRequest("/api/my-listings");

        renderProducts(normalizeArray(data), container);
    } catch (error) {
        container.innerHTML = `
            <div class="market-empty">
                ${escapeHTML(error.message)}
            </div>`;
    }
}


/* ---------------- PROFILE ---------------- */

async function loadProfile() {
    try {
        const data = await apiRequest("/api/profile");
        const profile = data.profile || data;

        if ($("profileName")) {
            $("profileName").value =
                profile.name || profile.full_name || "";
        }

        if ($("profilePhone")) {
            $("profilePhone").value = profile.phone || "";
        }

        if ($("profileLocation")) {
            $("profileLocation").value = profile.location || "";
        }
    } catch (error) {
        console.error("Profile load:", error);
    }
}

async function saveProfile() {
    const body = {
        name: $("profileName")?.value.trim() || "",
        phone: $("profilePhone")?.value.trim() || "",
        location: $("profileLocation")?.value.trim() || ""
    };

    try {
        await apiRequest("/api/profile", {
            method: "POST",
            body
        });

        toast("Profile saved.");
    } catch (error) {
        toast(error.message, "error");
    }
}


/* ---------------- CART ---------------- */

async function loadCart() {
    const container = $("cartContent");
    if (!container) return;

    try {
        const data = await apiRequest("/api/cart");

        cart = normalizeArray(data);
        renderCart();
    } catch (error) {
        container.innerHTML = `
            <div class="market-empty">
                Cart could not be loaded.<br>
                ${escapeHTML(error.message)}
            </div>`;
    }
}

function renderCart() {
    const container = $("cartContent");
    if (!container) return;

    if (!cart.length) {
        container.innerHTML =
            '<div class="market-empty">Your cart is empty.</div>';
        return;
    }

    container.innerHTML = cart.map(item => {
        const product = item.listing || item.product || item;
        const removeId =
            product.id ?? item.listing_id ?? item.id;

        return `
            <div class="market-product-card"
                style="padding:14px;margin-bottom:12px">

                <h3>${escapeHTML(product.title || "Product")}</h3>

                <p class="market-product-price">
                    ${money(product.price)}
                </p>

                <button type="button"
                    class="market-danger-btn"
                    data-remove-cart="${escapeHTML(removeId)}">
                    Remove
                </button>
            </div>`;
    }).join("");

    container.querySelectorAll("[data-remove-cart]").forEach(button => {
        button.addEventListener("click", () => {
            removeFromCart(button.dataset.removeCart);
        });
    });
}

async function addToCart(listingId) {
    try {
        await apiRequest("/api/cart", {
            method: "POST",
            body: { listing_id: listingId }
        });

        toast("Added to cart.");
        loadCart();
    } catch (error) {
        toast(error.message, "error");
    }
}

async function removeFromCart(listingId) {
    try {
        await apiRequest("/api/cart", {
            method: "DELETE",
            body: { listing_id: listingId }
        });

        toast("Removed from cart.");
        loadCart();
    } catch (error) {
        toast(error.message, "error");
    }
}


/* ---------------- WISHLIST ---------------- */

async function loadWishlist() {
    const container = $("wishlistContent");
    if (!container) return;

    try {
        const data = await apiRequest("/api/wishlist");

        wishlist = normalizeArray(data);
        renderWishlist();
    } catch (error) {
        container.innerHTML = `
            <div class="market-empty">
                Wishlist is unavailable right now.<br>
                ${escapeHTML(error.message)}
            </div>`;
    }
}

function renderWishlist() {
    const container = $("wishlistContent");
    if (!container) return;

    if (!wishlist.length) {
        container.innerHTML =
            '<div class="market-empty">Your wishlist is empty.</div>';
        return;
    }

    container.innerHTML = wishlist.map(item => {
        const product = item.listing || item.product || item;
        const removeId =
            product.id ?? item.listing_id ?? item.id;

        return `
            <div class="market-product-card"
                style="padding:14px;margin-bottom:12px">

                <h3>${escapeHTML(product.title || "Product")}</h3>

                <p class="market-product-price">
                    ${money(product.price)}
                </p>

                <button type="button"
                    class="market-danger-btn"
                    data-remove-wishlist="${escapeHTML(removeId)}">
                    Remove
                </button>
            </div>`;
    }).join("");

    container.querySelectorAll("[data-remove-wishlist]").forEach(button => {
        button.addEventListener("click", () => {
            removeFromWishlist(button.dataset.removeWishlist);
        });
    });
}

async function addToWishlist(listingId) {
    try {
        await apiRequest("/api/wishlist", {
            method: "POST",
            body: { listing_id: listingId }
        });

        toast("Added to wishlist.");
        loadWishlist();
    } catch (error) {
        toast(error.message, "error");
    }
}

async function removeFromWishlist(listingId) {
    try {
        await apiRequest("/api/wishlist", {
            method: "DELETE",
            body: { listing_id: listingId }
        });

        toast("Removed from wishlist.");
        loadWishlist();
    } catch (error) {
        toast(error.message, "error");
    }
}


/* ---------------- ORDERS ---------------- */

async function loadOrders() {
    const container = $("ordersContent");
    if (!container) return;

    try {
        const data = await apiRequest("/api/orders");
        const orders = normalizeArray(data);

        if (!orders.length) {
            container.innerHTML =
                '<div class="market-empty">No orders found.</div>';
            return;
        }

        container.innerHTML = orders.map(order => `
            <div class="market-product-card"
                style="padding:15px;margin-bottom:12px">

                <h3>Order ${escapeHTML(order.id || "")}</h3>
                <p>${escapeHTML(order.status || "Processing")}</p>
            </div>
        `).join("");
    } catch (error) {
        container.innerHTML = `
            <div class="market-empty">
                Orders are not available yet.<br>
                ${escapeHTML(error.message)}
            </div>`;
    }
}


/* ---------------- FULL SCREEN CHAT ---------------- */

function stopChatPolling() {
    if (chatPolling) {
        clearInterval(chatPolling);
        chatPolling = null;
    }

    if (chatAbortController) {
        chatAbortController.abort();
        chatAbortController = null;
    }

    chatRequestVersion++;
}

function startProductChat(product) {
    const sellerId = getProductOwner(product);

    if (!sellerId) {
        toast("Seller information is unavailable.", "error");
        return;
    }

    if (isOwnProduct(product)) {
        toast("You cannot chat with yourself.", "error");
        return;
    }

    activeChatUser = sellerId;
    activeChatListing = product.id;

    closeProductDetails();
    showPage("chat");
}

function showChatInterface() {
    stopChatPolling();

    const container = $("chatContent");
    if (!container) return;

    container.innerHTML = `
        <div class="market-chat-box">

            <div class="market-chat-header">
                <strong>Customer & Seller Chat</strong>
                <p>Product conversation</p>
            </div>

            <div id="chatMessages"
                class="market-chat-messages">
                Loading messages...
            </div>

            <form id="chatCompose"
                class="market-chat-compose">

                <input id="chatMessageInput"
                    class="market-input"
                    placeholder="Type your message..."
                    autocomplete="off"
                    required>

                <button class="market-primary-btn"
                    type="submit">
                    Send
                </button>
            </form>

        </div>
    `;

    $("chatCompose").addEventListener(
        "submit",
        sendChatMessage
    );

    if (!activeChatUser || !activeChatListing) {
        $("chatMessages").innerHTML = `
            <div class="market-empty">
                Open a product and select Chat with Seller
                to start a conversation.
            </div>`;
        return;
    }

    refreshChatMessages();

    chatPolling = setInterval(() => {
        refreshChatMessages();
    }, 5000);
}

async function refreshChatMessages() {
    if (!activeChatUser || !activeChatListing) return;

    if (chatAbortController) {
        chatAbortController.abort();
    }

    const controller = new AbortController();
    chatAbortController = controller;

    const version = chatRequestVersion;
    const container = $("chatMessages");

    try {
        const query = new URLSearchParams({
            listing_id: String(activeChatListing),
            peer_id: String(activeChatUser)
        });

        const data = await apiRequest(
            "/api/chat?" + query.toString(),
            { signal: controller.signal }
        );

        if (version !== chatRequestVersion) return;

        const messages = normalizeArray(data);

        if (!container) return;

        if (!messages.length) {
            container.innerHTML = `
                <div class="market-empty">
                    No messages yet. Send the first message.
                </div>`;
            return;
        }

        const userId = getUserId();

        container.innerHTML = messages.map(message => {
            const sender =
                message.sender_id ||
                message.sender ||
                message.user_id;

            const mine =
                userId && String(sender) === String(userId);

            return `
                <div class="market-message ${mine ? "mine" : "theirs"}">

                    ${escapeHTML(
                        message.message || message.content || ""
                    )}

                    <div style="font-size:10px;opacity:.7;margin-top:5px">
                        ${escapeHTML(message.created_at || "")}
                    </div>

                </div>`;
        }).join("");

        container.scrollTop = container.scrollHeight;

    } catch (error) {
        if (error?.name === "AbortError") return;

        if (container && version === chatRequestVersion) {
            container.innerHTML = `
                <div class="market-empty">
                    Could not load messages.<br>
                    ${escapeHTML(error.message)}
                </div>`;
        }
    }
}

async function sendChatMessage(event) {
    event.preventDefault();

    if (chatSending) return;

    const input = $("chatMessageInput");
    const message = input?.value.trim();

    if (!message || !activeChatUser || !activeChatListing) {
        return;
    }

    chatSending = true;

    const sendButton =
        $("chatCompose")?.querySelector("button");

    if (sendButton) {
        sendButton.disabled = true;
        sendButton.textContent = "Sending...";
    }

    try {
        await apiRequest("/api/chat", {
            method: "POST",
            body: {
                listing_id: activeChatListing,
                receiver_id: activeChatUser,
                message
            }
        });

        input.value = "";
        await refreshChatMessages();

    } catch (error) {
        toast(error.message, "error");

    } finally {
        chatSending = false;

        if (sendButton) {
            sendButton.disabled = false;
            sendButton.textContent = "Send";
        }
    }
}


/* ---------------- SEARCH ---------------- */

function setupSearch() {
    const searchBtn = $("searchButton");

    if (searchBtn && searchBtn.dataset.bound !== "true") {
        searchBtn.dataset.bound = "true";

        searchBtn.addEventListener("click", () => {
            productSearch = $("searchInput")?.value.trim() || "";
            showPage("home");
            loadHome();
        });
    }

    const searchInput = $("searchInput");

    if (searchInput && searchInput.dataset.bound !== "true") {
        searchInput.dataset.bound = "true";

        searchInput.addEventListener("keydown", event => {
            if (event.key === "Enter") {
                event.preventDefault();

                productSearch = event.target.value.trim();

                showPage("home");
                loadHome();
            }
        });
    }
}


/* ---------------- SETTINGS ---------------- */

function setupSettings() {
    const select = $("languageSelect");
    if (!select) return;

    const savedLanguage =
        localStorage.getItem("marketLanguage");

    if (savedLanguage) {
        select.value = savedLanguage;
    } else if (!select.value) {
        select.value = "en";
    }

    if (select.dataset.bound !== "true") {
        select.dataset.bound = "true";

        select.addEventListener("change", () => {
            localStorage.setItem(
                "marketLanguage",
                select.value
            );

            toast("Language preference saved.");
        });
    }
}


/* ---------------- REVIEWS ---------------- */

async function loadReviews() {
    const container = $("reviewsContent");
    if (!container) return;

    try {
        const data = await apiRequest("/api/reviews");
        const reviews = normalizeArray(data);

        if (!reviews.length) {
            container.innerHTML =
                '<div class="market-empty">No reviews available.</div>';
            return;
        }

        container.innerHTML = reviews.map(review => `
            <div class="market-product-card"
                style="padding:15px;margin-bottom:12px">

                <strong>
                    ${escapeHTML(review.rating || "")} / 5
                </strong>

                <p>
                    ${escapeHTML(review.comment || review.review || "")}
                </p>
            </div>
        `).join("");

    } catch (_) {
        container.innerHTML = `
            <div class="market-empty">
                Reviews are not available yet.
            </div>`;
    }
}


/* ---------------- INITIALIZATION ---------------- */

function setupForms() {
    const loginForm = $("loginForm");

    if (loginForm && loginForm.dataset.bound !== "true") {
        loginForm.dataset.bound = "true";
        loginForm.addEventListener("submit", login);
    }

    const signupForm = $("signupForm");

    if (signupForm && signupForm.dataset.bound !== "true") {
        signupForm.dataset.bound = "true";
        signupForm.addEventListener("submit", signup);
    }

    const showSignup = $("showSignup");

    if (showSignup && showSignup.dataset.bound !== "true") {
        showSignup.dataset.bound = "true";

        showSignup.addEventListener("click", event => {
            event.preventDefault();

            if ($("loginForm")) {
                $("loginForm").style.display = "none";
            }

            if ($("signupForm")) {
                $("signupForm").style.display = "block";
            }
        });
    }

    const showLogin = $("showLogin");

    if (showLogin && showLogin.dataset.bound !== "true") {
        showLogin.dataset.bound = "true";

        showLogin.addEventListener("click", event => {
            event.preventDefault();

            if ($("signupForm")) {
                $("signupForm").style.display = "none";
            }

            if ($("loginForm")) {
                $("loginForm").style.display = "block";
            }
        });
    }

    const saveProfileBtn = $("saveProfileButton");

    if (saveProfileBtn && saveProfileBtn.dataset.bound !== "true") {
        saveProfileBtn.dataset.bound = "true";
        saveProfileBtn.addEventListener("click", saveProfile);
    }
}

function initializeMarketplace() {
    installMarketplaceStyles();

    setupNavigation();
    setupForms();
    setupSearch();
    setupSettings();
    setupSellForm();
    setupUploadButtons();
    setupAutomobileCategory();

    checkSession();
}

if (document.readyState === "loading") {
    document.addEventListener(
        "DOMContentLoaded",
        initializeMarketplace
    );
} else {
    initializeMarketplace();
}
