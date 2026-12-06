"use strict";

/* Edit dialog: details, folder, expiry, tags and collections. */

// Builds the dialog once and returns openEditor(document).
function setupEditor(session, onSaved) {
    const userId = session.user.id;

    const content = el("div", "modal modal-wide");
    content.setAttribute("role", "dialog");
    content.setAttribute("aria-modal", "true");
    content.setAttribute("aria-labelledby", "editTitle");

    content.innerHTML = `
        <div class="modal-header">
            <div>
                <h2 id="editTitle">Edit document</h2>
                <p class="modal-subtitle">Update the details of this document.</p>
            </div>
            <button type="button" class="modal-close" data-close aria-label="Close">${icon("x")}</button>
        </div>
        <form>
            <label for="editDocTitle">Document title</label>
            <input type="text" id="editDocTitle" maxlength="150" required data-autofocus>

            <label for="editDocDescription">Description <span>(optional)</span></label>
            <textarea id="editDocDescription" rows="3"></textarea>

            <div class="form-row">
                <div>
                    <label for="editDocFolder">Folder</label>
                    <select id="editDocFolder"></select>
                </div>
                <div>
                    <label for="editDocExpiry">Expiry date <span>(optional)</span></label>
                    <input type="date" id="editDocExpiry">
                </div>
            </div>

            <p class="field-label">Tags</p>
            <div data-tags></div>

            <p class="field-label">Collections</p>
            <div data-collections></div>

            <p class="auth-message" role="status"></p>

            <div class="modal-actions">
                <button type="button" class="cancel-button" data-close>Cancel</button>
                <button type="submit" class="primary-button">Save changes</button>
            </div>
        </form>
    `;

    const dialog = createOverlay(content);

    const form = content.querySelector("form");
    const message = content.querySelector(".auth-message");
    const submit = content.querySelector('button[type="submit"]');
    const folderSelect = content.querySelector("#editDocFolder");

    let currentId = null;
    let existing = { tagIds: [], collectionIds: [] };
    let tagPicker = null;
    let collectionPicker = null;

    content.querySelectorAll("[data-close]").forEach((button) => {
        button.addEventListener("click", () => dialog.close());
    });

    form.addEventListener("submit", async (event) => {
        event.preventDefault();

        message.textContent = "";
        message.className = "auth-message";

        submit.disabled = true;
        submit.textContent = "Saving...";

        try {
            const result = await supabaseClient
                .from("documents")
                .update({
                    title: content.querySelector("#editDocTitle").value.trim(),
                    description: content.querySelector("#editDocDescription").value.trim() || null,
                    folder_id: folderSelect.value || null,
                    expiry_date: content.querySelector("#editDocExpiry").value || null,
                    updated_at: new Date().toISOString()
                })
                .eq("id", currentId)
                .eq("owner_id", userId)
                .select("id");

            assertChanged(result, "You don't have permission to edit this document.");

            await syncLinks({
                table: "document_tags",
                column: "tag_id",
                documentId: currentId,
                userId,
                wanted: tagPicker.getSelected(),
                existing: existing.tagIds
            });

            await syncLinks({
                table: "collection_documents",
                column: "collection_id",
                documentId: currentId,
                userId,
                wanted: collectionPicker.getSelected(),
                existing: existing.collectionIds
            });

            dialog.close();
            toast("Changes saved", { type: "success" });

            if (onSaved) await onSaved();

        } catch (error) {
            console.error("Edit error:", error);
            message.textContent = error.message || "Could not save your changes.";
            message.className = "auth-message error";

        } finally {
            submit.disabled = false;
            submit.textContent = "Save changes";
        }
    });

    return async function openEditor(archiveDocument) {
        currentId = archiveDocument.id;

        message.textContent = "";
        message.className = "auth-message";

        content.querySelector("#editDocTitle").value = archiveDocument.title;
        content.querySelector("#editDocDescription").value = archiveDocument.description || "";
        content.querySelector("#editDocExpiry").value = archiveDocument.expiry_date || "";

        const [folders, tags, collections, links] = await Promise.all([
            fetchFolders(userId),
            fetchTags(userId),
            fetchCollections(userId),
            fetchDocumentLinks(userId, archiveDocument.id)
        ]);

        existing = links;

        fillFolderSelect(folderSelect, folders, archiveDocument.folder_id);

        tagPicker = createChipPicker({
            items: tags,
            selected: links.tagIds,
            emptyText: "No tags yet.",
            emptyHref: "tags.html",
            emptyLinkText: "Create one"
        });

        collectionPicker = createChipPicker({
            items: collections,
            selected: links.collectionIds,
            emptyText: "No collections yet.",
            emptyHref: "collections.html",
            emptyLinkText: "Create one"
        });

        content.querySelector("[data-tags]").replaceChildren(tagPicker.element);
        content.querySelector("[data-collections]").replaceChildren(collectionPicker.element);

        dialog.open();
    };
}
