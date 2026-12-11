
"use client";
import { apiRequest } from "@/lib/api";

import { useEffect, useMemo, useState } from "react";
import {
  Search,
  Plus,
  Satellite,
  RadioTower,
  Cloud,
  MoreHorizontal,
  CheckCircle2,
  AlertCircle,
  XCircle,
  RefreshCw,
  Database,
  X,
} from "lucide-react";

type Source = {
  id: number;
  name: string;
  type: "Satellite" | "Ground Station" | "External API";
  location: string;
  status: "Connected" | "Disconnected" | "Attention";
  lastSync: string;
  icon: typeof Satellite;
};

type ApiSource = {
  id: number;
  name: string;
  source_type: string;
  endpoint: string | null;
  status: "Connected" | "Disconnected" | "Attention";
  created_at: string;
};

function mapApiSource(source: ApiSource): Source {
  const type =
    source.source_type === "Ground Station"
      ? "Ground Station"
      : source.source_type === "External API"
        ? "External API"
        : "Satellite";

  const Icon =
    type === "Satellite"
      ? Satellite
      : type === "Ground Station"
        ? RadioTower
        : Cloud;

  const createdAtIso = source.created_at.includes("T")
    ? source.created_at
    : `${source.created_at.replace(" ", "T")}Z`;

  return {
    id: source.id,
    name: source.name,
    type,
    location: source.endpoint || "No endpoint provided",
    status: source.status,
    lastSync: new Date(createdAtIso).toLocaleString(),
    icon: Icon,
  };
}

const filters = ["All sources", "Connected", "Disconnected", "Attention"];

export default function DataSources() {
  const [sources, setSources] = useState<Source[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [apiError, setApiError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All sources");
  const [showAddForm, setShowAddForm] = useState(false);
  const [activeMenuId, setActiveMenuId] = useState<number | null>(null);
  const [sourceToRemove, setSourceToRemove] = useState<Source | null>(null);
  const [newName, setNewName] = useState("");
  const [newType, setNewType] = useState<Source["type"]>("Satellite");
  const [newLocation, setNewLocation] = useState("");
  const [formError, setFormError] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [updatingSourceId, setUpdatingSourceId] = useState<number | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [successMessage, setSuccessMessage] = useState("");

  useEffect(() => {
    let isActive = true;

    async function loadSources() {
      try {
        const data = await apiRequest<ApiSource[]>("/api/data-sources");

        if (!isActive) return;

        setApiError("");
        setSources(data.map(mapApiSource));
      } catch (error) {
        if (!isActive) return;

        setApiError(
          error instanceof Error
            ? error.message
            : "Could not load data sources."
        );
      } finally {
        if (isActive) {
          setIsLoading(false);
        }
      }
    }

    loadSources();

    return () => {
      isActive = false;
    };
  }, []);


  useEffect(() => {
    if (!showAddForm) return;

    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape" && !isSubmitting) {
        setShowAddForm(false);
        setFormError("");
      }
    }

    window.addEventListener("keydown", handleEscape);

    return () => {
      window.removeEventListener("keydown", handleEscape);
    };
  }, [showAddForm, isSubmitting]);


  useEffect(() => {
    if (!successMessage) return;

    const timer = setTimeout(() => {
      setSuccessMessage("");
    }, 3000);

    return () => clearTimeout(timer);
  }, [successMessage]);


  useEffect(() => {
    if (activeMenuId === null) return;

    function handleOutsideClick(event: MouseEvent) {
      if (
        event.target instanceof Element &&
        !event.target.closest("[data-source-menu]")
      ) {
        setActiveMenuId(null);
      }
    }

    document.addEventListener("mousedown", handleOutsideClick);

    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
    };
  }, [activeMenuId]);




  const connected = sources.filter(
    (source) => source.status === "Connected"
  ).length;

  const disconnected = sources.filter(
    (source) => source.status === "Disconnected"
  ).length;

  const attention = sources.filter(
    (source) => source.status === "Attention"
  ).length;

  const filteredSources = useMemo(() => {
    return sources.filter((source) => {
      const matchesSearch =
        source.name.toLowerCase().includes(search.toLowerCase()) ||
        source.location.toLowerCase().includes(search.toLowerCase());

      const matchesFilter =
        filter === "All sources" || source.status === filter;

      return matchesSearch && matchesFilter;
    });
  }, [sources, search, filter]);


  async function addSource(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isSubmitting) return;

    const trimmedName = newName.trim();
    const trimmedLocation = newLocation.trim();

    if (!trimmedName || !trimmedLocation) {
      setFormError("Please fill in all the required fields.");
      return;
    }

    const duplicate = sources.some(
      (source) =>
        source.name.toLowerCase() === trimmedName.toLowerCase()
    );

    if (duplicate) {
      setFormError("A data source with this name already exists.");
      return;
    }

    try {
      setIsSubmitting(true);
      setFormError("");
      setApiError("");

      const createdSource = await apiRequest<ApiSource>(
        "/api/data-sources",
        {
          method: "POST",
          body: JSON.stringify({
            name: trimmedName,
            source_type: newType,
            endpoint: trimmedLocation,
          }),
        }
      );

      setSources((current) => [mapApiSource(createdSource), ...current]);
      setSuccessMessage(`${createdSource.name} was added successfully.`);

      setNewName("");
      setNewLocation("");
      setNewType("Satellite");
      setShowAddForm(false);
      setFilter("All sources");
      setSearch("");
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : "Could not add data source."
      );
    } finally {
      setIsSubmitting(false);
    }
  }


  async function updateSourceStatus(
    id: number,
    nextStatus: "Connected" | "Disconnected"
  ) {
    if (updatingSourceId !== null) return;

    const source = sources.find((item) => item.id === id);
    if (!source) return;

    try {
      setUpdatingSourceId(id);
      setApiError("");

      const updatedSource = await apiRequest<ApiSource>(
        `/api/data-sources/${id}/status`,
        {
          method: "PATCH",
          body: JSON.stringify({
            status: nextStatus,
          }),
        }
      );

      const mapped = mapApiSource(updatedSource);
      setSources((current) =>
        current.map((item) => (item.id === id ? mapped : item))
      );

      setSuccessMessage(
        nextStatus === "Connected"
          ? `${updatedSource.name} was reconnected successfully.`
          : `${updatedSource.name} was disconnected successfully.`
      );
      setActiveMenuId(null);
    } catch (error) {
      setApiError(
        error instanceof Error
          ? error.message
          : "Could not update data source status."
      );
    } finally {
      setUpdatingSourceId(null);
    }
  }


  async function removeSource() {
    if (!sourceToRemove || isDeleting) return;

    const target = sourceToRemove;

    try {
      setIsDeleting(true);
      setDeleteError("");
      setApiError("");

      await apiRequest<{ message: string; id: number }>(
        `/api/data-sources/${target.id}`,
        {
          method: "DELETE",
        }
      );

      setSources((current) =>
        current.filter((item) => item.id !== target.id)
      );
      setSourceToRemove(null);
      setActiveMenuId(null);
      setSuccessMessage(`${target.name} was removed successfully.`);
    } catch (error) {
      setDeleteError(
        error instanceof Error
          ? error.message
          : "Could not remove data source."
      );
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <div className="space-y-7">
      {/* Page introduction */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="mb-2 text-xs font-medium tracking-[0.18em] text-[#8C969F]">
            DATA MANAGEMENT
          </p>
          <h2 className="text-2xl font-semibold sm:text-3xl">
            Data Sources
          </h2>
          <p className="mt-2 max-w-xl text-sm text-[#8C969F]">
            Connect and manage the systems that send mission data into your
            workspace.
          </p>
        </div>

        <button
          onClick={() => setShowAddForm(true)}
          className="flex items-center justify-center gap-2 rounded-lg bg-[#AEBBB3] px-4 py-3 text-sm font-semibold text-[#171B20] transition hover:bg-[#C2CEC6]"
        >
          <Plus size={17} />
          Add data source
        </button>
      </div>





      {apiError && (
        <div className="rounded-lg border border-[#75534F] bg-[#75534F]/15 px-4 py-3 text-sm text-[#D5A39B]">
          {apiError}
        </div>
      )}

      {isLoading && (
        <p className="text-sm text-[#8C969F]">
          Loading data sources...
        </p>
      )}

      {/* Highlighted source summary */}
      <div className="grid grid-cols-2 xl:grid-cols-4 overflow-hidden rounded-xl border border-[#48535E] bg-[#29323B] shadow-sm">
        <SummaryItem
          label="Total sources"
          value={sources.length}
          icon={Database}
          accent="text-[#BBC3C9]"
        />
        <SummaryItem
          label="Connected"
          value={connected}
          icon={CheckCircle2}
          accent="text-[#A8C2B0]"
        />
        <SummaryItem
          label="Disconnected"
          value={disconnected}
          icon={XCircle}
          accent="text-[#D5A39B]"
        />
        <SummaryItem
          label="Needs attention"
          value={attention}
          icon={AlertCircle}
          accent="text-[#D5BD91]"
        />
      </div>

      {successMessage && (
        <div className="flex items-center gap-3 rounded-lg border border-[#526B5C] bg-[#526B5C]/15 px-4 py-3">
          <CheckCircle2 size={18} className="shrink-0 text-[#A8C2B0]" />
          <p className="text-sm text-[#A8C2B0]">
            {successMessage}
          </p>
          <button
            onClick={() => setSuccessMessage("")}
            className="ml-auto text-[#A8C2B0] hover:text-white"
            aria-label="Dismiss message"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* Source list */}
      <section className="overflow-hidden rounded-xl border border-[#343D47] bg-[#222830]">
        <div className="border-b border-[#343D47] p-5">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
            <div>
              <h3 className="font-semibold">Your connected systems</h3>
              <p className="mt-1 text-xs text-[#8C969F]">
                Monitor the availability of your data endpoints.
              </p>
            </div>

            <div className="relative w-full lg:max-w-xs">
              <Search
                size={17}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-[#74818B]"
              />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search data sources..."
                className="w-full rounded-lg border border-[#48535E] bg-[#1C2229] py-2.5 pl-10 pr-3 text-sm text-[#E0E5E8] outline-none placeholder:text-[#74818B] focus:border-[#91AFC4]"
              />
            </div>
          </div>

          <div className="mt-5 flex gap-2 overflow-x-auto pb-1">
            {filters.map((item) => (
              <button
                key={item}
                onClick={() => setFilter(item)}
                className={`shrink-0 rounded-lg px-3 py-2 text-xs transition ${filter === item
                  ? "bg-[#48535E] text-white"
                  : "border border-[#343D47] text-[#9AA5AE] hover:bg-[#29323B]"
                  }`}
              >
                {item}
              </button>
            ))}
          </div>
        </div>

        <div className="divide-y divide-[#343D47]">
          {filteredSources.map((source) => {
            const Icon = source.icon;

            return (
              <div
                key={source.id}
                className="flex flex-col gap-4 p-5 transition hover:bg-[#29323B]/50 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 items-center gap-4">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#343D47]">
                    <Icon size={21} className="text-[#BBC3C9]" />
                  </div>

                  <div className="min-w-0">
                    <h4 className="truncate text-sm font-medium">
                      {source.name}
                    </h4>
                    <p className="mt-1 text-xs text-[#8C969F]">
                      {source.type} · {source.location}
                    </p>
                    <p className="mt-1 text-[11px] text-[#74818B]">
                      Last synchronized: {source.lastSync}
                    </p>
                  </div>
                </div>


                <div className="flex items-center justify-between gap-3 sm:justify-end">
                  <Status status={source.status} />


                  <div className="flex items-center gap-2">
                    {source.status !== "Connected" && (
                      <button
                        type="button"
                        onClick={() => updateSourceStatus(source.id, "Connected")}
                        disabled={updatingSourceId !== null}
                        className="flex items-center gap-2 rounded-lg border border-[#48535E] px-3 py-2 text-xs text-[#BBC3C9] hover:bg-[#343D47] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <RefreshCw
                          size={13}
                          className={updatingSourceId === source.id ? "animate-spin" : ""}
                        />
                        {updatingSourceId === source.id ? "Reconnecting..." : "Reconnect"}
                      </button>
                    )}

                    <div className="relative" data-source-menu>
                      <button
                        type="button"
                        aria-label={`More options for ${source.name}`}
                        aria-expanded={activeMenuId === source.id}
                        disabled={updatingSourceId === source.id}
                        onClick={() =>
                          setActiveMenuId((current) =>
                            current === source.id ? null : source.id
                          )
                        }
                        className="rounded-lg p-2 text-[#74818B] hover:bg-[#343D47] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <MoreHorizontal size={19} />
                      </button>

                      {activeMenuId === source.id && (
                        <div className="absolute bottom-full right-0 z-30 mb-2 w-48 overflow-hidden rounded-lg border border-[#48535E] bg-[#222830] py-1 shadow-xl">
                          {source.status === "Connected" && (
                            <>
                              <button
                                type="button"
                                disabled={updatingSourceId !== null}
                                onClick={() => updateSourceStatus(source.id, "Disconnected")}
                                className="w-full px-4 py-2.5 text-left text-xs text-[#BBC3C9] transition hover:bg-[#343D47] disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                {updatingSourceId === source.id ? "Disconnecting..." : "Disconnect source"}
                              </button>
                              <div className="border-t border-[#343D47]" />
                            </>
                          )}

                          <button
                            type="button"
                            disabled={updatingSourceId !== null}
                            onClick={() => {
                              setDeleteError("");
                              setSourceToRemove(source);
                              setActiveMenuId(null);
                            }}
                            className="w-full px-4 py-2.5 text-left text-xs text-[#D5A39B] transition hover:bg-[#75534F]/20 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            Remove source
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                </div>

              </div>
            );
          })}


          {!isLoading && filteredSources.length === 0 && (
            <div className="px-5 py-14 text-center">
              <Database
                size={30}
                className="mx-auto text-[#74818B]"
              />

              {sources.length === 0 ? (
                <>
                  <p className="mt-3 text-sm font-medium">
                    No data sources yet
                  </p>

                  <p className="mt-1 text-xs text-[#8C969F]">
                    Add your first data source to start managing mission data.
                  </p>

                  <button
                    type="button"
                    onClick={() => setShowAddForm(true)}
                    className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#AEBBB3] px-4 py-2.5 text-xs font-semibold text-[#171B20] transition hover:bg-[#C2CEC6]"
                  >
                    <Plus size={15} />
                    Add data source
                  </button>
                </>
              ) : (
                <>
                  <p className="mt-3 text-sm font-medium">
                    No matching data sources
                  </p>

                  <p className="mt-1 text-xs text-[#8C969F]">
                    Try changing your search or selected filter.
                  </p>

                  <button
                    type="button"
                    onClick={() => {
                      setSearch("");
                      setFilter("All sources");
                    }}
                    className="mt-5 rounded-lg border border-[#48535E] px-4 py-2.5 text-xs text-[#BBC3C9] transition hover:bg-[#343D47]"
                  >
                    Clear search and filters
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        <div className="border-t border-[#343D47] px-5 py-4">
          <p className="text-xs text-[#74818B]">
            Showing {filteredSources.length} of {sources.length} data sources
            · Demonstration data
          </p>
        </div>
      </section>

      {/* Add source modal */}
      {showAddForm && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4"
          onClick={() => {
            if (!isSubmitting) {
              setShowAddForm(false);
              setFormError("");
            }
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#48535E] bg-[#222830] p-6 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-source-title"
          >
            <div className="mb-6 flex items-center justify-between">
              <div>
                <h3 id="add-source-title" className="text-lg font-semibold">
                  Add data source
                </h3>
                <p className="mt-1 text-xs text-[#8C969F]">
                  Register a source in your LinkerO workspace.
                </p>
              </div>

              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  setShowAddForm(false);
                  setFormError("");
                }}
                aria-label="Close form"
                className="rounded-lg p-2 text-[#9AA5AE] hover:bg-[#343D47] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <X size={19} />
              </button>
            </div>

            <form onSubmit={addSource} className="space-y-4">
              {formError && (
                <p className="rounded-lg border border-[#75534F] bg-[#75534F]/15 px-3 py-2 text-xs text-[#D5A39B]">
                  {formError}
                </p>
              )}


              <div>
                <label className="mb-2 block text-xs text-[#BBC3C9]">
                  Source name
                </label>
                <input
                  required
                  disabled={isSubmitting}
                  value={newName}
                  onChange={(event) => setNewName(event.target.value)}
                  placeholder="e.g. Satellite Delta"
                  className="w-full rounded-lg border border-[#48535E] bg-[#1C2229] px-3 py-3 text-sm outline-none focus:border-[#91AFC4] disabled:opacity-60"
                />
              </div>

              <div>
                <label className="mb-2 block text-xs text-[#BBC3C9]">
                  Source type
                </label>
                <select
                  disabled={isSubmitting}
                  value={newType}
                  onChange={(event) =>
                    setNewType(event.target.value as Source["type"])
                  }
                  className="w-full rounded-lg border border-[#48535E] bg-[#1C2229] px-3 py-3 text-sm outline-none focus:border-[#91AFC4] disabled:opacity-60"
                >
                  <option>Satellite</option>
                  <option>Ground Station</option>
                  <option>External API</option>
                </select>
              </div>

              <div>
                <label className="mb-2 block text-xs text-[#BBC3C9]">
                  Location or endpoint
                </label>
                <input
                  required
                  disabled={isSubmitting}
                  value={newLocation}
                  onChange={(event) => setNewLocation(event.target.value)}
                  placeholder="e.g. Low Earth Orbit"
                  className="w-full rounded-lg border border-[#48535E] bg-[#1C2229] px-3 py-3 text-sm outline-none focus:border-[#91AFC4] disabled:opacity-60"
                />
              </div>

              <div className="flex gap-3 pt-3">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => {
                    setShowAddForm(false);
                    setFormError("");
                  }}
                  className="flex-1 rounded-lg border border-[#48535E] px-4 py-3 text-sm text-[#BBC3C9] hover:bg-[#343D47] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex-1 rounded-lg bg-[#AEBBB3] px-4 py-3 text-sm font-semibold text-[#171B20] hover:bg-[#C2CEC6] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isSubmitting ? "Adding..." : "Add source"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Remove source confirmation modal */}
      {sourceToRemove && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4"
          onClick={() => {
            if (!isDeleting) {
              setSourceToRemove(null);
              setDeleteError("");
            }
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#48535E] bg-[#222830] p-6 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="remove-source-title"
            aria-describedby="remove-source-description"
          >
            <div className="mb-5 flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#75534F]/20">
                  <AlertCircle size={22} className="text-[#D5A39B]" />
                </div>

                <div>
                  <h3
                    id="remove-source-title"
                    className="text-lg font-semibold"
                  >
                    Remove data source
                  </h3>
                  <p className="mt-1 text-xs text-[#8C969F]">
                    Confirm this action before continuing.
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={isDeleting}
                onClick={() => {
                  setSourceToRemove(null);
                  setDeleteError("");
                }}
                aria-label="Close confirmation"
                className="rounded-lg p-2 text-[#9AA5AE] hover:bg-[#343D47] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <X size={19} />
              </button>
            </div>

            {deleteError && (
              <p className="mb-4 rounded-lg border border-[#75534F] bg-[#75534F]/15 px-3 py-2 text-xs text-[#D5A39B]">
                {deleteError}
              </p>
            )}

            <p
              id="remove-source-description"
              className="text-sm leading-6 text-[#A3ADB6]"
            >
              Are you sure you want to remove{" "}
              <span className="font-semibold text-[#E0E5E8]">
                {sourceToRemove.name}
              </span>
              ? This source will be removed from your workspace. This action
              cannot be undone.
            </p>

            <div className="mt-7 flex gap-3">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => {
                  setSourceToRemove(null);
                  setDeleteError("");
                }}
                className="flex-1 rounded-lg border border-[#48535E] px-4 py-3 text-sm text-[#BBC3C9] transition hover:bg-[#343D47] disabled:cursor-not-allowed disabled:opacity-50"
              >
                Cancel
              </button>

              <button
                type="button"
                disabled={isDeleting}
                onClick={removeSource}
                className="flex-1 rounded-lg bg-[#75534F] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#89615B] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isDeleting ? "Removing..." : "Remove source"}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}



function SummaryItem({
  label,
  value,
  icon: Icon,
  accent,
}: {
  label: string;
  value: number;
  icon: typeof Database;
  accent: string;
}) {
  return (
    <div className="flex min-w-0 items-center gap-3 border-b border-[#48535E] px-4 py-4 last:border-b-0 sm:px-5 xl:border-b-0 xl:border-r xl:last:border-r-0">
      <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#1C2229] ${accent}`}>
        <Icon size={19} />
      </div>

      <div className="min-w-0">
        <p className="text-xs text-[#A3ADB6]">{label}</p>
        <p className={`mt-1 text-2xl font-semibold ${accent}`}>
          {value}
        </p>
      </div>
    </div>
  );
}



function Status({ status }: { status: Source["status"] }) {
  const styles = {
    Connected: "border-[#526B5C] bg-[#526B5C]/15 text-[#A8C2B0]",
    Disconnected: "border-[#75534F] bg-[#75534F]/15 text-[#D5A39B]",
    Attention: "border-[#806D4D] bg-[#806D4D]/15 text-[#D5BD91]",
  };

  const icons = {
    Connected: CheckCircle2,
    Disconnected: XCircle,
    Attention: AlertCircle,
  };

  const Icon = icons[status];

  return (
    <span
      className={`flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11px] ${styles[status]}`}
    >
      <Icon size={13} />
      {status}
    </span>
  );
}
