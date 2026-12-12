
"use client";

import { useEffect, useRef, useState } from "react";
import {
    AlertCircle,
    CheckCircle2,
    Clock3,
    FileCheck2,
    Fingerprint,
    Search,
    ShieldCheck,
    Upload,
    XCircle,
} from "lucide-react";
import { apiRequest } from "@/lib/api";

type ApiIntegrityCheck = {
    id: number;
    transfer_id: number;
    file_name: string;
    status: "Verified" | "Failed";
    algorithm: string;
    expected_checksum: string | null;
    actual_checksum: string;
    checked_at: string;
};

type ApiTransfer = {
    id: number;
    source_id: number | null;
    source_name: string | null;
    destination: string;
    file_name: string;
    size_bytes: number;
    status: "Pending" | "Transferring" | "Completed" | "Failed" | "Attention";
    checksum: string | null;
    created_at: string;
};

type ApiVerifyIntegrityResponse = ApiIntegrityCheck & {
    uploaded_file_name: string;
    uploaded_size_bytes: number;
    transfer: ApiTransfer;
};

type Validation = {
    id: number;
    name: string;
    source: string;
    check: string;
    time: string;
    status: "Passed" | "Failed" | "In Progress";
};

const filters = ["All checks", "Passed", "Failed", "In Progress"];

function mapIntegrityCheck(item: ApiIntegrityCheck): Validation {
    return {
        id: item.id,
        name: item.file_name,
        source: `Transfer #${item.transfer_id}`,
        check: `${item.algorithm} checksum verification`,
        time: new Date(item.checked_at).toLocaleString(),
        status: item.status === "Verified" ? "Passed" : "Failed",
    };
}

function formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function fetchIntegritySnapshot() {
    return Promise.allSettled([
        apiRequest<ApiIntegrityCheck[]>("/api/integrity-checks"),
        apiRequest<ApiTransfer[]>("/api/transfers"),
    ]);
}

export default function Integrity() {
    const [validations, setValidations] = useState<Validation[]>([]);
    const [transfers, setTransfers] = useState<ApiTransfer[]>([]);
    const [selectedTransferId, setSelectedTransferId] = useState("");
    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const [search, setSearch] = useState("");
    const [filter, setFilter] = useState("All checks");
    const [isLoading, setIsLoading] = useState(true);
    const [isLoadingTransfers, setIsLoadingTransfers] = useState(true);
    const [isVerifying, setIsVerifying] = useState(false);
    const [apiError, setApiError] = useState("");
    const [transfersError, setTransfersError] = useState("");
    const [verifyError, setVerifyError] = useState("");
    const [verificationResult, setVerificationResult] =
        useState<ApiVerifyIntegrityResponse | null>(null);

    const fileInputRef = useRef<HTMLInputElement | null>(null);

    function applyDataSnapshot(
        checksResult: PromiseSettledResult<ApiIntegrityCheck[]>,
        transfersResult: PromiseSettledResult<ApiTransfer[]>
    ) {
        if (checksResult.status === "fulfilled") {
            setApiError("");
            setValidations(checksResult.value.map(mapIntegrityCheck));
        } else {
            setApiError(
                checksResult.reason instanceof Error
                    ? checksResult.reason.message
                    : "Could not load integrity records."
            );
        }

        if (transfersResult.status === "fulfilled") {
            setTransfersError("");
            setTransfers(transfersResult.value);
        } else {
            setTransfersError(
                transfersResult.reason instanceof Error
                    ? transfersResult.reason.message
                    : "Could not load transfers."
            );
        }

        setIsLoading(false);
        setIsLoadingTransfers(false);
    }

    useEffect(() => {
        let isActive = true;

        async function loadInitialData() {
            const [checksResult, transfersResult] =
                await fetchIntegritySnapshot();

            if (!isActive) return;

            applyDataSnapshot(checksResult, transfersResult);
        }

        loadInitialData();

        return () => {
            isActive = false;
        };
    }, []);

    const selectedTransfer =
        transfers.find((item) => String(item.id) === selectedTransferId) ??
        null;

    async function handleVerifySubmit(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setVerifyError("");

        if (!selectedTransferId) {
            setVerifyError("Please select a transfer to verify.");
            return;
        }

        if (!selectedFile) {
            setVerifyError("Please select a local file to verify.");
            return;
        }

        const formData = new FormData();
        formData.append("transfer_id", selectedTransferId);
        formData.append("file", selectedFile);

        try {
            setIsVerifying(true);
            setVerificationResult(null);

            const result = await apiRequest<ApiVerifyIntegrityResponse>(
                "/api/integrity-checks/verify",
                {
                    method: "POST",
                    body: formData,
                }
            );

            setVerificationResult(result);
            setSelectedFile(null);
            if (fileInputRef.current) {
                fileInputRef.current.value = "";
            }

            const [checksResult, transfersResult] =
                await fetchIntegritySnapshot();
            applyDataSnapshot(checksResult, transfersResult);
        } catch (error) {
            setVerifyError(
                error instanceof Error
                    ? error.message
                    : "Could not verify the uploaded file."
            );
        } finally {
            setIsVerifying(false);
        }
    }

    const filteredValidations = validations.filter((item) => {
        const searchTerm = search.toLowerCase();

        const matchesSearch =
            item.name.toLowerCase().includes(searchTerm) ||
            item.source.toLowerCase().includes(searchTerm) ||
            item.check.toLowerCase().includes(searchTerm);

        const matchesFilter =
            filter === "All checks" || item.status === filter;

        return matchesSearch && matchesFilter;
    });

    const passedCount = validations.filter(
        (item) => item.status === "Passed"
    ).length;

    const failedCount = validations.filter(
        (item) => item.status === "Failed"
    ).length;

    const inProgressCount = validations.filter(
        (item) => item.status === "In Progress"
    ).length;

    const summaryItems = [
        {
            title: "Total checks",
            value: validations.length,
            icon: Fingerprint,
            color: "text-[#BBC3C9]",
        },
        {
            title: "Passed",
            value: passedCount,
            icon: ShieldCheck,
            color: "text-[#91AD9B]",
        },
        {
            title: "Failed",
            value: failedCount,
            icon: XCircle,
            color: "text-[#C58F83]",
        },
        {
            title: "In Progress",
            value: inProgressCount,
            icon: Clock3,
            color: "text-[#C4AD83]",
        },
    ];

    return (
        <div className="space-y-8">
            {/* Page heading */}
            <div>
                <p className="mb-2 text-xs font-medium tracking-[0.18em] text-[#8C969F]">
                    DATA RELIABILITY
                </p>

                <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                    Data Integrity
                </h1>

                <p className="mt-2 text-sm text-[#8C969F]">
                    Verify data consistency and detect potential corruption
                    before information reaches its destination.
                </p>
            </div>

            {/* Integrity summary */}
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

            {/* File verification */}
            <section className="rounded-xl border border-[#343D47] bg-[#222830] p-5">
                <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                    <div>
                        <h2 className="font-semibold">Verify file integrity</h2>
                        <p className="mt-1 text-xs text-[#8C969F]">
                            Upload a local file to calculate its SHA-256
                            checksum on the backend and compare it with a
                            transfer record.
                        </p>
                    </div>
                </div>

                {transfersError && (
                    <div className="mt-4 flex items-center gap-2 rounded-lg border border-[#75534F] bg-[#75534F]/15 px-3.5 py-2.5 text-xs text-[#D5A39B]">
                        <AlertCircle size={14} className="shrink-0" />
                        <span>{transfersError}</span>
                    </div>
                )}

                <form onSubmit={handleVerifySubmit} className="mt-4 space-y-4">
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        <div>
                            <label
                                htmlFor="verify-transfer-select"
                                className="mb-1.5 block text-xs font-medium text-[#BBC3C9]"
                            >
                                Select transfer
                            </label>

                            <select
                                id="verify-transfer-select"
                                value={selectedTransferId}
                                onChange={(event) => {
                                    setSelectedTransferId(event.target.value);
                                    setVerifyError("");
                                    setVerificationResult(null);
                                }}
                                disabled={
                                    isLoadingTransfers && transfers.length === 0
                                }
                                className="w-full rounded-lg border border-[#343D47] bg-[#1C2229] px-3 py-2.5 text-sm text-[#E0E5E8] outline-none focus:border-[#718596] disabled:opacity-60"
                            >
                                <option value="">
                                    {isLoadingTransfers
                                        ? "Loading transfers..."
                                        : transfers.length === 0
                                          ? "No transfers available"
                                          : "Select a transfer..."}
                                </option>
                                {transfers.map((transfer) => (
                                    <option
                                        key={transfer.id}
                                        value={String(transfer.id)}
                                    >
                                        #{transfer.id} · {transfer.file_name} (
                                        {transfer.status})
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label
                                htmlFor="verify-file-input"
                                className="mb-1.5 block text-xs font-medium text-[#BBC3C9]"
                            >
                                Local file
                            </label>

                            <input
                                ref={fileInputRef}
                                id="verify-file-input"
                                type="file"
                                onChange={(event) => {
                                    const file =
                                        event.target.files?.[0] ?? null;
                                    setSelectedFile(file);
                                    setVerifyError("");
                                }}
                                className="block w-full rounded-lg border border-[#343D47] bg-[#1C2229] px-3 py-2 text-xs text-[#BBC3C9] file:mr-3 file:rounded-md file:border file:border-[#596570] file:bg-[#343D47] file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-[#E0E5E8] hover:file:bg-[#48535E]"
                            />

                            {selectedFile && (
                                <p className="mt-1.5 text-xs text-[#8C969F]">
                                    Selected: {selectedFile.name} (
                                    {formatBytes(selectedFile.size)})
                                </p>
                            )}
                        </div>
                    </div>

                    {selectedTransfer && (
                        <div className="rounded-lg border border-[#343D47] bg-[#1C2229] px-4 py-3 text-xs">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[#BBC3C9]">
                                <span>
                                    <span className="text-[#8C969F]">
                                        Transfer file:{" "}
                                    </span>
                                    <span className="font-medium text-[#E0E5E8]">
                                        {selectedTransfer.file_name}
                                    </span>
                                </span>

                                <span className="text-[#8C969F]">
                                    {selectedTransfer.destination} · Status:{" "}
                                    <span className="text-[#E0E5E8]">
                                        {selectedTransfer.status}
                                    </span>
                                </span>
                            </div>

                            <div className="mt-2">
                                <span className="text-[#8C969F]">
                                    Expected checksum:{" "}
                                </span>
                                {selectedTransfer.checksum ? (
                                    <span className="font-mono break-all text-[#BBC3C9]">
                                        {selectedTransfer.checksum}
                                    </span>
                                ) : (
                                    <span className="text-[#C4AD83]">
                                        Not provided (expected checksum
                                        required)
                                    </span>
                                )}
                            </div>
                        </div>
                    )}

                    {verifyError && (
                        <div className="flex items-center gap-2 rounded-lg border border-[#75534F] bg-[#75534F]/15 px-3.5 py-2.5 text-xs text-[#D5A39B]">
                            <AlertCircle size={14} className="shrink-0" />
                            <span>{verifyError}</span>
                        </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <p className="text-xs text-[#74818B]">
                            SHA-256 is computed server-side from uploaded file
                            bytes.
                        </p>

                        <button
                            type="submit"
                            disabled={
                                isVerifying ||
                                !selectedTransferId ||
                                !selectedFile
                            }
                            className="inline-flex items-center gap-2 rounded-lg border border-[#596570] bg-[#343D47] px-4 py-2 text-xs font-medium text-[#E0E5E8] transition hover:bg-[#48535E] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            <Upload size={14} />
                            {isVerifying ? "Verifying..." : "Verify File"}
                        </button>
                    </div>
                </form>

                {verificationResult && (
                    <div
                        className={`mt-4 rounded-lg border px-4 py-3.5 text-xs ${
                            verificationResult.status === "Verified"
                                ? "border-[#5D7566] bg-[#91AD9B]/10"
                                : "border-[#75534F] bg-[#75534F]/15"
                        }`}
                    >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                                {verificationResult.status === "Verified" ? (
                                    <CheckCircle2
                                        size={16}
                                        className="text-[#91AD9B]"
                                    />
                                ) : (
                                    <XCircle
                                        size={16}
                                        className="text-[#C58F83]"
                                    />
                                )}

                                <span
                                    className={`text-sm font-semibold ${
                                        verificationResult.status === "Verified"
                                            ? "text-[#91AD9B]"
                                            : "text-[#C58F83]"
                                    }`}
                                >
                                    {verificationResult.status}
                                </span>

                                <span className="text-[#8C969F]">
                                    · {verificationResult.algorithm}
                                </span>
                            </div>

                            <span className="text-[#8C969F]">
                                Uploaded:{" "}
                                <span className="text-[#E0E5E8]">
                                    {verificationResult.uploaded_file_name}
                                </span>{" "}
                                (
                                {formatBytes(
                                    verificationResult.uploaded_size_bytes
                                )}
                                ) · Transfer #{verificationResult.transfer.id}{" "}
                                status:{" "}
                                <span className="text-[#E0E5E8]">
                                    {verificationResult.transfer.status}
                                </span>
                            </span>
                        </div>

                        <div className="mt-3 space-y-1.5">
                            <div>
                                <span className="text-[#8C969F]">
                                    Expected checksum:{" "}
                                </span>
                                <span className="font-mono break-all text-[#E0E5E8]">
                                    {verificationResult.expected_checksum ??
                                        "—"}
                                </span>
                            </div>

                            <div>
                                <span className="text-[#8C969F]">
                                    Actual checksum:{" "}
                                </span>
                                <span className="font-mono break-all text-[#E0E5E8]">
                                    {verificationResult.actual_checksum}
                                </span>
                            </div>
                        </div>
                    </div>
                )}
            </section>

            {/* Validation activity */}
            <section className="rounded-xl border border-[#343D47] bg-[#222830]">
                <div className="border-b border-[#343D47] p-5">
                    <h2 className="font-semibold">
                        Validation activity
                    </h2>

                    <p className="mt-1 text-xs text-[#8C969F]">
                        Review the integrity checks performed on incoming data.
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
                                placeholder="Search validation records..."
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
                    {isLoading ? (
                        <div className="px-5 py-12 text-center text-sm text-[#8C969F]">
                            Loading integrity records...
                        </div>
                    ) : apiError ? (
                        <div className="px-5 py-12 text-center">
                            <p className="text-sm text-[#C58F83]">
                                Could not load integrity records
                            </p>
                            <p className="mt-2 text-xs text-[#8C969F]">
                                {apiError}
                            </p>
                        </div>
                    ) : filteredValidations.length > 0 ? (
                        filteredValidations.map((item) => (
                            <div
                                key={item.id}
                                className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center"
                            >
                                <div className="min-w-0">
                                    <p className="text-sm font-medium text-[#E0E5E8]">
                                        {item.name}
                                    </p>

                                    <p className="mt-2 text-xs text-[#8C969F]">
                                        {item.source}
                                        <span className="mx-2 text-[#596570]">
                                            ·
                                        </span>
                                        {item.check}
                                    </p>

                                    <p className="mt-2 text-xs text-[#74818B]">
                                        {item.time}
                                    </p>
                                </div>

                                <div className="flex shrink-0 items-center gap-2">
                                    {item.status === "Passed" ? (
                                        <CheckCircle2
                                            size={15}
                                            className="text-[#91AD9B]"
                                        />
                                    ) : item.status === "Failed" ? (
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
                                            item.status === "Passed"
                                                ? "text-[#91AD9B]"
                                                : item.status === "Failed"
                                                  ? "text-[#C58F83]"
                                                  : "text-[#C4AD83]"
                                        }`}
                                    >
                                        {item.status}
                                    </span>
                                </div>
                            </div>
                        ))
                    ) : (
                        <div className="px-5 py-12 text-center">
                            <FileCheck2
                                size={24}
                                className="mx-auto text-[#74818B]"
                            />

                            <p className="mt-3 text-sm text-[#BBC3C9]">
                                No validation records found
                            </p>

                            <p className="mt-2 text-xs text-[#8C969F]">
                                Try changing your search or selected filter.
                            </p>
                        </div>
                    )}
                </div>
            </section>
        </div>
    );
}
