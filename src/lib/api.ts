
const API_BASE_URL =
    process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

function extractErrorMessage(data: unknown, status: number): string {
    if (data && typeof data === "object" && "detail" in data) {
        const detail = (data as { detail: unknown }).detail;

        if (typeof detail === "string" && detail.trim()) {
            return detail;
        }

        if (Array.isArray(detail)) {
            const messages = detail
                .map((item) =>
                    item && typeof item === "object" && "msg" in item
                        ? String((item as { msg: unknown }).msg)
                        : ""
                )
                .filter(Boolean);

            if (messages.length > 0) {
                return messages.join("; ");
            }
        }
    }

    return `API request failed: ${status}`;
}

export async function apiRequest<T>(
    endpoint: string,
    options: RequestInit = {}
): Promise<T> {
    const headers = new Headers(options.headers);
    const isFormData =
        typeof FormData !== "undefined" && options.body instanceof FormData;

    if (isFormData) {
        // Allow the browser to set the multipart/form-data boundary header.
        headers.delete("Content-Type");
    } else if (!headers.has("Content-Type")) {
        headers.set("Content-Type", "application/json");
    }

    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
        ...options,
        headers,
    });

    const contentType = response.headers.get("content-type") || "";
    let data: unknown = null;

    if (contentType.includes("application/json")) {
        data = await response.json();
    } else {
        const text = await response.text();
        if (text) {
            try {
                data = JSON.parse(text);
            } catch {
                data = text;
            }
        }
    }

    if (!response.ok) {
        throw new Error(extractErrorMessage(data, response.status));
    }

    return data as T;
}
