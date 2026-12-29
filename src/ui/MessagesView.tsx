import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  Bell,
  Check,
  CheckCheck,
  ExternalLink,
  Loader2,
  MessageCircle,
  Plane,
  Send,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import type {
  AppNotification,
  ChatMessage,
  ConversationSummary,
} from "../backend/types";
import { buildFlightTrackerUrl } from "../data/flightData";

function shortTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  if (sameDay) {
    return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  }
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function airportCode(value: string) {
  const match = value.match(/\(([^)]+)\)/);
  return match?.[1] ?? value.slice(0, 3).toUpperCase();
}

const STARTER_CHIPS = [
  "Hey, I’m interested in connecting!",
  "Are you still looking for a co-passenger?",
  "Happy to share more details and coordinate.",
];

export function MessagesView({
  signedIn,
  conversations,
  notifications,
  unreadNotificationsCount,
  activeConversationId,
  messages,
  draftMessage,
  loadingThread,
  sending,
  browserNotifPermission,
  onRequestSignIn,
  onSelectConversation,
  onBackToList,
  onDraftChange,
  onSendMessage,
  onOpenNotification,
  onMarkAllNotificationsRead,
  onEnableBrowserNotifications,
}: {
  signedIn: boolean;
  conversations: ConversationSummary[];
  notifications: AppNotification[];
  unreadNotificationsCount: number;
  activeConversationId: string | null;
  messages: ChatMessage[];
  draftMessage: string;
  loadingThread: boolean;
  sending: boolean;
  browserNotifPermission: NotificationPermission | "unsupported";
  onRequestSignIn: () => void;
  onSelectConversation: (conversationId: string) => void;
  onBackToList: () => void;
  onDraftChange: (text: string) => void;
  onSendMessage: () => Promise<void>;
  onOpenNotification: (notification: AppNotification) => void;
  onMarkAllNotificationsRead: () => Promise<void>;
  onEnableBrowserNotifications: () => Promise<void>;
}) {
  const [sidebarTab, setSidebarTab] = useState<"chats" | "alerts">("chats");
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);

  const activeConversation =
    conversations.find((item) => item.id === activeConversationId) ?? null;

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, activeConversationId]);

  useEffect(() => {
    if (activeConversationId && draftMessage) {
      composerRef.current?.focus();
    }
  }, [activeConversationId]);

  if (!signedIn) {
    return (
      <section className="empty-panel messages-empty">
        <div className="empty-icon"><UserRound size={26} /></div>
        <h2>Sign in to view your messages</h2>
        <p>Connect directly with fellow travellers and receive alerts whenever someone replies.</p>
        <button className="primary-pill" onClick={onRequestSignIn}>
          Sign in to continue
        </button>
      </section>
    );
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draftMessage.trim() || sending) return;
    await onSendMessage();
  };

  return (
    <section
      className={`messages-shell ${activeConversationId ? "thread-open" : ""}`}
      aria-label="Messages"
    >
      <aside className="messages-sidebar">
        <div className="messages-sidebar-header">
          <div>
            <h2>Messages</h2>
            <p>Coordinate journeys & stay updated</p>
          </div>
          {browserNotifPermission === "default" && (
            <button
              type="button"
              className="notif-enable-btn"
              onClick={() => void onEnableBrowserNotifications()}
              title="Get browser notifications for new messages"
            >
              <Bell size={13} /> Alerts
            </button>
          )}
        </div>

        <div className="messages-tabs" role="tablist" aria-label="Messages and alerts">
          <button
            type="button"
            role="tab"
            aria-selected={sidebarTab === "chats"}
            className={sidebarTab === "chats" ? "active" : ""}
            onClick={() => setSidebarTab("chats")}
          >
            <MessageCircle size={14} /> Chats
            {conversations.reduce((sum, c) => sum + c.unreadCount, 0) > 0 && (
              <span className="msg-count-pill">
                {conversations.reduce((sum, c) => sum + c.unreadCount, 0)}
              </span>
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={sidebarTab === "alerts"}
            className={sidebarTab === "alerts" ? "active" : ""}
            onClick={() => setSidebarTab("alerts")}
          >
            <Bell size={14} /> Alerts
            {unreadNotificationsCount > 0 && (
              <span className="msg-count-pill">{unreadNotificationsCount}</span>
            )}
          </button>
        </div>

        {sidebarTab === "chats" ? (
          <div className="conversation-list" role="list">
            {conversations.length === 0 ? (
              <div className="messages-list-empty">
                <MessageCircle size={22} />
                <strong>No conversations yet</strong>
                <p>Click “Offer to help” or “Ask about this trip” on any journey to start chatting.</p>
              </div>
            ) : (
              conversations.map((conv) => (
                <button
                  key={conv.id}
                  type="button"
                  role="listitem"
                  className={`conversation-item ${
                    conv.id === activeConversationId ? "selected" : ""
                  }`}
                  onClick={() => onSelectConversation(conv.id)}
                >
                  <span className="conv-avatar">{conv.counterpartInitials}</span>
                  <div className="conv-copy">
                    <div className="conv-top-row">
                      <strong>{conv.counterpartName}</strong>
                      <small>{shortTime(conv.lastMessageAt)}</small>
                    </div>
                    <div className="conv-flight-line">
                      <Plane size={10} /> {conv.flight}
                      {conv.from && conv.to && (
                        <span> · {airportCode(conv.from)} → {airportCode(conv.to)}</span>
                      )}
                    </div>
                    <div className="conv-preview-row">
                      <span className="conv-preview">
                        {conv.lastMessageText || "Draft ready — say hello!"}
                      </span>
                      {conv.unreadCount > 0 && (
                        <span className="conv-unread-badge">{conv.unreadCount}</span>
                      )}
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        ) : (
          <div className="notifications-pane">
            {unreadNotificationsCount > 0 && (
              <button
                type="button"
                className="mark-read-link"
                onClick={() => void onMarkAllNotificationsRead()}
              >
                Mark all as read
              </button>
            )}
            {notifications.length === 0 ? (
              <div className="messages-list-empty">
                <Bell size={22} />
                <strong>You’re all caught up</strong>
                <p>New messages and trip interests will appear here right away.</p>
              </div>
            ) : (
              notifications.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`notification-item ${!item.readAt ? "unread" : ""}`}
                  onClick={() => onOpenNotification(item)}
                >
                  <span className={`notif-dot-icon ${item.type}`}>
                    {item.type === "message" ? <MessageCircle size={14} /> : <Plane size={14} />}
                  </span>
                  <div className="notif-copy">
                    <div className="conv-top-row">
                      <strong>{item.title}</strong>
                      <small>{shortTime(item.createdAt)}</small>
                    </div>
                    <p>{item.body}</p>
                  </div>
                </button>
              ))
            )}
          </div>
        )}
      </aside>

      <div className="chat-panel">
        {!activeConversation ? (
          <div className="chat-empty-state">
            <div className="empty-icon"><MessageCircle size={26} /></div>
            <h3>Select a conversation</h3>
            <p>Choose a chat on the left to read messages or coordinate airport meetup details.</p>
          </div>
        ) : (
          <>
            <header className="chat-header">
              <button
                type="button"
                className="chat-back-btn"
                aria-label="Back to conversations"
                onClick={onBackToList}
              >
                <ArrowLeft size={18} />
              </button>
              <span className="conv-avatar chat-avatar">{activeConversation.counterpartInitials}</span>
              <div className="chat-header-copy">
                <strong>{activeConversation.counterpartName}</strong>
                <span>
                  {activeConversation.flight}
                  {activeConversation.from && activeConversation.to
                    ? ` · ${airportCode(activeConversation.from)} → ${airportCode(activeConversation.to)}`
                    : ""}
                  {activeConversation.date ? ` · ${activeConversation.date}` : ""}
                </span>
              </div>
              {activeConversation.flight && (
                <a
                  className="chat-track-link"
                  href={buildFlightTrackerUrl(activeConversation.flight)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Track <ExternalLink size={12} />
                </a>
              )}
            </header>

            <div className="chat-safety-bar">
              <ShieldCheck size={14} />
              <span>Keep meetups in public airport areas. Never carry parcels or electronics.</span>
            </div>

            <div className="chat-messages-scroll">
              {loadingThread ? (
                <div className="chat-loading">
                  <Loader2 size={20} className="spin" /> Loading messages…
                </div>
              ) : messages.length === 0 ? (
                <div className="chat-new-hint">
                  <strong>Start your conversation with {activeConversation.counterpartName}</strong>
                  <p>We’ve drafted a friendly intro below — edit it or tap Send!</p>
                  <div className="starter-chips">
                    {STARTER_CHIPS.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        className="select-chip"
                        onClick={() => {
                          onDraftChange(chip);
                          composerRef.current?.focus();
                        }}
                      >
                        {chip}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`chat-bubble-row ${msg.isMine ? "mine" : "theirs"}`}
                  >
                    <div className={`chat-bubble ${msg.isMine ? "mine" : "theirs"}`}>
                      {!msg.isMine && <span className="bubble-sender">{msg.senderName}</span>}
                      <p>{msg.body}</p>
                      <span className="bubble-meta">
                        {shortTime(msg.createdAt)}
                        {msg.isMine &&
                          (msg.readAt ? <CheckCheck size={12} /> : <Check size={12} />)}
                      </span>
                    </div>
                  </div>
                ))
              )}
              <div ref={messagesEndRef} />
            </div>

            <form className="chat-composer" onSubmit={handleSubmit}>
              <textarea
                ref={composerRef}
                value={draftMessage}
                onChange={(event) => onDraftChange(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    if (draftMessage.trim() && !sending) {
                      void onSendMessage();
                    }
                  }
                }}
                rows={2}
                maxLength={2000}
                placeholder="Write a message… (Enter to send)"
                aria-label="Message text"
              />
              <button
                type="submit"
                className="chat-send-btn"
                disabled={sending || !draftMessage.trim()}
                aria-label="Send message"
              >
                {sending ? <Loader2 size={16} className="spin" /> : <Send size={16} />}
              </button>
            </form>
          </>
        )}
      </div>
    </section>
  );
}
