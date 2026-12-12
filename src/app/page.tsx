
"use client";

import DataSources from "@/components/DataSources";
import DataPipeline from "@/components/DataPipeline";
import Transfers from "@/components/Transfers";
import Integrity from "@/components/Integrity";
import AgnesAI from "@/components/AgnesAI";

import { useEffect, useRef, useState } from "react";
import { apiRequest } from "@/lib/api";

import {
  Activity,
  ArrowDownToLine,
  ArrowUpRight,
  Bell,
  BrainCircuit,
  CheckCircle2,
  ChevronDown,
  Clock3,
  Database,
  FileCheck2,
  LayoutDashboard,
  Menu,
  Network,
  RadioTower,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Workflow,
  X,
} from "lucide-react";

const ORGANIZATION_NAME = "Stellar Dynamics";
const WORKSPACE_LABEL = "Mission Data Workspace";

// Backend response types

type ApiSource = {
  id: number;
  name: string;
  source_type: string;
  endpoint: string | null;
  status: "Connected" | "Disconnected";
  created_at: string;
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

// Format file sizes

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;

  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

// Sidebar navigation

const navigation = [
  { name: "Overview", icon: LayoutDashboard },
  { name: "Data Sources", icon: Database },
  { name: "Data Pipeline", icon: Workflow },
  { name: "Transfers", icon: RefreshCw },
  { name: "Integrity", icon: ShieldCheck },
  { name: "Agnes AI", icon: BrainCircuit },
];

// Illustrative activity data.
// Historical activity analytics are not yet provided by the backend.

const activitySeries = {
  "24H": {
    labels: ["00:00", "04:00", "08:00", "12:00", "16:00", "20:00"],
    successful: [8, 12, 10, 18, 16, 23],
    failed: [2, 1, 3, 2, 1, 2],
    volume: [18, 25, 22, 38, 34, 48],
  },
  "7D": {
    labels: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
    successful: [12, 18, 15, 25, 22, 31, 36],
    failed: [3, 2, 4, 3, 2, 4, 2],
    volume: [20, 28, 25, 43, 38, 54, 62],
  },
  "30D": {
    labels: ["1–5", "6–10", "11–15", "16–20", "21–25", "26–30"],
    successful: [42, 56, 49, 68, 74, 88],
    failed: [8, 6, 10, 7, 5, 6],
    volume: [32, 40, 37, 58, 64, 76],
  },
};

type ActivityRange = keyof typeof activitySeries;

function ActivityChart() {
  const [range, setRange] = useState<ActivityRange>("7D");

  const series = activitySeries[range];

  const chartWidth = 620;
  const chartHeight = 230;
  const left = 42;
  const right = 42;
  const top = 20;
  const bottom = 38;

  const plotWidth = chartWidth - left - right;
  const plotHeight = chartHeight - top - bottom;

  const maxTransfers =
    Math.max(...series.successful, ...series.failed) * 1.2;

  const maxVolume = Math.max(...series.volume) * 1.2;

  const makePoints = (values: number[], max: number) =>
    values
      .map((value, index) => {
        const x = left + (index / (values.length - 1)) * plotWidth;
        const y = top + plotHeight - (value / max) * plotHeight;

        return `${x},${y}`;
      })
      .join(" ");

  const xFor = (index: number) =>
    left + (index / (series.labels.length - 1)) * plotWidth;

  const yFor = (value: number, max: number) =>
    top + plotHeight - (value / max) * plotHeight;

  return (
    <section className="min-w-0 rounded-xl border border-[#343D47] bg-[#222830]">
      <div className="flex flex-col justify-between gap-3 border-b border-[#343D47] px-5 py-5 sm:flex-row sm:items-center">
        <div>
          <h3 className="font-semibold">Workspace activity</h3>

          <p className="mt-1 text-xs text-[#8C969F]">
            Transfer outcomes and data volume processed
          </p>
        </div>

        <div className="flex w-fit items-center gap-1 rounded-lg border border-[#343D47] bg-[#1C2229] p-1">
          {(["24H", "7D", "30D"] as ActivityRange[]).map((item) => (
            <button
              key={item}
              onClick={() => setRange(item)}
              className={`rounded-md px-3 py-1.5 text-xs transition ${
                range === item
                  ? "bg-[#48535E] text-[#F0F3F5]"
                  : "text-[#8C969F] hover:text-[#E0E5E8]"
              }`}
              aria-pressed={range === item}
            >
              {item}
            </button>
          ))}
        </div>
      </div>

      <div className="px-3 pb-4 pt-3 sm:px-5">
        <div className="mb-3 flex flex-wrap gap-x-4 gap-y-2">
          <span className="flex items-center gap-2 text-[11px] text-[#BBC3C9]">
            <span className="h-2 w-2 rounded-full bg-[#91AD9B]" />
            Successful transfers
          </span>

          <span className="flex items-center gap-2 text-[11px] text-[#BBC3C9]">
            <span className="h-2 w-2 rounded-full bg-[#C58F83]" />
            Failed transfers
          </span>

          <span className="flex items-center gap-2 text-[11px] text-[#BBC3C9]">
            <span className="h-0.5 w-4 border-t-2 border-dashed border-[#91AFC4]" />
            Data volume (MB)
          </span>
        </div>

        <div className="w-full overflow-hidden">
          <svg
            viewBox={`0 0 ${chartWidth} ${chartHeight}`}
            className="h-auto w-full"
            role="img"
            aria-label={`Illustrative workspace activity chart for ${range}`}
          >
            {[0, 1, 2, 3].map((step) => {
              const y = top + (plotHeight / 3) * step;

              return (
                <line
                  key={step}
                  x1={left}
                  y1={y}
                  x2={chartWidth - right}
                  y2={y}
                  stroke="#48535E"
                  strokeDasharray="4 6"
                  opacity="0.65"
                />
              );
            })}

            <polyline
              points={makePoints(series.successful, maxTransfers)}
              fill="none"
              stroke="#91AD9B"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            <polyline
              points={makePoints(series.failed, maxTransfers)}
              fill="none"
              stroke="#C58F83"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            <polyline
              points={makePoints(series.volume, maxVolume)}
              fill="none"
              stroke="#91AFC4"
              strokeWidth="2.5"
              strokeDasharray="7 6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {series.successful.map((value, index) => (
              <circle
                key={`success-${index}`}
                cx={xFor(index)}
                cy={yFor(value, maxTransfers)}
                r="3.5"
                fill="#91AD9B"
                stroke="#222830"
                strokeWidth="2"
              />
            ))}

            {series.failed.map((value, index) => (
              <circle
                key={`failed-${index}`}
                cx={xFor(index)}
                cy={yFor(value, maxTransfers)}
                r="3"
                fill="#C58F83"
                stroke="#222830"
                strokeWidth="2"
              />
            ))}

            {series.volume.map((value, index) => (
              <circle
                key={`volume-${index}`}
                cx={xFor(index)}
                cy={yFor(value, maxVolume)}
                r="3"
                fill="#91AFC4"
                stroke="#222830"
                strokeWidth="2"
              />
            ))}

            {series.labels.map((label, index) => (
              <text
                key={label}
                x={xFor(index)}
                y={chartHeight - 12}
                textAnchor="middle"
                fill="#8C969F"
                fontSize="11"
              >
                {label}
              </text>
            ))}

            <text x="5" y="13" fill="#8C969F" fontSize="10">
              Transfers
            </text>

            <text
              x={chartWidth - 5}
              y="13"
              textAnchor="end"
              fill="#8C969F"
              fontSize="10"
            >
              Volume
            </text>
          </svg>
        </div>

        <p className="mt-1 text-[10px] text-[#74818B]">
          Illustrative activity data. Transfer counts and processed volume use
          separate visual scales.
        </p>
      </div>
    </section>
  );
}

// Main application

export default function Home() {
  const [activePage, setActivePage] = useState("Overview");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [headerPanel, setHeaderPanel] = useState<
    "search" | "notifications" | null
  >(null);
  const [headerSearch, setHeaderSearch] = useState("");
  const headerControlsRef = useRef<HTMLDivElement | null>(null);

  // Dashboard API state

  const [sources, setSources] = useState<ApiSource[]>([]);
  const [transfers, setTransfers] = useState<ApiTransfer[]>([]);
  const [integrityChecks, setIntegrityChecks] = useState<ApiIntegrityCheck[]>([]);

  const [isDashboardLoading, setIsDashboardLoading] = useState(true);
  const [dashboardError, setDashboardError] = useState("");

  // Load dashboard data from the backend

  useEffect(() => {
    let isActive = true;

    async function loadDashboard() {
      try {
        setDashboardError("");

        const [sourceData, transferData, integrityData] = await Promise.all([
          apiRequest<ApiSource[]>("/api/data-sources"),
          apiRequest<ApiTransfer[]>("/api/transfers"),
          apiRequest<ApiIntegrityCheck[]>("/api/integrity-checks"),
        ]);

        if (!isActive) return;

        setSources(sourceData);
        setTransfers(transferData);
        setIntegrityChecks(integrityData);
      } catch (error) {
        if (!isActive) return;

        setDashboardError(
          error instanceof Error
            ? error.message
            : "Could not load dashboard data."
        );
      } finally {
        if (isActive) {
          setIsDashboardLoading(false);
        }
      }
    }

    loadDashboard();

    return () => {
      isActive = false;
    };
  }, []);

  useEffect(() => {
    if (!headerPanel) return;

    function handleOutsideClick(event: MouseEvent) {
      if (
        headerControlsRef.current &&
        event.target instanceof Node &&
        !headerControlsRef.current.contains(event.target)
      ) {
        setHeaderPanel(null);
      }
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setHeaderPanel(null);
      }
    }

    document.addEventListener("mousedown", handleOutsideClick);
    window.addEventListener("keydown", handleEscape);

    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      window.removeEventListener("keydown", handleEscape);
    };
  }, [headerPanel]);

  // Calculate dashboard metrics from backend records

  const connectedSources = sources.filter(
    (source) => source.status === "Connected"
  ).length;

  const completedTransfers = transfers.filter(
    (transfer) => transfer.status === "Completed"
  ).length;

  const verifiedChecks = integrityChecks.filter(
    (check) => check.status === "Verified"
  ).length;

  const integrityPercentage =
    integrityChecks.length > 0
      ? `${((verifiedChecks / integrityChecks.length) * 100).toFixed(1)}%`
      : "—";

  const deliveryPercentage =
    transfers.length > 0
      ? `${((completedTransfers / transfers.length) * 100).toFixed(1)}%`
      : "—";

  const metrics = [
    {
      label: "Connected sources",
      value: isDashboardLoading ? "..." : String(connectedSources),
      detail: "Currently connected endpoints",
      icon: Database,
    },
    {
      label: "Total transfers",
      value: isDashboardLoading ? "..." : String(transfers.length),
      detail: "Recorded across all data sources",
      icon: ArrowDownToLine,
    },
    {
      label: "Integrity verified",
      value: isDashboardLoading ? "..." : integrityPercentage,
      detail: "Successful checksum verification",
      icon: FileCheck2,
    },
    {
      label: "Delivery success",
      value: isDashboardLoading ? "..." : deliveryPercentage,
      detail: "Completed recorded transfers",
      icon: Activity,
    },
  ];

  const isDashboard = activePage === "Overview";
  const isDataSources = activePage === "Data Sources";
  const isDataPipeline = activePage === "Data Pipeline";
  const isTransfers = activePage === "Transfers";
  const isIntegrity = activePage === "Integrity";
  const isAgnesAI = activePage === "Agnes AI";
  const isSettings = activePage === "Settings";

  const attentionTransfers = transfers.filter(
    (transfer) =>
      transfer.status === "Attention" || transfer.status === "Failed"
  );
  const failedIntegrityChecks = integrityChecks.filter(
    (check) => check.status === "Failed"
  );
  const alertCount = attentionTransfers.length + failedIntegrityChecks.length;

  const trimmedHeaderSearch = headerSearch.trim().toLowerCase();
  const quickPages = [...navigation.map((item) => item.name), "Settings"];
  const matchingPages = quickPages.filter((name) =>
    trimmedHeaderSearch ? name.toLowerCase().includes(trimmedHeaderSearch) : true
  );
  const matchingSources = trimmedHeaderSearch
    ? sources
        .filter((source) =>
          source.name.toLowerCase().includes(trimmedHeaderSearch)
        )
        .slice(0, 3)
    : [];
  const matchingTransfers = trimmedHeaderSearch
    ? transfers
        .filter((transfer) =>
          transfer.file_name.toLowerCase().includes(trimmedHeaderSearch)
        )
        .slice(0, 3)
    : [];

  // Sort recent transfers by creation date

  const recentTransfers = [...transfers]
    .sort(
      (a, b) =>
        new Date(b.created_at).getTime() -
        new Date(a.created_at).getTime()
    )
    .slice(0, 4);

  return (
    <main className="min-h-screen bg-[#171B20] text-[#E0E5E8]">
      <div className="flex min-h-screen">
        {mobileMenuOpen && (
          <button
            aria-label="Close navigation"
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 z-40 bg-black/60 lg:hidden"
          />
        )}

        <aside
          className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-[#343D47] bg-[#1C2229] transition-transform duration-200 lg:static lg:translate-x-0 ${
            mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          <div className="flex h-20 items-center justify-between border-b border-[#343D47] px-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#343D47]">
                <RadioTower size={21} className="text-[#D5DEE4]" />
              </div>

              <div>
                <h1 className="text-lg font-semibold tracking-wide">
                  LinkerO
                </h1>

                <p className="text-[10px] tracking-[0.16em] text-[#8C969F]">
                  DATA INTEROPERABILITY
                </p>
              </div>
            </div>

            <button
              onClick={() => setMobileMenuOpen(false)}
              className="text-[#9AA5AE] lg:hidden"
              aria-label="Close menu"
            >
              <X size={20} />
            </button>
          </div>

          <div className="flex-1 px-4 py-6">
            <p className="mb-4 px-3 text-[10px] font-semibold tracking-[0.18em] text-[#74818B]">
              WORKSPACE
            </p>

            <nav className="space-y-1">
              {navigation.map((item) => {
                const Icon = item.icon;
                const isActive = activePage === item.name;

                return (
                  <button
                    key={item.name}
                    type="button"
                    aria-current={isActive ? "page" : undefined}
                    onClick={() => {
                      setActivePage(item.name);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-3 text-sm transition focus:outline-none focus-visible:ring-1 focus-visible:ring-[#718596] ${
                      isActive
                        ? "border border-[#48535E] bg-[#343D47] text-[#E0E5E8]"
                        : "border border-transparent text-[#9AA5AE] hover:bg-[#29323B] hover:text-[#E0E5E8]"
                    }`}
                  >
                    <Icon size={18} />
                    <span>{item.name}</span>

                    {item.name === "Agnes AI" && (
                      <span className="ml-auto rounded-full border border-[#596570] px-2 py-0.5 text-[9px] text-[#BBC3C9]">
                        AI
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="mt-auto border-t border-[#343D47] p-4">
            <button
              type="button"
              aria-current={activePage === "Settings" ? "page" : undefined}
              onClick={() => {
                setActivePage("Settings");
                setMobileMenuOpen(false);
              }}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-3 text-sm transition focus:outline-none focus-visible:ring-1 focus-visible:ring-[#718596] ${
                activePage === "Settings"
                  ? "border border-[#48535E] bg-[#343D47] text-[#E0E5E8]"
                  : "border border-transparent text-[#9AA5AE] hover:bg-[#29323B] hover:text-[#E0E5E8]"
              }`}
            >
              <Settings size={18} />
              Settings
            </button>

            <div className="mt-4 flex items-center gap-3 rounded-xl bg-[#222830] p-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#48535E] text-sm font-semibold">
                SD
              </div>

              <div className="min-w-0">
                <p className="truncate text-sm font-medium">
                  {ORGANIZATION_NAME}
                </p>

                <p className="text-xs text-[#8C969F]">
                  {WORKSPACE_LABEL}
                </p>
              </div>
            </div>
          </div>
        </aside>

        <section className="min-w-0 flex-1">
          <header className="flex h-20 items-center justify-between border-b border-[#343D47] px-5 sm:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className={`relative z-30 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[#BBC3C9] hover:bg-[#29323B] active:bg-[#343D47] lg:hidden ${
                  mobileMenuOpen ? "pointer-events-none opacity-0" : ""
                }`}
                aria-label="Open navigation"
                aria-expanded={mobileMenuOpen}
              >
                <Menu size={24} />
              </button>

              <div className="min-w-0">
                <h2 className="truncate text-lg font-semibold">
                  {isDashboard ? ORGANIZATION_NAME : activePage}
                </h2>

                <p className="hidden text-xs text-[#8C969F] sm:block">
                  {isDashboard ? WORKSPACE_LABEL : ORGANIZATION_NAME}
                </p>
              </div>
            </div>

            <div ref={headerControlsRef} className="relative flex items-center gap-3">
              <div className="hidden items-center gap-2 rounded-full border border-[#48535E] bg-[#222830] px-3 py-2 sm:flex">
                <span className="h-2 w-2 rounded-full bg-[#91AD9B]" />

                <span className="text-xs text-[#BBC3C9]">
                  Simulation mode
                </span>

                <ChevronDown size={13} className="text-[#8C969F]" />
              </div>

              <button
                type="button"
                aria-label="Search"
                aria-expanded={headerPanel === "search"}
                onClick={() =>
                  setHeaderPanel((current) =>
                    current === "search" ? null : "search"
                  )
                }
                className={`rounded-lg p-2 transition ${
                  headerPanel === "search"
                    ? "bg-[#343D47] text-[#E0E5E8]"
                    : "text-[#9AA5AE] hover:bg-[#29323B]"
                }`}
              >
                <Search size={19} />
              </button>

              <button
                type="button"
                aria-label="Notifications"
                aria-expanded={headerPanel === "notifications"}
                onClick={() =>
                  setHeaderPanel((current) =>
                    current === "notifications" ? null : "notifications"
                  )
                }
                className={`relative rounded-lg p-2 transition ${
                  headerPanel === "notifications"
                    ? "bg-[#343D47] text-[#E0E5E8]"
                    : "text-[#9AA5AE] hover:bg-[#29323B]"
                }`}
              >
                <Bell size={19} />
                {alertCount > 0 && (
                  <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[#C58F83]" />
                )}
              </button>

              {headerPanel === "search" && (
                <div className="absolute right-0 top-14 z-40 w-72 rounded-xl border border-[#48535E] bg-[#222830] p-3 shadow-2xl sm:w-80">
                  <input
                    type="text"
                    value={headerSearch}
                    onChange={(event) => setHeaderSearch(event.target.value)}
                    placeholder="Jump to page, source, or file..."
                    autoFocus
                    className="w-full rounded-lg border border-[#343D47] bg-[#1C2229] px-3 py-2 text-xs text-[#E0E5E8] outline-none placeholder:text-[#74818B] focus:border-[#91AFC4]"
                  />

                  <div className="mt-3 space-y-2">
                    <p className="px-1 text-[10px] font-semibold tracking-[0.14em] text-[#74818B]">
                      WORKSPACE PAGES
                    </p>
                    <div className="space-y-1">
                      {matchingPages.map((pageName) => (
                        <button
                          key={pageName}
                          type="button"
                          onClick={() => {
                            setActivePage(pageName);
                            setHeaderPanel(null);
                            setHeaderSearch("");
                          }}
                          className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs text-[#BBC3C9] transition hover:bg-[#29323B] hover:text-[#E0E5E8]"
                        >
                          <span>{pageName}</span>
                          <ArrowUpRight size={13} className="text-[#74818B]" />
                        </button>
                      ))}
                      {matchingPages.length === 0 && (
                        <p className="px-2 py-1 text-xs text-[#74818B]">
                          No matching pages
                        </p>
                      )}
                    </div>

                    {matchingSources.length > 0 && (
                      <>
                        <p className="px-1 pt-1 text-[10px] font-semibold tracking-[0.14em] text-[#74818B]">
                          DATA SOURCES
                        </p>
                        {matchingSources.map((source) => (
                          <button
                            key={`src-${source.id}`}
                            type="button"
                            onClick={() => {
                              setActivePage("Data Sources");
                              setHeaderPanel(null);
                              setHeaderSearch("");
                            }}
                            className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs text-[#BBC3C9] hover:bg-[#29323B]"
                          >
                            <span className="truncate">{source.name}</span>
                            <span className="text-[10px] text-[#8C969F]">
                              {source.status}
                            </span>
                          </button>
                        ))}
                      </>
                    )}

                    {matchingTransfers.length > 0 && (
                      <>
                        <p className="px-1 pt-1 text-[10px] font-semibold tracking-[0.14em] text-[#74818B]">
                          TRANSFERS
                        </p>
                        {matchingTransfers.map((transfer) => (
                          <button
                            key={`tr-${transfer.id}`}
                            type="button"
                            onClick={() => {
                              setActivePage("Transfers");
                              setHeaderPanel(null);
                              setHeaderSearch("");
                            }}
                            className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs text-[#BBC3C9] hover:bg-[#29323B]"
                          >
                            <span className="truncate">
                              {transfer.file_name}
                            </span>
                            <span className="text-[10px] text-[#8C969F]">
                              {transfer.status}
                            </span>
                          </button>
                        ))}
                      </>
                    )}
                  </div>
                </div>
              )}

              {headerPanel === "notifications" && (
                <div className="absolute right-0 top-14 z-40 w-72 rounded-xl border border-[#48535E] bg-[#222830] p-4 shadow-2xl sm:w-80">
                  <div className="flex items-center justify-between border-b border-[#343D47] pb-2.5">
                    <p className="text-xs font-semibold text-[#E0E5E8]">
                      Workspace Notifications
                    </p>
                    <span className="text-[10px] text-[#8C969F]">
                      {alertCount === 0 ? "Nominal" : `${alertCount} alert(s)`}
                    </span>
                  </div>

                  <div className="mt-3 space-y-2.5 text-xs">
                    <div className="rounded-lg border border-[#343D47] bg-[#1C2229] p-2.5">
                      <p className="font-medium text-[#BBC3C9]">
                        Backend API Status
                      </p>
                      <p className="mt-1 text-[11px] text-[#8C969F]">
                        {dashboardError
                          ? `Connection issue: ${dashboardError}`
                          : `Connected · ${sources.length} source(s), ${transfers.length} transfer(s)`}
                      </p>
                    </div>

                    {alertCount === 0 ? (
                      <p className="py-1 text-center text-[11px] text-[#8C969F]">
                        All systems nominal — no active transfer or integrity
                        alerts.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {attentionTransfers.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setActivePage("Transfers");
                              setHeaderPanel(null);
                            }}
                            className="flex w-full items-center justify-between rounded-lg border border-[#75534F]/50 bg-[#75534F]/10 px-3 py-2 text-left text-[11px] text-[#D5A39B] hover:bg-[#75534F]/20"
                          >
                            <span>
                              {attentionTransfers.length} transfer(s) need
                              attention
                            </span>
                            <ArrowUpRight size={13} />
                          </button>
                        )}
                        {failedIntegrityChecks.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setActivePage("Integrity");
                              setHeaderPanel(null);
                            }}
                            className="flex w-full items-center justify-between rounded-lg border border-[#75534F]/50 bg-[#75534F]/10 px-3 py-2 text-left text-[11px] text-[#D5A39B] hover:bg-[#75534F]/20"
                          >
                            <span>
                              {failedIntegrityChecks.length} failed integrity
                              check(s)
                            </span>
                            <ArrowUpRight size={13} />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </header>

          <div className="mx-auto max-w-[1500px] space-y-8 p-5 sm:p-8">
            {isDataSources ? (
              <DataSources />
            ) : isDataPipeline ? (
              <DataPipeline />
            ) : isTransfers ? (
              <Transfers />
            ) : isIntegrity ? (
              <Integrity />
            ) : isAgnesAI ? (
              <AgnesAI />
            ) : isSettings ? (
              <div className="space-y-8">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                  <div>
                    <p className="mb-2 text-xs font-medium tracking-[0.18em] text-[#8C969F]">
                      WORKSPACE CONFIGURATION
                    </p>
                    <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                      Settings
                    </h1>
                    <p className="mt-2 text-sm text-[#8C969F]">
                      Review workspace configuration and connection details for{" "}
                      {ORGANIZATION_NAME}.
                    </p>
                  </div>

                  <div className="flex items-center gap-2 text-xs text-[#8C969F]">
                    <Clock3 size={14} />
                    Demonstration workspace
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                  <section className="rounded-xl border border-[#343D47] bg-[#222830] p-5">
                    <h2 className="font-semibold">Workspace Profile</h2>
                    <p className="mt-1 text-xs text-[#8C969F]">
                      Read-only organization details for the current
                      environment.
                    </p>

                    <div className="mt-4 space-y-3 text-sm">
                      <div className="flex items-center justify-between rounded-lg border border-[#343D47] bg-[#1C2229] px-4 py-3">
                        <span className="text-xs text-[#8C969F]">
                          Organization
                        </span>
                        <span className="font-medium text-[#E0E5E8]">
                          {ORGANIZATION_NAME}
                        </span>
                      </div>

                      <div className="flex items-center justify-between rounded-lg border border-[#343D47] bg-[#1C2229] px-4 py-3">
                        <span className="text-xs text-[#8C969F]">
                          Workspace
                        </span>
                        <span className="font-medium text-[#E0E5E8]">
                          {WORKSPACE_LABEL}
                        </span>
                      </div>

                      <div className="flex items-center justify-between rounded-lg border border-[#343D47] bg-[#1C2229] px-4 py-3">
                        <span className="text-xs text-[#8C969F]">
                          Operating Mode
                        </span>
                        <span className="inline-flex items-center gap-2 text-xs font-medium text-[#91AD9B]">
                          <span className="h-2 w-2 rounded-full bg-[#91AD9B]" />
                          Simulation mode
                        </span>
                      </div>
                    </div>
                  </section>

                  <section className="rounded-xl border border-[#343D47] bg-[#222830] p-5">
                    <h2 className="font-semibold">Backend Connection</h2>
                    <p className="mt-1 text-xs text-[#8C969F]">
                      Active API endpoint configured for this frontend build.
                    </p>

                    <div className="mt-4 space-y-3 text-sm">
                      <div className="flex items-center justify-between gap-3 rounded-lg border border-[#343D47] bg-[#1C2229] px-4 py-3">
                        <span className="shrink-0 text-xs text-[#8C969F]">
                          API Base URL
                        </span>
                        <span className="truncate font-mono text-xs text-[#BBC3C9]">
                          {process.env.NEXT_PUBLIC_API_URL ||
                            "http://localhost:8000"}
                        </span>
                      </div>

                      <div className="flex items-center justify-between rounded-lg border border-[#343D47] bg-[#1C2229] px-4 py-3">
                        <span className="text-xs text-[#8C969F]">Status</span>
                        <span
                          className={`text-xs font-medium ${
                            dashboardError
                              ? "text-[#D5A39B]"
                              : isDashboardLoading
                                ? "text-[#C4AD83]"
                                : "text-[#91AD9B]"
                          }`}
                        >
                          {dashboardError
                            ? "Connection error"
                            : isDashboardLoading
                              ? "Checking..."
                              : "Connected"}
                        </span>
                      </div>

                      <div className="flex items-center justify-between rounded-lg border border-[#343D47] bg-[#1C2229] px-4 py-3">
                        <span className="text-xs text-[#8C969F]">
                          Synced Records
                        </span>
                        <span className="text-xs text-[#BBC3C9]">
                          {sources.length} sources · {transfers.length}{" "}
                          transfers · {integrityChecks.length} checks
                        </span>
                      </div>
                    </div>
                  </section>
                </div>

                <section className="rounded-xl border border-[#343D47] bg-[#222830] p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-semibold">
                        Workspace Preferences & Integrations
                      </h2>
                      <p className="mt-1 text-xs text-[#8C969F]">
                        Persistent workspace settings are unavailable in this
                        demonstration build and coming soon.
                      </p>
                    </div>
                    <span className="rounded-full border border-[#596570] bg-[#1C2229] px-3 py-1 text-[11px] text-[#C4AD83]">
                      Coming soon
                    </span>
                  </div>

                  <div className="mt-4 divide-y divide-[#343D47]">
                    {[
                      {
                        title: "Transfer Retention Policy",
                        description:
                          "Configure automatic archival windows for completed satellite transfers.",
                        status: "Unavailable",
                      },
                      {
                        title: "Automated Integrity Alerts",
                        description:
                          "Send webhook or email notifications when SHA-256 verification fails.",
                        status: "Coming soon",
                      },
                      {
                        title: "Team Access & SSO",
                        description:
                          "Manage operator roles and identity provider integration.",
                        status: "Unavailable",
                      },
                    ].map((item) => (
                      <div
                        key={item.title}
                        className="flex flex-col justify-between gap-3 py-4 first:pt-2 last:pb-0 sm:flex-row sm:items-center"
                      >
                        <div>
                          <p className="text-sm font-medium text-[#E0E5E8]">
                            {item.title}
                          </p>
                          <p className="mt-1 text-xs text-[#8C969F]">
                            {item.description}
                          </p>
                        </div>

                        <button
                          type="button"
                          disabled
                          className="w-fit shrink-0 cursor-not-allowed rounded-lg border border-[#343D47] bg-[#1C2229] px-3 py-1.5 text-xs text-[#74818B] opacity-70"
                        >
                          {item.status}
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            ) : (
              <>
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                  <div>
                    <p className="mb-2 text-xs font-medium tracking-[0.18em] text-[#8C969F]">
                      {isDashboard ? "ORGANIZATION WORKSPACE" : "WORKSPACE"}
                    </p>

                    <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                      {isDashboard ? ORGANIZATION_NAME : activePage}
                    </h1>

                    <p className="mt-2 text-sm text-[#8C969F]">
                      {isDashboard
                        ? WORKSPACE_LABEL
                        : `Manage ${activePage.toLowerCase()} for ${ORGANIZATION_NAME}.`}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 text-xs text-[#8C969F]">
                    <Clock3 size={14} />
                    Demonstration workspace
                  </div>
                </div>

                {dashboardError && (
                  <div className="rounded-lg border border-[#75534F] bg-[#75534F]/15 px-4 py-3">
                    <p className="text-sm text-[#D5A39B]">
                      Dashboard data could not be loaded: {dashboardError}
                    </p>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  {metrics.map((metric) => {
                    const Icon = metric.icon;

                    return (
                      <div
                        key={metric.label}
                        className="rounded-xl border border-[#343D47] bg-[#222830] p-5 transition hover:border-[#596570]"
                      >
                        <div className="flex items-center justify-between">
                          <p className="text-sm text-[#A3ADB6]">
                            {metric.label}
                          </p>

                          <div className="rounded-lg bg-[#343D47] p-2">
                            <Icon size={18} className="text-[#BBC3C9]" />
                          </div>
                        </div>

                        <p className="mt-5 text-3xl font-semibold tracking-tight">
                          {metric.value}
                        </p>

                        <p className="mt-2 text-xs text-[#7D8993]">
                          {metric.detail}
                        </p>
                      </div>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-5">
                  <div className="min-w-0 xl:col-span-3">
                    <ActivityChart />
                  </div>

                  <div className="min-w-0 rounded-xl border border-[#343D47] bg-[#222830] xl:col-span-2">
                    <div className="flex items-center justify-between border-b border-[#343D47] px-5 py-5">
                      <div>
                        <h3 className="font-semibold">Recent transfers</h3>

                        <p className="mt-1 text-xs text-[#8C969F]">
                          Latest activity across your data sources
                        </p>
                      </div>

                      <button
                        onClick={() => setActivePage("Transfers")}
                        className="flex items-center gap-1 text-xs text-[#BBC3C9] hover:text-white"
                      >
                        View all
                        <ArrowUpRight size={14} />
                      </button>
                    </div>

                    <div className="divide-y divide-[#343D47]">
                      {isDashboardLoading ? (
                        <p className="px-5 py-8 text-center text-sm text-[#8C969F]">
                          Loading recent transfers...
                        </p>
                      ) : recentTransfers.length === 0 ? (
                        <p className="px-5 py-8 text-center text-sm text-[#8C969F]">
                          No transfers have been recorded yet.
                        </p>
                      ) : (
                        recentTransfers.map((transfer) => (
                          <div key={transfer.id} className="px-5 py-5">
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex min-w-0 items-center gap-3">
                                <div className="rounded-lg bg-[#343D47] p-2.5">
                                  <ArrowDownToLine
                                    size={17}
                                    className="text-[#BBC3C9]"
                                  />
                                </div>

                                <div className="min-w-0">
                                  <p className="truncate text-sm font-medium">
                                    {transfer.source_name ||
                                      transfer.destination}
                                  </p>

                                  <p className="mt-1 truncate text-xs text-[#8C969F]">
                                    {transfer.file_name}
                                  </p>

                                  <p className="mt-1 text-[11px] text-[#74818B]">
                                    {formatFileSize(transfer.size_bytes)}
                                  </p>
                                </div>
                              </div>

                              <div className="flex shrink-0 items-center gap-1.5">
                                {transfer.status === "Completed" ? (
                                  <CheckCircle2
                                    size={14}
                                    className="text-[#91AD9B]"
                                  />
                                ) : (
                                  <Activity
                                    size={14}
                                    className="text-[#BBC3C9]"
                                  />
                                )}

                                <span className="text-[11px] text-[#A3ADB6]">
                                  {transfer.status}
                                </span>
                              </div>
                            </div>

                            <p className="mt-3 text-[10px] text-[#74818B]">
                              {new Date(
                                transfer.created_at
                              ).toLocaleString()}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-col gap-2 rounded-xl border border-[#343D47] bg-[#1C2229] p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-3">
                    <Network
                      size={17}
                      className="shrink-0 text-[#BBC3C9]"
                    />

                    <div>
                      <p className="text-sm font-medium">
                        {ORGANIZATION_NAME}
                      </p>

                      <p className="text-xs text-[#8C969F]">
                        {WORKSPACE_LABEL}
                      </p>
                    </div>
                  </div>

                  <p className="text-[11px] text-[#74818B]">
                    Sample organization · Demonstration environment
                  </p>
                </div>
              </>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
