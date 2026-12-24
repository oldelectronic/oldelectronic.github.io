:root {
    --background: #0b1220;
    --surface: #111c2e;
    --surface-light: #19283d;
    --border: #29384d;
    --text: #f4f6fa;
    --muted: #a5b1c2;
    --gold: #d6ad62;
    --gold-hover: #edc77d;
    --danger: #d95353;
    --success: #38a879;
}

* {
    box-sizing: border-box;
    margin: 0;
    padding: 0;
}

body {
    background: var(--background);
    color: var(--text);
    font-family: Arial, Helvetica, sans-serif;
    min-height: 100vh;
}

button,
input,
textarea,
select {
    font: inherit;
}

button {
    cursor: pointer;
}

button:focus-visible,
input:focus-visible,
textarea:focus-visible,
select:focus-visible {
    outline: 2px solid var(--gold);
    outline-offset: 2px;
}

[hidden] {
    display: none !important;
}

/* AUTHENTICATION */

.auth-screen {
    min-height: 100vh;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
    background: linear-gradient(145deg, #0b1220, #17253a);
}

.auth-box {
    width: 100%;
    max-width: 430px;
    padding: 35px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 12px;
}

.auth-box h1 {
    text-align: center;
    font-size: 27px;
    letter-spacing: 2px;
    color: var(--gold);
}

.auth-box > p {
    text-align: center;
    color: var(--muted);
    margin: 12px 0 25px;
}

.auth-tabs {
    display: flex;
    gap: 10px;
    margin-bottom: 20px;
}

.auth-tabs button {
    flex: 1;
    padding: 12px;
    color: var(--muted);
    background: var(--surface-light);
    border: 1px solid var(--border);
    border-radius: 6px;
}

.auth-tabs button.active {
    color: #111827;
    background: var(--gold);
    border-color: var(--gold);
}

/* INPUTS */

input,
textarea,
select {
    width: 100%;
    padding: 13px;
    margin: 8px 0 16px;
    color: var(--text);
    background: #0b1423;
    border: 1px solid var(--border);
    border-radius: 6px;
}

textarea {
    min-height: 120px;
    resize: vertical;
}

input::placeholder,
textarea::placeholder {
    color: #8390a2;
}

select option {
    background: var(--surface);
    color: var(--text);
}

label {
    display: block;
    color: var(--muted);
    font-size: 14px;
    margin-top: 8px;
}

/* BUTTONS */

.primary-btn,
.search-box button,
.chat-input button {
    padding: 13px 20px;
    color: #111827;
    background: var(--gold);
    border: 0;
    border-radius: 6px;
    font-weight: bold;
    transition: background 0.2s;
}

.primary-btn:hover,
.search-box button:hover,
.chat-input button:hover {
    background: var(--gold-hover);
}

.auth-box .primary-btn {
    width: 100%;
}

/* HEADER */

.topbar {
    height: 70px;
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    z-index: 100;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 25px;
    background: #101b2c;
    border-bottom: 1px solid var(--border);
}

.brand {
    color: white;
    font-size: 20px;
    font-weight: bold;
    letter-spacing: 1px;
    text-decoration: none;
}

.brand span {
    color: var(--gold);
}

.topbar button,
.header-actions button {
    padding: 9px 12px;
    color: var(--text);
    background: transparent;
    border: 1px solid var(--border);
    border-radius: 5px;
}

.header-actions {
    display: flex;
    gap: 10px;
}

/* SIDEBAR */

.sidebar {
    position: fixed;
    top: 70px;
    bottom: 0;
    left: 0;
    z-index: 90;
    width: 245px;
    padding: 20px 14px;
    overflow-y: auto;
    background: #101b2c;
    border-right: 1px solid var(--border);
}

.sidebar-title {
    color: var(--gold);
    font-size: 12px;
    font-weight: bold;
    letter-spacing: 2px;
    padding: 12px;
}

.sidebar button {
    display: block;
    width: 100%;
    padding: 13px;
    margin-bottom: 5px;
    color: var(--muted);
    text-align: left;
    background: transparent;
    border: 0;
    border-radius: 5px;
}

.sidebar button:hover,
.sidebar button.active {
    color: var(--gold);
    background: var(--surface-light);
}

.sidebar .logout-btn {
    margin-top: 25px;
    color: #ff8888;
}

/* MAIN CONTENT */

.main-content {
    margin-left: 245px;
    padding: 105px 30px 40px;
    min-height: 100vh;
}

.page {
    width: 100%;
}

.page h1 {
    margin-bottom: 22px;
    font-size: 27px;
}

.page h2 {
    margin: 25px 0 15px;
    font-size: 20px;
}

.welcome-section {
    padding: 30px;
    background: linear-gradient(120deg, #17283e, #22344a);
    border: 1px solid var(--border);
    border-radius: 10px;
}

.welcome-section h1 {
    color: var(--gold);
}

.welcome-section p {
    color: var(--muted);
}

/* SEARCH */

.search-box {
    display: flex;
    gap: 10px;
    margin: 25px 0;
}

.search-box input {
    margin: 0;
    flex: 1;
}

/* CATEGORIES */

.category-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 13px;
    margin: 20px 0;
}

.category-grid button {
    padding: 20px 12px;
    color: var(--text);
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 7px;
    transition: 0.2s;
}

.category-grid button:hover {
    color: var(--gold);
    border-color: var(--gold);
}

/* PRODUCTS */

.product-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 18px;
    margin-top: 20px;
}

.product-card {
    overflow: hidden;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 9px;
}

.product-card img {
    width: 100%;
    height: 190px;
    object-fit: cover;
    background: var(--surface-light);
}

.product-card-content {
    padding: 16px;
}

.product-card h3 {
    margin-bottom: 10px;
}

.product-price {
    color: var(--gold);
    font-size: 20px;
    font-weight: bold;
    margin: 10px 0;
}

.product-card button {
    width: 100%;
    padding: 11px;
    color: #111827;
    background: var(--gold);
    border: 0;
    border-radius: 5px;
}

/* FORMS */

.form-card {
    max-width: 750px;
    padding: 25px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 9px;
}

.form-card .primary-btn {
    margin-top: 12px;
}

/* FILE INPUTS */

input[type="file"] {
    display: block;
    width: 100%;
    padding: 12px;
    color: var(--muted);
    background: #0b1423;
    border: 1px solid var(--border);
    border-radius: 6px;
}

input[type="file"]::file-selector-button {
    padding: 10px 15px;
    margin-right: 12px;
    color: #111827;
    background: var(--gold);
    border: 0;
    border-radius: 5px;
    cursor: pointer;
}

input[type="file"]::file-selector-button:hover {
    background: var(--gold-hover);
}

/* PROFILE */

.profile-preview {
    display: block;
    width: 110px;
    height: 110px;
    margin: 10px 0 20px;
    object-fit: cover;
    background: var(--surface-light);
    border: 2px solid var(--gold);
    border-radius: 50%;
}

.success-message {
    margin-top: 15px;
    padding: 12px;
    color: #a6f0cb;
    background: #143b2d;
    border: 1px solid #28694e;
    border-radius: 6px;
}

/* CHAT */

.chat-layout {
    display: grid;
    grid-template-columns: 280px minmax(0, 1fr);
    min-height: 450px;
    overflow: hidden;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 8px;
}

.conversation-list {
    padding: 15px;
    border-right: 1px solid var(--border);
}

.chat-window {
    display: flex;
    flex-direction: column;
    min-width: 0;
}

.chat-messages {
    flex: 1;
    min-height: 350px;
    padding: 20px;
    overflow-y: auto;
}

.chat-input {
    display: flex;
    gap: 10px;
    padding: 15px;
    border-top: 1px solid var(--border);
}

.chat-input input {
    flex: 1;
    margin: 0;
}

/* MODAL */

.modal {
    position: fixed;
    inset: 0;
    z-index: 200;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
    background: rgba(0, 0, 0, 0.8);
}

.modal-content {
    position: relative;
    width: 100%;
    max-width: 750px;
    max-height: 90vh;
    overflow-y: auto;
    padding: 25px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 10px;
}

.modal-close {
    position: absolute;
    top: 10px;
    right: 15px;
    width: 35px;
    height: 35px;
    color: white;
    background: transparent;
    border: 1px solid var(--border);
    border-radius: 5px;
    font-size: 22px;
}

/* MESSAGES */

.message {
    color: #ffaaaa;
    margin-top: 12px;
}

#globalMessage {
    position: fixed;
    right: 20px;
    bottom: 20px;
    z-index: 300;
    max-width: 320px;
    padding: 12px 18px;
    color: white;
    background: #26364b;
    border: 1px solid var(--border);
    border-radius: 6px;
}

/* RESPONSIVE */

@media (max-width: 1000px) {
    .product-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .category-grid {
        grid-template-columns: repeat(2, 1fr);
    }
}

@media (max-width: 700px) {
    .topbar {
        height: 60px;
        padding: 0 12px;
    }

    .brand {
        font-size: 15px;
    }

    .header-actions button {
        font-size: 11px;
        padding: 7px;
    }

    .sidebar {
        top: 60px;
        width: 250px;
        transform: translateX(-100%);
        transition: transform 0.25s;
    }

    .sidebar.open {
        transform: translateX(0);
    }

    .main-content {
        margin-left: 0;
        padding: 85px 14px 30px;
    }

    .product-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 10px;
    }

    .product-card img {
        height: 130px;
    }

    .product-card-content {
        padding: 10px;
    }

    .product-card h3 {
        font-size: 14px;
    }

    .product-price {
        font-size: 17px;
    }

    .category-grid {
        grid-template-columns: repeat(2, 1fr);
        gap: 8px;
    }

    .category-grid button {
        padding: 15px 7px;
        font-size: 13px;
    }

    .form-card {
        padding: 16px;
    }

    .chat-layout {
        grid-template-columns: 1fr;
    }

    .conversation-list {
        border-right: 0;
        border-bottom: 1px solid var(--border);
    }

    .search-box {
        flex-wrap: wrap;
    }

    .search-box input {
        min-width: 100%;
    }
}

@media (max-width: 380px) {
    .product-grid {
        grid-template-columns: 1fr;
    }

    .auth-box {
        padding: 22px;
    }
}
