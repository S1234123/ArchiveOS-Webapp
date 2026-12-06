"use strict";

/* All documents / Recent */

(async function () {
    const params = new URLSearchParams(window.location.search);
    const recentOnly = params.has("recent");

    const session = await initShell(recentOnly ? "recent" : "documents");

    if (!session) return;

    const userId = session.user.id;

    const searchInput = document.getElementById("searchInput");
    const folderFilter = document.getElementById("folderFilter");
    const tagFilter = document.getElementById("tagFilter");
    const collectionFilter = document.getElementById("collectionFilter");
    const sortSelect = document.getElementById("sortSelect");
    const list = document.getElementById("documentList");
    const emptyState = document.getElementById("emptyState");
    const resultCount = document.getElementById("resultCount");

    let allDocuments = [];
    let folders = [];
    let tags = [];
    let collections = [];
    let links = { tagsByDocument: new Map(), collectionsByDocument: new Map() };

    if (recentOnly) {
        document.title = "Recent | ArchiveOS";
        document.getElementById("pageTitle").textContent = "Recent";
        document.getElementById("pageSubtitle").textContent =
            "Documents added in the last 30 days.";
    }

    const openUploader = setupUploader(session, loadAll);
    const openEditor = setupEditor(session, loadAll);
    const openDetail = setupDetail(session, {
        onEdit: (archiveDocument) => openEditor(archiveDocument),
        onTrash: (archiveDocument) => moveToTrashWithUndo(userId, archiveDocument, loadAll)
    });

    document.getElementById("uploadButton").addEventListener("click", () => {
        const folderId = folderFilter.value;
        openUploader({ folderId: folderId !== "all" && folderId !== "none" ? folderId : "" });
    });

    document.getElementById("emptyUploadButton")
        .addEventListener("click", () => openUploader());

    [searchInput, folderFilter, tagFilter, collectionFilter, sortSelect].forEach((control) => {
        control.addEventListener(control === searchInput ? "input" : "change", render);
    });

    function buildFilter(select, allLabel, noneLabel, items, selected) {
        select.innerHTML = "";

        const options = [
            { value: "all", label: allLabel },
            ...(noneLabel ? [{ value: "none", label: noneLabel }] : []),
            ...items.map((item) => ({ value: item.id, label: item.name }))
        ];

        options.forEach(({ value, label }) => {
            const option = el("option", "", label);
            option.value = value;
            select.append(option);
        });

        select.value = options.some((o) => o.value === selected) ? selected : "all";
    }

    async function loadAll() {
        const [folderList, tagList, collectionList, linkMaps] = await Promise.all([
            fetchFolders(userId),
            fetchTags(userId),
            fetchCollections(userId),
            fetchAllLinks(userId)
        ]);

        folders = folderList;
        tags = tagList;
        collections = collectionList;
        links = linkMaps;

        buildFilter(folderFilter, "All folders", "No folder", folders, folderFilter.value || params.get("folder") || "all");
        buildFilter(tagFilter, "All tags", "", tags, tagFilter.value || params.get("tag") || "all");
        buildFilter(collectionFilter, "All collections", "", collections, collectionFilter.value || params.get("collection") || "all");

        let query = supabaseClient
            .from("documents")
            .select("*")
            .eq("owner_id", userId)
            .eq("is_deleted", false);

        if (recentOnly) {
            const since = new Date();
            since.setDate(since.getDate() - 30);
            query = query.gte("created_at", since.toISOString());
        }

        const { data, error } = await query;

        if (error) {
            console.error("Could not load documents:", error);
            list.innerHTML = "";
            list.append(el("p", "page-note", "Could not load your documents. Refresh the page to try again."));
            return;
        }

        allDocuments = data;
        render();
    }

    function sortDocuments(documents) {
        const sorted = [...documents];

        switch (sortSelect.value) {
            case "oldest":
                sorted.sort((a, b) => a.created_at.localeCompare(b.created_at));
                break;
            case "name":
                sorted.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" }));
                break;
            case "size":
                sorted.sort((a, b) => Number(b.file_size) - Number(a.file_size));
                break;
            case "expiry":
                // Documents without an expiry date go last.
                sorted.sort((a, b) => {
                    if (!a.expiry_date && !b.expiry_date) return 0;
                    if (!a.expiry_date) return 1;
                    if (!b.expiry_date) return -1;
                    return a.expiry_date.localeCompare(b.expiry_date);
                });
                break;
            default:
                sorted.sort((a, b) => b.created_at.localeCompare(a.created_at));
        }

        return sorted;
    }

    function render() {
        const term = searchInput.value.trim().toLowerCase();
        const folderValue = folderFilter.value;
        const tagValue = tagFilter.value;
        const collectionValue = collectionFilter.value;
        const folderNames = new Map(folders.map((f) => [f.id, f.name]));
        const tagsById = new Map(tags.map((t) => [t.id, t]));

        const filtered = allDocuments.filter((d) => {
            if (folderValue === "none" && d.folder_id) return false;
            if (folderValue !== "all" && folderValue !== "none" && d.folder_id !== folderValue) return false;

            if (tagValue !== "all" && !(links.tagsByDocument.get(d.id) || []).includes(tagValue)) return false;

            if (collectionValue !== "all" &&
                !(links.collectionsByDocument.get(d.id) || []).includes(collectionValue)) return false;

            if (!term) return true;

            return [d.title, d.original_filename, d.description]
                .some((field) => (field || "").toLowerCase().includes(term));
        });

        const visible = sortDocuments(filtered);

        list.innerHTML = "";

        resultCount.textContent = "";
        resultCount.append(
            document.createTextNode(recentOnly ? "Recent " : "Documents "),
            el("span", "panel-title-count", `(${visible.length})`)
        );

        if (visible.length === 0) {
            const hasFilters = term || folderValue !== "all" || tagValue !== "all" || collectionValue !== "all";

            document.getElementById("emptyTitle").textContent = hasFilters
                ? "No documents match"
                : recentOnly ? "Nothing added recently" : "Your archive is empty";

            document.getElementById("emptyText").textContent = hasFilters
                ? "Try a different search or filter."
                : "Upload your first document to get started.";

            emptyState.hidden = false;
            return;
        }

        emptyState.hidden = true;

        visible.forEach((archiveDocument) => {
            const documentTags = (links.tagsByDocument.get(archiveDocument.id) || [])
                .map((id) => tagsById.get(id))
                .filter(Boolean);

            list.append(
                renderDocumentRow(archiveDocument, {
                    folderName: folderNames.get(archiveDocument.folder_id) || "",
                    tags: documentTags,
                    onView: () => openDetail(archiveDocument),
                    actions: [
                        {
                            label: "Open",
                            onClick: () => openDocument(archiveDocument.storage_path)
                        },
                        {
                            label: "Edit",
                            onClick: () => openEditor(archiveDocument)
                        },
                        {
                            label: "Trash",
                            danger: true,
                            onClick: () => moveToTrashWithUndo(userId, archiveDocument, loadAll)
                        }
                    ]
                })
            );
        });
    }

    await loadAll();
})();
