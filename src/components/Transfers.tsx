
"use client";

import { useEffect, useRef, useState } from "react";
import { apiRequest } from "@/lib/api";

import {
    AlertCircle,
    ArrowDownToLine,
    CheckCircle2,
    Clock3,
    RefreshCw,
    Search,
    Upload,
    XCircle,
} from "lucide-react";

type ApiTransfer = {
    id: number;
    source_id: number | null;
    source_name: string | null;
    destination: string;
    file_name: string;
    size_bytes: number;
    status: "Pending" | "Transferring" | "Completed" | "Failed" | "Attention";
    checksum: string | null;
    stored_file_name?: string | null;
    created_at: string;
};

type ApiDataSource = {
    id: number;
    name: string;
    source_type: string;
    endpoint: string | null;
    status: "Connected" | "Disconnected" | "Attention";
    created_at: string;
};

type Transfer = {
    id: number;
    name: string;
    source: string;
    destination: string;
    sizeBytes: number;
    checksum: string | null;
    time: string;
    status: "Completed" | "Attention" | "In Progress";
    duration: string;
};

const filters = ["All transfers", "Completed", "Attention", "In Progress"];

const destinationPresets = [
    "Mission Data Workspace",
    "Mission Data Storage",
    "Orbital Telemetry Archive",
    "Ground Station Backup",
];

function formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function parseUtcTimestamp(timestamp: string): Date {
    const trimmed = timestamp.trim();
    const hasExplicitZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed);
    const normalized = trimmed.includes("T")
        ? trimmed
        : trimmed.replace(" ", "T");

    return new Date(hasExplicitZone ? normalized : `${normalized}Z`);
}

function mapApiTransfer(transfer: ApiTransfer): Transfer {
    const createdAt = parseUtcTimestamp(transfer.created_at);

    let status: Transfer["status"];

    if (transfer.status === "Completed") {
        status = "Completed";
    } else if (
        transfer.status === "Failed" ||
        transfer.status === "Attention"
    ) {
        status = "Attention";
    } else {
        status = "In Progress";
    }

    return {
        id: transfer.id,
        name: transfer.file_name,
        source: transfer.source_name || "External source",
        destination: transfer.destination,
        sizeBytes: transfer.size_bytes,
        checksum: transfer.checksum,
        time: createdAt.toLocaleString(),
        status,
        duration: "—",
    };
}

function fetchTransfersSnapshot() {
    return Promise.allSettled([
        apiRequest<ApiTransfer[]>("/api/transfers"),
        apiRequest<ApiDataSource[]>("/api/data-sources"),
    ]);
}

export default function Transfers() {
    const [transfers, setTransfers] = useState<Transfer[]>([]);
    const [dataSources, setDataSources] = useState<ApiDataSource[]>([]);
    const [selectedSourceId, setSelectedSourceId] = useState("");
    const [destination, setDestination] = useState("Mission Data Workspace");
    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const [search, setSearch] = useState("");
    const [filter, setFilter] = useState("All transfers");

    const [isLoading, setIsLoading] = useState(true);
    const [isLoadingSources, setIsLoadingSources] = useState(true);
    const [isUploading, setIsUploading] = useState(false);
    const [retryingTransferId, setRetryingTransferId] = useState<number | null>(
        null
    );
    const [apiError, setApiError] = useState("");
    const [sourcesError, setSourcesError] = useState("");
    const [uploadError, setUploadError] = useState("");
    const [uploadedTransfer, setUploadedTransfer] =
        useState<ApiTransfer | null>(null);

    const fileInputRef = useRef<HTMLInputElement | null>(null);

    function applySnapshot(
        transfersResult: PromiseSettledResult<ApiTransfer[]>,
        sourcesResult: PromiseSettledResult<ApiDataSource[]>
    ) {
        if (transfersResult.status === "fulfilled") {
            setApiError("");
            setTransfers(transfersResult.value.map(mapApiTransfer));
        } else {
            setApiError(
                transfersResult.reason instanceof Error
                    ? transfersResult.reason.message
                    : "Could not load transfers."
            );
        }

        if (sourcesResult.status === "fulfilled") {
            setSourcesError("");
            setDataSources(sourcesResult.value);
        } else {
            setSourcesError(
                sourcesResult.reason instanceof Error
                    ? sourcesResult.reason.message
                    : "Could not load data sources."
            );
        }

        setIsLoading(false);
        setIsLoadingSources(false);
    }

    useEffect(() => {
        let isActive = true;

        async function loadInitialData() {
            const [transfersResult, sourcesResult] =
                await fetchTransfersSnapshot();

            if (!isActive) return;

            applySnapshot(transfersResult, sourcesResult);
        }

        loadInitialData();

        return () => {
            isActive = false;
        };
    }, []);

    async function handleUploadSubmit(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setUploadError("");

        const trimmedDestination = destination.trim();
        if (!trimmedDestination) {
            setUploadError("Please enter or select a destination label.");
            return;
        }

        if (!selectedFile) {
            setUploadError("Please select a local file to upload.");
            return;
        }

        const formData = new FormData();
        formData.append("file", selectedFile);
        formData.append("destination", trimmedDestination);
        if (selectedSourceId) {
            formData.append("source_id", selectedSourceId);
        }

        try {
            setIsUploading(true);
            setUploadedTransfer(null);

            const created = await apiRequest<ApiTransfer>(
                "/api/transfers/upload",
                {
                    method: "POST",
                    body: formData,
                }
            );

            setUploadedTransfer(created);
            setSelectedFile(null);
            if (fileInputRef.current) {
                fileInputRef.current.value = "";
            }

            const [transfersResult, sourcesResult] =
                await fetchTransfersSnapshot();
            applySnapshot(transfersResult, sourcesResult);
        } catch (error) {
            setUploadError(
                error instanceof Error
                    ? error.message
                    : "Could not upload the selected file."
            );
        } finally {
            setIsUploading(false);
        }
    }

    const filteredTransfers = transfers.filter((transfer) => {
        const searchTerm = search.toLowerCase();

        const matchesSearch =
            transfer.name.toLowerCase().includes(searchTerm) ||
            transfer.source.toLowerCase().includes(searchTerm) ||
            transfer.destination.toLowerCase().includes(searchTerm);

        const matchesFilter =
            filter === "All transfers" || transfer.status === filter;

        return matchesSearch && matchesFilter;
    });

    const completedCount = transfers.filter(
        (transfer) => transfer.status === "Completed"
    ).length;

    const attentionCount = transfers.filter(
        (transfer) => transfer.status === "Attention"
    ).length;

    const inProgressCount = transfers.filter(
        (transfer) => transfer.status === "In Progress"
    ).length;

    const summaryItems = [
        {
            title: "Total transfers",
            value: transfers.length,
            icon: ArrowDownToLine,
            color: "text-[#BBC3C9]",
        },
        {
            title: "Completed",
            value: completedCount,
            icon: CheckCircle2,
            color: "text-[#91AD9B]",
        },
        {
            title: "In Progress",
            value: inProgressCount,
            icon: Clock3,
            color: "text-[#C4AD83]",
        },
        {
            title: "Needs attention",
            value: attentionCount,
            icon: AlertCircle,
            color: "text-[#C58F83]",
        },
    ];

    async function retryTransfer(id: number) {
        try {
            setRetryingTransferId(id);
            setApiError("");

            await apiRequest<ApiTransfer>(
                `/api/transfers/${id}/status`,
                {
                    method: "PATCH",
                    body: JSON.stringify({
                        status: "Transferring",
                    }),
                }
            );

            setTransfers((current) =>
                current.map((transfer) =>
                    transfer.id === id
                        ? {
                              ...transfer,
                              status: "In Progress",
                              time: "Just now",
                              duration: "—",
                          }
                        : transfer
                )
            );
        } catch (error) {
            setApiError(
                error instanceof Error
                    ? error.message
                    : "Could not update transfer status."
            );
        } finally {
            setRetryingTransferId(null);
        }
    }

    return (
        <div className="space-y-8">
            {/* Page heading */}
            <div>
                <p className="mb-2 text-xs font-medium tracking-[0.18em] text-[#8C969F]">
                    DATA OPERATIONS
                </p>

                <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                    Transfers
                </h1>

                <p className="mt-2 text-sm text-[#8C969F]">
                    Monitor data delivery activity and transfer reliability.
                </p>
            </div>

            {/* API error and loading messages */}
            {apiError && (
                <div className="rounded-lg border border-[#75534F] bg-[#75534F]/15 px-4 py-3 text-sm text-[#D5A39B]">
                    {apiError}
                </div>
            )}

            {isLoading && (
                <p className="text-sm text-[#8C969F]">
                    Loading transfers...
                </p>
            )}

            {/* Transfer summary */}
            <div className="grid grid-cols-1 divide-y divide-[#343D47] overflow-hidden rounded-xl border border-[#48535E] bg-[#27313B] sm:grid-cols-2 sm:divide-y-0 sm:[&>div:nth-child(n+3)]:border-t xl:grid-cols-4 xl:divide-x xl:divide-y-0 xl:[&>div:nth-child(n+3)]:border-t-0">
                {summaryItems.map((item) => {
                    const Icon = item.icon;

                    return (
                        <div
                            key={item.title}
                            className="flex items-center gap-3 px-5 py-4"
                        >
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#1C2229]">
                                <Icon size={17} className={item.color} />
                            </div>

                            <div className="min-w-0">
                                <p className="text-xs text-[#A3ADB6]">
                                    {item.title}
                                </p>

                                <p className={`mt-1 text-xl font-semibold ${item.color}`}>
                                    {item.value}
                                </p>
                            </div>
                        </div>
                    );
                })}
            </div>

            {/* Upload / Transfer */}
            <section className="rounded-xl border border-[#343D47] bg-[#222830] p-5">
                <div>
                    <h2 className="font-semibold">Upload file for transfer</h2>
                    <p className="mt-1 text-xs text-[#8C969F]">
                        Ingest a local file into managed backend storage,
                        compute its SHA-256 checksum, and record transfer
                        metadata.
                    </p>
                </div>

                {sourcesError && (
                    <div className="mt-4 flex items-center gap-2 rounded-lg border border-[#75534F] bg-[#75534F]/15 px-3.5 py-2.5 text-xs text-[#D5A39B]">
                        <AlertCircle size={14} className="shrink-0" />
                        <span>{sourcesError}</span>
                    </div>
                )}

                <form onSubmit={handleUploadSubmit} className="mt-4 space-y-4">
                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                        <div>
                            <label
                                htmlFor="transfer-source-select"
                                className="mb-1.5 block whitespace-nowrap text-xs font-medium text-[#BBC3C9]"
                            >
                                Data source (optional)
                            </label>

                            <select
                                id="transfer-source-select"
                                value={selectedSourceId}
                                onChange={(event) => {
                                    setSelectedSourceId(event.target.value);
                                    setUploadError("");
                                }}
                                disabled={
                                    isLoadingSources && dataSources.length === 0
                                }
                                className="h-[42px] w-full rounded-lg border border-[#343D47] bg-[#1C2229] px-3 text-sm text-[#E0E5E8] outline-none focus:border-[#718596] disabled:opacity-60"
                            >
                                <option value="">
                                    {isLoadingSources
                                        ? "Loading data sources..."
                                        : "External source (no registered source)"}
                                </option>
                                {dataSources.map((source) => (
                                    <option
                                        key={source.id}
                                        value={String(source.id)}
                                    >
                                        {source.name} ({source.source_type})
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label
                                htmlFor="transfer-destination-input"
                                className="mb-1.5 block whitespace-nowrap text-xs font-medium text-[#BBC3C9]"
                            >
                                Destination label
                            </label>

                            <input
                                id="transfer-destination-input"
                                type="text"
                                list="transfer-destination-presets"
                                value={destination}
                                onChange={(event) => {
                                    setDestination(event.target.value);
                                    setUploadError("");
                                }}
                                placeholder="e.g. Mission Data Workspace"
                                className="h-[42px] w-full rounded-lg border border-[#343D47] bg-[#1C2229] px-3 text-sm text-[#E0E5E8] outline-none placeholder:text-[#74818B] focus:border-[#718596]"
                            />

                            <datalist id="transfer-destination-presets">
                                {destinationPresets.map((preset) => (
                                    <option key={preset} value={preset} />
                                ))}
                            </datalist>
                        </div>

                        <div>
                            <label
                                htmlFor="transfer-file-input"
                                className="mb-1.5 block whitespace-nowrap text-xs font-medium text-[#BBC3C9]"
                            >
                                Local file
                            </label>

                            <input
                                ref={fileInputRef}
                                id="transfer-file-input"
                                type="file"
                                onChange={(event) => {
                                    const file =
                                        event.target.files?.[0] ?? null;
                                    setSelectedFile(file);
                                    setUploadError("");
                                }}
                                className="block h-[42px] w-full rounded-lg border border-[#343D47] bg-[#1C2229] px-3 py-1.5 text-xs text-[#BBC3C9] file:mr-3 file:rounded-md file:border file:border-[#596570] file:bg-[#343D47] file:px-3 file:py-1 file:text-xs file:font-medium file:text-[#E0E5E8] hover:file:bg-[#48535E]"
                            />

                            {selectedFile && (
                                <p className="mt-1.5 text-xs text-[#8C969F]">
                                    Selected: {selectedFile.name} (
                                    {formatBytes(selectedFile.size)})
                                </p>
                            )}
                        </div>
                    </div>

                    {uploadError && (
                        <div className="flex items-center gap-2 rounded-lg border border-[#75534F] bg-[#75534F]/15 px-3.5 py-2.5 text-xs text-[#D5A39B]">
                            <AlertCircle size={14} className="shrink-0" />
                            <span>{uploadError}</span>
                        </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <p className="text-xs text-[#74818B]">
                            Files are stored in managed backend storage and
                            ready for SHA-256 verification on the Integrity
                            page.
                        </p>

                        <button
                            type="submit"
                            disabled={
                                isUploading ||
                                !destination.trim() ||
                                !selectedFile
                            }
                            className="inline-flex items-center gap-2 rounded-lg border border-[#596570] bg-[#343D47] px-4 py-2 text-xs font-medium text-[#E0E5E8] transition hover:bg-[#48535E] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            <Upload size={14} />
                            {isUploading ? "Uploading..." : "Upload / Transfer"}
                        </button>
                    </div>
                </form>

                {uploadedTransfer && (
                    <div className="mt-4 rounded-lg border border-[#5D7566] bg-[#91AD9B]/10 px-4 py-3 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                                <CheckCircle2
                                    size={15}
                                    className="text-[#91AD9B]"
                                />
                                <span className="font-semibold text-[#91AD9B]">
                                    Transfer #{uploadedTransfer.id} recorded
                                </span>
                                <span className="text-[#BBC3C9]">
                                    · {uploadedTransfer.file_name} (
                                    {formatBytes(uploadedTransfer.size_bytes)})
                                </span>
                            </div>

                            <span className="text-[#8C969F]">
                                Destination:{" "}
                                <span className="text-[#E0E5E8]">
                                    {uploadedTransfer.destination}
                                </span>{" "}
                                · Status:{" "}
                                <span className="text-[#E0E5E8]">
                                    {uploadedTransfer.status}
                                </span>
                            </span>
                        </div>

                        {uploadedTransfer.checksum && (
                            <p className="mt-2 text-[#8C969F]">
                                SHA-256:{" "}
                                <span className="font-mono break-all text-[#E0E5E8]">
                                    {uploadedTransfer.checksum}
                                </span>
                            </p>
                        )}
                    </div>
                )}
            </section>

            {/* Transfer list */}
            <section className="rounded-xl border border-[#343D47] bg-[#222830]">
                <div className="border-b border-[#343D47] p-5">
                    <h2 className="font-semibold">Transfer activity</h2>

                    <p className="mt-1 text-xs text-[#8C969F]">
                        Review recent data delivery operations.
                    </p>

                    <div className="mt-5 flex flex-col gap-4">
                        <div className="relative">
                            <Search
                                size={16}
                                className="absolute left-3 top-1/2 -translate-y-1/2 text-[#74818B]"
                            />

                            <input
                                type="text"
                                value={search}
                                onChange={(event) => setSearch(event.target.value)}
                                placeholder="Search transfers..."
                                className="w-full rounded-lg border border-[#343D47] bg-[#1C2229] py-2.5 pl-9 pr-3 text-sm text-[#E0E5E8] outline-none placeholder:text-[#74818B] focus:border-[#718596]"
                            />
                        </div>

                        <div className="flex flex-wrap gap-2">
                            {filters.map((item) => (
                                <button
                                    key={item}
                                    onClick={() => setFilter(item)}
                                    className={`rounded-lg border px-3 py-2 text-xs transition ${
                                        filter === item
                                            ? "border-[#718596] bg-[#3A4651] text-[#E0E5E8]"
                                            : "border-[#343D47] bg-[#1C2229] text-[#8C969F] hover:bg-[#343D47]"
                                    }`}
                                >
                                    {item}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>

                <div className="divide-y divide-[#343D47]">
                    {filteredTransfers.length > 0 ? (
                        filteredTransfers.map((transfer) => (
                            <div
                                key={transfer.id}
                                className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center"
                            >
                                <div className="min-w-0">
                                    <p className="text-sm font-medium text-[#E0E5E8]">
                                        {transfer.name}
                                    </p>

                                    <p className="mt-2 text-xs text-[#8C969F]">
                                        {transfer.source}
                                        <span className="mx-2 text-[#596570]">
                                            →
                                        </span>
                                        {transfer.destination}
                                    </p>

                                    <p className="mt-2 text-xs text-[#74818B]">
                                        {transfer.time}
                                        <span className="mx-2 text-[#596570]">
                                            ·
                                        </span>
                                        {formatBytes(transfer.sizeBytes)}
                                        {transfer.checksum && (
                                            <>
                                                <span className="mx-2 text-[#596570]">
                                                    ·
                                                </span>
                                                <span className="font-mono">
                                                    SHA-256:{" "}
                                                    {transfer.checksum.slice(
                                                        0,
                                                        12
                                                    )}
                                                    …
                                                </span>
                                            </>
                                        )}
                                    </p>
                                </div>

                                <div className="flex flex-wrap items-center gap-4">
                                    <div className="flex items-center gap-2">
                                        {transfer.status === "Completed" ? (
                                            <CheckCircle2
                                                size={15}
                                                className="text-[#91AD9B]"
                                            />
                                        ) : transfer.status === "Attention" ? (
                                            <XCircle
                                                size={15}
                                                className="text-[#C58F83]"
                                            />
                                        ) : (
                                            <Clock3
                                                size={15}
                                                className="text-[#C4AD83]"
                                            />
                                        )}

                                        <span
                                            className={`text-xs ${
                                                transfer.status === "Completed"
                                                    ? "text-[#91AD9B]"
                                                    : transfer.status === "Attention"
                                                      ? "text-[#C58F83]"
                                                      : "text-[#C4AD83]"
                                            }`}
                                        >
                                            {transfer.status}
                                        </span>
                                    </div>

                                    <span className="w-16 text-right text-xs text-[#8C969F]">
                                        {transfer.duration}
                                    </span>

                                    {transfer.status === "Attention" && (
                                        <button
                                            onClick={() => retryTransfer(transfer.id)}
                                            disabled={retryingTransferId === transfer.id}
                                            className="flex items-center gap-2 rounded-lg border border-[#596570] bg-[#343D47] px-3 py-2 text-xs text-[#E0E5E8] transition hover:bg-[#48535E] disabled:cursor-not-allowed disabled:opacity-50"
                                        >
                                            <RefreshCw
                                                size={13}
                                                className={
                                                    retryingTransferId === transfer.id
                                                        ? "animate-spin"
                                                        : ""
                                                }
                                            />

                                            {retryingTransferId === transfer.id
                                                ? "Retrying..."
                                                : "Retry"}
                                        </button>
                                    )}
                                </div>
                            </div>
                        ))
                    ) : (
                        <div className="px-5 py-12 text-center">
                            <p className="text-sm text-[#BBC3C9]">
                                {isLoading
                                    ? "Loading transfers..."
                                    : "No transfers found"}
                            </p>

                            {!isLoading && (
                                <p className="mt-2 text-xs text-[#8C969F]">
                                    Try changing your search or selected filter.
                                </p>
                            )}
                        </div>
                    )}
                </div>
            </section>
        </div>
    );
}
