"use strict";

/* =====================================
   Upload dialog: several files at once,
   drag and drop, and per-file progress.
===================================== */

// supabase-js doesn't report upload progress, so files go straight to the
// storage API with XMLHttpRequest, using the signed-in user's token.
async function uploadWithProgress(storagePath, file, onProgress) {
    const { data } = await supabaseClient.auth.getSession();
    const token = data.session && data.session.access_token;

    if (!token) throw new Error("Your session has expired. Sign in again.");

    const encodedPath = storagePath.split("/").map(encodeURIComponent).join("/");

    return new Promise((resolve, reject) => {
        const request = new XMLHttpRequest();

        request.open("POST", `${SUPABASE_URL}/storage/v1/object/${FILE_BUCKET}/${encodedPath}`);
        request.setRequestHeader("Authorization", `Bearer ${token}`);
        request.setRequestHeader("apikey", SUPABASE_KEY);
        request.setRequestHeader("x-upsert", "false");

        request.upload.onprogress = (event) => {
            if (event.lengthComputable) onProgress(event.loaded / event.total);
        };

        request.onload = () => {
            if (request.status >= 200 && request.status < 300) {
                resolve();
                return;
            }

            let message = "The upload failed.";

            try {
                message = JSON.parse(request.responseText).message || message;
            } catch (parseError) {
                // Keep the generic message.
            }

            reject(new Error(message));
        };

        request.onerror = () => reject(new Error("Network error during upload."));

        const body = new FormData();
        body.append("cacheControl", "3600");
        body.append("", file);

        request.send(body);
    });
}

function titleFromFilename(filename) {
    const dot = filename.lastIndexOf(".");
    const base = dot > 0 ? filename.slice(0, dot) : filename;

    return base.replace(/[_]+/g, " ").trim() || filename;
}

// Builds the dialog once and returns openUploader({ folderId, files }).
function setupUploader(session, onUploaded) {
    const userId = session.user.id;

    const content = el("div", "modal modal-wide");
    content.setAttribute("role", "dialog");
    content.setAttribute("aria-modal", "true");
    content.setAttribute("aria-labelledby", "uploadTitle");

    content.innerHTML = `
        <div class="modal-header">
            <div>
                <h2 id="uploadTitle">Upload documents</h2>
                <p class="modal-subtitle">Add files to your archive. Each can be up to 50 MB.</p>
            </div>
            <button type="button" class="modal-close" data-close aria-label="Close">${icon("x")}</button>
        </div>
        <form>
            <div class="dropzone" tabindex="0" role="button" aria-label="Choose files to upload">
                <p><strong>Drag files here</strong> or <span class="dropzone-link">browse</span></p>
                <input type="file" multiple hidden>
            </div>

            <ul class="upload-queue" hidden></ul>

            <div class="upload-fields" hidden>
                <div data-description>
                    <label for="uploadDocDescription">Description <span>(optional)</span></label>
                    <textarea id="uploadDocDescription" placeholder="Add some details about this document..." rows="2"></textarea>
                </div>

                <div class="form-row">
                    <div>
                        <label for="uploadDocFolder">Folder</label>
                        <select id="uploadDocFolder"></select>
                    </div>
                    <div>
                        <label for="uploadDocExpiry">Expiry date <span>(optional)</span></label>
                        <input type="date" id="uploadDocExpiry">
                    </div>
                </div>

                <p class="field-label">Tags</p>
                <div data-tags></div>

                <p class="field-label">Collections</p>
                <div data-collections></div>
            </div>

            <p class="auth-message" role="status"></p>

            <div class="modal-actions">
                <button type="button" class="cancel-button" data-close>Cancel</button>
                <button type="submit" class="primary-button" disabled>Upload</button>
            </div>
        </form>
    `;

    const dialog = createOverlay(content);

    const form = content.querySelector("form");
    const dropzone = content.querySelector(".dropzone");
    const fileInput = content.querySelector('input[type="file"]');
    const queueList = content.querySelector(".upload-queue");
    const fields = content.querySelector(".upload-fields");
    const message = content.querySelector(".auth-message");
    const submit = content.querySelector('button[type="submit"]');
    const folderSelect = content.querySelector("#uploadDocFolder");
    const descriptionWrap = content.querySelector("[data-description]");

    let queue = [];
    let uploading = false;
    let isOpen = false;
    let tagPicker = null;
    let collectionPicker = null;

    dialog.onClose = () => {
        isOpen = false;
    };

    content.querySelectorAll("[data-close]").forEach((button) => {
        button.addEventListener("click", () => {
            if (!uploading) dialog.close();
        });
    });

    function setMessage(text, kind) {
        message.textContent = text;
        message.className = kind ? `auth-message ${kind}` : "auth-message";
    }

    // ---------- queue ----------

    function updateControls() {
        const pending = queue.filter((item) => item.status !== "done").length;

        queueList.hidden = queue.length === 0;
        fields.hidden = queue.length === 0;
        descriptionWrap.hidden = queue.length !== 1;

        submit.disabled = uploading || pending === 0;
        submit.textContent = uploading
            ? "Uploading..."
            : pending > 1 ? `Upload ${pending} files` : "Upload";
    }

    function buildQueueItem(file) {
        const item = { file, status: "ready", error: "" };

        const row = el("li", "queue-item");

        const top = el("div", "queue-top");

        const titleInput = document.createElement("input");
        titleInput.type = "text";
        titleInput.maxLength = 150;
        titleInput.value = titleFromFilename(file.name);
        titleInput.setAttribute("aria-label", `Title for ${file.name}`);

        const remove = el("button", "queue-remove");
        remove.type = "button";
        remove.setAttribute("aria-label", `Remove ${file.name}`);
        remove.innerHTML = icon("x");
        remove.addEventListener("click", () => {
            queue = queue.filter((entry) => entry !== item);
            row.remove();
            updateControls();
        });

        top.append(titleInput, remove);

        const meta = el("p", "queue-meta", `${file.name} · ${formatFileSize(file.size)}`);

        const bar = el("div", "progress");
        const fill = el("div");
        bar.append(fill);
        bar.hidden = true;

        row.append(top, meta, bar);

        item.getTitle = () => titleInput.value.trim() || titleFromFilename(file.name);

        item.setProgress = (fraction) => {
            bar.hidden = false;
            fill.style.width = `${Math.round(fraction * 100)}%`;
        };

        item.setStatus = (status, error = "") => {
            item.status = status;
            item.error = error;

            row.dataset.status = status;
            titleInput.disabled = status === "uploading" || status === "done";
            remove.hidden = status === "uploading" || status === "done";

            if (status === "done") {
                item.setProgress(1);
                meta.textContent = `${file.name} · Uploaded`;
            } else if (status === "error") {
                meta.textContent = `${file.name} · ${error}`;
            }
        };

        item.element = row;

        return item;
    }

    function addFiles(fileList) {
        const skipped = [];

        Array.from(fileList).forEach((file) => {
            if (file.size === 0) {
                skipped.push(`${file.name} is empty`);
            } else if (file.size > MAX_FILE_SIZE) {
                skipped.push(`${file.name} is larger than 50 MB`);
            } else {
                const item = buildQueueItem(file);
                queue.push(item);
                queueList.append(item.element);
            }
        });

        setMessage(skipped.length ? `Skipped: ${skipped.join("; ")}.` : "", skipped.length ? "error" : "");
        updateControls();
    }

    // ---------- choosing files ----------

    dropzone.addEventListener("click", () => fileInput.click());

    dropzone.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            fileInput.click();
        }
    });

    fileInput.addEventListener("change", () => {
        addFiles(fileInput.files);
        fileInput.value = "";
    });

    ["dragenter", "dragover"].forEach((type) => {
        dropzone.addEventListener(type, (event) => {
            event.preventDefault();
            dropzone.classList.add("active");
        });
    });

    ["dragleave", "drop"].forEach((type) => {
        dropzone.addEventListener(type, () => dropzone.classList.remove("active"));
    });

    dropzone.addEventListener("drop", (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!uploading && event.dataTransfer) addFiles(event.dataTransfer.files);
    });

    // ---------- uploading ----------

    async function uploadOne(item, shared) {
        const documentId = crypto.randomUUID();
        const safeFilename = item.file.name.replace(/[^\w.-]/g, "_");
        const storagePath = `${userId}/${documentId}/${safeFilename}`;

        item.setStatus("uploading");
        item.setProgress(0);

        await uploadWithProgress(storagePath, item.file, item.setProgress);

        const { error: databaseError } = await supabaseClient
            .from("documents")
            .insert({
                id: documentId,
                owner_id: userId,
                folder_id: shared.folderId,
                title: item.getTitle(),
                description: shared.description,
                original_filename: item.file.name,
                storage_path: storagePath,
                mime_type: item.file.type || "application/octet-stream",
                file_size: item.file.size,
                expiry_date: shared.expiry
            });

        if (databaseError) {
            const { error: cleanupError } = await supabaseClient
                .storage
                .from(FILE_BUCKET)
                .remove([storagePath]);

            if (cleanupError) console.error("Could not clean up uploaded file:", cleanupError);

            throw databaseError;
        }

        await syncLinks({
            table: "document_tags",
            column: "tag_id",
            documentId,
            userId,
            wanted: shared.tagIds
        });

        await syncLinks({
            table: "collection_documents",
            column: "collection_id",
            documentId,
            userId,
            wanted: shared.collectionIds
        });
    }

    form.addEventListener("submit", async (event) => {
        event.preventDefault();

        if (uploading) return;

        const pending = queue.filter((item) => item.status !== "done");

        if (pending.length === 0) return;

        const shared = {
            folderId: folderSelect.value || null,
            expiry: content.querySelector("#uploadDocExpiry").value || null,
            description: queue.length === 1
                ? content.querySelector("#uploadDocDescription").value.trim() || null
                : null,
            tagIds: tagPicker.getSelected(),
            collectionIds: collectionPicker.getSelected()
        };

        uploading = true;
        setMessage("");
        updateControls();

        let succeeded = 0;
        let failed = 0;

        for (const item of pending) {
            try {
                await uploadOne(item, shared);
                item.setStatus("done");
                succeeded++;
            } catch (error) {
                console.error("Upload error:", error);
                item.setStatus("error", error.message || "The upload failed.");
                failed++;
            }
        }

        uploading = false;
        updateControls();

        if (succeeded > 0 && onUploaded) await onUploaded();

        if (failed === 0) {
            dialog.close();
            toast(
                succeeded === 1 ? "Document uploaded" : `${succeeded} documents uploaded`,
                { type: "success" }
            );
        } else {
            setMessage(
                `${failed} file${failed === 1 ? "" : "s"} failed. Fix the problem and choose Upload to try again.`,
                "error"
            );
        }
    });

    // ---------- opening ----------

    async function openUploader({ folderId = "", files = null } = {}) {
        if (isOpen) {
            if (files && !uploading) addFiles(files);
            return;
        }

        isOpen = true;

        queue = [];
        queueList.innerHTML = "";
        form.reset();
        setMessage("");

        const [folders, tags, collections] = await Promise.all([
            fetchFolders(userId),
            fetchTags(userId),
            fetchCollections(userId)
        ]);

        fillFolderSelect(folderSelect, folders, folderId);

        tagPicker = createChipPicker({
            items: tags,
            emptyText: "No tags yet.",
            emptyHref: "tags.html",
            emptyLinkText: "Create one"
        });

        collectionPicker = createChipPicker({
            items: collections,
            emptyText: "No collections yet.",
            emptyHref: "collections.html",
            emptyLinkText: "Create one"
        });

        content.querySelector("[data-tags]").replaceChildren(tagPicker.element);
        content.querySelector("[data-collections]").replaceChildren(collectionPicker.element);

        updateControls();
        dialog.open();
        dropzone.focus();

        if (files) addFiles(files);
    }

    // ---------- drag files anywhere on the page ----------

    const dropOverlay = el("div", "drop-overlay");
    dropOverlay.innerHTML = `<div class="drop-overlay-box">${icon("plus")}<p>Drop files to upload</p></div>`;
    dropOverlay.hidden = true;
    document.body.append(dropOverlay);

    let dragDepth = 0;

    const hasFiles = (event) =>
        event.dataTransfer && Array.from(event.dataTransfer.types || []).includes("Files");

    window.addEventListener("dragenter", (event) => {
        if (!hasFiles(event) || isOpen) return;
        dragDepth++;
        dropOverlay.hidden = false;
    });

    window.addEventListener("dragover", (event) => {
        if (hasFiles(event)) event.preventDefault();
    });

    window.addEventListener("dragleave", (event) => {
        if (!hasFiles(event)) return;
        dragDepth = Math.max(0, dragDepth - 1);
        if (dragDepth === 0) dropOverlay.hidden = true;
    });

    window.addEventListener("drop", (event) => {
        if (!hasFiles(event)) return;

        event.preventDefault();
        dragDepth = 0;
        dropOverlay.hidden = true;

        if (!isOpen && event.dataTransfer.files.length > 0) {
            openUploader({ files: event.dataTransfer.files });
        }
    });

    return openUploader;
}
