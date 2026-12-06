"use strict";

/* Collections: list view and single-collection view (?id=...) */

(async function () {
    const session = await initShell("collections");

    if (!session) return;

    const userId = session.user.id;
    const openId = new URLSearchParams(window.location.search).get("id");

    const listView = document.getElementById("listView");
    const detailView = document.getElementById("detailView");

    // ------------------------------------------------
    // Create / edit dialog
    // ------------------------------------------------

    const content = el("div", "modal modal-sm");
    content.setAttribute("role", "dialog");
    content.setAttribute("aria-modal", "true");
    content.setAttribute("aria-labelledby", "collectionDialogTitle");

    content.innerHTML = `
        <h2 class="modal-title" id="collectionDialogTitle"></h2>
        <form>
            <label for="collectionName">Name</label>
            <input type="text" id="collectionName" maxlength="80" placeholder="e.g. Tax 2026" required data-autofocus>

            <label for="collectionDescription">Description <span>(optional)</span></label>
            <textarea id="collectionDescription" rows="2" maxlength="200"></textarea>

            <p class="auth-message" role="status"></p>
            <div class="modal-actions">
                <button type="button" class="cancel-button">Cancel</button>
                <button type="submit" class="primary-button"></button>
            </div>
        </form>
    `;

    const dialog = createOverlay(content);
    const dialogTitle = content.querySelector("#collectionDialogTitle");
    const nameInput = content.querySelector("#collectionName");
    const descriptionInput = content.querySelector("#collectionDescription");
    const message = content.querySelector(".auth-message");
    const submit = content.querySelector('button[type="submit"]');

    let editingId = null;

    content.querySelector(".cancel-button").addEventListener("click", () => dialog.close());

    function openCollectionDialog(collection = null) {
        editingId = collection ? collection.id : null;

        dialogTitle.textContent = collection ? "Edit collection" : "New collection";
        submit.textContent = collection ? "Save collection" : "Create collection";
        nameInput.value = collection ? collection.name : "";
        descriptionInput.value = collection ? collection.description || "" : "";
        message.textContent = "";
        message.className = "auth-message";

        dialog.open();
        nameInput.select();
    }

    content.querySelector("form").addEventListener("submit", async (event) => {
        event.preventDefault();

        const name = nameInput.value.trim();

        if (!name) {
            message.textContent = "Enter a collection name.";
            message.className = "auth-message error";
            return;
        }

        const fields = { name, description: descriptionInput.value.trim() || null };

        submit.disabled = true;

        try {
            if (editingId) {
                const result = await supabaseClient
                    .from("collections")
                    .update({ ...fields, updated_at: new Date().toISOString() })
                    .eq("id", editingId)
                    .eq("owner_id", userId)
                    .select("id");

                assertChanged(result, "You don't have permission to edit this collection.");
            } else {
                const result = await supabaseClient
                    .from("collections")
                    .insert({ owner_id: userId, ...fields })
                    .select("id");

                assertChanged(result, "You don't have permission to create collections.");
            }

            dialog.close();
            toast(editingId ? "Collection saved" : "Collection created", { type: "success" });

            await refresh();

        } catch (error) {
            console.error("Collection save error:", error);
            message.textContent = error.message || "Could not save this collection.";
            message.className = "auth-message error";

        } finally {
            submit.disabled = false;
        }
    });

    // ------------------------------------------------
    // Delete
    // ------------------------------------------------

    async function deleteCollection(collection, documentCount) {
        const confirmed = await confirmAction({
            title: `Delete "${collection.name}"?`,
            message: documentCount > 0
                ? `The collection will be removed. Its ${documentCount} document${documentCount === 1 ? "" : "s"} stay in your archive.`
                : "This collection is empty.",
            confirmLabel: "Delete collection",
            danger: true
        });

        if (!confirmed) return false;

        try {
            const detach = await supabaseClient
                .from("collection_documents")
                .delete()
                .eq("collection_id", collection.id)
                .eq("owner_id", userId);

            if (detach.error) throw detach.error;

            const result = await supabaseClient
                .from("collections")
                .delete()
                .eq("id", collection.id)
                .eq("owner_id", userId)
                .select("id");

            assertChanged(result, "You don't have permission to delete this collection.");

            toast("Collection deleted", { type: "success" });
            return true;

        } catch (error) {
            console.error("Could not delete collection:", error);
            toast(error.message || "Could not delete this collection.", { type: "error" });
            return false;
        }
    }

    // ------------------------------------------------
    // Data helpers
    // ------------------------------------------------

    async function fetchActiveDocuments() {
        const { data, error } = await supabaseClient
            .from("documents")
            .select("*")
            .eq("owner_id", userId)
            .eq("is_deleted", false);

        if (error) {
            console.error("Could not load documents:", error);
            return [];
        }

        return data;
    }

    // ------------------------------------------------
    // List view
    // ------------------------------------------------

    const collectionList = document.getElementById("collectionList");
    const listEmpty = document.getElementById("emptyState");
    const collectionCount = document.getElementById("collectionCount");

    document.getElementById("newCollectionButton").addEventListener("click", () => openCollectionDialog());
    document.getElementById("emptyNewCollectionButton").addEventListener("click", () => openCollectionDialog());

    async function loadList() {
        const [collections, linkMaps, documents] = await Promise.all([
            fetchCollections(userId),
            fetchAllLinks(userId),
            fetchActiveDocuments()
        ]);

        const activeIds = new Set(documents.map((d) => d.id));
        const counts = new Map();

        linkMaps.collectionsByDocument.forEach((collectionIds, documentId) => {
            if (!activeIds.has(documentId)) return;
            collectionIds.forEach((id) => counts.set(id, (counts.get(id) || 0) + 1));
        });

        collectionList.innerHTML = "";

        collectionCount.textContent = "";
        collectionCount.append(
            document.createTextNode("Collections "),
            el("span", "panel-title-count", `(${collections.length})`)
        );

        listEmpty.hidden = collections.length > 0;

        collections.forEach((collection) => {
            const count = counts.get(collection.id) || 0;

            const row = el("div", "document-row");

            const iconBox = el("div", "folder-icon");
            iconBox.innerHTML = icon("layers");

            const info = el("div", "document-info");

            const link = el("a", "folder-link");
            link.href = `collections.html?id=${encodeURIComponent(collection.id)}`;
            link.append(el("strong", "", collection.name));

            const summary = `${count} document${count === 1 ? "" : "s"}`;

            info.append(
                link,
                el("p", "", collection.description ? `${summary} · ${collection.description}` : summary)
            );

            const actions = el("div", "row-actions");

            const edit = el("button", "secondary-button", "Edit");
            edit.type = "button";
            edit.addEventListener("click", () => openCollectionDialog(collection));

            const remove = el("button", "secondary-button danger-text", "Delete");
            remove.type = "button";
            remove.addEventListener("click", async () => {
                if (await deleteCollection(collection, count)) await refresh();
            });

            actions.append(edit, remove);
            row.append(iconBox, info, actions);
            collectionList.append(row);
        });
    }

    // ------------------------------------------------
    // Single collection view
    // ------------------------------------------------

    const detailList = document.getElementById("detailList");
    const detailEmpty = document.getElementById("detailEmpty");
    const detailCount = document.getElementById("detailCount");

    let currentCollection = null;
    let memberIds = [];

    const openEditor = setupEditor(session, refresh);
    const openDetail = setupDetail(session, {
        onEdit: (archiveDocument) => openEditor(archiveDocument),
        onTrash: (archiveDocument) => moveToTrashWithUndo(userId, archiveDocument, refresh)
    });

    // Dialog for choosing documents to add.
    const picker = el("div", "modal modal-wide");
    picker.setAttribute("role", "dialog");
    picker.setAttribute("aria-modal", "true");
    picker.setAttribute("aria-labelledby", "pickerTitle");

    picker.innerHTML = `
        <div class="modal-header">
            <div>
                <h2 id="pickerTitle">Add documents</h2>
                <p class="modal-subtitle">Choose documents to add to this collection.</p>
            </div>
            <button type="button" class="modal-close" data-close aria-label="Close">${icon("x")}</button>
        </div>
        <div class="search-field picker-search">
            ${icon("search")}
            <input type="search" placeholder="Search your documents" aria-label="Search documents">
        </div>
        <div class="picker-list"></div>
        <p class="auth-message" role="status"></p>
        <div class="modal-actions">
            <button type="button" class="cancel-button" data-close>Cancel</button>
            <button type="button" class="primary-button" data-add>Add selected</button>
        </div>
    `;

    const pickerDialog = createOverlay(picker);
    const pickerSearch = picker.querySelector("input[type=search]");
    const pickerList = picker.querySelector(".picker-list");
    const pickerMessage = picker.querySelector(".auth-message");
    const pickerAdd = picker.querySelector("[data-add]");

    let candidates = [];

    picker.querySelectorAll("[data-close]").forEach((button) => {
        button.addEventListener("click", () => pickerDialog.close());
    });

    function renderCandidates() {
        const term = pickerSearch.value.trim().toLowerCase();
        const checked = new Set(
            [...pickerList.querySelectorAll("input:checked")].map((input) => input.value)
        );

        pickerList.innerHTML = "";

        const shown = candidates.filter((d) =>
            !term || [d.title, d.original_filename].some((f) => (f || "").toLowerCase().includes(term))
        );

        if (shown.length === 0) {
            pickerList.append(el("p", "chip-empty", candidates.length === 0
                ? "Every document is already in this collection."
                : "No documents match your search."));
            return;
        }

        shown.forEach((d) => {
            const label = el("label", "pick-row");

            const input = document.createElement("input");
            input.type = "checkbox";
            input.value = d.id;
            input.checked = checked.has(d.id);

            const text = el("span");
            text.append(el("strong", "", d.title), el("small", "", d.original_filename));

            label.append(input, text);
            pickerList.append(label);
        });
    }

    pickerSearch.addEventListener("input", renderCandidates);

    document.getElementById("addDocumentsButton").addEventListener("click", async () => {
        const documents = await fetchActiveDocuments();

        candidates = documents
            .filter((d) => !memberIds.includes(d.id))
            .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" }));

        pickerSearch.value = "";
        pickerMessage.textContent = "";
        pickerMessage.className = "auth-message";

        renderCandidates();
        pickerDialog.open();
    });

    pickerAdd.addEventListener("click", async () => {
        const chosen = [...pickerList.querySelectorAll("input:checked")].map((input) => input.value);

        if (chosen.length === 0) {
            pickerMessage.textContent = "Select at least one document.";
            pickerMessage.className = "auth-message error";
            return;
        }

        pickerAdd.disabled = true;

        const { error } = await supabaseClient
            .from("collection_documents")
            .insert(chosen.map((documentId) => ({
                collection_id: currentCollection.id,
                document_id: documentId,
                owner_id: userId
            })));

        pickerAdd.disabled = false;

        if (error) {
            console.error("Could not add documents:", error);
            pickerMessage.textContent = error.message || "Could not add these documents.";
            pickerMessage.className = "auth-message error";
            return;
        }

        pickerDialog.close();
        toast(`${chosen.length} document${chosen.length === 1 ? "" : "s"} added`, { type: "success" });

        await refresh();
    });

    document.getElementById("editCollectionButton")
        .addEventListener("click", () => openCollectionDialog(currentCollection));

    async function removeFromCollection(archiveDocument) {
        const { error } = await supabaseClient
            .from("collection_documents")
            .delete()
            .eq("collection_id", currentCollection.id)
            .eq("document_id", archiveDocument.id)
            .eq("owner_id", userId);

        if (error) {
            console.error("Could not remove document:", error);
            toast(error.message || "Could not remove this document.", { type: "error" });
            return;
        }

        toast(`"${archiveDocument.title}" removed from the collection`);
        await refresh();
    }

    async function loadDetail() {
        const [collections, linkMaps, documents, folders, tags] = await Promise.all([
            fetchCollections(userId),
            fetchAllLinks(userId),
            fetchActiveDocuments(),
            fetchFolders(userId),
            fetchTags(userId)
        ]);

        currentCollection = collections.find((c) => c.id === openId) || null;

        if (!currentCollection) {
            window.location.replace("collections.html");
            return;
        }

        document.title = `${currentCollection.name} | ArchiveOS`;
        document.getElementById("detailName").textContent = currentCollection.name;
        document.getElementById("detailDescription").textContent =
            currentCollection.description || "Documents in this collection.";

        const members = documents
            .filter((d) => (linkMaps.collectionsByDocument.get(d.id) || []).includes(currentCollection.id))
            .sort((a, b) => b.created_at.localeCompare(a.created_at));

        memberIds = members.map((d) => d.id);

        const folderNames = new Map(folders.map((f) => [f.id, f.name]));
        const tagsById = new Map(tags.map((t) => [t.id, t]));

        detailList.innerHTML = "";

        detailCount.textContent = "";
        detailCount.append(
            document.createTextNode("Documents "),
            el("span", "panel-title-count", `(${members.length})`)
        );

        detailEmpty.hidden = members.length > 0;

        members.forEach((archiveDocument) => {
            detailList.append(
                renderDocumentRow(archiveDocument, {
                    folderName: folderNames.get(archiveDocument.folder_id) || "",
                    tags: (linkMaps.tagsByDocument.get(archiveDocument.id) || [])
                        .map((id) => tagsById.get(id))
                        .filter(Boolean),
                    onView: () => openDetail(archiveDocument),
                    actions: [
                        {
                            label: "Open",
                            onClick: () => openDocument(archiveDocument.storage_path)
                        },
                        {
                            label: "Remove",
                            danger: true,
                            onClick: () => removeFromCollection(archiveDocument)
                        }
                    ]
                })
            );
        });
    }

    // ------------------------------------------------
    // Start
    // ------------------------------------------------

    async function refresh() {
        await (openId ? loadDetail() : loadList());
    }

    listView.hidden = Boolean(openId);
    detailView.hidden = !openId;

    await refresh();
})();
