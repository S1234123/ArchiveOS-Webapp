"use strict";

/* =====================================
   ArchiveOS — shared dashboard code
   Sidebar, icons, dialogs, toasts and
   document helpers used by every page.
===================================== */

const FILE_BUCKET = "archive-files";
const MAX_FILE_SIZE = 50 * 1024 * 1024;
const EXPIRY_WARNING_DAYS = 30;

// ------------------------------------------------
// Icons
// ------------------------------------------------

const ICON_PATHS = {
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
    folder: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.7-.9l-.8-1.2A2 2 0 0 0 7.9 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2z"/>',
    layers: '<path d="m12 2 10 5-10 5L2 7z"/><path d="m2 12 10 5 10-5M2 17l10 5 10-5"/>',
    tag: '<path d="M12.6 2.6a2 2 0 0 0-1.4-.6H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.7 8.7a2 2 0 0 0 2.8 0l7-7a2 2 0 0 0 0-2.8z"/><circle cx="7.5" cy="7.5" r="1" fill="currentColor"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    hourglass: '<path d="M5 22h14M5 2h14M17 22v-4.2a2 2 0 0 0-.6-1.4L12 12l-4.4 4.4a2 2 0 0 0-.6 1.4V22M7 2v4.2a2 2 0 0 0 .6 1.4L12 12l4.4-4.4A2 2 0 0 0 17 6.2V2"/>',
    trash: '<path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'
};

function icon(name) {
    return `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
}

function injectIconSprite() {
    if (document.getElementById("iconSprite")) return;

    const symbols = Object.entries(ICON_PATHS)
        .map(([name, paths]) => `<symbol id="i-${name}" viewBox="0 0 24 24">${paths}</symbol>`)
        .join("");

    document.body.insertAdjacentHTML(
        "afterbegin",
        `<svg id="iconSprite" width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${symbols}</defs></svg>`
    );
}

// ------------------------------------------------
// Small DOM helper
// ------------------------------------------------

function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

// ------------------------------------------------
// Sidebar and session
// ------------------------------------------------

const NAV = [
    {
        section: "Workspace",
        items: [
            { key: "overview", label: "Overview", icon: "grid", href: "dashboard.html" },
            { key: "documents", label: "All documents", icon: "file", href: "documents.html" },
            { key: "folders", label: "Folders", icon: "folder", href: "folders.html" },
            { key: "collections", label: "Collections", icon: "layers", href: "collections.html" },
            { key: "tags", label: "Tags", icon: "tag", href: "tags.html" }
        ]
    },
    {
        section: "Manage",
        items: [
            { key: "recent", label: "Recent", icon: "clock", href: "documents.html?recent=1" },
            { key: "expiring", label: "Expiring soon", icon: "hourglass", href: "expiring.html" },
            { key: "trash", label: "Trash", icon: "trash", href: "trash.html" }
        ]
    }
];

function renderSidebar(activeKey, session) {
    const sidebar = document.getElementById("sidebar");

    const sections = NAV.map((group) => {
        const items = group.items.map((item) => {
            if (item.soon) {
                return `<span class="nav-item disabled" aria-disabled="true" title="${item.label} (coming soon)">${icon(item.icon)}<span class="nav-text">${item.label}</span><span class="nav-soon">Soon</span></span>`;
            }

            const isActive = item.key === activeKey;

            return `<a href="${item.href}" class="nav-item${isActive ? " active" : ""}"${isActive ? ' aria-current="page"' : ""} title="${item.label}">${icon(item.icon)}<span class="nav-text">${item.label}</span></a>`;
        }).join("");

        return `<nav class="sidebar-section" aria-label="${group.section}"><p class="sidebar-label">${group.section}</p>${items}</nav>`;
    }).join("");

    sidebar.innerHTML = `
        <a href="dashboard.html" class="brand" aria-label="ArchiveOS home">
            <img src="assets/logo-mark.svg" alt="">
            <span>ArchiveOS</span>
        </a>
        ${sections}
        <div class="sidebar-bottom">
            <div class="user-profile">
                <div class="avatar" id="userAvatar">U</div>
                <div class="user-details">
                    <strong id="userName"></strong>
                    <span>Personal workspace</span>
                </div>
                <button id="logoutButton" class="logout-button" title="Sign out" aria-label="Sign out">${icon("logout")}</button>
            </div>
        </div>
    `;

    const userName =
        session.user.user_metadata?.display_name || session.user.email;

    document.getElementById("userName").textContent = userName;
    document.getElementById("userAvatar").textContent =
        userName.charAt(0).toUpperCase();

    document.getElementById("logoutButton").addEventListener("click", logout);
}

async function logout() {
    const { error } = await supabaseClient.auth.signOut();

    if (error) {
        toast("Could not sign out: " + error.message, { type: "error" });
        return;
    }

    window.location.href = "login.html";
}

// Returns the active session, or sends the visitor to the sign-in page.
async function initShell(activeKey) {
    const { data, error } = await supabaseClient.auth.getSession();

    if (error || !data.session) {
        window.location.replace("login.html");
        return null;
    }

    renderSidebar(activeKey, data.session);

    return data.session;
}

// ------------------------------------------------
// Formatting
// ------------------------------------------------

function formatFileSize(bytes) {
    bytes = Number(bytes) || 0;

    if (bytes === 0) return "0 MB";

    const units = ["Bytes", "KB", "MB", "GB"];

    const index = Math.min(
        Math.floor(Math.log(bytes) / Math.log(1024)),
        units.length - 1
    );

    const size = bytes / Math.pow(1024, index);

    return `${size.toFixed(index === 0 ? 0 : 2)} ${units[index]}`;
}

// Date-only values (YYYY-MM-DD) are read as local dates so they never shift a day.
function parseLocalDate(value) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        const [year, month, day] = value.split("-").map(Number);
        return new Date(year, month - 1, day);
    }

    return new Date(value);
}

function formatDate(value) {
    return parseLocalDate(value).toLocaleDateString("en-AU", {
        day: "numeric",
        month: "short",
        year: "numeric"
    });
}

function daysUntil(dateString) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    return Math.round((parseLocalDate(dateString) - today) / 86400000);
}

function expiryInfo(dateString) {
    const days = daysUntil(dateString);

    if (days < 0) {
        return {
            tone: "danger",
            days,
            text: days === -1 ? "Expired yesterday" : `Expired ${-days} days ago`
        };
    }

    if (days === 0) return { tone: "warn", days, text: "Expires today" };

    if (days <= EXPIRY_WARNING_DAYS) {
        return {
            tone: "warn",
            days,
            text: `Expires in ${days} day${days === 1 ? "" : "s"}`
        };
    }

    return { tone: "neutral", days, text: `Expires ${formatDate(dateString)}` };
}

function fileExtension(filename) {
    const dot = (filename || "").lastIndexOf(".");

    return dot > -1 ? filename.slice(dot + 1, dot + 5).toUpperCase() : "FILE";
}

// ------------------------------------------------
// Toasts
// ------------------------------------------------

function toast(message, { type = "info", action = null } = {}) {
    let host = document.getElementById("toastHost");

    if (!host) {
        host = el("div", "toast-host");
        host.id = "toastHost";
        host.setAttribute("role", "status");
        host.setAttribute("aria-live", "polite");
        document.body.append(host);
    }

    const item = el("div", `toast ${type}`);
    item.append(el("span", "", message));

    if (action) {
        const button = el("button", "toast-action", action.label);
        button.type = "button";
        button.addEventListener("click", () => {
            item.remove();
            action.onClick();
        });
        item.append(button);
    }

    host.append(item);

    setTimeout(() => item.remove(), action ? 7000 : 3800);
}

// ------------------------------------------------
// Dialogs
// ------------------------------------------------

const overlayStack = [];

function createOverlay(content) {
    const overlay = el("div", "modal-overlay");
    overlay.append(content);
    document.body.append(overlay);

    const api = {
        overlay,
        onClose: null,

        open() {
            overlay.classList.add("show");
            overlayStack.push(api);

            const target =
                overlay.querySelector("[data-autofocus]") ||
                overlay.querySelector("input, textarea, select, button");

            if (target) target.focus();
        },

        close() {
            overlay.classList.remove("show");

            const index = overlayStack.indexOf(api);
            if (index > -1) overlayStack.splice(index, 1);

            if (api.onClose) api.onClose();
        }
    };

    overlay.addEventListener("mousedown", (event) => {
        if (event.target === overlay) api.close();
    });

    return api;
}

document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && overlayStack.length) {
        overlayStack[overlayStack.length - 1].close();
    }
});

function confirmAction({ title, message, confirmLabel = "Confirm", danger = false }) {
    return new Promise((resolve) => {
        const content = el("div", "modal modal-sm");
        content.setAttribute("role", "alertdialog");
        content.setAttribute("aria-modal", "true");

        const heading = el("h2", "modal-title", title);
        const text = el("p", "modal-text", message);
        const actions = el("div", "modal-actions");

        const cancel = el("button", "cancel-button", "Cancel");
        cancel.type = "button";

        const confirm = el(
            "button",
            danger ? "primary-button danger" : "primary-button",
            confirmLabel
        );
        confirm.type = "button";
        confirm.dataset.autofocus = "";

        actions.append(cancel, confirm);
        content.append(heading, text, actions);

        const dialog = createOverlay(content);
        let answered = false;

        const finish = (answer) => {
            if (answered) return;
            answered = true;
            dialog.overlay.remove();
            resolve(answer);
        };

        dialog.onClose = () => finish(false);

        cancel.addEventListener("click", () => dialog.close());

        confirm.addEventListener("click", () => {
            finish(true);
            dialog.close();
        });

        dialog.open();
    });
}

// ------------------------------------------------
// Folder helpers
// ------------------------------------------------

async function fetchFolders(userId) {
    const { data, error } = await supabaseClient
        .from("folders")
        .select("id, name")
        .eq("owner_id", userId)
        .order("name");

    if (error) {
        console.error("Could not load folders:", error);
        return [];
    }

    return data;
}

function fillFolderSelect(select, folders, selectedId = "") {
    select.innerHTML = "";

    const none = el("option", "", "No folder");
    none.value = "";
    select.append(none);

    folders.forEach((folder) => {
        const option = el("option", "", folder.name);
        option.value = folder.id;
        select.append(option);
    });

    select.value = selectedId || "";
}

// ------------------------------------------------
// Document actions
// ------------------------------------------------

async function openDocument(storagePath) {
    const { data, error } = await supabaseClient
        .storage
        .from(FILE_BUCKET)
        .createSignedUrl(storagePath, 60);

    if (error) {
        console.error("Could not open document:", error);
        toast("Could not open this document: " + error.message, { type: "error" });
        return;
    }

    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
}

// Row-level security can silently match zero rows, so check something changed.
function assertChanged(result, fallbackMessage) {
    if (result.error) throw result.error;

    if (!result.data || result.data.length === 0) {
        throw new Error(fallbackMessage);
    }
}

async function trashDocument(userId, documentId) {
    const result = await supabaseClient
        .from("documents")
        .update({ is_deleted: true, deleted_at: new Date().toISOString() })
        .eq("id", documentId)
        .eq("owner_id", userId)
        .select("id");

    assertChanged(result, "You don't have permission to delete this document.");
}

async function restoreDocument(userId, documentId) {
    const result = await supabaseClient
        .from("documents")
        .update({ is_deleted: false, deleted_at: null })
        .eq("id", documentId)
        .eq("owner_id", userId)
        .select("id");

    assertChanged(result, "You don't have permission to restore this document.");
}

// Removes the database record and the stored file. Returns false if the file
// could not be removed from storage.
async function deleteDocumentForever(userId, archiveDocument) {
    for (const table of ["collection_documents", "document_tags"]) {
        const { error } = await supabaseClient
            .from(table)
            .delete()
            .eq("document_id", archiveDocument.id)
            .eq("owner_id", userId);

        if (error) throw error;
    }

    const result = await supabaseClient
        .from("documents")
        .delete()
        .eq("id", archiveDocument.id)
        .eq("owner_id", userId)
        .select("id");

    assertChanged(result, "You don't have permission to delete this document.");

    const { data, error } = await supabaseClient
        .storage
        .from(FILE_BUCKET)
        .remove([archiveDocument.storage_path]);

    if (error || !data || data.length === 0) {
        console.error("Could not remove stored file:", error);
        return false;
    }

    return true;
}

// ------------------------------------------------
// Document rows
// ------------------------------------------------

function expiryBadge(dateString) {
    const info = expiryInfo(dateString);

    return el("span", `badge ${info.tone}`, info.text);
}

function renderDocumentRow(archiveDocument, { folderName = "", actions = [], showExpiry = true, tags = [], onView = null } = {}) {
    const row = el("div", "document-row");

    const ext = el("div", "document-ext", fileExtension(archiveDocument.original_filename));

    const info = el("div", "document-info");

    if (onView) {
        const titleButton = el("button", "document-title-button", archiveDocument.title);
        titleButton.type = "button";
        titleButton.addEventListener("click", onView);
        info.append(titleButton);
    } else {
        info.append(el("strong", "", archiveDocument.title));
    }

    const parts = [
        archiveDocument.original_filename,
        formatFileSize(archiveDocument.file_size),
        formatDate(archiveDocument.created_at)
    ];

    if (folderName) parts.push(folderName);

    info.append(el("p", "", parts.join(" · ")));

    if (tags.length > 0) {
        const tagList = el("div", "tag-list");
        tags.forEach((tag) => tagList.append(tagChip(tag)));
        info.append(tagList);
    }

    row.append(ext, info);

    if (showExpiry && archiveDocument.expiry_date) {
        row.append(expiryBadge(archiveDocument.expiry_date));
    }

    const actionGroup = el("div", "row-actions");

    actions.forEach((action) => {
        const button = el(
            "button",
            action.danger ? "secondary-button danger-text" : "secondary-button",
            action.label
        );
        button.type = "button";
        button.addEventListener("click", () => action.onClick(button));
        actionGroup.append(button);
    });

    row.append(actionGroup);

    return row;
}

// ------------------------------------------------
// Tags and collections
// ------------------------------------------------

const TAG_COLORS = [
    "#0f5f52", "#2f6fb0", "#7b5aa6", "#b7791f",
    "#b4503c", "#5f7a2e", "#c0527a", "#66726e"
];

function tagChip(tag) {
    const chip = el("span", "tag-chip");
    const dot = el("span", "tag-dot");
    dot.style.background = tag.color || TAG_COLORS[0];
    chip.append(dot, document.createTextNode(tag.name));
    return chip;
}

async function fetchTags(userId) {
    const { data, error } = await supabaseClient
        .from("tags")
        .select("id, name, color")
        .eq("owner_id", userId)
        .order("name");

    if (error) {
        console.error("Could not load tags:", error);
        return [];
    }

    return data;
}

async function fetchCollections(userId) {
    const { data, error } = await supabaseClient
        .from("collections")
        .select("id, name, description")
        .eq("owner_id", userId)
        .order("name");

    if (error) {
        console.error("Could not load collections:", error);
        return [];
    }

    return data;
}

// Every tag and collection link for the user, keyed by document id.
async function fetchAllLinks(userId) {
    const [tagResult, collectionResult] = await Promise.all([
        supabaseClient.from("document_tags").select("document_id, tag_id").eq("owner_id", userId),
        supabaseClient.from("collection_documents").select("document_id, collection_id").eq("owner_id", userId)
    ]);

    if (tagResult.error) console.error("Could not load tag links:", tagResult.error);
    if (collectionResult.error) console.error("Could not load collection links:", collectionResult.error);

    const tagsByDocument = new Map();
    const collectionsByDocument = new Map();

    (tagResult.data || []).forEach((row) => {
        if (!tagsByDocument.has(row.document_id)) tagsByDocument.set(row.document_id, []);
        tagsByDocument.get(row.document_id).push(row.tag_id);
    });

    (collectionResult.data || []).forEach((row) => {
        if (!collectionsByDocument.has(row.document_id)) collectionsByDocument.set(row.document_id, []);
        collectionsByDocument.get(row.document_id).push(row.collection_id);
    });

    return { tagsByDocument, collectionsByDocument };
}

// Tag and collection ids linked to one document.
async function fetchDocumentLinks(userId, documentId) {
    const [tagResult, collectionResult] = await Promise.all([
        supabaseClient.from("document_tags").select("tag_id").eq("document_id", documentId).eq("owner_id", userId),
        supabaseClient.from("collection_documents").select("collection_id").eq("document_id", documentId).eq("owner_id", userId)
    ]);

    return {
        tagIds: (tagResult.data || []).map((row) => row.tag_id),
        collectionIds: (collectionResult.data || []).map((row) => row.collection_id)
    };
}

// Adds and removes links so a document ends up linked to exactly `wanted`.
async function syncLinks({ table, column, documentId, userId, wanted, existing = [] }) {
    const toAdd = wanted.filter((id) => !existing.includes(id));
    const toRemove = existing.filter((id) => !wanted.includes(id));

    if (toAdd.length > 0) {
        const { error } = await supabaseClient
            .from(table)
            .insert(toAdd.map((id) => ({
                document_id: documentId,
                [column]: id,
                owner_id: userId
            })));

        if (error) throw error;
    }

    if (toRemove.length > 0) {
        const { error } = await supabaseClient
            .from(table)
            .delete()
            .eq("document_id", documentId)
            .eq("owner_id", userId)
            .in(column, toRemove);

        if (error) throw error;
    }
}

// A set of checkbox chips. getSelected() returns the ticked ids.
function createChipPicker({ items, selected = [], emptyText, emptyHref, emptyLinkText }) {
    const wrapper = el("div", "chip-picker");

    if (items.length === 0) {
        const note = el("p", "chip-empty", emptyText + " ");
        const link = el("a", "", emptyLinkText);
        link.href = emptyHref;
        note.append(link);
        wrapper.append(note);

        return { element: wrapper, getSelected: () => [] };
    }

    items.forEach((item) => {
        const label = el("label", "chip");

        const input = document.createElement("input");
        input.type = "checkbox";
        input.value = item.id;
        input.checked = selected.includes(item.id);

        const text = el("span");

        if (item.color) {
            const dot = el("span", "tag-dot");
            dot.style.background = item.color;
            text.append(dot);
        }

        text.append(document.createTextNode(item.name));
        label.append(input, text);
        wrapper.append(label);
    });

    return {
        element: wrapper,
        getSelected: () => [...wrapper.querySelectorAll("input:checked")].map((input) => input.value)
    };
}

// Moves a document to Trash, then offers Undo. `reload` refreshes the page's list.
async function moveToTrashWithUndo(userId, archiveDocument, reload) {
    try {
        await trashDocument(userId, archiveDocument.id);
    } catch (error) {
        console.error("Could not move to trash:", error);
        toast(error.message || "Could not move this document to Trash.", { type: "error" });
        return;
    }

    await reload();

    toast(`"${archiveDocument.title}" moved to Trash`, {
        action: {
            label: "Undo",
            onClick: async () => {
                try {
                    await restoreDocument(userId, archiveDocument.id);
                    await reload();
                } catch (error) {
                    toast(error.message || "Could not restore this document.", { type: "error" });
                }
            }
        }
    });
}


injectIconSprite();
