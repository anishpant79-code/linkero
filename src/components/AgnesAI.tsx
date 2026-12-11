
"use client";

import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";

import {
    ArrowUp,
    Bot,
    BrainCircuit,
    CheckCircle2,
    Database,
    MessageSquare,
    Plus,
    Sparkles,
    User,
    MessagesSquare,
    Send,
    Activity,
} from "lucide-react";

type Message = {
    id: number;
    role: "assistant" | "user";
    content: string;
    time: string;
};

type ApiConversation = {
    id: number;
    title: string;
    created_at: string;
    updated_at: string;
};

type ApiMessage = {
    id: number;
    conversation_id: number;
    role: "assistant" | "user";
    content: string;
    created_at: string;
};

const suggestedPrompts = [
    {
        title: "Check system health",
        description: "Review the current data operations status.",
        icon: CheckCircle2,
        prompt: "Give me an overview of the current system health.",
    },
    {
        title: "Investigate a transfer",
        description: "Understand why a transfer needs attention.",
        icon: Database,
        prompt: "Help me investigate the transfer that needs attention.",
    },
    {
        title: "Explain data integrity",
        description: "Understand how data validation works.",
        icon: Sparkles,
        prompt: "Explain how LinkerO verifies data integrity.",
    },
];

const initialMessages: Message[] = [
    {
        id: 1,
        role: "assistant",
        content:
            "Hello! I'm Agnes, your LinkerO operations assistant. I can help you understand data workflows, transfer activity, and integrity checks. What would you like to explore?",
        time: "Just now",
    },
];

function getDemoResponse(message: string) {
    const text = message.toLowerCase();

    if (text.includes("health") || text.includes("system")) {
        return "Your workspace is currently displaying its demonstration data. The dashboard provides an overview of transfer activity, connected sources, and operational metrics. Once the backend is connected, I can analyze live system health and highlight potential issues.";
    }

    if (text.includes("transfer")) {
        return "The Transfers page tracks data delivery between sources and destinations. You can review completed transfers, identify transfers requiring attention, and retry a simulated failed transfer. Live transfer diagnostics will be available after backend integration.";
    }

    if (
        text.includes("integrity") ||
        text.includes("checksum") ||
        text.includes("validation")
    ) {
        return "Data integrity checks help verify that information remains consistent during processing and transfer. LinkerO's planned validation workflow includes checksum verification and data format validation. Actual verification will be connected during backend integration.";
    }

    if (text.includes("pipeline")) {
        return "The LinkerO pipeline demonstrates four stages: data collection, format normalization, integrity validation, and delivery to the destination. You can explore these stages on the Data Pipeline page.";
    }

    return "Thanks for your question! I'm currently running in demonstration mode, so I can respond to a few predefined LinkerO topics. Once the AI service is connected, I'll be able to understand and analyze your operational questions in greater detail.";
}

function formatMessageTime(date: string) {
    return new Date(date).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
    });
}

function mapApiMessage(message: ApiMessage): Message {
    return {
        id: message.id,
        role: message.role,
        content: message.content,
        time: formatMessageTime(message.created_at),
    };
}

export default function AgnesAI() {
    const [messages, setMessages] = useState<Message[]>(initialMessages);
    const [input, setInput] = useState("");
    const [conversationCount, setConversationCount] = useState(0);
    const [conversationId, setConversationId] = useState<number | null>(null);

    const [isLoading, setIsLoading] = useState(true);
    const [isSending, setIsSending] = useState(false);
    const [isCreating, setIsCreating] = useState(false);
    const [apiError, setApiError] = useState("");

    // Load the latest saved conversation when Agnes opens.
    useEffect(() => {
        let isActive = true;

        async function loadConversations() {
            try {
                setApiError("");

                const conversations = await apiRequest<ApiConversation[]>(
                    "/api/conversations"
                );

                if (!isActive) return;

                setConversationCount(conversations.length);

                if (conversations.length === 0) {
                    const conversation = await apiRequest<ApiConversation>(
                        "/api/conversations",
                        {
                            method: "POST",
                            body: JSON.stringify({
                                title: "New Conversation",
                            }),
                        }
                    );

                    if (!isActive) return;

                    setConversationId(conversation.id);
                    setConversationCount(1);
                    setMessages(initialMessages);
                    return;
                }

                const latestConversation = [...conversations].sort(
                    (a, b) =>
                        new Date(b.updated_at).getTime() -
                        new Date(a.updated_at).getTime()
                )[0];

                const savedMessages = await apiRequest<ApiMessage[]>(
                    `/api/conversations/${latestConversation.id}/messages`
                );

                if (!isActive) return;

                setConversationId(latestConversation.id);

                if (savedMessages.length > 0) {
                    setMessages(savedMessages.map(mapApiMessage));
                } else {
                    setMessages(initialMessages);
                }
            } catch (error) {
                if (!isActive) return;

                setApiError(
                    error instanceof Error
                        ? error.message
                        : "Could not load conversations."
                );
            } finally {
                if (isActive) {
                    setIsLoading(false);
                }
            }
        }

        loadConversations();

        return () => {
            isActive = false;
        };
    }, []);

    const userQueries = messages.filter(
        (message) => message.role === "user"
    ).length;

    const summaryItems = [
        {
            title: "Conversations",
            value: conversationCount,
            icon: MessagesSquare,
            color: "text-[#BBC3C9]",
        },
        {
            title: "Messages",
            value: messages.length,
            icon: MessageSquare,
            color: "text-[#91AD9B]",
        },
        {
            title: "Your Queries",
            value: userQueries,
            icon: Send,
            color: "text-[#AEBBC4]",
        },
        {
            title: "Demo Status",
            value: "Active",
            icon: Activity,
            color: "text-[#C4AD83]",
        },
    ];

    // Save user messages and Agnes responses in the database.
    async function sendMessage(messageText: string) {
        const trimmedMessage = messageText.trim();

        if (
            !trimmedMessage ||
            isSending ||
            isLoading ||
            !conversationId
        ) {
            return;
        }

        setIsSending(true);
        setApiError("");

        try {
            const savedUserMessage = await apiRequest<ApiMessage>(
                `/api/conversations/${conversationId}/messages`,
                {
                    method: "POST",
                    body: JSON.stringify({
                        role: "user",
                        content: trimmedMessage,
                    }),
                }
            );

            setMessages((current) => [
                ...current,
                mapApiMessage(savedUserMessage),
            ]);

            setInput("");

            const demoResponse = getDemoResponse(trimmedMessage);

            const savedAssistantMessage = await apiRequest<ApiMessage>(
                `/api/conversations/${conversationId}/messages`,
                {
                    method: "POST",
                    body: JSON.stringify({
                        role: "assistant",
                        content: demoResponse,
                    }),
                }
            );

            setMessages((current) => [
                ...current,
                mapApiMessage(savedAssistantMessage),
            ]);
        } catch (error) {
            setApiError(
                error instanceof Error
                    ? error.message
                    : "Could not save your message."
            );
        } finally {
            setIsSending(false);
        }
    }

    // Create a new persistent conversation.
    async function startNewConversation() {
        if (isCreating || isSending) return;

        setIsCreating(true);
        setApiError("");

        try {
            const conversation = await apiRequest<ApiConversation>(
                "/api/conversations",
                {
                    method: "POST",
                    body: JSON.stringify({
                        title: "New Conversation",
                    }),
                }
            );

            setConversationId(conversation.id);
            setMessages(initialMessages);
            setInput("");
            setConversationCount((current) => current + 1);
        } catch (error) {
            setApiError(
                error instanceof Error
                    ? error.message
                    : "Could not create a new conversation."
            );
        } finally {
            setIsCreating(false);
        }
    }

    const showSuggestions = messages.length === 1;

    return (
        <div className="flex min-h-[calc(100vh-150px)] flex-col gap-5">
            {/* Page heading */}
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                <div>
                    <p className="mb-2 text-xs font-medium tracking-[0.18em] text-[#8C969F]">
                        INTELLIGENT ASSISTANCE
                    </p>

                    <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                        Agnes AI
                    </h1>

                    <p className="mt-2 text-sm text-[#8C969F]">
                        Your assistant for understanding and monitoring data operations.
                    </p>
                </div>

                <button
                    onClick={startNewConversation}
                    disabled={isCreating || isSending || isLoading}
                    className="flex items-center justify-center gap-2 self-start rounded-lg border border-[#596570] bg-[#343D47] px-4 py-2.5 text-xs font-medium text-[#E0E5E8] transition hover:bg-[#48535E] disabled:cursor-not-allowed disabled:opacity-50 sm:self-auto"
                >
                    <Plus size={15} />
                    {isCreating ? "Creating..." : "New conversation"}
                </button>
            </div>

            {/* Agnes summary */}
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

            {/* Chat container */}
            <section className="flex min-h-[560px] flex-1 flex-col overflow-hidden rounded-xl border border-[#343D47] bg-[#222830]">
                {/* Chat header */}
                <div className="flex items-center justify-between border-b border-[#343D47] px-5 py-4">
                    <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#343D47]">
                            <BrainCircuit
                                size={21}
                                className="text-[#C5D2DA]"
                            />
                        </div>

                        <div>
                            <p className="text-sm font-medium text-[#E0E5E8]">
                                Agnes
                            </p>
                            <p className="mt-1 text-xs text-[#91AD9B]">
                                Interface preview
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-2 rounded-full border border-[#596570] px-3 py-1.5">
                        <span className="h-2 w-2 rounded-full bg-[#C4AD83]" />
                        <span className="text-[10px] text-[#BBC3C9]">
                            Demo mode
                        </span>
                    </div>
                </div>

                {/* Messages */}
                <div className="flex-1 space-y-6 overflow-y-auto p-5 sm:p-6">
                    {isLoading && (
                        <p className="text-center text-xs text-[#8C969F]">
                            Loading your conversations...
                        </p>
                    )}

                    {apiError && (
                        <p className="rounded-lg border border-[#76534D] bg-[#342725] p-3 text-xs text-[#D9A69A]">
                            {apiError}
                        </p>
                    )}

                    {messages.map((message) => (
                        <div
                            key={message.id}
                            className={`flex gap-3 ${
                                message.role === "user"
                                    ? "flex-row-reverse"
                                    : ""
                            }`}
                        >
                            <div
                                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                                    message.role === "assistant"
                                        ? "bg-[#343D47]"
                                        : "bg-[#46525D]"
                                }`}
                            >
                                {message.role === "assistant" ? (
                                    <Bot
                                        size={18}
                                        className="text-[#D5DEE4]"
                                    />
                                ) : (
                                    <User
                                        size={17}
                                        className="text-[#E0E5E8]"
                                    />
                                )}
                            </div>

                            <div
                                className={`max-w-[85%] sm:max-w-[75%] ${
                                    message.role === "user"
                                        ? "text-right"
                                        : ""
                                }`}
                            >
                                <div
                                    className={`rounded-xl px-4 py-3 text-sm leading-6 ${
                                        message.role === "user"
                                            ? "bg-[#3A4651] text-[#E0E5E8]"
                                            : "border border-[#343D47] bg-[#1C2229] text-[#C5CED5]"
                                    }`}
                                >
                                    {message.content}
                                </div>

                                <p className="mt-2 text-[10px] text-[#74818B]">
                                    {message.role === "assistant"
                                        ? "Agnes"
                                        : "You"}{" "}
                                    · {message.time}
                                </p>
                            </div>
                        </div>
                    ))}

                    {isSending && (
                        <p className="text-xs text-[#8C969F]">
                            Agnes is responding...
                        </p>
                    )}

                    {/* Suggested prompts */}
                    {showSuggestions && !isLoading && (
                        <div className="pt-3">
                            <p className="mb-3 text-xs font-medium text-[#8C969F]">
                                SUGGESTED PROMPTS
                            </p>

                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                {suggestedPrompts.map((item) => {
                                    const Icon = item.icon;

                                    return (
                                        <button
                                            key={item.title}
                                            onClick={() =>
                                                sendMessage(item.prompt)
                                            }
                                            disabled={isSending || !conversationId}
                                            className="rounded-xl border border-[#343D47] bg-[#1C2229] p-4 text-left transition hover:border-[#596570] hover:bg-[#2B333D] disabled:cursor-not-allowed disabled:opacity-50"
                                        >
                                            <Icon
                                                size={17}
                                                className="text-[#AEBBC4]"
                                            />

                                            <p className="mt-3 text-xs font-medium text-[#D5DEE4]">
                                                {item.title}
                                            </p>

                                            <p className="mt-1 text-[11px] leading-5 text-[#8C969F]">
                                                {item.description}
                                            </p>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </div>

                {/* Message input */}
                <div className="border-t border-[#343D47] p-4 sm:p-5">
                    <form
                        onSubmit={(event) => {
                            event.preventDefault();
                            sendMessage(input);
                        }}
                        className="flex items-center gap-3 rounded-xl border border-[#48535E] bg-[#1C2229] p-2"
                    >
                        <MessageSquare
                            size={17}
                            className="ml-2 shrink-0 text-[#74818B]"
                        />

                        <input
                            type="text"
                            value={input}
                            onChange={(event) => setInput(event.target.value)}
                            placeholder={
                                isSending
                                    ? "Agnes is responding..."
                                    : "Ask Agnes about your data operations..."
                            }
                            className="min-w-0 flex-1 bg-transparent py-2 text-sm text-[#E0E5E8] outline-none placeholder:text-[#74818B]"
                        />

                        <button
                            type="submit"
                            disabled={
                                !input.trim() ||
                                isSending ||
                                isLoading ||
                                !conversationId
                            }
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#46525D] text-[#E0E5E8] transition hover:bg-[#596570] disabled:cursor-not-allowed disabled:opacity-40"
                            aria-label="Send message"
                        >
                            <ArrowUp size={18} />
                        </button>
                    </form>

                    <p className="mt-3 text-center text-[10px] text-[#74818B]">
                        Agnes AI is currently using predefined demo responses.
                        Responses are not generated by a live AI model.
                    </p>
                </div>
            </section>
        </div>
    );
}
