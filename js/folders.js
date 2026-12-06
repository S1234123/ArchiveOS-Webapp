"use strict";

/* Folders */

(async function () {
    const session = await initShell("folders");

    if (!session) return;

    const userId = session.user.id;

    const list = document.getElementById("folderList");
    const emptyState = document.getElementById("emptyState");
    const folderCount = document.getElementById("folderCount");

    // ------------------------------------------------
    // Create / rename dialog
    // ------------------------------------------------

    const content = el("div", "modal modal-sm");
    content.setAttribute("role", "dialog");
    content.setAttribute("aria-modal", "true");
    content.setAttribute("aria-labelledby", "folderDialogTitle");

    content.innerHTML = `
        <h2 class="modal-title" id="folderDialogTitle"></h2>
        <form>
            <label for="folderName">Folder name</label>
            <input type="text" id="folderName" maxlength="80" placeholder="e.g. Insurance" required data-autofocus>
            <p class="auth-message" role="status"></p>
            <div class="modal-actions">
                <button type="button" class="cancel-button">Cancel</button>
                <button type="submit" class="primary-button"></button>
            </div>
        </form>
    `;

    const dialog = createOverlay(content);
    const dialogTitle = content.querySelector("#folderDialogTitle");
    const nameInput = content.querySelector("#folderName");
    const message = content.querySelector(".auth-message");
    const submit = content.querySelector('button[type="submit"]');

    let editingId = null;

    content.querySelector(".cancel-button").addEventListener("click", () => dialog.close());

    function openFolderDialog(folder = null) {
        editingId = folder ? folder.id : null;

        dialogTitle.textContent = folder ? "Rename folder" : "New folder";
        submit.textContent = folder ? "Save name" : "Create folder";
        nameInput.value = folder ? folder.name : "";
        message.textContent = "";
        message.className = "auth-message";

        dialog.open();
        nameInput.select();
    }

    content.querySelector("form").addEventListener("submit", async (event) => {
        event.preventDefault();

        const name = nameInput.value.trim();

        if (!name) {
            message.textContent = "Enter a folder name.";
            message.className = "auth-message error";
            return;
        }

        submit.disabled = true;

        try {
            if (editingId) {
                const result = await supabaseClient
                    .from("folders")
                    .update({ name, updated_at: new Date().toISOString() })
                    .eq("id", editingId)
                    .eq("owner_id", userId)
                    .select("id");

                assertChanged(result, "You don't have permission to rename this folder.");
            } else {
                const result = await supabaseClient
                    .from("folders")
                    .insert({ owner_id: userId, name })
                    .select("id");

                assertChanged(result, "You don't have permission to create folders.");
            }

            dialog.close();
            toast(editingId ? "Folder renamed" : "Folder created", { type: "success" });

            await loadFolders();

        } catch (error) {
            console.error("Folder save error:", error);
            message.textContent = error.message || "Could not save this folder.";
            message.className = "auth-message error";

        } finally {
            submit.disabled = false;
        }
    });

    document.getElementById("newFolderButton").addEventListener("click", () => openFolderDialog());
    document.getElementById("emptyNewFolderButton").addEventListener("click", () => openFolderDialog());

    // ------------------------------------------------
    // Delete
    // ------------------------------------------------

    async function deleteFolder(folder, documentCount) {
        const detail = documentCount > 0
            ? `Its ${documentCount} document${documentCount === 1 ? "" : "s"} will move to "No folder". No documents are deleted.`
            : "This folder is empty.";

        const confirmed = await confirmAction({
            title: `Delete "${folder.name}"?`,
            message: detail,
            confirmLabel: "Delete folder",
            danger: true
        });

        if (!confirmed) return;

        try {
            // Documents (including any in Trash) and subfolders must be detached first.
            const detachDocuments = await supabaseClient
                .from("documents")
                .update({ folder_id: null })
                .eq("folder_id", folder.id)
                .eq("owner_id", userId);

            if (detachDocuments.error) throw detachDocuments.error;

            const detachChildren = await supabaseClient
                .from("folders")
                .update({ parent_id: null })
                .eq("parent_id", folder.id)
                .eq("owner_id", userId);

            if (detachChildren.error) throw detachChildren.error;

            const result = await supabaseClient
                .from("folders")
                .delete()
                .eq("id", folder.id)
                .eq("owner_id", userId)
                .select("id");

            assertChanged(result, "You don't have permission to delete this folder.");

            toast("Folder deleted", { type: "success" });
            await loadFolders();

        } catch (error) {
            console.error("Could not delete folder:", error);
            toast(error.message || "Could not delete this folder.", { type: "error" });
        }
    }

    // ------------------------------------------------
    // List
    // ------------------------------------------------

    async function loadFolders() {
        const [folders, documentsResult] = await Promise.all([
            fetchFolders(userId),
            supabaseClient
                .from("documents")
                .select("folder_id")
                .eq("owner_id", userId)
                .eq("is_deleted", false)
                .not("folder_id", "is", null)
        ]);

        if (documentsResult.error) {
            console.error("Could not count documents:", documentsResult.error);
        }

        const counts = new Map();

        (documentsResult.data || []).forEach((row) => {
            counts.set(row.folder_id, (counts.get(row.folder_id) || 0) + 1);
        });

        list.innerHTML = "";

        folderCount.textContent = "";
        folderCount.append(
            document.createTextNode("Folders "),
            el("span", "panel-title-count", `(${folders.length})`)
        );

        emptyState.hidden = folders.length > 0;

        folders.forEach((folder) => {
            const count = counts.get(folder.id) || 0;

            const row = el("div", "document-row");

            const folderIcon = el("div", "folder-icon");
            folderIcon.innerHTML = icon("folder");

            const info = el("div", "document-info");

            const link = el("a", "folder-link");
            link.href = `documents.html?folder=${encodeURIComponent(folder.id)}`;
            link.append(el("strong", "", folder.name));

            info.append(link, el("p", "", `${count} document${count === 1 ? "" : "s"}`));

            const actions = el("div", "row-actions");

            const rename = el("button", "secondary-button", "Rename");
            rename.type = "button";
            rename.addEventListener("click", () => openFolderDialog(folder));

            const remove = el("button", "secondary-button danger-text", "Delete");
            remove.type = "button";
            remove.addEventListener("click", () => deleteFolder(folder, count));

            actions.append(rename, remove);
            row.append(folderIcon, info, actions);
            list.append(row);
        });
    }

    await loadFolders();
})();
