"use strict";

/* Expiring soon */

(async function () {
    const session = await initShell("expiring");

    if (!session) return;

    const userId = session.user.id;

    const groupsEl = document.getElementById("expiryGroups");
    const emptyState = document.getElementById("emptyState");

    const openEditor = setupEditor(session, loadExpiring);
    const openDetail = setupDetail(session, {
        onEdit: (archiveDocument) => openEditor(archiveDocument),
        onTrash: (archiveDocument) => moveToTrashWithUndo(userId, archiveDocument, loadExpiring)
    });

    async function loadExpiring() {
        const [folders, result] = await Promise.all([
            fetchFolders(userId),
            supabaseClient
                .from("documents")
                .select("*")
                .eq("owner_id", userId)
                .eq("is_deleted", false)
                .not("expiry_date", "is", null)
                .order("expiry_date", { ascending: true })
        ]);

        groupsEl.innerHTML = "";

        if (result.error) {
            console.error("Could not load expiring documents:", result.error);
            groupsEl.append(el("p", "page-note", "Could not load your documents. Refresh the page to try again."));
            emptyState.hidden = true;
            return;
        }

        const folderNames = new Map(folders.map((f) => [f.id, f.name]));
        const documents = result.data;

        emptyState.hidden = documents.length > 0;

        const groups = [
            { title: "Expired", items: documents.filter((d) => daysUntil(d.expiry_date) < 0) },
            {
                title: `Next ${EXPIRY_WARNING_DAYS} days`,
                items: documents.filter((d) => {
                    const days = daysUntil(d.expiry_date);
                    return days >= 0 && days <= EXPIRY_WARNING_DAYS;
                })
            },
            { title: "Later", items: documents.filter((d) => daysUntil(d.expiry_date) > EXPIRY_WARNING_DAYS) }
        ];

        groups.forEach((group) => {
            if (group.items.length === 0) return;

            groupsEl.append(el("p", "list-group-title", `${group.title} (${group.items.length})`));

            const list = el("div", "document-list");

            group.items.forEach((archiveDocument) => {
                list.append(
                    renderDocumentRow(archiveDocument, {
                        onView: () => openDetail(archiveDocument),
                        folderName: folderNames.get(archiveDocument.folder_id) || "",
                        actions: [
                            {
                                label: "Open",
                                onClick: () => openDocument(archiveDocument.storage_path)
                            },
                            {
                                label: "Edit",
                                onClick: () => openEditor(archiveDocument)
                            }
                        ]
                    })
                );
            });

            groupsEl.append(list);
        });
    }

    await loadExpiring();
})();
