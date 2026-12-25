import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Bell,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleHelp,
  Clock3,
  Compass,
  ExternalLink,
  HeartHandshake,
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
  SlidersHorizontal,
  Sparkles,
  UsersRound,
  X,
} from "lucide-react";
import {
  createAssistancePost,
  demoPosts,
  listAssistancePosts,
  lookupFlight,
} from "../backend/assistance";
import type {
  AssistancePost,
  FlightLookupResult,
  NewAssistancePost,
  PostKind,
  RequestFor,
  TravelerRelation,
} from "../backend/types";
import { isBackendApiConfigured } from "../backend/api";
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

type Filter = "all" | PostKind;
type View = "discover" | "my-trips" | "messages";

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

const relationLabel = (relation?: TravelerRelation) =>
  RELATION_OPTIONS.find((option) => option.value === relation)?.label ?? "";

const dateLabel = (date: string) =>
  new Date(`${date}T12:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

function App() {
  const [posts, setPosts] = useState<AssistancePost[]>(demoPosts);
  const [view, setView] = useState<View>("discover");
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState(() => {
    if (typeof window === "undefined") return "";
    return new URLSearchParams(window.location.search).get("flight") ?? "";
  });
  const [dateFilter, setDateFilter] = useState("");
  const [languageFilter, setLanguageFilter] = useState("");
  const [tagFilter, setTagFilter] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [safetyOpen, setSafetyOpen] = useState(false);
  const [modalKind, setModalKind] = useState<PostKind | null>(null);
  const [authModalMode, setAuthModalMode] = useState<AuthMode | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [interested, setInterested] = useState<string[]>([]);
  const [toast, setToast] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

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
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    void getCurrentAuthUser().then((loadedUser) => {
      if (active) setUser(loadedUser);
    });
    const unsubscribe = subscribeToAuthChanges((nextUser) => {
      if (active) setUser(nextUser);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const flightQuickOptions = useMemo(
    () => Array.from(new Set(posts.map((post) => post.flight))).slice(0, 8),
    [posts],
  );

  const activeFilterCount =
    (dateFilter ? 1 : 0) +
    (languageFilter ? 1 : 0) +
    (tagFilter ? 1 : 0) +
    (filter !== "all" ? 1 : 0);

  const resetFilters = () => {
    setSearch("");
    setDateFilter("");
    setLanguageFilter("");
    setTagFilter("");
    setFilter("all");
  };

  const visiblePosts = useMemo(() => {
    const normalized = search.trim().toLowerCase();
    const compactFlightSearch = normalized.replace(/[^a-z0-9]/g, "");
    return posts.filter((post) => {
      const matchesFilter = filter === "all" || post.kind === filter;
      const matchesView = view !== "my-trips" || interested.includes(post.id);
      const matchesDate = !dateFilter || post.date === dateFilter;
      const matchesLanguage =
        !languageFilter || Boolean(post.languages?.includes(languageFilter));
      const matchesTag = !tagFilter || Boolean(post.assistanceTags?.includes(tagFilter));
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
        matchesSearch
      );
    });
  }, [
    dateFilter,
    filter,
    interested,
    languageFilter,
    posts,
    search,
    tagFilter,
    view,
  ]);

  const openPostForm = (kind: PostKind) => setModalKind(kind);

  const handlePostSubmit = async (post: NewAssistancePost) => {
    setLoading(true);
    try {
      const created = await createAssistancePost(post);
      setPosts((current) => [created, ...current]);
      setModalKind(null);
      setView("discover");
      setFilter("all");
      setToast("Your post is live. Let’s find your travel saathi!");
    } catch (cause) {
      setToast(
        cause instanceof Error
          ? `Could not publish: ${cause.message}`
          : "Could not publish your post. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  };

  const handleConnect = (post: AssistancePost) => {
    setInterested((current) =>
      current.includes(post.id)
        ? current.filter((id) => id !== post.id)
        : [...current, post.id],
    );
    setToast(
      interested.includes(post.id)
        ? "Removed from My trips."
        : `Interest sent to ${post.name}. You can coordinate the details together.`,
    );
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

  const handleSignOut = async () => {
    try {
      await signOutUser();
      setUser(null);
      setToast("You’ve signed out.");
    } catch (cause) {
      setToast(cause instanceof Error ? cause.message : "Could not sign out.");
    }
  };

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileMenuOpen ? "mobile-open" : ""}`}>
        <a className="brand" href="#" onClick={() => {
          setView("discover");
          setMobileMenuOpen(false);
        }}>
          <span className="brand-mark"><Plane size={20} strokeWidth={2.5} /></span>
          <span>travel<span className="brand-light">saathi</span></span>
        </a>

        <button
          type="button"
          className="profile-switch profile-switch-btn"
          onClick={() => {
            if (user) {
              setToast(`Signed in as ${user.email}`);
            } else {
              setAuthModalMode("signin");
              setMobileMenuOpen(false);
            }
          }}
        >
          <div className={`profile-avatar ${user ? "" : "profile-avatar-guest"}`}>
            {user ? user.initials : <UsersRound size={15} />}
          </div>
          <div className="profile-copy">
            <strong>{user ? user.name : "Sign in"}</strong>
            <span>{user ? (user.isPreview ? `${user.email} (preview)` : user.email) : "Email sign in or sign up"}</span>
          </div>
          <ChevronDown size={16} className="muted-icon" />
        </button>

        <p className="nav-label">MENU</p>
        <nav className="main-nav" aria-label="Main navigation">
          <button
            className={`nav-item ${view === "discover" ? "active" : ""}`}
            onClick={() => {
              setView("discover");
              setMobileMenuOpen(false);
            }}
          >
            <Compass size={18} /> Discover
          </button>
          <button
            className={`nav-item ${view === "my-trips" ? "active" : ""}`}
            onClick={() => {
              setView("my-trips");
              setMobileMenuOpen(false);
            }}
          >
            <Plane size={18} /> My trips
            {interested.length > 0 && <span className="nav-count">{interested.length}</span>}
          </button>
          <button
            className={`nav-item ${view === "messages" ? "active" : ""}`}
            onClick={() => {
              setView("messages");
              setMobileMenuOpen(false);
              setToast("Messaging will be available when you connect with a traveller.");
            }}
          >
            <MessageCircle size={18} /> Messages
            <span className="nav-dot" />
          </button>
        </nav>

        <div className="sidebar-bottom">
          <div className="support-card">
            <div className="support-icon"><CircleHelp size={17} /></div>
            <strong>Need a hand?</strong>
            <p>We’re here to make every journey feel a little easier.</p>
            <button onClick={() => setToast("Our support team will be here soon.")}>
              Visit help centre <ArrowUpRight size={14} />
            </button>
          </div>
          <button
            className="nav-item settings-link"
            onClick={() => {
              if (user) {
                void handleSignOut();
              } else {
                setAuthModalMode("signin");
                setMobileMenuOpen(false);
              }
            }}
          >
            {user ? <LogOut size={18} /> : <UsersRound size={18} />}
            {user ? "Sign out" : "Sign in / Sign up"}
          </button>
          <div className="sidebar-footer">A little help goes a long way <HeartHandshake size={15} /></div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <button
            className="mobile-menu"
            aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((open) => !open)}
          >
            {mobileMenuOpen ? <X size={21} /> : <Menu size={21} />}
          </button>
          <div className="breadcrumb">Home <span>/</span> <strong>{view === "my-trips" ? "My trips" : view === "messages" ? "Messages" : "Discover"}</strong></div>
          <div className="topbar-actions">
            <span className={`connection-status ${isBackendApiConfigured ? "connected" : ""}`}>
              <span /> {isBackendApiConfigured ? "API configured" : "Preview mode"}
            </span>
            <button className="icon-button notification-button" aria-label="Notifications" onClick={() => setToast("You’re all caught up!")}>
              <Bell size={19} /><i />
            </button>
            {user ? (
              <div className="topbar-user-group">
                <div className="top-avatar" title={`${user.name} (${user.email})`}>{user.initials}</div>
                <button
                  type="button"
                  className="signout-button"
                  aria-label="Sign out"
                  title="Sign out"
                  onClick={() => void handleSignOut()}
                >
                  <LogOut size={15} />
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="secondary-button topbar-auth-btn"
                onClick={() => setAuthModalMode("signin")}
              >
                Sign in
              </button>
            )}
          </div>
        </header>

        <div className="content">
          <section className="welcome-row">
            <div>
              <p className="eyebrow"><Sparkles size={14} /> TRAVEL FEELS BETTER TOGETHER</p>
              <h1>{view === "my-trips" ? "Your connections" : view === "messages" ? "Messages" : "Find a friendly face in the skies."}</h1>
              <p className="welcome-subtitle">
                {view === "my-trips"
                  ? "Keep track of the journeys and people you’ve connected with."
                  : view === "messages"
                    ? "Your conversations with fellow travellers will show up here."
                    : "A little help from a co-passenger can make a world of difference."}
              </p>
            </div>
            <button className="primary-button header-cta" onClick={() => openPostForm("request")}>
              <Plus size={18} /> Post a request
            </button>
          </section>

          {view === "messages" ? (
            <section className="empty-panel messages-empty">
              <div className="empty-icon"><MessageCircle size={25} /></div>
              <h2>Your conversations start here</h2>
              <p>When you reach out to a co-passenger, you’ll be able to coordinate the little details right here.</p>
              <button className="secondary-button" onClick={() => setView("discover")}>Explore journeys <ArrowRight size={16} /></button>
            </section>
          ) : (
            <>
              {view === "discover" && (
                <section className="hero-card">
                  <div className="hero-copy">
                    <span className="hero-kicker">THE JOURNEY STARTS HERE</span>
                    <h2>Make their first flight<br />feel like they’re not alone.</h2>
                    <p>Connect with a kind co-passenger who can help your loved ones along the way.</p>
                    <button className="hero-button" onClick={() => {
                      document.getElementById("search-flight")?.focus();
                      document.getElementById("postings")?.scrollIntoView({ behavior: "smooth" });
                    }}>
                      Find a travel saathi <ArrowRight size={17} />
                    </button>
                  </div>
                  <div className="hero-art" aria-hidden="true">
                    <div className="sun-disc" />
                    <div className="hero-cloud cloud-one" />
                    <div className="hero-cloud cloud-two" />
                    <div className="hero-plane"><Plane size={56} fill="currentColor" strokeWidth={1.2} /></div>
                    <div className="hero-path" />
                    <div className="hero-stamp"><HeartHandshake size={23} /><span>Here for<br />each other</span></div>
                    <div className="hero-hill hill-back" />
                    <div className="hero-hill hill-front" />
                  </div>
                  <div className="hero-scribble">✳</div>
                </section>
              )}

              <section className="journey-search" id="postings">
                <div className="search-topline">
                  <div>
                    <h2>Find your journey</h2>
                    <p>Search by flight, city, airport, language, or travel need</p>
                  </div>
                  <div className="search-top-actions">
                    {activeFilterCount > 0 && (
                      <button className="clear-filters-btn" onClick={resetFilters}>
                        Clear all ({activeFilterCount})
                      </button>
                    )}
                    <button
                      className={`filter-button ${filtersOpen || activeFilterCount > 0 ? "active" : ""}`}
                      onClick={() => setFiltersOpen((open) => !open)}
                      aria-expanded={filtersOpen}
                    >
                      <SlidersHorizontal size={16} />
                      Filters
                      {activeFilterCount > 0 && (
                        <span className="filter-badge">{activeFilterCount}</span>
                      )}
                    </button>
                  </div>
                </div>
                <div className="search-fields">
                  <div className="search-input-wrap">
                    <Search size={18} />
                    <AirportAutocomplete
                      id="search-flight"
                      value={search}
                      onChange={setSearch}
                      onSelect={(airport) => setSearch(airport.iata)}
                      placeholder="Flight number, city or airport"
                      ariaLabel="Search by flight number, city, or airport"
                      bare
                    />
                  </div>
                  <div className="search-divider" />
                  <label className="search-select-wrap date-wrap" aria-label="Filter by travel date">
                    <CalendarDays size={17} />
                    <input
                      type="date"
                      value={dateFilter}
                      onChange={(event) => setDateFilter(event.target.value)}
                    />
                    {dateFilter && (
                      <button
                        type="button"
                        className="inline-clear"
                        aria-label="Clear date filter"
                        onClick={() => setDateFilter("")}
                      >
                        <X size={13} />
                      </button>
                    )}
                  </label>
                  <button
                    className="search-submit"
                    onClick={() => document.getElementById("search-flight")?.focus()}
                    aria-label="Search"
                  >
                    <Search size={19} />
                  </button>
                </div>
                {flightQuickOptions.length > 0 && (
                  <div className="quick-flight-row" aria-label="Quick flight filters">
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
                )}
                {filtersOpen && (
                  <div className="expanded-filters">
                    <div className="expanded-filter-group">
                      <label htmlFor="filter-language">Language spoken</label>
                      <select
                        id="filter-language"
                        value={languageFilter}
                        onChange={(event) => setLanguageFilter(event.target.value)}
                      >
                        <option value="">All languages</option>
                        {SUPPORTED_LANGUAGES.map((language) => (
                          <option key={language} value={language}>
                            {language}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="expanded-filter-group">
                      <label htmlFor="filter-need">Assistance need</label>
                      <select
                        id="filter-need"
                        value={tagFilter}
                        onChange={(event) => setTagFilter(event.target.value)}
                      >
                        <option value="">All needs</option>
                        {ASSISTANCE_TAGS.map((tag) => (
                          <option key={tag} value={tag}>
                            {tag}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}
              </section>

              <div className="listing-heading">
                <div>
                  <h2>{view === "my-trips" ? "Trips you’re connected to" : "Journeys looking for a saathi"}</h2>
                  <p>{view === "my-trips" ? "A good journey begins with a good connection." : "Real people, sharing the same skies."}</p>
                </div>
                {view === "discover" && (
                  <div className="tabs" role="tablist" aria-label="Post type">
                    {(["all", "request", "offer"] as Filter[]).map((option) => (
                      <button
                        key={option}
                        role="tab"
                        aria-selected={filter === option}
                        className={filter === option ? "selected" : ""}
                        onClick={() => setFilter(option)}
                      >
                        {option === "all" ? "All journeys" : option === "request" ? "Requests" : "Offers"}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {loadError && <div className="inline-error" role="alert">{loadError}</div>}
              <section className="post-grid" aria-live="polite">
                {visiblePosts.map((post) => (
                  <article className="post-card" key={post.id}>
                    <div className="post-top">
                      <div className="post-badges">
                        <span className={`post-kind ${post.kind}`}>
                          {post.kind === "request" ? "Looking for help" : "Offering help"}
                        </span>
                        {post.kind === "request" && post.requestFor === "someone_else" && post.travelerRelation && (
                          <span className="post-for-badge">
                            <UsersRound size={11} />
                            For {relationLabel(post.travelerRelation).toLowerCase()}
                          </span>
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
                        <button
                          className={`save-button ${interested.includes(post.id) ? "saved" : ""}`}
                          aria-label={interested.includes(post.id) ? "Remove from my trips" : "Save to my trips"}
                          onClick={() => handleConnect(post)}
                        >
                          {interested.includes(post.id) ? <Check size={17} /> : <HeartHandshake size={17} />}
                        </button>
                      </div>
                    </div>
                    <h3>{post.title}</h3>
                    <div className="flight-route">
                      <div className="airport">
                        <strong>{airportCode(post.from)}</strong>
                        <span>{airportCity(post.from)}</span>
                      </div>
                      <div className="route-line"><span /><Plane size={15} /><span /></div>
                      <div className="airport right">
                        <strong>{airportCode(post.to)}</strong>
                        <span>{airportCity(post.to)}</span>
                      </div>
                    </div>
                    <div className="flight-meta">
                      <span title={getAirlineName(post.flight) || undefined}>
                        <Plane size={14} /> {post.flight}
                      </span>
                      <span><CalendarDays size={14} /> {dateLabel(post.date)}</span>
                      <span><Clock3 size={14} /> {post.time}</span>
                    </div>
                    <div className="flight-extra-row">
                      <span className="airline-tag">{getAirlineName(post.flight) || "Scheduled flight"}</span>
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
                    {((post.languages && post.languages.length > 0) ||
                      (post.assistanceTags && post.assistanceTags.length > 0)) && (
                      <div className="post-tags">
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
                        {post.kind === "request" && post.requestFor === "someone_else" && post.travelerName ? (
                          <span className="traveler-sublabel">Traveller: {post.travelerName}</span>
                        ) : (
                          post.verified && <span className="verified-label"><ShieldCheck size={13} /> Community member</span>
                        )}
                      </div>
                      <div className="contribution">
                        <strong>{post.currency === "USD" ? "$" : post.currency} {post.amount}</strong>
                        <span>{post.negotiable ? "open to chat" : "suggested"}</span>
                      </div>
                    </div>
                    <button
                      className={`connect-button ${interested.includes(post.id) ? "connected-button" : ""}`}
                      onClick={() => handleConnect(post)}
                    >
                      {interested.includes(post.id) ? <><CheckCircle2 size={16} /> Interest sent</> : <> {post.kind === "request" ? "Offer to help" : "Ask about this trip"} <ArrowRight size={16} /></>}
                    </button>
                  </article>
                ))}
                {visiblePosts.length === 0 && (
                  <div className="empty-results">
                    <div className="empty-icon"><Search size={23} /></div>
                    <h3>{view === "my-trips" ? "No connections just yet" : "No journeys found"}</h3>
                    <p>{view === "my-trips" ? "Save a journey you’re interested in and it’ll be waiting here." : "Try another flight number or destination, or be the first to post."}</p>
                    {view === "discover" && <button className="secondary-button" onClick={() => openPostForm("request")}>Post a request <ArrowRight size={16} /></button>}
                  </div>
                )}
              </section>

              <section className="bottom-note">
                <div className="note-icon"><ShieldCheck size={20} /></div>
                <div><strong>A small kindness, with everyone’s comfort in mind.</strong><p>Never carry parcels or electronics for others. Assistance is voluntary and complements free airline special assistance.</p></div>
                <button aria-label="Learn about safety" onClick={() => setSafetyOpen(true)}><ArrowUpRight size={18} /></button>
              </section>
            </>
          )}
          <footer className="page-footer">Made with care for families everywhere <HeartHandshake size={14} /></footer>
        </div>
      </main>

      {modalKind && (
        <PostModal
          kind={modalKind}
          loading={loading}
          defaultName={user?.name ?? ""}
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
          onClose={() => setAuthModalMode(null)}
          onAuthenticated={(signedInUser, message) => {
            setUser(signedInUser);
            setAuthModalMode(null);
            setToast(message ?? `Welcome, ${signedInUser.name}!`);
          }}
        />
      )}
      {safetyOpen && <SafetyGuideModal onClose={() => setSafetyOpen(false)} />}
      {toast && <div className="toast" role="status"><CheckCircle2 size={18} /> {toast}<button aria-label="Dismiss" onClick={() => setToast("")}><X size={15} /></button></div>}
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

function SafetyGuideModal({ onClose }: { onClose: () => void }) {
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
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
  onRequestSignIn,
  onClose,
  onKindChange,
  onSubmit,
}: {
  kind: PostKind;
  loading: boolean;
  defaultName: string;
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
  const [safetyAccepted, setSafetyAccepted] = useState(false);

  const isForSomeoneElse = kind === "request" && requestFor === "someone_else";
  const detectedAirline = getAirlineName(flight);
  const lookupResult = lookupMatches[selectedMatchIndex] ?? null;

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
    const title =
      kind === "offer"
        ? "Happy to help a fellow traveller"
        : isForSomeoneElse
          ? travelerRelation === "other"
            ? "Looking for a kind co-passenger for someone else"
            : `Looking for a kind co-passenger for my ${travelerRelation}`
          : "Looking for a kind co-passenger";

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
  };

  return (
    <div className="modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="post-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div className="modal-header">
          <div>
            <p className="eyebrow"><HeartHandshake size={14} /> YOUR JOURNEY, YOUR WAY</p>
            <h2 id="modal-title">{kind === "request" ? "Ask for a helping hand" : "Offer a helping hand"}</h2>
            <p>
              {isForSomeoneElse
                ? "Share the trip details and find a kind co-passenger for your loved one."
                : "Share the trip details and find someone on the same journey."}
            </p>
          </div>
          <button className="icon-button close-modal" aria-label="Close dialog" onClick={onClose}><X size={20} /></button>
        </div>
        <div className="kind-toggle" role="group" aria-label="Post type">
          <button className={kind === "request" ? "active" : ""} onClick={() => onKindChange("request")} type="button">I need help</button>
          <button className={kind === "offer" ? "active" : ""} onClick={() => onKindChange("offer")} type="button">I can help</button>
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
                    <label>
                      Traveller’s relationship
                      <select
                        name="travelerRelation"
                        value={travelerRelation}
                        onChange={(event) => setTravelerRelation(event.target.value as TravelerRelation)}
                      >
                        {RELATION_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Traveller’s name (optional)
                      <input
                        name="travelerName"
                        maxLength={80}
                        placeholder="e.g. Sunita M."
                      />
                    </label>
                  </div>
                </div>
              )}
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
                          {match.fromCode || airportCode(match.from)} → {match.toCode || airportCode(match.to)}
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
                        {lookupResult.airline || detectedAirline || lookupResult.flight} · {lookupResult.flight}
                      </strong>
                      <span className="lookup-status-pill">
                        {lookupResult.status || "Scheduled"}
                        {lookupCached ? " · cached" : ""}
                      </span>
                    </div>
                    <div className="lookup-card-meta">
                      {lookupResult.fromCode && lookupResult.toCode && (
                        <span>{lookupResult.fromCode} → {lookupResult.toCode}</span>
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
                <strong>Tip:</strong> Also request free official airline wheelchair/special assistance at least 48 hours before departure. Travel Saathi is a friendly complement, not a replacement.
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
            <div className="payment-description"><strong>Suggested thank-you amount</strong><span>You and your co-passenger can agree on the amount together.</span></div>
            <div className="amount-input"><select name="currency" aria-label="Currency"><option>USD</option><option>INR</option><option>CAD</option><option>GBP</option></select><input name="amount" type="number" min="0" defaultValue="40" aria-label="Amount" required /></div>
          </div>
          <label className="checkbox-row"><input type="checkbox" name="negotiable" defaultChecked /> I’m happy to discuss the amount</label>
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
          <p className="form-footnote"><ShieldCheck size={15} /> Identity checks are coming soon. Please only share details you’re comfortable making public.</p>
          <div className="modal-actions">
            <button type="button" className="cancel-button" onClick={onClose}>Cancel</button>
            <button type="submit" className="primary-button" disabled={loading}>{loading ? "Publishing…" : "Publish journey"} <ArrowRight size={16} /></button>
          </div>
        </form>
      </section>
    </div>
  );
}

export default App;
