
"use client";

import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";

import {
    ArrowRight,
    CheckCircle2,
    Database,
    GitBranch,
    Layers3,
    Play,
    RadioTower,
    ShieldCheck,
    Workflow,
    AlertCircle,
    XCircle,
} from "lucide-react";

type ApiPipelineRun = {
    id: number;
    name: string;
    status: "Pending" | "Running" | "Completed" | "Failed" | "Attention";
    records_processed: number;
    transfer_id?: number | null;
    input_file_name?: string | null;
    output_file_name?: string | null;
    error_message?: string | null;
    started_at: string;
    completed_at: string | null;
};

type ApiExecutePipelineResponse = ApiPipelineRun & {
    normalized_headers: string[];
    output_size_bytes: number;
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
    stored_file_name?: string | null;
    created_at: string;
};

type PipelineRun = {
    id: number;
    name: string;
    time: string;
    status: ApiPipelineRun["status"];
    recordsProcessed: number;
    inputFileName: string | null;
    outputFileName: string | null;
    errorMessage: string | null;
    duration: string;
};

type FailedExecutionSummary = {
    inputFileName: string;
    error: string;
};

function parseUtcTimestamp(timestamp: string): Date {
    const trimmed = timestamp.trim();
    const hasExplicitZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed);
    const normalized = trimmed.includes("T")
        ? trimmed
        : trimmed.replace(" ", "T");

    return new Date(hasExplicitZone ? normalized : `${normalized}Z`);
}

function mapPipelineRun(run: ApiPipelineRun): PipelineRun {
    const startedAt = parseUtcTimestamp(run.started_at);

    return {
        id: run.id,
        name: run.name,
        time: startedAt.toLocaleString(),
        status: run.status,
        recordsProcessed: run.records_processed,
        inputFileName: run.input_file_name ?? null,
        outputFileName: run.output_file_name ?? null,
        errorMessage: run.error_message ?? null,
        duration:
            run.output_file_name || run.records_processed > 0
                ? `${run.records_processed} rows`
                : "—",
    };
}

function getTransferEligibilityError(
    transfer: ApiTransfer | null
): string | null {
    if (!transfer) return null;

    if (!transfer.stored_file_name) {
        return "Not eligible for CSV processing: this transfer does not have an uploaded file in managed storage.";
    }

    if (!transfer.file_name.trim().toLowerCase().endsWith(".csv")) {
        return "Not eligible for CSV processing: only .csv files are supported.";
    }

    return null;
}

function fetchPipelineSnapshot() {
    return Promise.allSettled([
        apiRequest<ApiPipelineRun[]>("/api/pipeline-runs"),
        apiRequest<ApiTransfer[]>("/api/transfers"),
    ]);
}

const pipelineStages = [
    {
        number: "01",
        title: "Data source",
        description: "Receive incoming satellite or ground station data.",
        detail: "Satellite Alpha",
        icon: RadioTower,
        status: "Connected",
    },
    {
        number: "02",
        title: "Data processing",
        description: "Prepare and standardize incoming data formats.",
        detail: "Format normalization",
        icon: Layers3,
        status: "Completed",
    },
    {
        number: "03",
        title: "Integrity validation",
        description: "Check data consistency and verify integrity.",
        detail: "Checksum verification",
        icon: ShieldCheck,
        status: "Completed",
    },
    {
        number: "04",
        title: "Destination",
        description: "Deliver validated data to the selected endpoint.",
        detail: "Mission Data Storage",
        icon: Database,
        status: "Ready",
    },
];

export default function DataPipeline() {
    const [pipelineRuns, setPipelineRuns] = useState<PipelineRun[]>([]);
    const [transfers, setTransfers] = useState<ApiTransfer[]>([]);
    const [selectedTransferId, setSelectedTransferId] = useState("");
    const [isLoading, setIsLoading] = useState(true);
    const [isLoadingTransfers, setIsLoadingTransfers] = useState(true);
    const [isRunning, setIsRunning] = useState(false);
    const [apiError, setApiError] = useState("");
    const [transfersError, setTransfersError] = useState("");
    const [executionError, setExecutionError] = useState("");
    const [executionResult, setExecutionResult] =
        useState<ApiExecutePipelineResponse | null>(null);
    const [failedExecution, setFailedExecution] =
        useState<FailedExecutionSummary | null>(null);

    function applySnapshot(
        runsResult: PromiseSettledResult<ApiPipelineRun[]>,
        transfersResult: PromiseSettledResult<ApiTransfer[]>
    ) {
        if (runsResult.status === "fulfilled") {
            setApiError("");
            setPipelineRuns(runsResult.value.map(mapPipelineRun));
        } else {
            setApiError(
                runsResult.reason instanceof Error
                    ? runsResult.reason.message
                    : "Could not load pipeline runs."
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
            const [runsResult, transfersResult] =
                await fetchPipelineSnapshot();

            if (!isActive) return;

            applySnapshot(runsResult, transfersResult);
        }

        loadInitialData();

        return () => {
            isActive = false;
        };
    }, []);

    const selectedTransfer =
        transfers.find((item) => String(item.id) === selectedTransferId) ??
        null;
    const eligibilityError = getTransferEligibilityError(selectedTransfer);

    async function runPipeline() {
        setExecutionError("");
        setFailedExecution(null);

        if (!selectedTransfer) {
            setExecutionError("Please select an eligible CSV transfer first.");
            return;
        }

        if (eligibilityError) {
            setExecutionError(eligibilityError);
            return;
        }

        try {
            setIsRunning(true);
            setExecutionResult(null);

            const completedRun = await apiRequest<ApiExecutePipelineResponse>(
                "/api/pipeline-runs/execute",
                {
                    method: "POST",
                    body: JSON.stringify({
                        transfer_id: selectedTransfer.id,
                    }),
                }
            );

            setExecutionResult(completedRun);
        } catch (error) {
            const message =
                error instanceof Error
                    ? error.message
                    : "Could not execute CSV pipeline.";
            setFailedExecution({
                inputFileName: selectedTransfer.file_name,
                error: message,
            });
            setExecutionError(message);
        } finally {
            const [runsResult, transfersResult] =
                await fetchPipelineSnapshot();
            applySnapshot(runsResult, transfersResult);
            setIsRunning(false);
        }
    }

    const totalRuns = pipelineRuns.length;

    const completedRuns = pipelineRuns.filter(
        (run) => run.status === "Completed"
    ).length;

    const failedRuns = pipelineRuns.filter(
        (run) => run.status === "Failed"
    ).length;

    const attentionRuns = pipelineRuns.filter(
        (run) => run.status === "Attention"
    ).length;

    const summaryCards = [
        {
            title: "Total Runs",
            value: totalRuns,
            description: "Total pipeline executions",
            icon: Workflow,
            color: "text-[#BBC3C9]",
        },
        {
            title: "Completed",
            value: completedRuns,
            description: "Successfully completed runs",
            icon: CheckCircle2,
            color: "text-[#91AD9B]",
        },
        {
            title: "Failed",
            value: failedRuns,
            description: "Unsuccessful pipeline runs",
            icon: XCircle,
            color: "text-[#C58F83]",
        },
        {
            title: "Needs Attention",
            value: attentionRuns,
            description: "Runs requiring investigation",
            icon: AlertCircle,
            color: "text-[#D6B477]",
        },
    ];

    return (
        <div className="space-y-8">
            {/* Page heading */}
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                <div>
                    <p className="mb-2 text-xs font-medium tracking-[0.18em] text-[#8C969F]">
                        DATA OPERATIONS
                    </p>

                    <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                        Data Pipeline
                    </h1>

                    <p className="mt-2 text-sm text-[#8C969F]">
                        Monitor how data moves, gets processed, and reaches its destination.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-2 text-xs text-[#8C969F]">
                        <span className="h-2 w-2 rounded-full bg-[#91AD9B]" />
                        CSV normalization pipeline
                    </div>

                    <button
                        type="button"
                        onClick={runPipeline}
                        disabled={
                            isRunning ||
                            !selectedTransfer ||
                            Boolean(eligibilityError)
                        }
                        className="flex items-center justify-center gap-2 rounded-lg border border-[#596570] bg-[#343D47] px-4 py-2.5 text-xs font-medium text-[#E0E5E8] transition hover:bg-[#48535E] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                        <Play size={14} />
                        {isRunning ? "Processing..." : "Run Pipeline"}
                    </button>
                </div>
            </div>

            {/* API error and loading messages */}
            {apiError && (
                <div className="rounded-lg border border-[#75534F] bg-[#75534F]/15 px-4 py-3 text-sm text-[#D5A39B]">
                    {apiError}
                </div>
            )}

            {isLoading && (
                <p className="text-sm text-[#8C969F]">
                    Loading pipeline runs...
                </p>
            )}

            {/* Pipeline summary */}
            <div className="grid grid-cols-1 divide-y divide-[#343D47] overflow-hidden rounded-xl border border-[#48535E] bg-[#27313B] sm:grid-cols-2 sm:divide-y-0 sm:[&>div:nth-child(n+3)]:border-t xl:grid-cols-4 xl:divide-x xl:divide-y-0 xl:[&>div:nth-child(n+3)]:border-t-0">
                {summaryCards.map((card) => {
                    const Icon = card.icon;

                    return (
                        <div
                            key={card.title}
                            className="flex items-center gap-3 px-5 py-4"
                        >
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#1C2229]">
                                <Icon size={17} className={card.color} />
                            </div>

                            <div className="min-w-0">
                                <p className="text-xs text-[#A3ADB6]">
                                    {card.title}
                                </p>

                                <p className={`mt-1 text-xl font-semibold ${card.color}`}>
                                    {card.value}
                                </p>
                            </div>
                        </div>
                    );
                })}
            </div>

            {/* CSV input & execution */}
            <section className="rounded-xl border border-[#343D47] bg-[#222830] p-5">
                <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                    <div>
                        <h2 className="font-semibold">
                            CSV transfer normalization
                        </h2>
                        <p className="mt-1 text-xs text-[#8C969F]">
                            Select an uploaded CSV transfer to normalize column
                            headers, trim field whitespace, skip blank rows, and
                            save a new output CSV.
                        </p>
                    </div>
                </div>

                {transfersError && (
                    <div className="mt-4 flex items-center gap-2 rounded-lg border border-[#75534F] bg-[#75534F]/15 px-3.5 py-2.5 text-xs text-[#D5A39B]">
                        <AlertCircle size={14} className="shrink-0" />
                        <span>{transfersError}</span>
                    </div>
                )}

                <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
                    <div className="flex-1">
                        <label
                            htmlFor="pipeline-transfer-select"
                            className="mb-1.5 block text-xs font-medium text-[#BBC3C9]"
                        >
                            Input transfer (CSV files only)
                        </label>

                        <select
                            id="pipeline-transfer-select"
                            value={selectedTransferId}
                            onChange={(event) => {
                                setSelectedTransferId(event.target.value);
                                setExecutionError("");
                                setExecutionResult(null);
                                setFailedExecution(null);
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
                                      : "Select a CSV transfer..."}
                            </option>
                            {transfers.map((transfer) => {
                                const ineligibleReason =
                                    getTransferEligibilityError(transfer);
                                return (
                                    <option
                                        key={transfer.id}
                                        value={String(transfer.id)}
                                    >
                                        #{transfer.id} · {transfer.file_name} (
                                        {transfer.status})
                                        {ineligibleReason
                                            ? " — Not CSV-eligible"
                                            : " — CSV ready"}
                                    </option>
                                );
                            })}
                        </select>
                    </div>

                    <button
                        type="button"
                        onClick={runPipeline}
                        disabled={
                            isRunning ||
                            !selectedTransfer ||
                            Boolean(eligibilityError)
                        }
                        className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-[#596570] bg-[#343D47] px-4 py-2.5 text-xs font-medium text-[#E0E5E8] transition hover:bg-[#48535E] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                        <Play size={14} />
                        {isRunning ? "Processing..." : "Run Pipeline"}
                    </button>
                </div>

                {selectedTransfer && (
                    <div
                        className={`mt-3 rounded-lg border px-3.5 py-2.5 text-xs ${
                            eligibilityError
                                ? "border-[#7A6A46] bg-[#C4AD83]/10 text-[#E2CE9F]"
                                : "border-[#343D47] bg-[#1C2229] text-[#BBC3C9]"
                        }`}
                    >
                        {eligibilityError ? (
                            <div className="flex items-center gap-2">
                                <AlertCircle size={14} className="shrink-0" />
                                <span>{eligibilityError}</span>
                            </div>
                        ) : (
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <span>
                                    Ready to process:{" "}
                                    <span className="font-medium text-[#E0E5E8]">
                                        {selectedTransfer.file_name}
                                    </span>{" "}
                                    ({selectedTransfer.size_bytes} B)
                                </span>
                                <span className="text-[#8C969F]">
                                    Destination label:{" "}
                                    <span className="text-[#E0E5E8]">
                                        {selectedTransfer.destination}
                                    </span>
                                </span>
                            </div>
                        )}
                    </div>
                )}

                {executionError && !failedExecution && (
                    <div className="mt-3 flex items-center gap-2 rounded-lg border border-[#75534F] bg-[#75534F]/15 px-3.5 py-2.5 text-xs text-[#D5A39B]">
                        <AlertCircle size={14} className="shrink-0" />
                        <span>{executionError}</span>
                    </div>
                )}

                {executionResult && (
                    <div className="mt-4 rounded-lg border border-[#5D7566] bg-[#91AD9B]/10 px-4 py-3 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                                <CheckCircle2
                                    size={15}
                                    className="text-[#91AD9B]"
                                />
                                <span className="font-semibold text-[#91AD9B]">
                                    Completed
                                </span>
                                <span className="text-[#BBC3C9]">
                                    · {executionResult.records_processed}{" "}
                                    records processed
                                </span>
                            </div>

                            <span className="text-[#8C969F]">
                                Run #{executionResult.id}
                            </span>
                        </div>

                        <div className="mt-2 space-y-1 text-[#8C969F]">
                            <p>
                                Input file:{" "}
                                <span className="text-[#E0E5E8]">
                                    {executionResult.input_file_name}
                                </span>
                            </p>
                            <p>
                                Output file:{" "}
                                <span className="font-mono text-[#E0E5E8]">
                                    {executionResult.output_file_name}
                                </span>
                            </p>
                            <p>
                                Normalized headers:{" "}
                                <span className="font-mono text-[#BBC3C9]">
                                    {executionResult.normalized_headers.join(
                                        ", "
                                    )}
                                </span>
                            </p>
                        </div>
                    </div>
                )}

                {failedExecution && (
                    <div className="mt-4 rounded-lg border border-[#75534F] bg-[#75534F]/15 px-4 py-3 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                                <XCircle
                                    size={15}
                                    className="text-[#C58F83]"
                                />
                                <span className="font-semibold text-[#C58F83]">
                                    Failed
                                </span>
                                <span className="text-[#BBC3C9]">
                                    · 0 records processed
                                </span>
                            </div>
                        </div>

                        <div className="mt-2 space-y-1 text-[#D5A39B]">
                            <p>
                                Input file:{" "}
                                <span className="text-[#E0E5E8]">
                                    {failedExecution.inputFileName}
                                </span>
                            </p>
                            <p>{failedExecution.error}</p>
                        </div>
                    </div>
                )}
            </section>

            {/* Pipeline flow */}
            <section className="rounded-xl border border-[#343D47] bg-[#222830]">
                <div className="border-b border-[#343D47] px-5 py-5">
                    <h2 className="font-semibold">Pipeline workflow</h2>
                    <p className="mt-1 text-xs text-[#8C969F]">
                        Example flow from data collection to final delivery
                    </p>
                </div>

                <div className="p-5 sm:p-6">
                    <div className="grid grid-cols-1 gap-3 lg:grid-cols-4 lg:gap-4">
                        {pipelineStages.map((stage, index) => {
                            const Icon = stage.icon;

                            return (
                                <div
                                    key={stage.number}
                                    className="flex min-w-0 flex-col"
                                >
                                    <div className="relative flex-1 rounded-xl border border-[#48535E] bg-[#1C2229] p-4">
                                        <div className="flex items-center justify-between">
                                            <span className="text-[10px] font-semibold tracking-widest text-[#74818B]">
                                                STAGE {stage.number}
                                            </span>

                                            <span className="rounded-full border border-[#596570] px-2 py-1 text-[10px] text-[#BBC3C9]">
                                                {stage.status}
                                            </span>
                                        </div>

                                        <div className="mt-5 flex h-10 w-10 items-center justify-center rounded-lg bg-[#343D47]">
                                            <Icon
                                                size={20}
                                                className="text-[#D5DEE4]"
                                            />
                                        </div>

                                        <h3 className="mt-4 text-sm font-semibold">
                                            {stage.title}
                                        </h3>

                                        <p className="mt-2 min-h-10 text-xs leading-5 text-[#8C969F]">
                                            {stage.description}
                                        </p>

                                        <div className="mt-4 rounded-lg border border-[#343D47] bg-[#222830] px-3 py-2">
                                            <p className="text-[10px] text-[#74818B]">
                                                CONFIGURATION
                                            </p>

                                            <p className="mt-1 text-xs text-[#BBC3C9]">
                                                {stage.detail}
                                            </p>
                                        </div>
                                    </div>

                                    {index < pipelineStages.length - 1 && (
                                        <div className="flex h-10 items-center justify-center lg:hidden">
                                            <ArrowRight
                                                size={18}
                                                className="rotate-90 text-[#74818B]"
                                            />
                                        </div>
                                    )}

                                    {index < pipelineStages.length - 1 && (
                                        <div className="hidden h-8 items-center justify-center lg:flex">
                                            <ArrowRight
                                                size={17}
                                                className="text-[#74818B]"
                                            />
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>

                    <div className="mt-5 flex items-start gap-3 rounded-lg border border-[#343D47] bg-[#1C2229] p-4">
                        <Workflow
                            size={17}
                            className="mt-0.5 shrink-0 text-[#BBC3C9]"
                        />

                        <div>
                            <p className="text-xs font-medium text-[#D5DEE4]">
                                How this pipeline works
                            </p>

                            <p className="mt-1 text-xs leading-5 text-[#8C969F]">
                                Incoming data is received from a source, normalized into a
                                consistent format, checked for integrity, and then prepared
                                for delivery to its destination.
                            </p>
                        </div>
                    </div>
                </div>
            </section>

            {/* Recent pipeline runs */}
            <section className="rounded-xl border border-[#343D47] bg-[#222830]">
                <div className="border-b border-[#343D47] px-5 py-5">
                    <h2 className="font-semibold">Recent pipeline runs</h2>

                    <p className="mt-1 text-xs text-[#8C969F]">
                        Latest pipeline run records
                    </p>
                </div>

                <div className="max-h-[280px] overflow-y-auto divide-y divide-[#343D47]">
                    {!isLoading && pipelineRuns.length === 0 && !apiError && (
                        <div className="px-5 py-8 text-center">
                            <p className="text-sm text-[#A3ADB6]">
                                No pipeline runs yet.
                            </p>

                            <p className="mt-1 text-xs text-[#7D8993]">
                                Select Run Pipeline to create your first run record.
                            </p>
                        </div>
                    )}

                    {pipelineRuns.map((run) => (
                        <div
                            key={run.id}
                            className="flex flex-col justify-between gap-3 px-5 py-4 sm:flex-row sm:items-center"
                        >
                            <div className="min-w-0">
                                <p className="truncate text-sm font-medium">
                                    {run.name}
                                </p>

                                <p className="mt-1 text-xs text-[#8C969F]">
                                    {run.time}
                                    {run.inputFileName && (
                                        <>
                                            <span className="mx-2 text-[#596570]">
                                                ·
                                            </span>
                                            <span>
                                                Input: {run.inputFileName}
                                            </span>
                                        </>
                                    )}
                                    {run.outputFileName && (
                                        <>
                                            <span className="mx-2 text-[#596570]">
                                                ·
                                            </span>
                                            <span className="font-mono">
                                                Output: {run.outputFileName}
                                            </span>
                                        </>
                                    )}
                                </p>

                                {run.status === "Failed" && run.errorMessage && (
                                    <p className="mt-1 text-xs text-[#D5A39B]">
                                        {run.errorMessage}
                                    </p>
                                )}
                            </div>

                            <div className="flex shrink-0 items-center gap-5">
                                <span
                                    className={`flex items-center gap-2 text-xs ${
                                        run.status === "Completed"
                                            ? "text-[#91AD9B]"
                                            : run.status === "Failed"
                                                ? "text-[#C58F83]"
                                                : "text-[#D6B477]"
                                    }`}
                                >
                                    <span
                                        className={`h-2 w-2 rounded-full ${
                                            run.status === "Completed"
                                                ? "bg-[#91AD9B]"
                                                : run.status === "Failed"
                                                    ? "bg-[#C58F83]"
                                                    : "bg-[#D6B477]"
                                        }`}
                                    />

                                    {run.status}
                                </span>

                                <span className="w-16 text-right text-xs text-[#8C969F]">
                                    {run.duration}
                                </span>
                            </div>
                        </div>
                    ))}
                </div>
            </section>
        </div>
    );
}
