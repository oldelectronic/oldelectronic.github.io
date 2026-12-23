"use strict";

const API = "";
let currentUser = null;
let allProducts = [];
let myProducts = [];
let cartItems = [];
let wishlistItems = [];

const $ = (id) => document.getElementById(id);

async function request(url, options = {}) {
    const config = {
        credentials: "same-origin",
        ...options,
        headers: { ...(options.headers || {}) }
    };

    if (config.body && !(config.body instanceof FormData)) {
        config.headers["Content-Type"] = "application/json";
        config.body = JSON.stringify(config.body);
    }

    const response = await fetch(API + url, config);
    const text = await response.text();

    let data = {};
    try {
        data = text ? JSON.parse(text) : {};
    } catch {
        data = { error: text || "Invalid server response" };
    }

    if (!response.ok) {
        throw new Error(data.error || data.message || "Request failed");
    }

    return data;
}

function message(id, text, error = false) {
    const element = $(id);
    if (!element) return;

    element.textContent = text;
    element.style.color = error ? "red" : "green";
}

function showAuth() {
    if ($("authScreen")) $("authScreen").style.display = "block";
    if ($("appScreen")) $("appScreen").style.display = "none";
}

function showApp() {
    if ($("authScreen")) $("authScreen").style.display = "none";
    if ($("appScreen")) $("appScreen").style.display = "block";
}

function showPage(page) {
    document.querySelectorAll("[id^='page-']").forEach(element => {
        element.style.display = "none";
    });

    const selected = $("page-" + page);
    if (selected) selected.style.display = "block";

    document.querySelectorAll("[data-page]").forEach(button => {
        button.classList.toggle(
            "active",
            button.dataset.page === page
        );
    });

    if ($("sidebar")) $("sidebar").classList.remove("open");

    if (page === "home") loadProducts();
    if (page === "listings") loadMyListings();
    if (page === "profile") loadProfile();
    if (page === "cart") loadCart();
    if (page === "wishlist") loadWishlist();
    if (page === "orders") loadOrders();
}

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
        currentUser = null;
        showAuth();
    }
}

// LOGIN

async function loginUser(event) {
    if (event) event.preventDefault();

    const email = $("loginEmail")?.value.trim();
    const password = $("loginPassword")?.value;

    if (!email || !password) {
        message("authMessage", "Enter email and password.", true);
        return;
    }

    const button = $("loginButton");
    if (button) button.disabled = true;

    try {
        const data = await request("/api/login", {
            method: "POST",
            body: { email, password }
        });

        currentUser = data.user || null;
        showApp();
        await loadProducts();
        showPage("home");
    } catch (error) {
        message("authMessage", error.message, true);
    } finally {
        if (button) button.disabled = false;
    }
}

// SIGNUP

async function signupUser(event) {
    if (event) event.preventDefault();

    const name = $("signupName")?.value.trim();
    const email = $("signupEmail")?.value.trim();
    const password = $("signupPassword")?.value;

    if (!name || !email || !password) {
        message("authMessage", "Please fill in all fields.", true);
        return;
    }

    const button = $("signupButton");
    if (button) button.disabled = true;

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
            message(
                "authMessage",
                data.message || "Account created. Please log in."
            );
        }
    } catch (error) {
        message("authMessage", error.message, true);
    } finally {
        if (button) button.disabled = false;
    }
}

// LOGOUT

async function logoutUser() {
    try {
        await request("/api/logout", { method: "POST" });
    } catch (error) {
        console.error(error);
    }

    currentUser = null;
    showAuth();
}

// PRODUCTS

function getImage(product) {
    if (product.images && product.images.length) {
        return product.images[0];
    }

    if (product.image_url) {
        try {
            const parsed = JSON.parse(product.image_url);
            if (Array.isArray(parsed)) return parsed[0] || "";
        } catch {}

        return product.image_url;
    }

    return "";
}

function renderProducts(products, containerId = "productGrid") {
    const container = $(containerId);
    if (!container) return;

    container.innerHTML = "";

    if (!products || products.length === 0) {
        container.textContent = "No products found.";
        return;
    }

    products.forEach(product => {
        const card = document.createElement("div");
        card.className = "product-card";

        const image = getImage(product);

        const img = document.createElement("img");
        img.src = image || "";
        img.alt = product.title || "Product";
        img.style.maxWidth = "100%";

        const title = document.createElement("h3");
        title.textContent = product.title || "Untitled Product";

        const price = document.createElement("p");
        price.textContent = "₹" + (product.price ?? "");

        const category = document.createElement("p");
        category.textContent = product.category || "";

        const location = document.createElement("p");
        location.textContent = product.location || "";

        const viewButton = document.createElement("button");
        viewButton.textContent = "View Details";
        viewButton.addEventListener("click", () => {
            alert(
                "Product: " + (product.title || "") +
                "\nPrice: ₹" + (product.price ?? "") +
                "\nDescription: " + (product.description || "") +
                "\nLocation: " + (product.location || "") +
                "\nSeller Phone: " + (product.phone || "")
            );
        });

        const cartButton = document.createElement("button");
        cartButton.textContent = "Add to Cart";
        cartButton.addEventListener("click", () => {
            addToCart(product.id);
        });

        const wishButton = document.createElement("button");
        wishButton.textContent = "Add to Wishlist";
        wishButton.addEventListener("click", () => {
            addToWishlist(product.id);
        });

        card.append(
            img,
            title,
            price,
            category,
            location,
            viewButton,
            cartButton,
            wishButton
        );

        container.appendChild(card);
    });
}

async function loadProducts() {
    try {
        const data = await request("/api/listings");
        allProducts = Array.isArray(data)
            ? data
            : (data.listings || []);

        renderProducts(allProducts);
    } catch (error) {
        console.error("Products:", error);
        message("sellMessage", error.message, true);
    }
}

// SEARCH

function searchProducts() {
    const search = $("searchInput")?.value.toLowerCase().trim() || "";

    const filtered = allProducts.filter(product =>
        (product.title || "").toLowerCase().includes(search) ||
        (product.description || "").toLowerCase().includes(search) ||
        (product.category || "").toLowerCase().includes(search)
    );

    renderProducts(filtered);
}

// CATEGORY

function filterCategory(category) {
    const filtered = allProducts.filter(product =>
        product.category === category
    );

    showPage("home");
    renderProducts(filtered);
}

// PUBLISH PRODUCT

async function publishProduct(event) {
    if (event) event.preventDefault();

    const title = $("productTitle")?.value.trim();
    const price = $("productPrice")?.value;
    const category = $("productCategory")?.value;
    const condition = $("productCondition")?.value;
    const location = $("productLocation")?.value.trim();
    const phone = $("productPhone")?.value.trim();
    const description = $("productDescription")?.value.trim();

    if (!title || !price || !category || !description) {
        message("sellMessage", "Please fill in all required fields.", true);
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

    for (const document of documents) {
        formData.append("documents", document);
    }

    const button = $("publishButton");
    if (button) button.disabled = true;

    try {
        await request("/api/listings", {
            method: "POST",
            body: formData
        });

        message("sellMessage", "Product published successfully!");

        if ($("productTitle")) $("productTitle").value = "";
        if ($("productPrice")) $("productPrice").value = "";
        if ($("productDescription")) $("productDescription").value = "";
        if ($("productLocation")) $("productLocation").value = "";
        if ($("productPhone")) $("productPhone").value = "";
        if ($("productImages")) $("productImages").value = "";
        if ($("productVideo")) $("productVideo").value = "";
        if ($("productDocuments")) $("productDocuments").value = "";

        await loadProducts();
    } catch (error) {
        message("sellMessage", error.message, true);
    } finally {
        if (button) button.disabled = false;
    }
}

// MY LISTINGS

async function loadMyListings() {
    try {
        const data = await request("/api/my-listings");

        myProducts = Array.isArray(data)
            ? data
            : (data.listings || []);

        const container = $("myListingsGrid");
        if (!container) return;

        container.innerHTML = "";

        if (!myProducts.length) {
            container.textContent = "You have not listed any products yet.";
            return;
        }

        myProducts.forEach(product => {
            const item = document.createElement("div");
            item.className = "product-card";

            const title = document.createElement("h3");
            title.textContent = product.title || "";

            const price = document.createElement("p");
            price.textContent = "₹" + (product.price ?? "");

            const deleteButton = document.createElement("button");
            deleteButton.textContent = "Delete Listing";

            deleteButton.addEventListener("click", async () => {
                if (!confirm("Delete this listing?")) return;

                try {
                    await request("/api/listings/" + encodeURIComponent(product.id), {
                        method: "DELETE"
                    });

                    await loadMyListings();
                    await loadProducts();
                } catch (error) {
                    alert(error.message);
                }
            });

            item.append(title, price, deleteButton);
            container.appendChild(item);
        });
    } catch (error) {
        console.error(error);
    }
}

// PROFILE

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
    if (event) event.preventDefault();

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

        alert("Profile saved successfully.");
    } catch (error) {
        alert(error.message);
    }
}

// CART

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
    try {
        const data = await request("/api/cart");
        cartItems = Array.isArray(data) ? data : (data.cart || []);

        const container = $("cartContent");
        if (!container) return;

        container.innerHTML = "";

        if (!cartItems.length) {
            container.textContent = "Your cart is empty.";
            return;
        }

        cartItems.forEach(item => {
            const row = document.createElement("div");
            row.textContent =
                "Product ID: " + (item.listing_id || item.id || "") +
                " | Quantity: " + (item.quantity || 1);

            container.appendChild(row);
        });
    } catch (error) {
        console.error("Cart:", error);
    }
}

// WISHLIST

async function addToWishlist(listingId) {
    try {
        await request("/api/wishlist", {
            method: "POST",
            body: { listing_id: listingId }
        });

        alert("Added to wishlist.");
        await loadWishlist();
    } catch (error) {
        alert(error.message);
    }
}

async function loadWishlist() {
    try {
        const data = await request("/api/wishlist");
        wishlistItems = Array.isArray(data)
            ? data
            : (data.wishlist || []);

        const container = $("wishlistContent");
        if (!container) return;

        container.innerHTML = "";

        if (!wishlistItems.length) {
            container.textContent = "Your wishlist is empty.";
            return;
        }

        wishlistItems.forEach(item => {
            const row = document.createElement("div");
            row.textContent =
                "Product ID: " + (item.listing_id || item.id || "");

            container.appendChild(row);
        });
    } catch (error) {
        console.error("Wishlist:", error);
    }
}

// ORDERS

async function loadOrders() {
    try {
        const data = await request("/api/orders");
        const orders = Array.isArray(data)
            ? data
            : (data.orders || []);

        const container = $("ordersContent");
        if (!container) return;

        container.innerHTML = "";

        if (!orders.length) {
            container.textContent = "No orders found.";
            return;
        }

        orders.forEach(order => {
            const row = document.createElement("div");
            row.textContent =
                "Order ID: " + (order.id || "") +
                " | Status: " + (order.status || "Pending");

            container.appendChild(row);
        });
    } catch (error) {
        console.error("Orders:", error);
    }
}

// LANGUAGE

function setupLanguage() {
    const selector = $("languageSelect");
    if (!selector) return;

    const savedLanguage = localStorage.getItem("oldElectronicLanguage");

    if (savedLanguage) {
        selector.value = savedLanguage;
    }

    selector.addEventListener("change", () => {
        localStorage.setItem(
            "oldElectronicLanguage",
            selector.value
        );
        alert("Language preference saved.");
    });
}

// NAVIGATION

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

// BUTTON EVENTS

function setupEvents() {
    $("loginForm")?.addEventListener("submit", loginUser);
    $("signupForm")?.addEventListener("submit", signupUser);

    $("loginButton")?.addEventListener("click", loginUser);
    $("signupButton")?.addEventListener("click", signupUser);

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

// START APP

document.addEventListener("DOMContentLoaded", () => {
    setupEvents();
    setupNavigation();
    setupLanguage();
    checkSession();
});
