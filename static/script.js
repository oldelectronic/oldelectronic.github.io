/* OLD ELECTRONIC MARKETPLACE
   Frontend API Integration
*/

"use strict";

const API = "";

let currentUser = null;
let allProducts = [];
let myProducts = [];

/* HELPERS */

function el(id) {
    return document.getElementById(id);
}

function getValue(id) {
    return el(id)?.value?.trim() || "";
}

function showMessage(id, text) {
    if (el(id)) el(id).textContent = text;
}

async function request(url, method = "GET", data = null) {
    const options = {
        method,
        credentials: "same-origin",
        headers: {}
    };

    if (data instanceof FormData) {
        options.body = data;
    } else if (data !== null) {
        options.headers["Content-Type"] = "application/json";
        options.body = JSON.stringify(data);
    }

    const response = await fetch(API + url, options);

    let result = {};
    try {
        result = await response.json();
    } catch (error) {}

    if (!response.ok) {
        throw new Error(
            result.error || result.message || "Something went wrong."
        );
    }

    return result;
}

function showApp() {
    el("authScreen").classList.add("hidden");
    el("appScreen").classList.remove("hidden");
    showPage("home");
}

function showLogin() {
    el("appScreen").classList.add("hidden");
    el("authScreen").classList.remove("hidden");
}

function showPage(name) {
    document.querySelectorAll(".page").forEach(page => {
        page.classList.add("hidden");
    });

    const page = el("page-" + name);
    if (page) page.classList.remove("hidden");

    document.querySelectorAll(".nav-btn").forEach(button => {
        button.classList.toggle(
            "active",
            button.dataset.page === name
        );
    });

    el("sidebar").classList.remove("open");

    if (name === "home") loadProducts();
    if (name === "listings") loadMyListings();
    if (name === "profile") loadProfile();
    if (name === "cart") loadCart();
    if (name === "wishlist") loadWishlist();
    if (name === "orders") loadOrders();
}

/* SESSION */

async function checkSession() {
    try {
        const result = await request("/api/session");

        if (result.user) {
            currentUser = result.user;
            showApp();
        } else {
            showLogin();
        }
    } catch (error) {
        showLogin();
        console.log("Session:", error.message);
    }
}

/* LOGIN */

async function loginUser() {
    const email = getValue("loginEmail");
    const password = getValue("loginPassword");

    if (!email || !password) {
        return showMessage("authMessage", "Enter email and password.");
    }

    const button = el("loginButton");
    button.disabled = true;
    button.textContent = "PLEASE WAIT...";

    try {
        const result = await request("/api/login", "POST", {
            email,
            password
        });

        currentUser = result.user || null;

        showMessage("authMessage", "");
        showApp();

    } catch (error) {
        showMessage("authMessage", error.message);
    } finally {
        button.disabled = false;
        button.textContent = "LOGIN";
    }
}

/* SIGNUP */

async function signupUser() {
    const name = getValue("signupName");
    const email = getValue("signupEmail");
    const password = getValue("signupPassword");

    if (!name || !email || !password) {
        return showMessage(
            "authMessage",
            "Please complete all fields."
        );
    }

    const button = el("signupButton");
    button.disabled = true;

    try {
        const result = await request("/api/signup", "POST", {
            name,
            email,
            password
        });

        showMessage(
            "authMessage",
            result.message || "Account created. Please login."
        );

        el("signupForm").classList.add("hidden");
        el("loginForm").classList.remove("hidden");

    } catch (error) {
        showMessage("authMessage", error.message);
    } finally {
        button.disabled = false;
    }
}

/* LOGOUT */

async function logoutUser() {
    try {
        await request("/api/logout", "POST");
    } catch (error) {
        console.log(error.message);
    }

    currentUser = null;
    showLogin();
}

/* PRODUCTS */

async function loadProducts() {
    try {
        const result = await request("/api/listings");

        allProducts = Array.isArray(result)
            ? result
            : (result.listings || []);

        renderProducts(allProducts);

    } catch (error) {
        console.log("Products:", error.message);
    }
}

function renderProducts(products) {
    const container = el("productGrid");
    container.innerHTML = "";

    if (!products.length) {
        container.innerHTML =
            '<div class="empty">No products available.</div>';
        return;
    }

    products.forEach(product => {
        const card = document.createElement("div");
        card.className = "card";

        const image = document.createElement("div");
        image.className = "product-image";

        if (product.image_url) {
            const img = document.createElement("img");
            img.src = product.image_url;
            img.alt = product.title || "Product";
            img.style.width = "100%";
            img.style.height = "100%";
            img.style.objectFit = "cover";
            image.appendChild(img);
        } else {
            image.textContent = "📦";
        }

        const body = document.createElement("div");
        body.className = "card-body";

        const title = document.createElement("h3");
        title.textContent = product.title || "Product";

        const price = document.createElement("p");
        price.className = "price";
        price.textContent = "₹" + (product.price || 0);

        const description = document.createElement("p");
        description.className = "muted";
        description.textContent = product.description || "";

        const actions = document.createElement("div");
        actions.className = "card-actions";

        const cartButton = document.createElement("button");
        cartButton.textContent = "Add to Cart";
        cartButton.onclick = () => addToCart(product.id);

        const wishButton = document.createElement("button");
        wishButton.textContent = "Wishlist";
        wishButton.onclick = () => addToWishlist(product.id);

        actions.append(cartButton, wishButton);
        body.append(title, price, description, actions);
        card.append(image, body);
        container.appendChild(card);
    });
}

/* SEARCH */

function searchProducts() {
    const query = getValue("searchInput").toLowerCase();

    const filtered = allProducts.filter(product => {
        return (
            (product.title || "").toLowerCase().includes(query) ||
            (product.description || "").toLowerCase().includes(query) ||
            (product.category || "").toLowerCase().includes(query)
        );
    });

    renderProducts(filtered);
}

/* CATEGORY */

function filterCategory(category) {
    showPage("home");

    const filtered = allProducts.filter(product =>
        product.category === category
    );

    renderProducts(filtered);
}

/* SELL PRODUCT */

async function publishProduct() {
    const data = new FormData();

    data.append("title", getValue("productTitle"));
    data.append("price", getValue("productPrice"));
    data.append("category", getValue("productCategory"));
    data.append("condition", getValue("productCondition"));
    data.append("location", getValue("productLocation"));
    data.append("phone", getValue("productPhone"));
    data.append("description", getValue("productDescription"));

    const images = el("productImages").files;
    for (const file of images) {
        data.append("images", file);
    }

    const video = el("productVideo").files[0];
    if (video) data.append("video", video);

    const documents = el("productDocuments").files;
    for (const file of documents) {
        data.append("documents", file);
    }

    if (!getValue("productTitle") ||
        !getValue("productPrice") ||
        !getValue("productCategory")) {
        return showMessage(
            "sellMessage",
            "Enter product name, price and category."
        );
    }

    const button = el("publishButton");
    button.disabled = true;
    button.textContent = "PUBLISHING...";

    try {
        const result = await request(
            "/api/listings",
            "POST",
            data
        );

        showMessage(
            "sellMessage",
            result.message || "Product published successfully."
        );

        el("productTitle").value = "";
        el("productPrice").value = "";
        el("productDescription").value = "";
        el("productImages").value = "";
        el("productVideo").value = "";
        el("productDocuments").value = "";

        await loadProducts();

    } catch (error) {
        showMessage("sellMessage", error.message);
    } finally {
        button.disabled = false;
        button.textContent = "Publish Listing";
    }
}

/* MY LISTINGS */

async function loadMyListings() {
    try {
        const result = await request("/api/my-listings");

        myProducts = Array.isArray(result)
            ? result
            : (result.listings || []);

        const container = el("myListingsGrid");
        container.innerHTML = "";

        if (!myProducts.length) {
            container.innerHTML =
                '<div class="empty">You have no listings yet.</div>';
            return;
        }

        myProducts.forEach(product => {
            const card = document.createElement("div");
            card.className = "card card-body";

            const title = document.createElement("h3");
            title.textContent = product.title;

            const price = document.createElement("p");
            price.className = "price";
            price.textContent = "₹" + product.price;

            const status = document.createElement("p");
            status.textContent = "Status: " + (product.status || "active");

            const remove = document.createElement("button");
            remove.className = "blue-btn";
            remove.textContent = "Delete";

            remove.onclick = () => deleteListing(product.id);

            card.append(title, price, status, remove);
            container.appendChild(card);
        });

    } catch (error) {
        console.log(error.message);
    }
}

async function deleteListing(id) {
    if (!confirm("Are you sure you want to delete this listing?")) {
        return;
    }

    try {
        await request(
            "/api/listings/" + encodeURIComponent(id),
            "DELETE"
        );

        await loadMyListings();
        alert("Listing deleted.");

    } catch (error) {
        alert(error.message);
    }
}

/* PROFILE */

async function loadProfile() {
    try {
        const result = await request("/api/profile");
        const profile = result.profile || result;

        el("profileName").value = profile.display_name || "";
        el("profilePhone").value = profile.phone || "";
        el("profileLocation").value = profile.location || "";

    } catch (error) {
        console.log(error.message);
    }
}

async function saveProfile() {
    try {
        const data = {
            display_name: getValue("profileName"),
            phone: getValue("profilePhone"),
            location: getValue("profileLocation")
        };

        await request("/api/profile", "POST", data);

        alert("Profile saved successfully.");

    } catch (error) {
        alert(error.message);
    }
}

/* CART */

async function addToCart(id) {
    try {
        await request("/api/cart", "POST", {
            listing_id: id,
            quantity: 1
        });

        alert("Added to cart.");
    } catch (error) {
        alert(error.message);
    }
}

async function loadCart() {
    try {
        const result = await request("/api/cart");

        const items = Array.isArray(result)
            ? result
            : (result.cart || []);

        const container = el("cartContent");
        container.innerHTML = "";

        if (!items.length) {
            container.textContent = "Your cart is empty.";
            return;
        }

        items.forEach(item => {
            const row = document.createElement("p");
            row.textContent =
                (item.title || "Product") +
                " | Quantity: " + (item.quantity || 1);

            container.appendChild(row);
        });

    } catch (error) {
        console.log(error.message);
    }
}

/* WISHLIST */

async function addToWishlist(id) {
    try {
        await request("/api/wishlist", "POST", {
            listing_id: id
        });

        alert("Added to wishlist.");

    } catch (error) {
        alert(error.message);
    }
}

async function loadWishlist() {
    try {
        const result = await request("/api/wishlist");

        const items = Array.isArray(result)
            ? result
            : (result.wishlist || []);

        const container = el("wishlistContent");
        container.innerHTML = "";

        if (!items.length) {
            container.textContent = "Your wishlist is empty.";
            return;
        }

        items.forEach(item => {
            const row = document.createElement("p");
            row.textContent = item.title || "Product";
            container.appendChild(row);
        });

    } catch (error) {
        console.log(error.message);
    }
}

/* ORDERS */

async function loadOrders() {
    try {
        const result = await request("/api/orders");

        const items = Array.isArray(result)
            ? result
            : (result.orders || []);

        const container = el("ordersContent");
        container.innerHTML = "";

        if (!items.length) {
            container.textContent = "No orders found.";
            return;
        }

        items.forEach(item => {
            const row = document.createElement("p");
            row.textContent =
                "Order #" + item.id +
                " | " + (item.status || "Pending");

            container.appendChild(row);
        });

    } catch (error) {
        console.log(error.message);
    }
}

/* BUTTON CONNECTIONS */

el("loginButton").onclick = loginUser;
el("signupButton").onclick = signupUser;
el("logoutButton").onclick = logoutUser;
el("publishButton").onclick = publishProduct;
el("saveProfileButton").onclick = saveProfile;

el("searchButton").onclick = searchProducts;

el("searchInput").addEventListener("keydown", event => {
    if (event.key === "Enter") searchProducts();
});

document.querySelectorAll("[data-category]").forEach(button => {
    button.addEventListener("click", () => {
        filterCategory(button.dataset.category);
    });
});

/* MOBILE MENU */

el("menuButton").onclick = () => {
    el("sidebar").classList.toggle("open");
};

/* NAVIGATION */

document.querySelectorAll("[data-page]").forEach(button => {
    button.addEventListener("click", () => {
        showPage(button.dataset.page);
    });
});

/* LANGUAGE */

const languageSelect = el("languageSelect");

languageSelect.value =
    localStorage.getItem("oldElectronicLanguage") || "en";

languageSelect.addEventListener("change", () => {
    localStorage.setItem(
        "oldElectronicLanguage",
        languageSelect.value
    );

    alert(
        "Language preference saved. Translation is not connected yet."
    );
});

/* START */

document.addEventListener("DOMContentLoaded", checkSession);
