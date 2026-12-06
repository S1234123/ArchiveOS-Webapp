"use strict";

/* Trash */

(async function () {
    const session = await initShell("trash");

    if (!session) return;

    const userId = session.user.id;

    const list = document.getElementById("documentList");
    const emptyState = document.getElementById("emptyState");
    const note = document.getElementById("trashNote");
    const emptyButton = document.getElementById("emptyTrashButton");

    let trashed = [];

    async function loadTrash() {
        const { data, error } = await supabaseClient
            .from("documents")
            .select("*")
            .eq("owner_id", userId)
            .eq("is_deleted", true)
            .order("deleted_at", { ascending: false });

        list.innerHTML = "";

        if (error) {
            console.error("Could not load trash:", error);
            list.append(el("p", "page-note", "Could not load Trash. Refresh the page to try again."));
            return;
        }

        trashed = data;

        emptyState.hidden = trashed.length > 0;
        note.hidden = trashed.length === 0;
        emptyButton.hidden = trashed.length === 0;

        trashed.forEach((archiveDocument) => {
            const row = renderDocumentRow(archiveDocument, {
                showExpiry: false,
                actions: [
                    {
                        label: "Restore",
                        onClick: () => restore(archiveDocument)
                    },
                    {
                        label: "Delete forever",
                        danger: true,
                        onClick: () => removeForever(archiveDocument)
                    }
                ]
            });

            if (archiveDocument.deleted_at) {
                row.querySelector(".document-info p").textContent =
                    `${archiveDocument.original_filename} · ${formatFileSize(archiveDocument.file_size)} · Deleted ${formatDate(archiveDocument.deleted_at)}`;
            }

            list.append(row);
        });
    }

    async function restore(archiveDocument) {
        try {
            await restoreDocument(userId, archiveDocument.id);
            toast(`"${archiveDocument.title}" restored`, { type: "success" });
            await loadTrash();
        } catch (error) {
            console.error("Could not restore:", error);
            toast(error.message || "Could not restore this document.", { type: "error" });
        }
    }

    async function removeForever(archiveDocument) {
        const confirmed = await confirmAction({
            title: "Delete forever?",
            message: `"${archiveDocument.title}" and its file will be permanently deleted. This can't be undone.`,
            confirmLabel: "Delete forever",
            danger: true
        });

        if (!confirmed) return;

        try {
            const fileRemoved = await deleteDocumentForever(userId, archiveDocument);

            toast(
                fileRemoved
                    ? "Document deleted forever"
                    : "Document deleted, but its file could not be removed from storage",
                { type: fileRemoved ? "success" : "error" }
            );
        } catch (error) {
            console.error("Could not delete:", error);
            toast(error.message || "Could not delete this document.", { type: "error" });
        }

        await loadTrash();
    }

    emptyButton.addEventListener("click", async () => {
        const count = trashed.length;

        const confirmed = await confirmAction({
            title: "Empty Trash?",
            message: `${count} document${count === 1 ? "" : "s"} and their files will be permanently deleted. This can't be undone.`,
            confirmLabel: "Empty Trash",
            danger: true
        });

        if (!confirmed) return;

        emptyButton.disabled = true;

        let failed = 0;
        let orphanedFiles = 0;

        for (const archiveDocument of [...trashed]) {
            try {
                const fileRemoved = await deleteDocumentForever(userId, archiveDocument);
                if (!fileRemoved) orphanedFiles++;
            } catch (error) {
                console.error("Could not delete:", error);
                failed++;
            }
        }

        emptyButton.disabled = false;

        if (failed > 0) {
            toast(`${failed} document${failed === 1 ? "" : "s"} could not be deleted`, { type: "error" });
        } else if (orphanedFiles > 0) {
            toast("Trash emptied, but some files could not be removed from storage", { type: "error" });
        } else {
            toast("Trash emptied", { type: "success" });
        }

        await loadTrash();
    });

    await loadTrash();
})();
