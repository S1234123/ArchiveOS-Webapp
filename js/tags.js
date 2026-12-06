"use strict";

/* Tags */

(async function () {
    const session = await initShell("tags");

    if (!session) return;

    const userId = session.user.id;

    const list = document.getElementById("tagList");
    const emptyState = document.getElementById("emptyState");
    const tagCount = document.getElementById("tagCount");

    // ------------------------------------------------
    // Create / edit dialog
    // ------------------------------------------------

    const content = el("div", "modal modal-sm");
    content.setAttribute("role", "dialog");
    content.setAttribute("aria-modal", "true");
    content.setAttribute("aria-labelledby", "tagDialogTitle");

    content.innerHTML = `
        <h2 class="modal-title" id="tagDialogTitle"></h2>
        <form>
            <label for="tagName">Tag name</label>
            <input type="text" id="tagName" maxlength="40" placeholder="e.g. Urgent" required data-autofocus>

            <p class="field-label">Colour</p>
            <div class="swatches" role="radiogroup" aria-label="Tag colour"></div>

            <p class="auth-message" role="status"></p>
            <div class="modal-actions">
                <button type="button" class="cancel-button">Cancel</button>
                <button type="submit" class="primary-button"></button>
            </div>
        </form>
    `;

    const dialog = createOverlay(content);
    const dialogTitle = content.querySelector("#tagDialogTitle");
    const nameInput = content.querySelector("#tagName");
    const swatches = content.querySelector(".swatches");
    const message = content.querySelector(".auth-message");
    const submit = content.querySelector('button[type="submit"]');

    TAG_COLORS.forEach((color) => {
        const label = el("label", "swatch");

        const input = document.createElement("input");
        input.type = "radio";
        input.name = "tagColor";
        input.value = color;

        const chip = el("span");
        chip.style.background = color;

        label.append(input, chip);
        swatches.append(label);
    });

    let editingId = null;

    content.querySelector(".cancel-button").addEventListener("click", () => dialog.close());

    function openTagDialog(tag = null) {
        editingId = tag ? tag.id : null;

        dialogTitle.textContent = tag ? "Edit tag" : "New tag";
        submit.textContent = tag ? "Save tag" : "Create tag";
        nameInput.value = tag ? tag.name : "";
        message.textContent = "";
        message.className = "auth-message";

        const color = tag && TAG_COLORS.includes(tag.color) ? tag.color : (tag ? null : TAG_COLORS[0]);

        swatches.querySelectorAll("input").forEach((input) => {
            input.checked = input.value === color;
        });

        dialog.open();
        nameInput.select();
    }

    content.querySelector("form").addEventListener("submit", async (event) => {
        event.preventDefault();

        const name = nameInput.value.trim();
        const selected = swatches.querySelector("input:checked");

        if (!name) {
            message.textContent = "Enter a tag name.";
            message.className = "auth-message error";
            return;
        }

        submit.disabled = true;

        try {
            // Keep a tag's existing colour when it isn't one of the palette colours.
            const fields = { name };
            if (selected) fields.color = selected.value;

            if (editingId) {
                const result = await supabaseClient
                    .from("tags")
                    .update(fields)
                    .eq("id", editingId)
                    .eq("owner_id", userId)
                    .select("id");

                assertChanged(result, "You don't have permission to edit this tag.");
            } else {
                const result = await supabaseClient
                    .from("tags")
                    .insert({ owner_id: userId, color: TAG_COLORS[0], ...fields })
                    .select("id");

                assertChanged(result, "You don't have permission to create tags.");
            }

            dialog.close();
            toast(editingId ? "Tag saved" : "Tag created", { type: "success" });

            await loadTags();

        } catch (error) {
            console.error("Tag save error:", error);
            message.textContent = error.message || "Could not save this tag.";
            message.className = "auth-message error";

        } finally {
            submit.disabled = false;
        }
    });

    document.getElementById("newTagButton").addEventListener("click", () => openTagDialog());
    document.getElementById("emptyNewTagButton").addEventListener("click", () => openTagDialog());

    // ------------------------------------------------
    // Delete
    // ------------------------------------------------

    async function deleteTag(tag, documentCount) {
        const confirmed = await confirmAction({
            title: `Delete "${tag.name}"?`,
            message: documentCount > 0
                ? `It will be removed from ${documentCount} document${documentCount === 1 ? "" : "s"}. No documents are deleted.`
                : "No documents use this tag.",
            confirmLabel: "Delete tag",
            danger: true
        });

        if (!confirmed) return;

        try {
            const detach = await supabaseClient
                .from("document_tags")
                .delete()
                .eq("tag_id", tag.id)
                .eq("owner_id", userId);

            if (detach.error) throw detach.error;

            const result = await supabaseClient
                .from("tags")
                .delete()
                .eq("id", tag.id)
                .eq("owner_id", userId)
                .select("id");

            assertChanged(result, "You don't have permission to delete this tag.");

            toast("Tag deleted", { type: "success" });
            await loadTags();

        } catch (error) {
            console.error("Could not delete tag:", error);
            toast(error.message || "Could not delete this tag.", { type: "error" });
        }
    }

    // ------------------------------------------------
    // List
    // ------------------------------------------------

    async function loadTags() {
        const [tags, linkMaps, documentsResult] = await Promise.all([
            fetchTags(userId),
            fetchAllLinks(userId),
            supabaseClient
                .from("documents")
                .select("id")
                .eq("owner_id", userId)
                .eq("is_deleted", false)
        ]);

        const activeIds = new Set((documentsResult.data || []).map((d) => d.id));
        const counts = new Map();

        linkMaps.tagsByDocument.forEach((tagIds, documentId) => {
            if (!activeIds.has(documentId)) return;
            tagIds.forEach((id) => counts.set(id, (counts.get(id) || 0) + 1));
        });

        list.innerHTML = "";

        tagCount.textContent = "";
        tagCount.append(
            document.createTextNode("Tags "),
            el("span", "panel-title-count", `(${tags.length})`)
        );

        emptyState.hidden = tags.length > 0;

        tags.forEach((tag) => {
            const count = counts.get(tag.id) || 0;

            const row = el("div", "document-row");

            const swatch = el("div", "tag-swatch");
            swatch.style.background = tag.color || TAG_COLORS[0];

            const info = el("div", "document-info");

            const link = el("a", "folder-link");
            link.href = `documents.html?tag=${encodeURIComponent(tag.id)}`;
            link.append(el("strong", "", tag.name));

            info.append(link, el("p", "", `${count} document${count === 1 ? "" : "s"}`));

            const actions = el("div", "row-actions");

            const edit = el("button", "secondary-button", "Edit");
            edit.type = "button";
            edit.addEventListener("click", () => openTagDialog(tag));

            const remove = el("button", "secondary-button danger-text", "Delete");
            remove.type = "button";
            remove.addEventListener("click", () => deleteTag(tag, count));

            actions.append(edit, remove);
            row.append(swatch, info, actions);
            list.append(row);
        });
    }

    await loadTags();
})();
