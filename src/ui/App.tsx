import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleHelp,
  Clock3,
  Compass,
  Download,
  ExternalLink,
  Globe2,
  Heart,
  HeartHandshake,
  Languages,
  Loader2,
  LogOut,
  MapPin,
  Menu,
  MessageCircle,
  Plane,
  Plus,
  Search,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserRound,
  UsersRound,
  X,
} from "lucide-react";
import {
  addPostInterest,
  createAssistancePost,
  listAssistancePosts,
  listUserInterests,
  lookupFlight,
  removePostInterest,
} from "../backend/assistance";
import type {
  AppNotification,
  AssistancePost,
  ChatMessage,
  ConversationSummary,
  FlightLookupResult,
  Gender,
  NewAssistancePost,
  PostKind,
  PreferredGender,
  RequestFor,
  TravelerRelation,
} from "../backend/types";
import {
  getConversationThread,
  listConversations,
  listNotifications,
  markRead,
  sendChatMessage,
  startConversation,
} from "../backend/messages";
import { MessagesView } from "./MessagesView";
import { isBackendApiConfigured } from "../backend/api";
import { supabase } from "../backend/supabaseClient";
import {
  subscribeToPushNotifications,
  syncExistingPushSubscription,
} from "../backend/push";
import {
  getCurrentAuthUser,
  signOutUser,
  subscribeToAuthChanges,
  type AuthUser,
} from "../backend/auth";
import { AuthModal, type AuthMode } from "./AuthModal";
import {
  buildFlightTrackerUrl,
  getAirlineName,
  searchAirports,
  type AirportOption,
} from "../data/flightData";

const SUPPORTED_LANGUAGES = [
  "English",
  "Hindi",
  "Marathi",
  "Gujarati",
  "Tamil",
  "Telugu",
  "Malayalam",
  "Kannada",
  "Bengali",
  "Punjabi",
  "Urdu",
  "Other",
];

const ASSISTANCE_TAGS = [
  "Wheelchair",
  "First-time flyer",
  "Language help",
  "Layover & transit",
  "Immigration & forms",
  "Boarding & gate",
];

const POPULAR_ROUTES = [
  { city: "New York", query: "New York", image: "/images/dest-newyork.jpg" },
  { city: "London", query: "London", image: "/images/dest-london.jpg" },
  { city: "Dubai", query: "Dubai", image: "/images/dest-dubai.jpg" },
  { city: "Singapore", query: "Singapore", image: "/images/dest-singapore.jpg" },
  { city: "New Delhi", query: "DEL", image: "/images/dest-delhi.jpg" },
  { city: "Mumbai", query: "BOM", image: "/images/dest-mumbai.jpg" },
];

type Filter = "all" | PostKind | "parents";
type View = "discover" | "my-trips" | "messages";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const RELATION_OPTIONS: { value: TravelerRelation; label: string }[] = [
  { value: "parent", label: "Parent" },
  { value: "parents", label: "Parents" },
  { value: "grandparent", label: "Grandparent" },
  { value: "relative", label: "Relative" },
  { value: "spouse", label: "Spouse" },
  { value: "sibling", label: "Sibling" },
  { value: "child", label: "Child" },
  { value: "friend", label: "Friend" },
  { value: "other", label: "Other" },
];

const GENDER_OPTIONS: { value: Gender; label: string }[] = [
  { value: "female", label: "Female" },
  { value: "male", label: "Male" },
  { value: "non_binary", label: "Non-binary" },
  { value: "prefer_not_to_say", label: "Prefer not to say" },
];

const PREFERRED_GENDER_OPTIONS: { value: PreferredGender; label: string }[] = [
  { value: "any", label: "Any" },
  { value: "female", label: "Female" },
  { value: "male", label: "Male" },
];

const genderLabel = (value?: Gender) =>
  GENDER_OPTIONS.find((option) => option.value === value)?.label ?? "";

const relationLabel = (relation?: TravelerRelation) =>
  RELATION_OPTIONS.find((option) => option.value === relation)?.label ?? "";

const dateLabel = (date: string) =>
  new Date(`${date}T12:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

function BrandMark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <svg width="34" height="34" viewBox="0 0 36 36" fill="none">
        <path
          d="M5 24C8 14 19 8 30 9"
          stroke="url(#brand-arc)"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <circle cx="11" cy="24" r="2.2" fill="#ff9d1c" />
        <path
          d="M12.5 19.5L26 11.5L21 24L17.8 18.8L12.5 19.5Z"
          fill="#6d28e8"
        />
        <defs>
          <linearGradient id="brand-arc" x1="5" y1="24" x2="30" y2="9" gradientUnits="userSpaceOnUse">
            <stop stopColor="#ff9d1c" />
            <stop offset="0.55" stopColor="#f1227b" />
            <stop offset="1" stopColor="#6d28e8" />
          </linearGradient>
        </defs>
      </svg>
    </span>
  );
}

function App() {
  const [posts, setPosts] = useState<AssistancePost[]>([]);
  const [isFetchingPosts, setIsFetchingPosts] = useState(true);
  const [view, setView] = useState<View>(() => {
    if (typeof window === "undefined") return "discover";
    const requested = new URLSearchParams(window.location.search).get("view");
    return requested === "messages" || requested === "my-trips" ? requested : "discover";
  });
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState(() => {
    if (typeof window === "undefined") return "";
    return new URLSearchParams(window.location.search).get("flight") ?? "";
  });
  const [dateFilter, setDateFilter] = useState("");
  const [languageFilter, setLanguageFilter] = useState("");
  const [tagFilter, setTagFilter] = useState("");
  const [genderFilter, setGenderFilter] = useState("");
  const [safetyOpen, setSafetyOpen] = useState(false);
  const [installHelpOpen, setInstallHelpOpen] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(() => {
    if (typeof window === "undefined") return false;
    return (
      window.matchMedia("(display-mode: standalone)").matches ||
      Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone)
    );
  });
  const [modalKind, setModalKind] = useState<PostKind | null>(null);
  const [authModalMode, setAuthModalMode] = useState<AuthMode | null>(null);
  const [authPrompt, setAuthPrompt] = useState("");
  const [pendingConnectPost, setPendingConnectPost] = useState<AssistancePost | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [interested, setInterested] = useState<string[]>([]);
  const [connectingIds, setConnectingIds] = useState<string[]>([]);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState(0);
  const [totalUnreadMessages, setTotalUnreadMessages] = useState(0);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [draftMessage, setDraftMessage] = useState("");
  const [loadingThread, setLoadingThread] = useState(false);
  const [sendingMessage, setSendingMessage] = useState(false);
  const [browserNotifPermission, setBrowserNotifPermission] = useState<
    NotificationPermission | "unsupported"
  >(() => (typeof window !== "undefined" && "Notification" in window ? Notification.permission : "unsupported"));
  const seenNotifIdsRef = useRef<Set<string> | null>(null);
  const activeConversationIdRef = useRef<string | null>(null);
  const viewRef = useRef<View>("discover");
  const [toast, setToast] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!accountMenuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(event.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setAccountMenuOpen(false);
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [accountMenuOpen]);

  useEffect(() => {
    let active = true;
    listAssistancePosts()
      .then((loaded) => {
        if (active) setPosts(loaded);
      })
      .catch((cause: unknown) => {
        if (active) {
          setLoadError(
            cause instanceof Error
              ? `Could not load posts: ${cause.message}`
              : "Could not load posts.",
          );
        }
      })
      .finally(() => {
        if (active) setIsFetchingPosts(false);
      });
    return () => {
      active = false;
    };
  }, [user?.id]);

  useEffect(() => {
    let active = true;
    void getCurrentAuthUser().then((loadedUser) => {
      if (active) setUser(loadedUser);
    });
    const unsubscribe = subscribeToAuthChanges((nextUser, event) => {
      if (!active) return;
      setUser(nextUser);
      if (event === "PASSWORD_RECOVERY") {
        setAuthModalMode("update-password");
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    activeConversationIdRef.current = activeConversationId;
  }, [activeConversationId]);

  useEffect(() => {
    viewRef.current = view;
  }, [view]);

  useEffect(() => {
    if (!user) {
      setInterested([]);
      setConversations([]);
      setNotifications([]);
      setUnreadNotificationsCount(0);
      setTotalUnreadMessages(0);
      setActiveConversationId(null);
      setChatMessages([]);
      setDraftMessage("");
      seenNotifIdsRef.current = null;
      return;
    }
    let active = true;

    const refreshActiveThread = async (conversationId: string) => {
      try {
        const result = await getConversationThread(conversationId);
        if (!active || activeConversationIdRef.current !== conversationId) return;
        setChatMessages(result.messages);
        setConversations((current) =>
          current.map((c) =>
            c.id === result.conversation.id ? { ...result.conversation, unreadCount: 0 } : c,
          ),
        );
      } catch {
        // Ignore transient thread fetch failures.
      }
    };

    const syncInbox = async (notifyOnNew: boolean) => {
      try {
        const [convRes, notifRes] = await Promise.all([
          listConversations(),
          listNotifications(),
        ]);
        if (!active) return;
        setConversations(convRes.conversations);
        setTotalUnreadMessages(convRes.totalUnread);
        setNotifications(notifRes.notifications);
        setUnreadNotificationsCount(notifRes.unreadCount);

        if (seenNotifIdsRef.current === null) {
          seenNotifIdsRef.current = new Set(notifRes.notifications.map((n) => n.id));
        } else if (notifyOnNew) {
          const fresh = notifRes.notifications.filter(
            (n) => !n.readAt && !seenNotifIdsRef.current!.has(n.id),
          );
          for (const n of fresh) {
            seenNotifIdsRef.current!.add(n.id);
          }
          if (fresh.length > 0) {
            const latest = fresh[0];
            setToast(`${latest.title}: ${latest.body}`);
            if (
              typeof window !== "undefined" &&
              "Notification" in window &&
              Notification.permission === "granted" &&
              document.hidden
            ) {
              try {
                new Notification(latest.title, {
                  body: latest.body,
                  icon: "/pwa-icon-192.png",
                });
              } catch {
                // Ignore Notification constructor restrictions on mobile WebViews.
              }
            }
          }
        }
      } catch {
        // Ignore transient sync errors.
      }
    };

    void listUserInterests(user.id)
      .then((postIds) => {
        if (active) setInterested(postIds);
      })
      .catch((cause: unknown) => {
        if (active) {
          console.error(
            "Could not load saved trip connections:",
            cause instanceof Error ? cause.message : String(cause),
          );
        }
      });

    void syncInbox(false);
    void syncExistingPushSubscription();

    const deepConvId = new URLSearchParams(window.location.search).get("conversation");
    if (deepConvId && !activeConversationIdRef.current) {
      setView("messages");
      void refreshActiveThread(deepConvId).then(() => {
        setActiveConversationId(deepConvId);
      });
    }

    const onFocus = () => {
      void syncInbox(true);
      if (viewRef.current === "messages" && activeConversationIdRef.current) {
        void refreshActiveThread(activeConversationIdRef.current);
      }
    };
    window.addEventListener("focus", onFocus);

    const client = supabase;
    const channel = client
      ? client
          .channel(`notifications:${user.id}`)
          .on(
            "postgres_changes",
            {
              event: "INSERT",
              schema: "public",
              table: "notifications",
              filter: `user_id=eq.${user.id}`,
            },
            (payload) => {
              const incomingConvId =
                typeof payload.new?.conversation_id === "string"
                  ? payload.new.conversation_id
                  : null;
              void syncInbox(true);
              if (
                incomingConvId &&
                viewRef.current === "messages" &&
                activeConversationIdRef.current === incomingConvId
              ) {
                void refreshActiveThread(incomingConvId);
              }
            },
          )
          .subscribe((status) => {
            if (status === "SUBSCRIBED") {
              void syncInbox(true);
            }
          })
      : null;

    return () => {
      active = false;
      window.removeEventListener("focus", onFocus);
      if (client && channel) {
        void client.removeChannel(channel);
      }
    };
  }, [user?.id]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setIsInstalled(true);
      setInstallPrompt(null);
      setInstallHelpOpen(false);
      setToast("Travel Saathi installed! Open it anytime from your home screen.");
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onAppInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, []);

  const anyModalOpen = Boolean(modalKind || authModalMode || safetyOpen || installHelpOpen);
  useEffect(() => {
    if (!anyModalOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [anyModalOpen]);

  const flightQuickOptions = useMemo(
    () => Array.from(new Set(posts.map((post) => post.flight))).slice(0, 8),
    [posts],
  );

  const activeFilterCount =
    (search.trim() ? 1 : 0) +
    (dateFilter ? 1 : 0) +
    (languageFilter ? 1 : 0) +
    (tagFilter ? 1 : 0) +
    (genderFilter ? 1 : 0) +
    (filter !== "all" ? 1 : 0);

  const resetFilters = () => {
    setSearch("");
    setDateFilter("");
    setLanguageFilter("");
    setTagFilter("");
    setGenderFilter("");
    setFilter("all");
  };

  const scrollToListings = (focusSearch = false) => {
    if (focusSearch) {
      document.getElementById("search-flight")?.focus();
    }
    document.getElementById("postings")?.scrollIntoView({ behavior: "smooth" });
  };

  const visiblePosts = useMemo(() => {
    const normalized = search.trim().toLowerCase();
    const compactFlightSearch = normalized.replace(/[^a-z0-9]/g, "");
    return posts.filter((post) => {
      const matchesFilter =
        filter === "all" ||
        (filter === "parents"
          ? post.kind === "request" && post.requestFor === "someone_else"
          : post.kind === filter);
      const matchesView = view !== "my-trips" || interested.includes(post.id);
      const matchesDate = !dateFilter || post.date === dateFilter;
      const matchesLanguage =
        !languageFilter || Boolean(post.languages?.includes(languageFilter));
      const matchesTag = !tagFilter || Boolean(post.assistanceTags?.includes(tagFilter));
      const matchesGender = !genderFilter || post.gender === genderFilter;
      const haystack = [
        post.flight,
        getAirlineName(post.flight),
        post.from,
        post.to,
        post.title,
        post.name,
        post.details,
        post.travelerRelation ? relationLabel(post.travelerRelation) : "",
        post.travelerName ?? "",
        post.gender && post.gender !== "prefer_not_to_say" ? genderLabel(post.gender) : "",
        post.preferredGender && post.preferredGender !== "any"
          ? `prefers ${post.preferredGender}`
          : "",
        ...(post.languages ?? []),
        ...(post.assistanceTags ?? []),
      ]
        .join(" ")
        .toLowerCase();
      const postFlightCompact = post.flight.toLowerCase().replace(/[^a-z0-9]/g, "");
      const matchesSearch =
        !normalized ||
        haystack.includes(normalized) ||
        (compactFlightSearch.length >= 3 && postFlightCompact.includes(compactFlightSearch));
      return (
        matchesFilter &&
        matchesView &&
        matchesDate &&
        matchesLanguage &&
        matchesTag &&
        matchesGender &&
        matchesSearch
      );
    });
  }, [
    dateFilter,
    filter,
    genderFilter,
    interested,
    languageFilter,
    posts,
    search,
    tagFilter,
    view,
  ]);

  const openPostForm = (kind: PostKind) => {
    setModalKind(kind);
    setMobileMenuOpen(false);
  };

  const handlePostSubmit = async (post: NewAssistancePost) => {
    setLoading(true);
    try {
      const created = await createAssistancePost(post);
      setPosts((current) => [created, ...current]);
      setModalKind(null);
      setView("discover");
      setFilter("all");
      setToast("Your journey is live. Let’s find your travel saathi!");
    } catch (cause) {
      const message =
        cause instanceof Error
          ? cause.message
          : "Could not publish your post. Please try again.";
      setToast(`Could not publish: ${message}`);
      throw new Error(message);
    } finally {
      setLoading(false);
    }
  };

  const buildIntroDraft = (post: AssistancePost) => {
    const route = `${airportCode(post.from)} → ${airportCode(post.to)}`;
    const date = dateLabel(post.date);
    if (post.kind === "request") {
      return `Hey ${post.name}, I saw your request for ${post.flight} (${route} on ${date}). I’m interested in offering a helping hand — let’s coordinate!`;
    }
    return `Hey ${post.name}, I saw your offer for ${post.flight} (${route} on ${date}). I’m interested in connecting and coordinating the details!`;
  };

  const openChatForPost = async (post: AssistancePost) => {
    try {
      const started = await startConversation(post.id);
      setConversations((current) => {
        const without = current.filter((c) => c.id !== started.conversation.id);
        return [started.conversation, ...without];
      });
      setActiveConversationId(started.conversation.id);
      setChatMessages(started.messages);
      if (started.messages.length === 0) {
        setDraftMessage(buildIntroDraft(post));
      } else {
        setDraftMessage("");
      }
      setView("messages");
      window.scrollTo({ top: 0, behavior: "smooth" });
      return true;
    } catch (cause) {
      const message =
        cause instanceof Error ? cause.message : "Could not open conversation.";
      setToast(`Interest saved! (${message})`);
      return false;
    }
  };

  const handleSelectConversation = async (conversationId: string) => {
    setActiveConversationId(conversationId);
    setLoadingThread(true);
    try {
      const result = await getConversationThread(conversationId);
      setChatMessages(result.messages);
      setConversations((current) =>
        current.map((c) =>
          c.id === conversationId ? { ...result.conversation, unreadCount: 0 } : c,
        ),
      );
      setTotalUnreadMessages((current) => {
        const prevConv = conversations.find((c) => c.id === conversationId);
        return Math.max(0, current - (prevConv?.unreadCount ?? 0));
      });
      setNotifications((current) =>
        current.map((n) =>
          n.conversationId === conversationId && !n.readAt
            ? { ...n, readAt: new Date().toISOString() }
            : n,
        ),
      );
      setUnreadNotificationsCount(
        (prev) =>
          Math.max(
            0,
            prev -
              notifications.filter((n) => n.conversationId === conversationId && !n.readAt).length,
          ),
      );
    } catch (cause) {
      setToast(cause instanceof Error ? cause.message : "Could not load conversation.");
    } finally {
      setLoadingThread(false);
    }
  };

  const handleSendMessage = async () => {
    if (!activeConversationId || !draftMessage.trim() || sendingMessage) return;
    const text = draftMessage.trim();
    setSendingMessage(true);
    try {
      const sent = await sendChatMessage(activeConversationId, text);
      setChatMessages((current) => [...current, sent]);
      setDraftMessage("");
      setConversations((current) => {
        const updated = current.map((c) =>
          c.id === activeConversationId
            ? { ...c, lastMessageText: sent.body, lastMessageAt: sent.createdAt }
            : c,
        );
        return [...updated].sort(
          (a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime(),
        );
      });
    } catch (cause) {
      setToast(cause instanceof Error ? cause.message : "Could not send message.");
    } finally {
      setSendingMessage(false);
    }
  };

  const handleOpenNotification = (notification: AppNotification) => {
    if (notification.conversationId) {
      void handleSelectConversation(notification.conversationId);
    } else if (!notification.readAt) {
      void markRead();
    }
  };

  const handleMarkAllNotificationsRead = async () => {
    try {
      await markRead();
      const nowIso = new Date().toISOString();
      setNotifications((current) => current.map((n) => (n.readAt ? n : { ...n, readAt: nowIso })));
      setUnreadNotificationsCount(0);
    } catch (cause) {
      setToast(cause instanceof Error ? cause.message : "Could not update notifications.");
    }
  };

  const handleEnableBrowserNotifications = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    const result = await subscribeToPushNotifications();
    setBrowserNotifPermission(Notification.permission);
    if (result.ok) {
      setToast("Background push alerts enabled! You’ll be notified even when the app is closed.");
    } else if (Notification.permission === "granted") {
      setToast(result.reason ?? "Browser alerts enabled.");
    } else {
      setToast(result.reason ?? "Could not enable push notifications.");
    }
  };

  const handleConnect = async (post: AssistancePost, openMessages = true) => {
    if (post.isOwner) {
      setToast("You cannot offer help or ask about your own post.");
      return;
    }
    if (!user) {
      setPendingConnectPost(post);
      setAuthPrompt(
        post.kind === "request"
          ? `Sign in to offer help to ${post.name} on ${post.flight}.`
          : `Sign in to ask ${post.name} about ${post.flight}.`,
      );
      setAuthModalMode("signin");
      return;
    }
    if (connectingIds.includes(post.id)) return;

    const alreadyInterested = interested.includes(post.id);
    setConnectingIds((current) => [...current, post.id]);
    try {
      if (alreadyInterested && !openMessages) {
        await removePostInterest(user.id, post.id);
        setInterested((current) => current.filter((id) => id !== post.id));
        setToast("Removed from My trips.");
      } else {
        if (!alreadyInterested) {
          await addPostInterest(user.id, post.id);
          setInterested((current) => (current.includes(post.id) ? current : [post.id, ...current]));
        }
        if (openMessages) {
          const opened = await openChatForPost(post);
          if (opened) {
            setToast(
              post.kind === "request"
                ? `Start chatting with ${post.name} — we drafted a message for you.`
                : `Opened your chat with ${post.name} — edit the draft and hit Send!`,
            );
          }
        } else {
          setToast(
            post.kind === "request"
              ? `Offer sent to ${post.name}. Saved to My trips.`
              : `Interest sent to ${post.name}. Saved to My trips.`,
          );
        }
      }
    } catch (cause) {
      setToast(
        cause instanceof Error
          ? cause.message
          : "Could not update your trip connection. Please try again.",
      );
    } finally {
      setConnectingIds((current) => current.filter((id) => id !== post.id));
    }
  };

  const handleShare = async (post: AssistancePost) => {
    const url = new URL(window.location.href);
    url.search = "";
    url.searchParams.set("flight", post.flight);
    const shareText = `${post.title} — ${post.flight} (${airportCode(post.from)} → ${airportCode(post.to)}, ${dateLabel(post.date)}) on Travel Saathi`;
    if (navigator.share) {
      try {
        await navigator.share({ title: "Travel Saathi", text: shareText, url: url.toString() });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(`${shareText}\n${url.toString()}`);
      setToast(`Share link for ${post.flight} copied — ready for WhatsApp or email.`);
    } catch {
      setToast(`Share link ready: ${url.toString()}`);
    }
  };

  const handleInstallClick = async () => {
    if (installPrompt) {
      try {
        await installPrompt.prompt();
        const choice = await installPrompt.userChoice;
        if (choice.outcome === "accepted") {
          setInstallPrompt(null);
        }
      } catch {
        setInstallHelpOpen(true);
      }
      return;
    }
    setInstallHelpOpen(true);
  };

  const handleSignOut = async () => {
    try {
      await signOutUser();
      setUser(null);
      setInterested([]);
      setPendingConnectPost(null);
      setMobileMenuOpen(false);
      setAccountMenuOpen(false);
      setToast("You’ve signed out.");
    } catch (cause) {
      setToast(cause instanceof Error ? cause.message : "Could not sign out.");
    }
  };

  return (
    <div className="site-shell">
      <header className="site-header">
        <div className="header-inner">
          <a
            className="brand"
            href="#top"
            onClick={(event) => {
              event.preventDefault();
              setView("discover");
              setMobileMenuOpen(false);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            <BrandMark />
            <span>
              <span className="brand-dark">Travel</span>{" "}
              <span className="brand-accent">Saathi</span>
            </span>
          </a>

          <nav className="desktop-nav" aria-label="Primary navigation">
            <button
              className={`nav-pill ${view === "discover" ? "active" : ""}`}
              onClick={() => setView("discover")}
            >
              Discover
            </button>
            <button
              className={`nav-pill ${view === "my-trips" ? "active" : ""}`}
              onClick={() => setView("my-trips")}
            >
              My trips
              {interested.length > 0 && <span className="nav-count">{interested.length}</span>}
            </button>
            <button
              className={`nav-pill ${view === "messages" ? "active" : ""}`}
              onClick={() => setView("messages")}
            >
              Messages
              {(totalUnreadMessages + unreadNotificationsCount) > 0 && (
                <span className="nav-count">
                  {totalUnreadMessages || unreadNotificationsCount}
                </span>
              )}
            </button>
            <button className="nav-pill" onClick={() => setSafetyOpen(true)}>
              Safety
            </button>
          </nav>

          <div className="header-actions">
            <button className="primary-pill header-cta" onClick={() => openPostForm("request")}>
              Post a Request <ArrowRight size={15} />
            </button>

            <div className="account-menu-wrap" ref={accountMenuRef}>
              <button
                type="button"
                className="account-menu-trigger"
                aria-label={user ? `Account menu for ${user.name}` : "Account menu"}
                aria-haspopup="menu"
                aria-expanded={accountMenuOpen}
                onClick={() => setAccountMenuOpen((open) => !open)}
              >
                {user ? (
                  <span className="menu-trigger-avatar">{user.initials}</span>
                ) : (
                  <span className="menu-trigger-icon"><UserRound size={16} /></span>
                )}
                <ChevronDown size={15} className={`menu-chevron ${accountMenuOpen ? "open" : ""}`} />
              </button>

              {accountMenuOpen && (
                <div className="account-dropdown" role="menu">
                  {user ? (
                    <div className="dropdown-profile-card">
                      <span className="dropdown-avatar">{user.initials}</span>
                      <div className="dropdown-profile-copy">
                        <strong>{user.name}</strong>
                        <span>{user.email}</span>
                      </div>
                    </div>
                  ) : (
                    <div className="dropdown-guest-copy">
                      <strong>Welcome to Travel Saathi</strong>
                      <span>Sign in to save trips and connect with co-passengers.</span>
                    </div>
                  )}

                  <div className="dropdown-status-row">
                    <span className={`connection-pill ${isBackendApiConfigured ? "connected" : ""}`}>
                      <i /> {isBackendApiConfigured ? "Live API" : "Preview mode"}
                    </span>
                  </div>

                  <div className="dropdown-divider" />

                  <button
                    type="button"
                    role="menuitem"
                    className="dropdown-item"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      setView("discover");
                      window.setTimeout(() => scrollToListings(true), 40);
                    }}
                  >
                    <Search size={15} /> Find a flight
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="dropdown-item"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      setView("my-trips");
                    }}
                  >
                    <Plane size={15} /> My trips
                    {interested.length > 0 && <span className="dropdown-count">{interested.length}</span>}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="dropdown-item"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      setSafetyOpen(true);
                    }}
                  >
                    <ShieldCheck size={15} /> Safety guide
                  </button>

                  <div className="dropdown-divider" />

                  {user ? (
                    <button
                      type="button"
                      role="menuitem"
                      className="dropdown-item dropdown-signout"
                      onClick={() => void handleSignOut()}
                    >
                      <LogOut size={15} /> Sign out
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        role="menuitem"
                        className="dropdown-item dropdown-primary"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          setAuthModalMode("signin");
                        }}
                      >
                        <UserRound size={15} /> Sign in
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        className="dropdown-item"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          setAuthModalMode("signup");
                        }}
                      >
                        <Plus size={15} /> Create account
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            {!isInstalled && (
              <button
                type="button"
                className="mobile-install-btn"
                aria-label="Install Travel Saathi app"
                onClick={() => void handleInstallClick()}
              >
                <Download size={14} />
                <span>Install</span>
              </button>
            )}
            <button
              type="button"
              className="mobile-menu-btn"
              aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((open) => !open)}
            >
              {mobileMenuOpen ? <X size={21} /> : <Menu size={21} />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="mobile-drawer">
            {user && (
              <div className="dropdown-profile-card mobile-profile-card">
                <span className="dropdown-avatar">{user.initials}</span>
                <div className="dropdown-profile-copy">
                  <strong>{user.name}</strong>
                  <span>{user.email}</span>
                </div>
                <span className={`connection-pill ${isBackendApiConfigured ? "connected" : ""}`}>
                  <i /> {isBackendApiConfigured ? "Live" : "Preview"}
                </span>
              </div>
            )}
            <button
              className={`mobile-nav-item ${view === "discover" ? "active" : ""}`}
              onClick={() => {
                setView("discover");
                setMobileMenuOpen(false);
              }}
            >
              <Compass size={17} /> Discover
            </button>
            <button
              className={`mobile-nav-item ${view === "my-trips" ? "active" : ""}`}
              onClick={() => {
                setView("my-trips");
                setMobileMenuOpen(false);
              }}
            >
              <Plane size={17} /> My trips
              {interested.length > 0 && <span className="nav-count">{interested.length}</span>}
            </button>
            <button
              className={`mobile-nav-item ${view === "messages" ? "active" : ""}`}
              onClick={() => {
                setView("messages");
                setMobileMenuOpen(false);
              }}
            >
              <MessageCircle size={17} /> Messages
              {(totalUnreadMessages + unreadNotificationsCount) > 0 && (
                <span className="nav-count">
                  {totalUnreadMessages || unreadNotificationsCount}
                </span>
              )}
            </button>
            <button
              className="mobile-nav-item"
              onClick={() => {
                setSafetyOpen(true);
                setMobileMenuOpen(false);
              }}
            >
              <ShieldCheck size={17} /> Safety guide
            </button>
            <div className="mobile-drawer-divider" />
            {user ? (
              <button className="mobile-nav-item" onClick={() => void handleSignOut()}>
                <LogOut size={17} /> Sign out ({user.name})
              </button>
            ) : (
              <button
                className="mobile-nav-item"
                onClick={() => {
                  setAuthModalMode("signin");
                  setMobileMenuOpen(false);
                }}
              >
                <UserRound size={17} /> Sign in / Create account
              </button>
            )}
            <button className="primary-pill mobile-drawer-cta" onClick={() => openPostForm("request")}>
              <Plus size={16} /> Post a Request
            </button>
          </div>
        )}
      </header>

      <main id="top">
        {view === "discover" && (
          <section className="hero-banner">
            <img
              className="hero-bg-image"
              src="/images/hero-sunset.jpg"
              alt=""
              aria-hidden="true"
            />
            <div className="hero-scrim" aria-hidden="true" />
            <div className="hero-inner">
              <div className="hero-copy">
                <p className="hero-script">Fly Together with</p>
                <h1>
                  Travel{" "}
                  <span className="hero-highlight">
                    Saathi
                    <svg className="hero-underline" viewBox="0 0 260 18" fill="none" aria-hidden="true">
                      <path
                        d="M4 13C66 2 184 2 256 12"
                        stroke="url(#underline-grad)"
                        strokeWidth="6"
                        strokeLinecap="round"
                      />
                      <defs>
                        <linearGradient id="underline-grad" x1="4" y1="12" x2="256" y2="12" gradientUnits="userSpaceOnUse">
                          <stop stopColor="#ffae2b" />
                          <stop offset="0.55" stopColor="#f1227b" />
                          <stop offset="1" stopColor="#6d28e8" />
                        </linearGradient>
                      </defs>
                    </svg>
                  </span>
                </h1>
                <p className="hero-subtitle">
                  Find a Kind Co-Passenger. Help Loved Ones Fly Safely.
                </p>

                <div className="hero-trust-row">
                  <div className="hero-trust-item">
                    <span className="hero-trust-icon"><Plane size={15} /></span>
                    <span>Same-Flight<br />Matching</span>
                  </div>
                  <div className="hero-trust-item">
                    <span className="hero-trust-icon"><ShieldCheck size={15} /></span>
                    <span>Parcel-Free<br />Safety Pledge</span>
                  </div>
                  <div className="hero-trust-item">
                    <span className="hero-trust-icon"><CircleHelp size={15} /></span>
                    <span>Live Status<br />& Gates</span>
                  </div>
                </div>

                <div className="hero-cta-row">
                  <button
                    className="primary-pill hero-cta"
                    onClick={() => scrollToListings(true)}
                  >
                    Start Your Journey <ArrowRight size={16} />
                  </button>
                  <button
                    className="ghost-pill hero-secondary-cta"
                    onClick={() => openPostForm("offer")}
                  >
                    Offer to help
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}

        <div className={`page-container ${view === "discover" ? "discover-overlap" : "subview-container"}`}>
          {view === "messages" ? (
            <MessagesView
              signedIn={Boolean(user)}
              conversations={conversations}
              notifications={notifications}
              unreadNotificationsCount={unreadNotificationsCount}
              activeConversationId={activeConversationId}
              messages={chatMessages}
              draftMessage={draftMessage}
              loadingThread={loadingThread}
              sending={sendingMessage}
              browserNotifPermission={browserNotifPermission}
              onRequestSignIn={() => {
                setAuthPrompt("Sign in to view your messages and notifications.");
                setAuthModalMode("signin");
              }}
              onSelectConversation={(id) => void handleSelectConversation(id)}
              onBackToList={() => setActiveConversationId(null)}
              onDraftChange={setDraftMessage}
              onSendMessage={handleSendMessage}
              onOpenNotification={handleOpenNotification}
              onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
              onEnableBrowserNotifications={handleEnableBrowserNotifications}
            />
          ) : (
            <>
              <section className="search-widget" aria-label="Search journeys">
                <div className="search-tabs" role="tablist" aria-label="Filter journey type">
                  {(
                    [
                      { id: "all", label: "All Journeys", icon: <Compass size={15} /> },
                      { id: "request", label: "Need Help", icon: <HeartHandshake size={15} /> },
                      { id: "offer", label: "Offering Help", icon: <Plane size={15} /> },
                      { id: "parents", label: "For Parents", icon: <UsersRound size={15} /> },
                    ] as { id: Filter; label: string; icon: JSX.Element }[]
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      role="tab"
                      aria-selected={filter === tab.id}
                      className={`search-tab ${filter === tab.id ? "active" : ""}`}
                      onClick={() => setFilter(tab.id)}
                    >
                      {tab.icon}
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="search-card">
                  <div className="search-grid">
                    <div className="search-cell cell-wide">
                      <span className="cell-label">Flight, City or Airport</span>
                      <div className="cell-control">
                        <MapPin size={16} className="cell-icon" />
                        <AirportAutocomplete
                          id="search-flight"
                          value={search}
                          onChange={setSearch}
                          onSelect={(airport) => setSearch(airport.iata)}
                          placeholder="e.g. AI 101, Delhi, JFK"
                          ariaLabel="Search by flight number, city, or airport"
                          bare
                        />
                      </div>
                    </div>

                    <div className="cell-divider" />

                    <label className="search-cell">
                      <span className="cell-label">Travel Date</span>
                      <div className="cell-control">
                        <CalendarDays size={16} className="cell-icon" />
                        <input
                          type="date"
                          value={dateFilter}
                          onChange={(event) => setDateFilter(event.target.value)}
                          aria-label="Filter by travel date"
                        />
                        {dateFilter && (
                          <button
                            type="button"
                            className="inline-clear"
                            aria-label="Clear date filter"
                            onClick={() => setDateFilter("")}
                          >
                            <X size={12} />
                          </button>
                        )}
                      </div>
                    </label>

                    <div className="cell-divider" />

                    <label className="search-cell">
                      <span className="cell-label">Language</span>
                      <div className="cell-control">
                        <Languages size={16} className="cell-icon" />
                        <select
                          value={languageFilter}
                          onChange={(event) => setLanguageFilter(event.target.value)}
                          aria-label="Filter by language"
                        >
                          <option value="">Any language</option>
                          {SUPPORTED_LANGUAGES.map((language) => (
                            <option key={language} value={language}>
                              {language}
                            </option>
                          ))}
                        </select>
                      </div>
                    </label>

                    <div className="cell-divider" />

                    <label className="search-cell">
                      <span className="cell-label">Assistance Need</span>
                      <div className="cell-control">
                        <HeartHandshake size={16} className="cell-icon" />
                        <select
                          value={tagFilter}
                          onChange={(event) => setTagFilter(event.target.value)}
                          aria-label="Filter by assistance need"
                        >
                          <option value="">Any need</option>
                          {ASSISTANCE_TAGS.map((tag) => (
                            <option key={tag} value={tag}>
                              {tag}
                            </option>
                          ))}
                        </select>
                      </div>
                    </label>

                    <div className="cell-divider" />

                    <label className="search-cell">
                      <span className="cell-label">Gender</span>
                      <div className="cell-control">
                        <UserRound size={16} className="cell-icon" />
                        <select
                          value={genderFilter}
                          onChange={(event) => setGenderFilter(event.target.value)}
                          aria-label="Filter by gender"
                        >
                          <option value="">Any gender</option>
                          <option value="female">Female</option>
                          <option value="male">Male</option>
                          <option value="non_binary">Non-binary</option>
                        </select>
                      </div>
                    </label>

                    <button
                      type="button"
                      className="search-gradient-btn"
                      onClick={() => scrollToListings(true)}
                    >
                      Search Trips <Search size={16} />
                    </button>
                  </div>

                  {flightQuickOptions.length > 0 && (
                    <div className="search-footer-row">
                      <div className="quick-flight-row" aria-label="Active flights">
                        <span className="quick-label">Active flights:</span>
                        {flightQuickOptions.map((code) => {
                          const active =
                            search.trim().toUpperCase().replace(/[^A-Z0-9]/g, "") ===
                            code.toUpperCase().replace(/[^A-Z0-9]/g, "");
                          return (
                            <button
                              key={code}
                              type="button"
                              className={`flight-quick-chip ${active ? "selected" : ""}`}
                              onClick={() => setSearch(active ? "" : code)}
                            >
                              <Plane size={11} /> {code}
                            </button>
                          );
                        })}
                      </div>
                      {activeFilterCount > 0 && (
                        <button type="button" className="clear-filters-btn" onClick={resetFilters}>
                          Clear all ({activeFilterCount})
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </section>

              {view === "discover" && (
                <>
                  <section className="feature-strip" aria-label="Why Travel Saathi">
                    <div className="feature-strip-items">
                      <div className="feature-item">
                        <span className="feature-icon icon-blue"><Plane size={16} /></span>
                        <span>Same-Flight Buddies</span>
                      </div>
                      <div className="feature-item">
                        <span className="feature-icon icon-amber"><Globe2 size={16} /></span>
                        <span>Language Matched</span>
                      </div>
                      <div className="feature-item">
                        <span className="feature-icon icon-teal"><ShieldCheck size={16} /></span>
                        <span>Wheelchair Aware</span>
                      </div>
                      <div className="feature-item">
                        <span className="feature-icon icon-pink"><Heart size={16} /></span>
                        <span>Voluntary & Safe</span>
                      </div>
                    </div>
                    <span className="feature-script">Fly Together, Worry Less</span>
                  </section>

                  <section className="routes-showcase">
                    <div className="section-header-row">
                      <div>
                        <h2>Popular Routes</h2>
                        <p>Major hubs where families most often coordinate a travel saathi</p>
                      </div>
                      <button
                        type="button"
                        className="outline-pill-btn"
                        onClick={() => {
                          resetFilters();
                          scrollToListings(false);
                        }}
                      >
                        View All Trips <ArrowRight size={14} />
                      </button>
                    </div>
                    <div className="routes-grid">
                      {POPULAR_ROUTES.map((route) => {
                        const selected = search.trim().toLowerCase() === route.query.toLowerCase();
                        return (
                          <button
                            key={route.city}
                            type="button"
                            className={`route-photo-card ${selected ? "selected" : ""}`}
                            onClick={() => {
                              setSearch(selected ? "" : route.query);
                              scrollToListings(false);
                            }}
                          >
                            <img src={route.image} alt={route.city} loading="lazy" />
                            <span className="route-photo-scrim" aria-hidden="true" />
                            <span className="route-photo-footer">
                              <span className="route-photo-city">
                                <MapPin size={14} /> {route.city}
                              </span>
                              <span className="route-photo-arrow" aria-hidden="true">
                                <ArrowRight size={13} />
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                </>
              )}

              <section className="listings-section" id="postings">
                <div className="section-header-row">
                  <div>
                    <h2>
                      {view === "my-trips"
                        ? "Trips you’re connected to"
                        : "Journeys looking for a saathi"}
                      <span className="results-count">{visiblePosts.length}</span>
                    </h2>
                    <p>
                      {view === "my-trips"
                        ? "A good journey begins with a good connection."
                        : "Real families and travellers sharing the same skies."}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="primary-pill section-cta"
                    onClick={() => openPostForm("request")}
                  >
                    <Plus size={15} /> Post a Journey
                  </button>
                </div>

                {loadError && <div className="inline-error" role="alert">{loadError}</div>}
                <div className="post-grid" aria-live="polite">
                  {visiblePosts.map((post) => (
                    <article className="post-card" key={post.id}>
                      <div className="post-top">
                        <div className="post-badges">
                          <span className={`post-kind ${post.kind}`}>
                            {post.kind === "request" ? "Looking for help" : "Offering help"}
                          </span>
                          {post.kind === "request" &&
                            post.requestFor === "someone_else" &&
                            post.travelerRelation && (
                              <span className="post-for-badge">
                                <UsersRound size={11} />
                                For {relationLabel(post.travelerRelation).toLowerCase()}
                              </span>
                            )}
                          {post.isOwner && (
                            <span className="tag-chip owner-chip">Your post</span>
                          )}
                        </div>
                        <div className="post-top-actions">
                          <button
                            className="save-button"
                            aria-label={`Share ${post.flight} journey`}
                            title="Share to WhatsApp or copy link"
                            onClick={() => void handleShare(post)}
                          >
                            <Share2 size={14} />
                          </button>
                          {!post.isOwner && (
                            <button
                              className={`save-button ${interested.includes(post.id) ? "saved" : ""}`}
                              disabled={connectingIds.includes(post.id)}
                              aria-label={
                                interested.includes(post.id)
                                  ? "Remove from my trips"
                                  : "Save to my trips"
                              }
                              onClick={() => void handleConnect(post, false)}
                            >
                              {interested.includes(post.id) ? (
                                <Check size={16} />
                              ) : (
                                <HeartHandshake size={16} />
                              )}
                            </button>
                          )}
                        </div>
                      </div>

                      <h3>{post.title}</h3>

                      <div className="flight-route">
                        <div className="airport">
                          <strong>{airportCode(post.from)}</strong>
                          <span>{airportCity(post.from)}</span>
                        </div>
                        <div className="route-line">
                          <span />
                          <Plane size={15} />
                          <span />
                        </div>
                        <div className="airport right">
                          <strong>{airportCode(post.to)}</strong>
                          <span>{airportCity(post.to)}</span>
                        </div>
                      </div>

                      <div className="flight-meta">
                        <span title={getAirlineName(post.flight) || undefined}>
                          <Plane size={13} /> {post.flight}
                        </span>
                        <span>
                          <CalendarDays size={13} /> {dateLabel(post.date)}
                        </span>
                        <span>
                          <Clock3 size={13} /> {post.time}
                        </span>
                      </div>

                      <div className="flight-extra-row">
                        <span className="airline-tag">
                          {getAirlineName(post.flight) || "Scheduled flight"}
                        </span>
                        <a
                          className="track-status-link"
                          href={buildFlightTrackerUrl(post.flight)}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Track status <ExternalLink size={11} />
                        </a>
                      </div>

                      <p className="post-details">{post.details}</p>

                      {((post.gender && post.gender !== "prefer_not_to_say") ||
                        (post.kind === "request" &&
                          post.preferredGender &&
                          post.preferredGender !== "any") ||
                        (post.languages && post.languages.length > 0) ||
                        (post.assistanceTags && post.assistanceTags.length > 0)) && (
                        <div className="post-tags">
                          {post.gender && post.gender !== "prefer_not_to_say" && (
                            <span className="tag-chip gender-chip">
                              <UserRound size={10} /> {genderLabel(post.gender)}
                            </span>
                          )}
                          {post.kind === "request" &&
                            post.preferredGender &&
                            post.preferredGender !== "any" && (
                              <span className="tag-chip prefer-chip">
                                Prefers {post.preferredGender}
                              </span>
                            )}
                          {post.languages?.slice(0, 3).map((language) => (
                            <span key={`lang-${language}`} className="tag-chip language-chip">
                              {language}
                            </span>
                          ))}
                          {post.assistanceTags?.slice(0, 3).map((tag) => (
                            <span key={`tag-${tag}`} className="tag-chip need-chip">
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}

                      {post.assistanceTags?.includes("Wheelchair") && (
                        <p className="wheelchair-card-note">
                          Tip: Also request free airline wheelchair assistance 48h+ before departure.
                        </p>
                      )}

                      <div className="post-divider" />

                      <div className="post-user-row">
                        <div className="user-avatar">{post.initials}</div>
                        <div className="user-name">
                          <strong>{post.name}</strong>
                          {post.kind === "request" &&
                          post.requestFor === "someone_else" &&
                          post.travelerName ? (
                            <span className="traveler-sublabel">
                              Traveller: {post.travelerName}
                            </span>
                          ) : (
                            post.verified && (
                              <span className="verified-label">
                                <ShieldCheck size={12} /> Community member
                              </span>
                            )
                          )}
                        </div>
                        <div className="contribution">
                          <strong>
                            {post.currency === "USD" ? "$" : post.currency} {post.amount}
                          </strong>
                          <span>{post.negotiable ? "open to chat" : "suggested"}</span>
                        </div>
                      </div>

                      {!post.isOwner && (
                        <button
                          className={`connect-button ${
                            interested.includes(post.id) ? "connected-button" : ""
                          }`}
                          disabled={connectingIds.includes(post.id)}
                          onClick={() => void handleConnect(post)}
                        >
                          {connectingIds.includes(post.id) ? (
                            <>
                              <Loader2 size={15} className="spin" /> Saving…
                            </>
                          ) : interested.includes(post.id) ? (
                            <>
                              <MessageCircle size={15} /> Open chat
                            </>
                          ) : (
                            <>
                              {post.kind === "request" ? "Offer to help" : "Ask about this trip"}{" "}
                              <ArrowRight size={15} />
                            </>
                          )}
                        </button>
                      )}
                    </article>
                  ))}

                  {isFetchingPosts && visiblePosts.length === 0 && (
                    <div className="empty-results">
                      <div className="empty-icon">
                        <Loader2 size={23} className="spin" />
                      </div>
                      <h3>Loading journeys…</h3>
                      <p>Checking the latest flights shared on Travel Saathi.</p>
                    </div>
                  )}

                  {!isFetchingPosts && visiblePosts.length === 0 && (
                    <div className="empty-results">
                      <div className="empty-icon">
                        {view === "my-trips" && !user ? <UserRound size={23} /> : <Search size={23} />}
                      </div>
                      <h3>
                        {view === "my-trips"
                          ? user
                            ? "No connections just yet"
                            : "Sign in to see your trips"
                          : "No journeys found"}
                      </h3>
                      <p>
                        {view === "my-trips"
                          ? user
                            ? "Offer to help or ask about a journey and it’ll be waiting here."
                            : "Your saved offers and trip inquiries are linked to your account."
                          : "Try another flight number or city, or be the first to post this route."}
                      </p>
                      {view === "my-trips" && !user && (
                        <button
                          className="primary-pill"
                          onClick={() => {
                            setAuthPrompt("Sign in to view and manage your saved trips.");
                            setAuthModalMode("signin");
                          }}
                        >
                          Sign in <ArrowRight size={15} />
                        </button>
                      )}
                      {view === "discover" && (
                        <button
                          className="primary-pill"
                          onClick={() => openPostForm("request")}
                        >
                          Post a request <ArrowRight size={15} />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </section>

              <section className="bottom-note">
                <div className="note-icon"><ShieldCheck size={21} /></div>
                <div>
                  <strong>A small kindness, with everyone’s safety in mind.</strong>
                  <p>
                    Never carry parcels or electronics for others. Assistance is voluntary and
                    complements free airline wheelchair & special assistance.
                  </p>
                </div>
                <button
                  className="outline-pill-btn safety-btn"
                  onClick={() => setSafetyOpen(true)}
                >
                  Safety Guide <ArrowUpRight size={15} />
                </button>
              </section>
            </>
          )}
        </div>
      </main>

      <footer className="site-footer">
        <div className="footer-inner">
          <div className="brand">
            <BrandMark />
            <span>
              <span className="brand-dark">Travel</span>{" "}
              <span className="brand-accent">Saathi</span>
            </span>
          </div>
          <p className="footer-copy">
            Made with care for families everywhere <HeartHandshake size={14} />
          </p>
        </div>
      </footer>

      {modalKind && (
        <PostModal
          kind={modalKind}
          loading={loading}
          defaultName={user?.name ?? ""}
          existingPosts={posts}
          onRequestSignIn={() => {
            setModalKind(null);
            setAuthModalMode("signin");
          }}
          onClose={() => setModalKind(null)}
          onKindChange={setModalKind}
          onSubmit={handlePostSubmit}
        />
      )}
      {authModalMode && (
        <AuthModal
          initialMode={authModalMode}
          promptMessage={authPrompt || undefined}
          onClose={() => {
            setAuthModalMode(null);
            setAuthPrompt("");
            setPendingConnectPost(null);
          }}
          onAuthenticated={(signedInUser, message) => {
            setUser(signedInUser);
            setAuthModalMode(null);
            setAuthPrompt("");
            const pending = pendingConnectPost;
            setPendingConnectPost(null);
            if (pending) {
              void addPostInterest(signedInUser.id, pending.id)
                .then(async () => {
                  setInterested((current) =>
                    current.includes(pending.id) ? current : [pending.id, ...current],
                  );
                  await openChatForPost(pending);
                })
                .catch((cause: unknown) => {
                  setToast(
                    cause instanceof Error
                      ? `Signed in, but could not save interest: ${cause.message}`
                      : "Signed in, but could not save your interest. Please tap again.",
                  );
                });
            } else {
              setToast(message ?? `Welcome, ${signedInUser.name}!`);
            }
          }}
        />
      )}
      {safetyOpen && <SafetyGuideModal onClose={() => setSafetyOpen(false)} />}
      {installHelpOpen && <InstallGuideModal onClose={() => setInstallHelpOpen(false)} />}
      {toast && (
        <div className="toast" role="status">
          <CheckCircle2 size={18} /> {toast}
          <button aria-label="Dismiss" onClick={() => setToast("")}>
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
}

function airportCode(value: string) {
  const match = value.match(/\(([^)]+)\)/);
  return match?.[1] ?? value.slice(0, 3).toUpperCase();
}

function airportCity(value: string) {
  return value.split("(")[0].trim();
}

function AirportAutocomplete({
  id,
  name,
  value,
  onChange,
  onSelect,
  placeholder,
  required,
  ariaLabel,
  bare = false,
}: {
  id?: string;
  name?: string;
  value: string;
  onChange: (next: string) => void;
  onSelect: (airport: AirportOption) => void;
  placeholder: string;
  required?: boolean;
  ariaLabel?: string;
  bare?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const suggestions = useMemo(() => (open ? searchAirports(value, 6) : []), [open, value]);

  const choose = (airport: AirportOption) => {
    onSelect(airport);
    setOpen(false);
    setActiveIndex(0);
  };

  return (
    <div className={`autocomplete-wrap ${bare ? "autocomplete-bare" : ""}`}>
      <div className="autocomplete-input-row">
        <input
          id={id}
          name={name}
          value={value}
          onChange={(event) => {
            onChange(event.target.value);
            setOpen(true);
            setActiveIndex(0);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => {
            window.setTimeout(() => setOpen(false), 120);
          }}
          onKeyDown={(event) => {
            if (!suggestions.length) return;
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setActiveIndex((current) => (current + 1) % suggestions.length);
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setActiveIndex((current) => (current - 1 + suggestions.length) % suggestions.length);
            } else if (event.key === "Enter" && open) {
              event.preventDefault();
              choose(suggestions[activeIndex] ?? suggestions[0]);
            } else if (event.key === "Escape") {
              setOpen(false);
            }
          }}
          placeholder={placeholder}
          autoComplete="off"
          required={required}
          aria-label={ariaLabel}
          aria-autocomplete="list"
          aria-expanded={suggestions.length > 0}
          role="combobox"
        />
        {value && (
          <button
            type="button"
            className="autocomplete-clear"
            aria-label="Clear field"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              onChange("");
              setOpen(false);
            }}
          >
            <X size={13} />
          </button>
        )}
      </div>
      {suggestions.length > 0 && (
        <ul className="autocomplete-menu" role="listbox">
          {suggestions.map((airport, index) => (
            <li
              key={`${airport.iata}-${airport.name}`}
              role="option"
              aria-selected={index === activeIndex}
              className={index === activeIndex ? "active" : ""}
              onMouseDown={(event) => {
                event.preventDefault();
              }}
              onClick={() => choose(airport)}
              onMouseEnter={() => setActiveIndex(index)}
            >
              <span className="airport-code-pill">{airport.iata}</span>
              <span className="airport-option-copy">
                <strong>{airport.city}</strong>
                <small>{airport.name}</small>
              </span>
              <span className="airport-country">{airport.country}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function InstallGuideModal({ onClose }: { onClose: () => void }) {
  const isIos =
    typeof navigator !== "undefined" && /iphone|ipad|ipod/i.test(navigator.userAgent);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      className="modal-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="post-modal auth-modal" role="dialog" aria-modal="true" aria-labelledby="install-title">
        <div className="modal-header">
          <div>
            <p className="eyebrow"><Download size={14} /> INSTALL APP</p>
            <h2 id="install-title">Add Travel Saathi to home screen</h2>
            <p>Quick one-tap access for finding flights and tracking your loved ones.</p>
          </div>
          <button className="icon-button close-modal" aria-label="Close install guide" onClick={onClose}>
            <X size={20} />
          </button>
        </div>
        <ul className="safety-list">
          {isIos ? (
            <>
              <li>
                <Share2 size={18} />
                <div>
                  <strong>1. Tap the Share button</strong>
                  <p>In Safari, tap the share icon at the bottom of your screen.</p>
                </div>
              </li>
              <li>
                <Plus size={18} />
                <div>
                  <strong>2. Choose “Add to Home Screen”</strong>
                  <p>Scroll down, tap Add to Home Screen, then tap Add.</p>
                </div>
              </li>
            </>
          ) : (
            <>
              <li>
                <Menu size={18} />
                <div>
                  <strong>1. Open your browser menu (⋮)</strong>
                  <p>Tap the three-dot menu in the top-right corner of Chrome.</p>
                </div>
              </li>
              <li>
                <Download size={18} />
                <div>
                  <strong>2. Tap “Install app” or “Add to Home screen”</strong>
                  <p>Confirm to keep Travel Saathi right on your phone.</p>
                </div>
              </li>
            </>
          )}
        </ul>
        <div className="modal-actions">
          <button type="button" className="primary-button" onClick={onClose}>Got it</button>
        </div>
      </section>
    </div>
  );
}

function SafetyGuideModal({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      className="modal-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="post-modal safety-modal" role="dialog" aria-modal="true" aria-labelledby="safety-title">
        <div className="modal-header">
          <div>
            <p className="eyebrow"><ShieldCheck size={14} /> SAFETY & PEACE OF MIND</p>
            <h2 id="safety-title">Keeping every journey safe</h2>
            <p>Simple guidelines we ask every Travel Saathi family and volunteer to follow.</p>
          </div>
          <button className="icon-button close-modal" aria-label="Close safety guide" onClick={onClose}>
            <X size={20} />
          </button>
        </div>
        <ul className="safety-list">
          <li>
            <ShieldAlert size={18} />
            <div>
              <strong>Never carry parcels, packages, or electronics</strong>
              <p>Co-passengers should only offer friendly guidance — never ask or agree to carry bags, gifts, or devices for someone else.</p>
            </div>
          </li>
          <li>
            <UsersRound size={18} />
            <div>
              <strong>Book free airline wheelchair assistance too</strong>
              <p>Request official wheelchair/special assistance directly with the airline at least 48 hours before departure so staff cover long walks and priority lanes.</p>
            </div>
          </li>
          <li>
            <MapPin size={18} />
            <div>
              <strong>Meet in public airport areas</strong>
              <p>Coordinate meetups near check-in counters or boarding gates, and keep passports, visas, boarding passes, and medicines with the traveller.</p>
            </div>
          </li>
          <li>
            <ExternalLink size={18} />
            <div>
              <strong>Share live flight status with family</strong>
              <p>Use the “Track status” link on every listing to watch departure times, delays, and gate changes together.</p>
            </div>
          </li>
        </ul>
        <div className="modal-actions">
          <button type="button" className="primary-button" onClick={onClose}>Got it</button>
        </div>
      </section>
    </div>
  );
}

function PostModal({
  kind,
  loading,
  defaultName,
  existingPosts,
  onRequestSignIn,
  onClose,
  onKindChange,
  onSubmit,
}: {
  kind: PostKind;
  loading: boolean;
  defaultName: string;
  existingPosts: AssistancePost[];
  onRequestSignIn: () => void;
  onClose: () => void;
  onKindChange: (kind: PostKind) => void;
  onSubmit: (post: NewAssistancePost) => Promise<void>;
}) {
  const [formError, setFormError] = useState("");
  const [requestFor, setRequestFor] = useState<RequestFor>("self");
  const [travelerRelation, setTravelerRelation] = useState<TravelerRelation>("parent");
  const [flight, setFlight] = useState("");
  const [date, setDate] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [time, setTime] = useState("");
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState("");
  const [lookupMatches, setLookupMatches] = useState<FlightLookupResult[]>([]);
  const [selectedMatchIndex, setSelectedMatchIndex] = useState(0);
  const [lookupCached, setLookupCached] = useState(false);
  const [selectedLanguages, setSelectedLanguages] = useState<string[]>(["English"]);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [gender, setGender] = useState<Gender | "">("");
  const [preferredGender, setPreferredGender] = useState<PreferredGender>("any");
  const [safetyAccepted, setSafetyAccepted] = useState(false);

  const isForSomeoneElse = kind === "request" && requestFor === "someone_else";
  const detectedAirline = getAirlineName(flight);
  const lookupResult = lookupMatches[selectedMatchIndex] ?? null;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const applyFlightMatch = (match: FlightLookupResult, index: number) => {
    setSelectedMatchIndex(index);
    if (match.flight) setFlight(match.flight);
    if (match.from) setFrom(match.from);
    if (match.to) setTo(match.to);
    if (match.departureTime) setTime(match.departureTime);
  };

  const toggleLanguage = (language: string) => {
    setSelectedLanguages((current) =>
      current.includes(language)
        ? current.filter((item) => item !== language)
        : [...current, language],
    );
  };

  const toggleTag = (tag: string) => {
    setSelectedTags((current) =>
      current.includes(tag) ? current.filter((item) => item !== tag) : [...current, tag],
    );
  };

  const handleFlightLookup = async () => {
    setLookupError("");
    setLookupMatches([]);
    setSelectedMatchIndex(0);
    setLookupCached(false);
    if (!flight.trim() || !date) {
      setLookupError("Enter both a flight number and travel date to auto-fill details.");
      return;
    }
    setLookupLoading(true);
    try {
      const result = await lookupFlight(flight.trim(), date);
      const matches =
        Array.isArray(result.matches) && result.matches.length > 0 ? result.matches : [result];
      setLookupMatches(matches);
      setLookupCached(Boolean(result.cached));
      applyFlightMatch(matches[0], 0);
    } catch (cause) {
      setLookupError(
        cause instanceof Error
          ? cause.message
          : "Could not look up that flight. You can still enter the trip manually.",
      );
    } finally {
      setLookupLoading(false);
    }
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError("");
    if (!safetyAccepted) {
      setFormError("Please confirm the safety & no-parcels guideline before publishing.");
      return;
    }
    const formData = new FormData(event.currentTarget);
    const amount = Number(formData.get("amount"));
    if (!Number.isFinite(amount) || amount < 0) {
      setFormError("Please enter a valid contribution amount.");
      return;
    }
    const cleanFrom = from.trim();
    const cleanTo = to.trim();
    const cleanFlight = flight.trim();
    const cleanDate = date;
    const cleanTime = time;
    const name = String(formData.get("name")).trim();
    const details = String(formData.get("details")).trim();
    const travelerName = isForSomeoneElse
      ? String(formData.get("travelerName") ?? "").trim()
      : "";
    if (!cleanFrom || !cleanTo || !cleanFlight || !cleanDate || !cleanTime || !name || !details) {
      setFormError("Please fill in all the trip details.");
      return;
    }
    const flightKey = cleanFlight.toUpperCase().replace(/[^A-Z0-9]/g, "");
    const oppositeKind: PostKind = kind === "request" ? "offer" : "request";
    const conflict = existingPosts.find(
      (post) =>
        post.isOwner &&
        post.kind === oppositeKind &&
        post.date === cleanDate &&
        post.flight.toUpperCase().replace(/[^A-Z0-9]/g, "") === flightKey,
    );
    if (conflict) {
      setFormError(
        kind === "offer"
          ? `You already asked for help on ${cleanFlight.toUpperCase()} (${cleanDate}). You can’t both ask for help and offer help on the same flight.`
          : `You already offered to help on ${cleanFlight.toUpperCase()} (${cleanDate}). You can’t both offer help and ask for help on the same flight.`,
      );
      return;
    }
    const title =
      kind === "offer"
        ? "Happy to help a fellow traveller"
        : isForSomeoneElse
          ? travelerRelation === "other"
            ? "Looking for a kind co-passenger for someone else"
            : `Looking for a kind co-passenger for my ${travelerRelation}`
          : "Looking for a kind co-passenger";

    try {
      await onSubmit({
        kind,
        name,
        initials: name.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase(),
        verified: false,
        title,
        flight: cleanFlight,
        from: cleanFrom,
        to: cleanTo,
        date: cleanDate,
        time: cleanTime,
        amount,
        currency: String(formData.get("currency")),
        negotiable: formData.get("negotiable") === "on",
        details,
        ...(gender ? { gender } : {}),
        ...(kind === "request" ? { preferredGender } : {}),
        ...(selectedLanguages.length > 0 ? { languages: selectedLanguages } : {}),
        ...(selectedTags.length > 0 ? { assistanceTags: selectedTags } : {}),
        ...(kind === "request" ? { requestFor } : {}),
        ...(isForSomeoneElse
          ? {
              travelerRelation,
              ...(travelerName ? { travelerName } : {}),
            }
          : {}),
      });
    } catch (cause) {
      setFormError(
        cause instanceof Error
          ? cause.message
          : "Could not publish your post. Please try again.",
      );
    }
  };

  return (
    <div
      className="modal-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="post-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div className="modal-header">
          <div>
            <p className="eyebrow"><HeartHandshake size={14} /> YOUR JOURNEY, YOUR WAY</p>
            <h2 id="modal-title">
              {kind === "request" ? "Ask for a helping hand" : "Offer a helping hand"}
            </h2>
            <p>
              {isForSomeoneElse
                ? "Share the trip details and find a kind co-passenger for your loved one."
                : "Share the trip details and find someone on the same journey."}
            </p>
          </div>
          <button className="icon-button close-modal" aria-label="Close dialog" onClick={onClose}>
            <X size={20} />
          </button>
        </div>

        <div className="kind-toggle" role="group" aria-label="Post type">
          <button
            className={kind === "request" ? "active" : ""}
            onClick={() => onKindChange("request")}
            type="button"
          >
            I need help
          </button>
          <button
            className={kind === "offer" ? "active" : ""}
            onClick={() => onKindChange("offer")}
            type="button"
          >
            I can help
          </button>
        </div>

        {!defaultName && (
          <div className="post-signin-hint">
            <span>Have an account? Sign in to prefill your name.</span>
            <button type="button" onClick={onRequestSignIn}>Sign in</button>
          </div>
        )}

        <form className="post-form" onSubmit={submit}>
          {kind === "request" && (
            <div className="request-for-section">
              <span className="field-label">Who is this request for?</span>
              <div className="request-for-toggle" role="group" aria-label="Who is this request for?">
                <button
                  className={requestFor === "self" ? "active" : ""}
                  onClick={() => setRequestFor("self")}
                  type="button"
                >
                  Myself
                </button>
                <button
                  className={requestFor === "someone_else" ? "active" : ""}
                  onClick={() => setRequestFor("someone_else")}
                  type="button"
                >
                  <UsersRound size={13} /> Someone else
                </button>
              </div>
              {isForSomeoneElse && (
                <div className="traveler-panel">
                  <div className="form-grid">
                    <div className="field-group">
                      <label htmlFor="traveler-relation">Traveller’s relationship</label>
                      <select
                        id="traveler-relation"
                        name="travelerRelation"
                        value={travelerRelation}
                        onChange={(event) =>
                          setTravelerRelation(event.target.value as TravelerRelation)
                        }
                      >
                        {RELATION_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="field-group">
                      <label htmlFor="traveler-name">Traveller’s name (optional)</label>
                      <input
                        id="traveler-name"
                        name="travelerName"
                        maxLength={80}
                        placeholder="e.g. Sunita M."
                      />
                    </div>
                    <div className="field-group lookup-span">
                      <span className="field-label">Traveller’s gender (optional)</span>
                      <div className="chip-grid" role="group" aria-label="Traveller's gender">
                        {GENDER_OPTIONS.map((option) => (
                          <button
                            key={option.value}
                            type="button"
                            className={`select-chip ${gender === option.value ? "selected" : ""}`}
                            onClick={() =>
                              setGender(gender === option.value ? "" : option.value)
                            }
                          >
                            {option.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {!isForSomeoneElse && (
            <div className="chips-section gender-section">
              <span className="field-label">Your gender (optional)</span>
              <div className="chip-grid" role="group" aria-label="Gender">
                {GENDER_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    className={`select-chip ${gender === option.value ? "selected" : ""}`}
                    onClick={() => setGender(gender === option.value ? "" : option.value)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {kind === "request" && (
            <div className="chips-section gender-section">
              <span className="field-label">Preferred companion gender</span>
              <div className="chip-grid" role="group" aria-label="Preferred companion gender">
                {PREFERRED_GENDER_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    className={`select-chip ${preferredGender === option.value ? "selected" : ""}`}
                    onClick={() => setPreferredGender(option.value)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="form-grid">
            <div className="field-group">
              <label htmlFor="post-name">Your name</label>
              <input
                id="post-name"
                name="name"
                defaultValue={defaultName}
                placeholder="e.g. Shreya Kapoor"
                required
              />
            </div>
            <div className="field-group">
              <label htmlFor="post-flight">Flight number</label>
              <input
                id="post-flight"
                name="flight"
                value={flight}
                onChange={(event) => {
                  setFlight(event.target.value);
                  setLookupMatches([]);
                  setLookupError("");
                }}
                placeholder="e.g. AI 101"
                required
              />
            </div>
            <div className="field-group">
              <label htmlFor="post-date">Travel date</label>
              <input
                id="post-date"
                name="date"
                type="date"
                value={date}
                onChange={(event) => {
                  setDate(event.target.value);
                  setLookupMatches([]);
                  setLookupError("");
                }}
                required
              />
            </div>
            <div className="lookup-action-cell">
              <span className="field-label">
                {detectedAirline ? detectedAirline : "Flight details"}
              </span>
              <button
                type="button"
                className="lookup-button"
                onClick={handleFlightLookup}
                disabled={lookupLoading}
              >
                {lookupLoading ? (
                  <>
                    <Loader2 size={13} className="spin" /> Looking up…
                  </>
                ) : (
                  <>
                    <Sparkles size={13} /> Auto-fill flight
                  </>
                )}
              </button>
            </div>

            {(lookupError || lookupMatches.length > 0) && (
              <div className="lookup-span">
                {lookupError && <p className="lookup-error" role="status">{lookupError}</p>}
                {lookupMatches.length > 1 && (
                  <div className="flight-match-picker" role="radiogroup" aria-label="Select matching flight leg">
                    <span className="picker-heading">
                      Multiple flights matched — select the right leg:
                    </span>
                    {lookupMatches.map((match, index) => (
                      <button
                        key={`${match.flight}-${match.fromCode}-${match.toCode}-${match.departureTime}`}
                        type="button"
                        role="radio"
                        aria-checked={index === selectedMatchIndex}
                        className={`flight-match-option ${index === selectedMatchIndex ? "selected" : ""}`}
                        onClick={() => applyFlightMatch(match, index)}
                      >
                        <strong>
                          {match.fromCode || airportCode(match.from)} →{" "}
                          {match.toCode || airportCode(match.to)}
                        </strong>
                        <span>
                          {match.departureTime || "TBA"} · {match.flight}
                          {match.airline ? ` (${match.airline})` : ""}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                {lookupResult && (
                  <div className="flight-lookup-card" role="status">
                    <div className="lookup-card-top">
                      <strong>
                        {lookupResult.airline || detectedAirline || lookupResult.flight} ·{" "}
                        {lookupResult.flight}
                      </strong>
                      <span className="lookup-status-pill">
                        {lookupResult.status || "Scheduled"}
                        {lookupCached ? " · cached" : ""}
                      </span>
                    </div>
                    <div className="lookup-card-meta">
                      {lookupResult.fromCode && lookupResult.toCode && (
                        <span>
                          {lookupResult.fromCode} → {lookupResult.toCode}
                        </span>
                      )}
                      {lookupResult.departureTerminal && (
                        <span>Dep T{lookupResult.departureTerminal}</span>
                      )}
                      {lookupResult.departureGate && (
                        <span>Gate {lookupResult.departureGate}</span>
                      )}
                      {lookupResult.arrivalTerminal && (
                        <span>Arr T{lookupResult.arrivalTerminal}</span>
                      )}
                      {lookupResult.arrivalGate && (
                        <span>Arr gate {lookupResult.arrivalGate}</span>
                      )}
                      {lookupResult.aircraft && <span>{lookupResult.aircraft}</span>}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="field-group">
              <label htmlFor="post-from">Flying from</label>
              <AirportAutocomplete
                id="post-from"
                name="from"
                value={from}
                onChange={setFrom}
                onSelect={(airport) => setFrom(airport.label)}
                placeholder="City or IATA code"
                required
              />
            </div>
            <div className="field-group">
              <label htmlFor="post-to">Flying to</label>
              <AirportAutocomplete
                id="post-to"
                name="to"
                value={to}
                onChange={setTo}
                onSelect={(airport) => setTo(airport.label)}
                placeholder="City or IATA code"
                required
              />
            </div>
            <div className="field-group">
              <label htmlFor="post-time">Departure time</label>
              <input
                id="post-time"
                name="time"
                type="time"
                value={time}
                onChange={(event) => setTime(event.target.value)}
                required
              />
            </div>
            <div className="lookup-helper-cell">
              <span className="field-label">Live status</span>
              <a
                className={`track-inline-link ${flight.trim() ? "" : "disabled"}`}
                href={flight.trim() ? buildFlightTrackerUrl(flight) : "#"}
                target={flight.trim() ? "_blank" : undefined}
                rel={flight.trim() ? "noopener noreferrer" : undefined}
                onClick={(event) => {
                  if (!flight.trim()) event.preventDefault();
                }}
              >
                Open flight tracker <ExternalLink size={12} />
              </a>
            </div>
          </div>

          <div className="chips-section">
            <span className="field-label">Languages spoken</span>
            <div className="chip-grid" role="group" aria-label="Languages spoken">
              {SUPPORTED_LANGUAGES.map((language) => (
                <button
                  key={language}
                  type="button"
                  className={`select-chip ${selectedLanguages.includes(language) ? "selected" : ""}`}
                  onClick={() => toggleLanguage(language)}
                >
                  {language}
                </button>
              ))}
            </div>
          </div>

          <div className="chips-section">
            <span className="field-label">
              {kind === "request" ? "What kind of help would be useful?" : "How can you help?"}
            </span>
            <div className="chip-grid" role="group" aria-label="Assistance tags">
              {ASSISTANCE_TAGS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  className={`select-chip ${selectedTags.includes(tag) ? "selected" : ""}`}
                  onClick={() => toggleTag(tag)}
                >
                  {tag}
                </button>
              ))}
            </div>
          </div>

          {(selectedTags.includes("Wheelchair") || isForSomeoneElse) && (
            <div className="wheelchair-reminder">
              <ShieldCheck size={15} />
              <span>
                <strong>Tip:</strong> Also request free official airline wheelchair/special
                assistance at least 48 hours before departure. Travel Saathi is a friendly
                complement, not a replacement.
              </span>
            </div>
          )}

          <label className="full-label">
            A little about this journey
            <textarea
              name="details"
              placeholder={
                isForSomeoneElse
                  ? "Share languages they speak, mobility needs, or what kind of help would make the journey easier."
                  : "Who are you travelling with? What kind of help would make the journey easier?"
              }
              rows={3}
              required
            />
          </label>

          <div className="payment-row">
            <div className="payment-description">
              <strong>Suggested thank-you amount</strong>
              <span>You and your co-passenger can agree on the amount together.</span>
            </div>
            <div className="amount-input">
              <select name="currency" aria-label="Currency">
                <option>USD</option>
                <option>INR</option>
                <option>CAD</option>
                <option>GBP</option>
              </select>
              <input name="amount" type="number" min="0" defaultValue="40" aria-label="Amount" required />
            </div>
          </div>

          <label className="checkbox-row">
            <input type="checkbox" name="negotiable" defaultChecked /> I’m happy to discuss the amount
          </label>
          <label className="checkbox-row safety-pledge">
            <input
              type="checkbox"
              checked={safetyAccepted}
              onChange={(event) => setSafetyAccepted(event.target.checked)}
              required
            />
            No parcels or electronics — I’ll keep assistance voluntary and meet in public airport areas.
          </label>

          {formError && <div className="form-error" role="alert">{formError}</div>}
          <p className="form-footnote">
            <ShieldCheck size={15} /> Identity checks are coming soon. Please only share details
            you’re comfortable making public.
          </p>
          <div className="modal-actions">
            <button type="button" className="cancel-button" onClick={onClose}>Cancel</button>
            <button type="submit" className="primary-button" disabled={loading}>
              {loading ? "Publishing…" : "Publish journey"} <ArrowRight size={16} />
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

export default App;
