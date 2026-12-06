"use strict";

/* Document detail drawer with an in-app preview. */

const PREVIEW_URL_SECONDS = 300;

function previewKind(archiveDocument) {
    const mime = (archiveDocument.mime_type || "").toLowerCase();
    const extension = fileExtension(archiveDocument.original_filename).toLowerCase();

    if (mime.startsWith("image/") && mime !== "image/svg+xml") return "image";
    if (["jpg", "jpeg", "png", "gif", "webp"].includes(extension)) return "image";
    if (mime === "application/pdf" || extension === "pdf") return "pdf";

    return "none";
}

async function downloadDocument(archiveDocument) {
    const { data, error } = await supabaseClient
        .storage
        .from(FILE_BUCKET)
        .createSignedUrl(archiveDocument.storage_path, 60, {
            download: archiveDocument.original_filename
        });

    if (error) {
        console.error("Could not download document:", error);
        toast("Could not download this document: " + error.message, { type: "error" });
        return;
    }

    const link = document.createElement("a");
    link.href = data.signedUrl;
    link.download = archiveDocument.original_filename;
    document.body.append(link);
    link.click();
    link.remove();
}

// Builds the drawer once and returns openDetail(document).
// Pass onEdit and onTrash to show those buttons.
function setupDetail(session, { onEdit = null, onTrash = null } = {}) {
    const userId = session.user.id;

    const content = el("aside", "drawer");
    content.setAttribute("role", "dialog");
    content.setAttribute("aria-modal", "true");
    content.setAttribute("aria-labelledby", "detailTitle");

    content.innerHTML = `
        <div class="drawer-header">
            <div>
                <h2 id="detailTitle"></h2>
                <p class="drawer-sub"></p>
            </div>
            <button type="button" class="modal-close" data-close aria-label="Close">${icon("x")}</button>
        </div>
        <div class="drawer-body">
            <div class="preview"></div>
            <dl class="detail-list"></dl>
        </div>
        <div class="drawer-actions"></div>
    `;

    const dialog = createOverlay(content);
    dialog.overlay.classList.add("drawer-overlay");

    const title = content.querySelector("#detailTitle");
    const sub = content.querySelector(".drawer-sub");
    const preview = content.querySelector(".preview");
    const list = content.querySelector(".detail-list");
    const actions = content.querySelector(".drawer-actions");

    let token = 0;
    let previewObjectUrl = null;

    function releasePreviewUrl() {
        if (previewObjectUrl) {
            URL.revokeObjectURL(previewObjectUrl);
            previewObjectUrl = null;
        }
    }

    dialog.onClose = () => {
        token++;
        preview.replaceChildren();
        releasePreviewUrl();
    };

    content.querySelector("[data-close]").addEventListener("click", () => dialog.close());

    function addDetail(label, value) {
        const wrapper = el("div", "detail-item");
        wrapper.append(el("dt", "", label));

        const definition = el("dd");

        if (value instanceof Node) {
            definition.append(value);
        } else {
            definition.textContent = value;
        }

        wrapper.append(definition);
        list.append(wrapper);
    }

    function addAction(label, className, handler) {
        const button = el("button", className, label);
        button.type = "button";
        button.addEventListener("click", handler);
        actions.append(button);
    }

    async function loadPreview(archiveDocument, myToken) {
        const kind = previewKind(archiveDocument);

        if (kind === "none") {
            const placeholder = el("div", "preview-empty");
            placeholder.append(
                el("div", "document-ext large", fileExtension(archiveDocument.original_filename)),
                el("p", "", "No preview for this file type. Use Open or Download to view it.")
            );
            preview.replaceChildren(placeholder);
            return;
        }

        preview.replaceChildren(el("p", "preview-status", "Loading preview..."));

        const { data, error } = await supabaseClient
            .storage
            .from(FILE_BUCKET)
            .createSignedUrl(archiveDocument.storage_path, PREVIEW_URL_SECONDS);

        if (myToken !== token) return;

        if (error) {
            console.error("Could not load preview:", error);
            preview.replaceChildren(el("p", "preview-status", "The preview could not be loaded."));
            return;
        }

        if (kind === "image") {
            const image = document.createElement("img");
            image.src = data.signedUrl;
            image.alt = archiveDocument.title;
            image.addEventListener("error", () => {
                preview.replaceChildren(el("p", "preview-status", "The preview could not be loaded."));
            });
            preview.replaceChildren(image);
        } else {
            // Storage sends headers that can stop browsers showing a PDF in an
            // iframe, so fetch the file and show it from a local blob URL instead.
            try {
                const response = await fetch(data.signedUrl);

                if (!response.ok) throw new Error(`HTTP ${response.status}`);

                const bytes = await response.arrayBuffer();

                if (myToken !== token) return;

                releasePreviewUrl();
                previewObjectUrl = URL.createObjectURL(
                    new Blob([bytes], { type: "application/pdf" })
                );

                const frame = document.createElement("iframe");
                frame.src = previewObjectUrl;
                frame.title = `Preview of ${archiveDocument.title}`;
                preview.replaceChildren(frame);
            } catch (fetchError) {
                console.error("Could not load PDF preview:", fetchError);

                if (myToken === token) {
                    preview.replaceChildren(
                        el("p", "preview-status", "The preview could not be loaded. Use Open in new tab instead.")
                    );
                }
            }
        }
    }

    return async function openDetail(archiveDocument) {
        const myToken = ++token;

        title.textContent = archiveDocument.title;
        sub.textContent = archiveDocument.original_filename;
        list.replaceChildren();
        actions.replaceChildren();
        preview.replaceChildren();

        dialog.open();

        loadPreview(archiveDocument, myToken);

        const [folders, tags, collections, links] = await Promise.all([
            fetchFolders(userId),
            fetchTags(userId),
            fetchCollections(userId),
            fetchDocumentLinks(userId, archiveDocument.id)
        ]);

        if (myToken !== token) return;

        const folder = folders.find((f) => f.id === archiveDocument.folder_id);
        const documentTags = tags.filter((tag) => links.tagIds.includes(tag.id));
        const documentCollections = collections.filter((c) => links.collectionIds.includes(c.id));

        if (archiveDocument.description) addDetail("Description", archiveDocument.description);

        addDetail("Folder", folder ? folder.name : "No folder");

        if (archiveDocument.expiry_date) {
            addDetail("Expiry", expiryBadge(archiveDocument.expiry_date));
        }

        if (documentTags.length > 0) {
            const tagList = el("div", "tag-list");
            documentTags.forEach((tag) => tagList.append(tagChip(tag)));
            addDetail("Tags", tagList);
        }

        if (documentCollections.length > 0) {
            const collectionList = el("div", "tag-list");

            documentCollections.forEach((collection) => {
                const link = el("a", "tag-chip as-link", collection.name);
                link.href = `collections.html?id=${encodeURIComponent(collection.id)}`;
                collectionList.append(link);
            });

            addDetail("Collections", collectionList);
        }

        addDetail("File", `${fileExtension(archiveDocument.original_filename)} · ${formatFileSize(archiveDocument.file_size)}`);
        addDetail("Added", formatDate(archiveDocument.created_at));

        addAction("Open in new tab", "secondary-button", () => openDocument(archiveDocument.storage_path));
        addAction("Download", "secondary-button", () => downloadDocument(archiveDocument));

        if (onEdit) {
            addAction("Edit", "secondary-button", () => {
                dialog.close();
                onEdit(archiveDocument);
            });
        }

        if (onTrash) {
            addAction("Trash", "secondary-button danger-text", () => {
                dialog.close();
                onTrash(archiveDocument);
            });
        }
    };
}
