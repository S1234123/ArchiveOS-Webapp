"use strict";

/* Dashboard overview */

const connectionStatus = document.getElementById("connectionStatus");
const connectionIndicator = document.querySelector(".connection-indicator");

let currentSession = null;
let openUploader = null;
let openEditor = null;
let openDetail = null;

async function initialiseDashboard() {
    try {
        currentSession = await initShell("overview");

        if (!currentSession) return;

        connectionStatus.textContent = "Connected";
        connectionIndicator.classList.add("success");

        openUploader = setupUploader(currentSession, loadDashboard);
        openEditor = setupEditor(currentSession, loadDashboard);
        openDetail = setupDetail(currentSession, {
            onEdit: (archiveDocument) => openEditor(archiveDocument),
            onTrash: (archiveDocument) =>
                moveToTrashWithUndo(currentSession.user.id, archiveDocument, loadDashboard)
        });

        document.getElementById("uploadButton")
            .addEventListener("click", () => openUploader());

        document.getElementById("emptyUploadButton")
            .addEventListener("click", () => openUploader());

        await loadDashboard();

    } catch (error) {
        console.error("Dashboard error:", error);

        connectionStatus.textContent = "Connection error";
        connectionIndicator.classList.add("error");
    }
}

async function loadDashboard() {
    await Promise.all([
        loadDocuments(),
        loadStatistics(),
        loadExpiring()
    ]);
}

// ------------------------------------------------
// Recent documents
// ------------------------------------------------

async function loadDocuments() {
    const documentList = document.getElementById("documentList");
    const emptyState = document.getElementById("emptyDocumentsState");

    const { data, error } = await supabaseClient
        .from("documents")
        .select("*")
        .eq("owner_id", currentSession.user.id)
        .eq("is_deleted", false)
        .order("created_at", { ascending: false })
        .limit(5);

    documentList.innerHTML = "";

    if (error) {
        console.error("Could not load documents:", error);

        emptyState.hidden = true;
        documentList.append(el("p", "page-note", "Could not load your documents."));

        return;
    }

    emptyState.hidden = data.length > 0;
    documentList.hidden = data.length === 0;

    data.forEach((archiveDocument) => {
        documentList.append(
            renderDocumentRow(archiveDocument, {
                onView: () => openDetail(archiveDocument),
                actions: [
                    {
                        label: "Open",
                        onClick: () => openDocument(archiveDocument.storage_path)
                    }
                ]
            })
        );
    });
}

// ------------------------------------------------
// Expiring soon
// ------------------------------------------------

async function loadExpiring() {
    const list = document.getElementById("expiryList");
    const empty = document.getElementById("expiryEmpty");

    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() + EXPIRY_WARNING_DAYS);

    const { data, error } = await supabaseClient
        .from("documents")
        .select("id, title, expiry_date")
        .eq("owner_id", currentSession.user.id)
        .eq("is_deleted", false)
        .not("expiry_date", "is", null)
        .lte("expiry_date", cutoff.toLocaleDateString("en-CA"))
        .order("expiry_date", { ascending: true })
        .limit(4);

    list.innerHTML = "";

    if (error) {
        console.error("Could not load expiring documents:", error);
        return;
    }

    empty.hidden = data.length > 0;

    data.forEach((archiveDocument) => {
        const item = el("div", "expiry-item");
        item.append(
            el("strong", "", archiveDocument.title),
            expiryBadge(archiveDocument.expiry_date)
        );
        list.append(item);
    });
}

// ------------------------------------------------
// Statistics
// ------------------------------------------------

async function loadStatistics() {
    const userId = currentSession.user.id;

    const { data: documents, error: documentsError } = await supabaseClient
        .from("documents")
        .select("file_size")
        .eq("owner_id", userId)
        .eq("is_deleted", false);

    if (documentsError) {
        console.error("Could not load document statistics:", documentsError);
        return;
    }

    const { count: folderCount, error: folderError } = await supabaseClient
        .from("folders")
        .select("*", { count: "exact", head: true })
        .eq("owner_id", userId);

    if (folderError) {
        console.error("Could not load folder statistics:", folderError);
    }

    const { count: collectionCount, error: collectionError } = await supabaseClient
        .from("collections")
        .select("*", { count: "exact", head: true })
        .eq("owner_id", userId);

    if (collectionError) {
        console.error("Could not load collection statistics:", collectionError);
    }

    const totalDocuments = documents.length;

    const totalBytes = documents.reduce(
        (total, archiveDocument) => total + Number(archiveDocument.file_size || 0),
        0
    );

    document.getElementById("totalDocumentsStat").textContent = totalDocuments;
    document.getElementById("totalFoldersStat").textContent = folderCount || 0;
    document.getElementById("totalCollectionsStat").textContent = collectionCount || 0;
    document.getElementById("storageUsedStat").textContent = formatFileSize(totalBytes);
    document.getElementById("storageNumber").textContent = formatFileSize(totalBytes);

    const storagePercentage = Math.min(
        (totalBytes / (50 * 1024 * 1024)) * 100,
        100
    );

    document.getElementById("storageBarFill").style.width = `${storagePercentage}%`;

    document.getElementById("storageCaption").textContent =
        `${totalDocuments} document${totalDocuments === 1 ? "" : "s"} in your archive.`;
}

initialiseDashboard();
