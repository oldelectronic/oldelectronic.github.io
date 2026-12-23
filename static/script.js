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

const $ = id => document.getElementById(id);

/* API */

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
        throw new Error("Network error. Check your connection.");
    }

    const text = await response.text();
    let data = {};

    try {
        data = text ? JSON.parse(text) : {};
    } catch {
        data = { error: text || "Invalid server response" };
    }

    if (!response.ok) {
        throw new Error(data.error || data.message || `Server error (${response.status})`);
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

/* PROFESSIONAL DESIGN */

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
    .detail-actions button {
        background:#183653;
        color:#fff;
        border:1px solid #183653;
        border-radius:8px;
        padding:12px 18px;
        font-weight:600;
        cursor:pointer;
    }

    .product-card button:hover,
    .detail-actions button:hover {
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
        font-weight:600;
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

    .upload-control {
        display:flex;
        align-items:center;
        justify-content:space-between;
        gap:12px;
        flex-wrap:wrap;
        padding:13px;
        margin:12px 0;
        border:1px solid #dce2e9;
        border-radius:10px;
        background:#fff;
    }

    .upload-control label {
        font-weight:600;
        color:#183653;
    }

    .upload-control input[type=file] {
        position:absolute;
        width:1px;
        height:1px;
        opacity:0;
        overflow:hidden;
    }

    .upload-control .upload-button {
        display:inline-block;
        padding:10px 16px;
        border-radius:7px;
        background:#183653;
        color:white;
        font-size:14px;
        font-weight:600;
        cursor:pointer;
    }

    .upload-filename {
        display:block;
        width:100%;
        color:#65758a;
        font-size:13px;
        overflow-wrap:anywhere;
    }

    .chat-panel {
        background:white;
        padding:16px;
        border:1px solid #e0e5eb;
        border-radius:12px;
    }

    .chat-panel input {
        width:100%;
        padding:12px;
        border:1px solid #ccd5df;
        border-radius:8px;
    }

    @media(min-width:650px) {
        .detail-actions {
            grid-template-columns:repeat(2,1fr);
        }
        .detail-actions button:last-child {
            grid-column:1/-1;
        }
    }
    `;

    document.head.appendChild(style);
}

/* AUTH */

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

/* SESSION */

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

        if (!currentUser) throw new Error("User information was not returned.");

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
            showMessage("authMessage", data.message || "Account created. Please log in.");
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
        await request("/api/logout", { method:"POST" });
    } catch (error) {
        console.error(error);
    }

    currentUser = null;
    allProducts = [];
    myProducts = [];
    cartItems = [];
    wishlistItems = [];
    document.body.style.overflow = "";
    showAuth();
}

/* PRODUCTS */

async function loadProducts() {
    const container = $("productGrid");
    if (container) container.textContent = "Loading products...";

    try {
        const data = await request("/api/listings");
        allProducts = getArray(data, ["listings", "data"]);
        renderProducts();
    } catch (error) {
        if (container) container.textContent = "Unable to load products: " + error.message;
    }
}

function getFilteredProducts() {
    return allProducts.filter(product => {
        const categoryMatch = !activeCategory || product.category === activeCategory;

        const text = [
            product.title,
            product.description,
            product.category,
            product.location
        ].join(" ").toLowerCase();

        return categoryMatch && (!searchText || text.includes(searchText));
    });
}

/* PRODUCT CARDS - ONE BUTTON ONLY */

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
        image.src = getImage(product) || "https://placehold.co/400x300?text=No+Image";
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

        const location = document.createElement("p");
        location.textContent = product.location || "";

        const view = document.createElement("button");
        view.type = "button";
        view.className = "view-product-button";
        view.textContent = "View Product";
        view.addEventListener("click", () => showProductDetails(product.id));

        card.append(image, title, price, location, view);
        container.appendChild(card);
    });
}

/* FULL SCREEN PRODUCT DETAILS */

function showProductDetails(id) {
    const product = allProducts.find(item => String(item.id) === String(id));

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
    const documents = Array.isArray(product.document_urls)
        ? product.document_urls
        : [];

    const sellerId = product.User_id || product.user_id;
    const isOwner = String(sellerId) === String(getCurrentUserId());

    modal.innerHTML = `
        <div class="detail-header">
            <strong>Product Details</strong>
            <button type="button" class="detail-close" id="closeProductDetails">
                Close
            </button>
        </div>

        <div class="detail-content">
            <h1 class="detail-title">${escapeHTML(product.title)}</h1>

            <div class="detail-price">₹${escapeHTML(product.price)}</div>

            <div class="detail-images">
                ${
                    images.length
                    ? images.map(image => `
                        <img src="${escapeHTML(image)}" alt="Product image">
                    `).join("")
                    : "<p>No product images available.</p>"
                }
            </div>

            <div class="detail-info">
                <p><strong>Category:</strong> ${escapeHTML(product.category)}</p>
                <p><strong>Condition:</strong> ${escapeHTML(product.condition)}</p>
                <p><strong>Location:</strong> ${escapeHTML(product.location)}</p>
                <p><strong>Description:</strong><br>${escapeHTML(product.description)}</p>
                <p><strong>Seller phone:</strong> ${escapeHTML(product.phone)}</p>
                <p><strong>Status:</strong> ${escapeHTML(product.status || "Available")}</p>
            </div>

            ${
                product.video_url
                ? `<div class="detail-info">
                    <strong>Product Video</strong>
                    <video controls style="width:100%;margin-top:12px;">
                        <source src="${escapeHTML(product.video_url)}">
                    </video>
                </div>`
                : ""
            }

            ${
                documents.length
                ? `<div class="detail-info">
                    <strong>Product Documents</strong>
                    ${documents.map((url, index) =>
                        `<p><a href="${escapeHTML(url)}" target="_blank" rel="noopener">View Document ${index + 1}</a></p>`
                    ).join("")}
                </div>`
                : ""
            }

            <div class="detail-actions">
                <button type="button" id="detailAddCart">Add to Cart</button>
                <button type="button" id="detailAddWishlist">Add to Wishlist</button>
                <button type="button" id="detailChatSeller">Chat with Seller</button>

                ${
                    isOwner
                    ? `<button type="button" class="sold-button" id="detailMarkSold">
                        Mark as Sold
                    </button>`
                    : ""
                }
            </div>
        </div>
    `;

    modal.style.display = "block";
    document.body.style.overflow = "hidden";

    $("closeProductDetails").onclick = closeProductDetails;

    $("detailAddCart").onclick = () => addToCart(product.id);

    $("detailAddWishlist").onclick = () => addToWishlist(product.id);

    $("detailChatSeller").onclick = () => {
        closeProductDetails();
        startProductChat(product);
    };

    $("detailMarkSold")?.addEventListener("click", async () => {
        alert("Mark as Sold needs a backend update in app.py. The button is displayed, but the server action is not connected yet.");
    });
}

function closeProductDetails() {
    const modal = $("productDetailsModal");
    if (modal) modal.style.display = "none";
    document.body.style.overflow = "";
}

document.addEventListener("keydown", event => {
    if (event.key === "Escape") closeProductDetails();
});

/* SEARCH */

function searchProducts() {
    searchText = ($("searchInput")?.value || "").trim().toLowerCase();
    renderProducts();
}

/* CATEGORY */

function filterCategory(category) {
    activeCategory = category || "";
    searchText = "";

    if ($("searchInput")) $("searchInput").value = "";

    showPage("home");
    renderProducts();
}

/* FILE UPLOAD BUTTONS */

function setupFileUploadButtons() {
    const fields = [
        { id:"productImages", label:"Add Photos", name:"Photos" },
        { id:"productVideo", label:"Add Video", name:"Video" },
        { id:"productDocuments", label:"Add Documents", name:"Documents" }
    ];

    fields.forEach(field => {
        const input = $(field.id);
        if (!input || input.dataset.customUpload === "true") return;

        input.dataset.customUpload = "true";

        const wrapper = document.createElement("div");
        wrapper.className = "upload-control";

        const label = document.createElement("label");
        label.textContent = field.name;

        const buttonLabel = document.createElement("label");
        buttonLabel.className = "upload-button";
        buttonLabel.htmlFor = field.id;
        buttonLabel.textContent = field.label;

        const fileName = document.createElement("span");
        fileName.className = "upload-filename";
        fileName.id = field.id + "Name";
        fileName.textContent = "No file selected";

        input.parentNode.insertBefore(wrapper, input);
        wrapper.append(label, buttonLabel, fileName);
        wrapper.appendChild(input);

        input.addEventListener("change", () => {
            const files = Array.from(input.files || []);
            fileName.textContent = files.length
                ? files.map(file => file.name).join(", ")
                : "No file selected";
        });
    });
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

    Array.from($("productImages")?.files || []).forEach(file => {
        formData.append("images", file);
    });

    const video = $("productVideo")?.files?.[0];
    if (video) formData.append("video", video);

    Array.from($("productDocuments")?.files || []).forEach(file => {
        formData.append("documents", file);
    });

    const button = $("publishButton");
    setButtonLoading(button, true, "Publish Product");

    try {
        await request("/api/listings", {
            method:"POST",
            body:formData
        });

        showMessage("sellMessage", "Product published successfully!");

        [
            "productTitle", "productPrice", "productLocation",
            "productPhone", "productDescription", "productImages",
            "productVideo", "productDocuments"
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
            container.textContent = "You have not listed any products yet.";
            return;
        }

        myProducts.forEach(product => {
            const card = document.createElement("div");
            card.className = "product-card";

            const image = document.createElement("img");
            image.src = getImage(product) || "https://placehold.co/400x300?text=No+Image";

            const title = document.createElement("h3");
            title.textContent = product.title || "";

            const price = document.createElement("p");
            price.textContent = "₹" + (product.price ?? "");

            const view = document.createElement("button");
            view.textContent = "View Product";
            view.onclick = () => {
                if (!allProducts.some(item => String(item.id) === String(product.id))) {
                    allProducts.push(product);
                }
                showProductDetails(product.id);
            };

            const deleteButton = document.createElement("button");
            deleteButton.textContent = "Delete Listing";

            deleteButton.onclick = async () => {
                if (!confirm("Are you sure you want to delete this listing?")) return;

                try {
                    await request("/api/listings/" + encodeURIComponent(product.id), {
                        method:"DELETE"
                    });
                    await loadMyListings();
                    await loadProducts();
                } catch (error) {
                    alert(error.message);
                }
            };

            card.append(image, title, price, view, deleteButton);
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

        if ($("profileName")) $("profileName").value = profile.display_name || "";
        if ($("profilePhone")) $("profilePhone").value = profile.phone || "";
        if ($("profileLocation")) $("profileLocation").value = profile.location || "";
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

/* CART */

async function addToCart(listingId) {
    try {
        await request("/api/cart", {
            method:"POST",
            body:{ listing_id:listingId, quantity:1 }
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

/* WISHLIST */

async function addToWishlist(listingId) {
    alert("Wishlist is not connected to the server yet.");
}

async function loadWishlist() {
    const container = $("wishlistContent");
    if (!container) return;
    container.textContent = "Wishlist is not connected to the server yet.";
}

/* ORDERS */

async function loadOrders() {
    const container = $("ordersContent");
    if (!container) return;
    container.textContent = "Orders are not connected to the server yet.";
}

/* CHAT */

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

function showChatInterface() {
    const container = $("chatContent");
    if (!container) return;

    container.innerHTML = `
        <div class="chat-panel">
            <h3>Messages</h3>
            <p>Start a conversation from a product using Chat with Seller.</p>

            <div style="margin:12px 0;">
                <label for="chatUserId">Other user's ID</label>
                <input id="chatUserId" type="text" placeholder="Enter seller or buyer user ID">
            </div>

            <div style="margin:12px 0;">
                <label for="chatListingId">Listing ID</label>
                <input id="chatListingId" type="text" placeholder="Enter product listing ID">
            </div>

            <button type="button" id="openChatButton">Open Conversation</button>
            <hr>
            <div id="chatConversation">Select a product to start chatting.</div>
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
        if (activeChatListing) params.set("listing_id", activeChatListing);
        if (activeChatUser) params.set("user_id", activeChatUser);

        const data = await request("/api/chat?" + params.toString());
        renderChatMessages(getArray(data, ["messages", "data"]));

        stopChatRefresh();
        chatRefreshTimer = setInterval(() => {
            if ($("page-chat")?.style.display !== "none") refreshChatMessages();
        }, 8000);
    } catch (error) {
        conversation.textContent = "Unable to load messages: " + error.message;
    }
}

function renderChatMessages(messages) {
    const conversation = $("chatConversation");
    if (!conversation) return;

    const draft = $("chatMessageInput")?.value || "";
    conversation.innerHTML = "";

    const messageArea = document.createElement("div");
    messageArea.style.cssText = "max-height:350px;overflow-y:auto;padding:12px;border:1px solid #dce2e9;border-radius:8px;margin:12px 0;";

    if (!messages.length) {
        const empty = document.createElement("p");
        empty.textContent = "No messages yet. Send the first message.";
        messageArea.appendChild(empty);
    }

    messages.forEach(message => {
        const item = document.createElement("div");
        const mine = String(message.sender_id) === String(getCurrentUserId());

        item.style.cssText = `
            margin:8px 0;
            padding:11px;
            border-radius:8px;
            max-width:85%;
            ${mine ? "margin-left:auto;background:#e8eef4;" : "margin-right:auto;background:#f3f5f7;"}
        `;

        const text = document.createElement("p");
        text.textContent = message.message || "";

        const date = document.createElement("small");
        if (message.created_at) {
            const parsed = new Date(message.created_at);
            date.textContent = Number.isNaN(parsed.getTime()) ? "" : parsed.toLocaleString();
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
    input.style.cssText = "flex:1;min-width:0;padding:12px;border:1px solid #ccd5df;border-radius:8px;";

    const send = document.createElement("button");
    send.type = "submit";
    send.textContent = "Send";

    form.append(input, send);
    conversation.append(messageArea, form);
    messageArea.scrollTop = messageArea.scrollHeight;
    form.addEventListener("submit", sendChatMessage);
}

async function refreshChatMessages() {
    if (!activeChatUser && !activeChatListing) return;

    try {
        const params = new URLSearchParams();
        if (activeChatListing) params.set("listing_id", activeChatListing);
        if (activeChatUser) params.set("user_id", activeChatUser);

        const data = await request("/api/chat?" + params.toString());
        renderChatMessages(getArray(data, ["messages", "data"]));
    } catch (error) {
        console.error("Chat refresh:", error);
    }
}

async function sendChatMessage(event) {
    event?.preventDefault();

    const input = $("chatMessageInput");
    const message = input?.value.trim();

    if (!message) return;

    if (!activeChatUser && !activeChatListing) {
        alert("Please select a conversation first.");
        return;
    }

    const button = $("chatSendForm")?.querySelector("button");
    setButtonLoading(button, true, "Send");

    try {
        const body = { message };

        if (activeChatUser) body.receiver_id = activeChatUser;
        if (activeChatListing) body.listing_id = activeChatListing;

        await request("/api/chat", {
            method:"POST",
            body
        });

        await refreshChatMessages();
    } catch (error) {
        alert("Message could not be sent: " + error.message);
    } finally {
        const sendButton = $("chatSendForm")?.querySelector("button");
        if (sendButton) {
            sendButton.disabled = false;
            sendButton.textContent = "Send";
        }
    }
}

/* REVIEWS */

function showReviewsNotice() {
    const container = $("reviewsContent");
    if (container) container.textContent = "Reviews are not connected to the backend yet.";
}

/* LANGUAGE */

function setupLanguage() {
    const selector = $("languageSelect");
    if (!selector) return;

    const saved = localStorage.getItem("oldElectronicLanguage");
    if (saved) selector.value = saved;

    selector.addEventListener("change", () => {
        localStorage.setItem("oldElectronicLanguage", selector.value);
        alert("Language preference saved.");
    });
}

/* NAVIGATION EVENTS */

function setupNavigation() {
    document.querySelectorAll("[data-page]").forEach(button => {
        button.addEventListener("click", () => showPage(button.dataset.page));
    });

    document.querySelectorAll("[data-category]").forEach(button => {
        button.addEventListener("click", () => filterCategory(button.dataset.category));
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

/* START */

document.addEventListener("DOMContentLoaded", () => {
    installMarketplaceStyles();
    setupEvents();
    setupNavigation();
    setupLanguage();
    setupFileUploadButtons();
    checkSession();
});
