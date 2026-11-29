<script setup>
import { ref, reactive, computed, watch, nextTick, onBeforeUnmount, onMounted } from "vue";
import { apiFetch, clearSession, getSession, saveSession } from "./lib/api";

const BUDGET_CAP = Number(import.meta.env.VITE_BUDGET_CAP) || 0.25; // keep equal to MAX_RUN_BUDGET_USD in backend/.env
const HERO_PHOTO = "";
const STEPS = ["Describe", "Review", "Results"];
const YEAR = new Date().getFullYear();
const BRAND = "Pennywise";
const BRAND_NOTE = "Pennywise because every search has a spending cap.";
const BUILT_BY = "Madani"; // shown in the footer, change freely

const EXAMPLES = [
  "Series A SaaS startups in Europe selling to HR teams",
  "Mid-size logistics companies in the US hiring data engineers",
  "Fintech companies in India with 50–200 employees",
  "D2C e-commerce brands in the UK using Shopify",
];

const FEATURES = [
  {
    icon: "search",
    title: "Say it your way",
    text: "Type who you are after, the way you would tell a colleague. No filters to fiddle with and no fixed list of industries.",
  },
  {
    icon: "filter",
    title: "A cheap filter first",
    text: "A quick, low-cost pass throws out the obvious misses before anything expensive happens.",
  },
  {
    icon: "shield",
    title: "You decide who is worth it",
    text: "The run stops at a shortlist. Untick what looks wrong, approve the rest, or throw the whole run away.",
  },
  {
    icon: "score",
    title: "A score you can argue with",
    text: "Each approved company gets a 0 to 100 fit score and lands in hot, warm or cold, so you know who to write to first.",
  },
  {
    icon: "mail",
    title: "A first line to start from",
    text: "Every lead comes with a suggested angle for the opening message, and a contact email when one can be found.",
  },
  {
    icon: "wallet",
    title: "A spending limit that holds",
    text: "Every run has a cap, and a small meter in the corner shows how much of it has been used.",
  },
];

const AUDIENCE = [
  { title: "Sales and outbound teams", text: "Build a fresh target list for a new region or product without buying a database." },
  { title: "Founders doing their own outreach", text: "Find the first 25 companies worth emailing, with a reason to write to each." },
  { title: "Agencies and freelancers", text: "Research prospects for a client quickly, and keep one profile per client." },
];

const STAGES = [
  { n: "1", name: "Search", text: "Your sentence is turned into search criteria: industry, size, region and signals. You can see exactly what it understood." },
  { n: "2", name: "Filter", text: "A quick, cheap pass drops companies that clearly do not match, so no money is spent on them." },
  { n: "3", name: "You decide", text: "The run pauses on a shortlist. Untick what looks wrong and approve the rest, or reject the whole run." },
  { n: "4", name: "Score", text: "Approved companies are looked up in more depth, scored 0 to 100 and given a first line to open with." },
];

const FAQ = [
  { q: "Does a search cost money?", a: "Each run has a spending cap and a live meter shows what has been used. Rejecting the shortlist skips the expensive steps." },
  { q: "Do I need an account?", a: "No. You can search and export as a guest. An account only adds saved profiles and a run history." },
  { q: "What do hot, warm and cold mean?", a: "Hot is a score of 75 or more, warm is 50 to 74, and cold is below 50. Treat it as a way to decide who to write to first." },
  { q: "Can I take the results with me?", a: "Yes. Every finished run can be downloaded as a CSV with company, domain, score and the suggested angle." },
];

const HOW = [
  { n: "01", title: "Describe who you sell to", text: "Industry, size, region, whatever signal matters. Save it as a profile if you will reuse it." },
  { n: "02", title: "Check the shortlist", text: "Untick anything that looks wrong, then approve. Nothing is enriched until you do." },
  { n: "03", title: "Take the scored list", text: "Approved companies are enriched and ranked 0 to 100. Download them as a CSV." },
];

const DEMO_LEADS = [
  { name: "Northwind Labs", domain: "northwind.io", score: 92, tier: "hot" },
  { name: "Helio Payments", domain: "heliopay.com", score: 81, tier: "hot" },
  { name: "Brightcart", domain: "brightcart.co", score: 64, tier: "warm" },
  { name: "Orbit Freight", domain: "orbitfreight.com", score: 41, tier: "cold" },
];

/* ---------- entry gate, auth & workspace navigation ---------- */
const session = ref(getSession());
const user = computed(() => session.value?.user || null);
const guestSkipped = ref(sessionStorage.getItem("sieve_guest_skipped") === "1");
const showAuth = ref(false);
// 'landing' | 'auth' | 'app'
const view = computed(() => (user.value || guestSkipped.value ? "app" : showAuth.value ? "auth" : "landing"));

const authMode = ref("login"); // 'login' | 'register'
const authLoading = ref(false);
const authError = ref("");
const showPassword = ref(false);
const loginForm = reactive({ name: "", email: "", password: "", company: "" });
const showAccountMenu = ref(false);

const activeTab = ref("discover"); // 'discover' | 'profiles' | 'history'
const sidebarOpen = ref(false);
const navOpen = ref(false);

const profiles = ref([]);
const activeProfileId = ref(null);
const newProfile = reactive({
  name: "",
  industry: "",
  size: "",
  region: "",
  maxLeads: 5,
  query: "",
});

const runHistory = ref([]);

function skipAuthForNow() {
  guestSkipped.value = true;
  showAuth.value = false;
  sessionStorage.setItem("sieve_guest_skipped", "1");
  authError.value = "";
}

function openAuthScreen(mode = "login") {
  authMode.value = mode;
  authError.value = "";
  guestSkipped.value = false;
  showAuth.value = true;
  sessionStorage.removeItem("sieve_guest_skipped");
  showAccountMenu.value = false;
  navOpen.value = false;
  window.scrollTo({ top: 0 });
}

function goLanding() {
  showAuth.value = false;
  authError.value = "";
  window.scrollTo({ top: 0 });
}

function jump(id) {
  navOpen.value = false;
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

/* ---------- landing page: scroll animations, progress & scroll-spy ---------- */
const SECTIONS = [
  { id: "top", label: "Home" },
  { id: "features", label: "What it does" },
  { id: "how", label: "How it works" },
  { id: "control", label: "Spending" },
];
const activeSection = ref("top");
const scrollPct = ref(0);
const scrolled = ref(false);
const showTop = ref(false);
let revealIO = null;

function onLandingScroll() {
  const h = document.documentElement;
  const max = h.scrollHeight - h.clientHeight;
  scrollPct.value = max > 0 ? Math.min(100, (h.scrollTop / max) * 100) : 0;
  scrolled.value = h.scrollTop > 12;
  showTop.value = h.scrollTop > 700;
  const probe = window.innerHeight * 0.4;
  let current = "top";
  for (const s of SECTIONS) {
    const el = document.getElementById(s.id);
    if (el && el.getBoundingClientRect().top <= probe) current = s.id;
  }
  activeSection.value = current;
}
function observeNew() {
  if (!revealIO) return;
  document.querySelectorAll(".landing .reveal:not(.in), .app-shell .reveal:not(.in)").forEach((el) => revealIO.observe(el));
}
function teardownLanding() {
  revealIO?.disconnect();
  revealIO = null;
  window.removeEventListener("scroll", onLandingScroll);
  window.removeEventListener("resize", onLandingScroll);
}
function setupLanding() {
  teardownLanding();
  revealIO = new IntersectionObserver(
    (entries) =>
      entries.forEach((e) => {
        if (e.isIntersecting) {
          e.target.classList.add("in");
          revealIO.unobserve(e.target);
        }
      }),
    { threshold: 0.12, rootMargin: "0px 0px -6% 0px" }
  );
  observeNew();
  window.addEventListener("scroll", onLandingScroll, { passive: true });
  window.addEventListener("resize", onLandingScroll);
  onLandingScroll();
}
watch(
  view,
  async (v) => {
    if (v === "landing" || v === "app") {
      await nextTick();
      setupLanding();
    } else {
      teardownLanding();
    }
  },
  { immediate: true }
);
watch([activeTab, () => status.value, () => loading.value], async () => {
  await nextTick();
  observeNew();
});
onBeforeUnmount(teardownLanding);

async function fetchProfiles() {
  if (!session.value?.access_token) {
    profiles.value = [];
    return;
  }
  try {
    const rows = await apiFetch("/profiles");
    profiles.value = Array.isArray(rows) ? rows : [];
  } catch {
    if (!getSession()?.access_token) {
      session.value = null;
      profiles.value = [];
    }
  }
}

async function fetchHistory() {
  if (!session.value?.access_token) {
    runHistory.value = [];
    return;
  }
  try {
    const rows = await apiFetch("/history");
    runHistory.value = Array.isArray(rows) ? rows : [];
  } catch {
    if (!getSession()?.access_token) {
      session.value = null;
      runHistory.value = [];
    }
  }
}

onMounted(async () => {
  session.value = getSession();
  if (session.value?.access_token) {
    await Promise.all([fetchProfiles(), fetchHistory()]);
  }
});

function switchTab(tab) {
  error.value = "";
  activeTab.value = tab;
  sidebarOpen.value = false;
  window.scrollTo({ top: 0, behavior: "smooth" });
}

async function handleAuthSubmit() {
  authError.value = "";
  authLoading.value = true;
  const endpoint = authMode.value === "register" ? "/auth/register" : "/auth/login";
  const body =
    authMode.value === "register"
      ? {
          name: loginForm.name.trim(),
          email: loginForm.email.trim(),
          password: loginForm.password,
          company: loginForm.company.trim(),
        }
      : {
          email: loginForm.email.trim(),
          password: loginForm.password,
        };

  try {
    const data = await apiFetch(endpoint, {
      method: "POST",
      body: JSON.stringify(body),
    });
    saveSession(data);
    session.value = getSession();
    guestSkipped.value = false;
    showAuth.value = false;
    sessionStorage.removeItem("sieve_guest_skipped");
    Object.assign(loginForm, { name: "", email: "", password: "", company: "" });
    await Promise.all([fetchProfiles(), fetchHistory()]);
  } catch (err) {
    authError.value = err.message || "Authentication failed";
  } finally {
    authLoading.value = false;
  }
}

function logout() {
  clearSession();
  session.value = null;
  guestSkipped.value = false;
  showAuth.value = false;
  sessionStorage.removeItem("sieve_guest_skipped");
  showAccountMenu.value = false;
  profiles.value = [];
  runHistory.value = [];
  activeProfileId.value = null;
  reset();
}

async function saveNewProfile() {
  if (!newProfile.name.trim() || !newProfile.query.trim()) return;
  if (!session.value?.access_token) {
    openAuthScreen("login");
    authError.value = "Sign in or create an account to save customer profiles.";
    return;
  }
  try {
    const created = await apiFetch("/profiles", {
      method: "POST",
      body: JSON.stringify({
        name: newProfile.name.trim(),
        industry: newProfile.industry.trim() || "General B2B",
        size: newProfile.size.trim() || "Any size",
        region: newProfile.region.trim() || "Global",
        max_leads: Number(newProfile.maxLeads) || 5,
        query: newProfile.query.trim(),
      }),
    });
    profiles.value.unshift(created);
    Object.assign(newProfile, { name: "", industry: "", size: "", region: "", maxLeads: 5, query: "" });
  } catch (err) {
    error.value = err.message;
  }
}

function saveCurrentAsProfile() {
  if (!icpQuery.value.trim()) {
    error.value = "Write a search description first, then save it as a profile.";
    return;
  }
  if (!session.value?.access_token) {
    openAuthScreen("register");
    authError.value = "Create a free account to save reusable customer profiles.";
    return;
  }
  newProfile.query = icpQuery.value;
  newProfile.maxLeads = maxLeads.value;
  newProfile.name = icpQuery.value.slice(0, 32) + (icpQuery.value.length > 32 ? "..." : "");
  switchTab("profiles");
}

function loadProfile(p) {
  icpQuery.value = p.query;
  maxLeads.value = p.maxLeads || p.max_leads || 5;
  activeProfileId.value = p.id;
  switchTab("discover");
}

async function deleteProfile(id) {
  try {
    await apiFetch(`/profiles/${id}`, { method: "DELETE" });
    profiles.value = profiles.value.filter((p) => p.id !== id);
    if (activeProfileId.value === id) activeProfileId.value = null;
  } catch (err) {
    error.value = err.message;
  }
}

async function clearRunHistory() {
  try {
    await apiFetch("/history", { method: "DELETE" });
    runHistory.value = [];
  } catch (err) {
    error.value = err.message;
  }
}

/* ---------- core agent state ---------- */
const icpQuery = ref("");
const maxLeads = ref(5);
const loading = ref(false);
const loadingMsg = ref("");
const error = ref("");

const runId = ref(null);
const status = ref("idle");
const budgetSpent = ref(0);
const icpPlan = ref(null);
const pendingLeads = ref([]);
const selectedDomains = ref([]);
const scoredLeads = ref([]);

const filter = ref("all");
const open = ref(null);
const stamp = ref("");
const showRaw = ref(false);
const ringsReady = ref(false);
const broken = reactive(new Set());

/* ---------- derived ---------- */
const statusLabel = computed(
  () =>
    ({
      idle: "Ready",
      running: "Working",
      awaiting_approval: "Needs your review",
      completed: "Complete",
      rejected: "Rejected",
    })[status.value] || status.value
);
const step = computed(() => {
  if (status.value === "completed" || status.value === "rejected") return 2;
  if (status.value === "awaiting_approval") return 1;
  return 0;
});
const budgetPct = computed(() => Math.min(100, (budgetSpent.value / BUDGET_CAP) * 100));
const sortedLeads = computed(() => [...scoredLeads.value].sort((a, b) => (b.score ?? -1) - (a.score ?? -1)));
const visibleLeads = computed(() =>
  sortedLeads.value.filter((l) => filter.value === "all" || tier(l.score) === filter.value)
);
const counts = computed(() => {
  const c = { all: scoredLeads.value.length, hot: 0, warm: 0, cold: 0 };
  scoredLeads.value.forEach((l) => c[tier(l.score)]++);
  return c;
});
const heroStyle = computed(() =>
  HERO_PHOTO ? { backgroundImage: `linear-gradient(rgba(15,26,58,.55),rgba(15,26,58,.55)),url(${HERO_PHOTO})` } : {}
);
const greeting = computed(() => {
  const h = new Date().getHours();
  const g = h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
  return user.value?.name ? `${g}, ${user.value.name.split(" ")[0]}` : g;
});
const planEntries = computed(() => {
  const plan = icpPlan.value;
  if (!plan || typeof plan !== "object" || Array.isArray(plan)) return [];
  return Object.entries(plan);
});

/* ---------- helpers ---------- */
const fmt = (n) => Number(n || 0).toFixed(n > 0 && n < 0.1 ? 5 : 2);
const tier = (s) => (s >= 75 ? "hot" : s >= 50 ? "warm" : "cold");
const logoUrl = (d) => `https://www.google.com/s2/favicons?domain=${encodeURIComponent(d || "")}&sz=64`;
const initials = (n = "") =>
  String(n || "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("") || "?";
const hue = (s = "") => [...String(s || "")].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);
const label = (k) => String(k ?? "").replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const isList = (v) => Array.isArray(v);

const displayBudget = ref(0);
let raf = 0;
watch(
  budgetSpent,
  (to) => {
    cancelAnimationFrame(raf);
    const target = Number(to) || 0;
    const from = displayBudget.value;
    const t0 = performance.now();
    const stepFn = (t) => {
      const p = Math.min(1, (t - t0) / 700);
      displayBudget.value = from + (target - from) * (1 - Math.pow(1 - p, 3));
      if (p < 1) raf = requestAnimationFrame(stepFn);
    };
    raf = requestAnimationFrame(stepFn);
  },
  { immediate: true }
);

let ticker = null;
function startTicker(msgs) {
  stopTicker();
  let i = 0;
  loadingMsg.value = msgs[0];
  ticker = setInterval(() => {
    i = Math.min(i + 1, msgs.length - 1);
    loadingMsg.value = msgs[i];
  }, 2600);
}
function stopTicker() {
  clearInterval(ticker);
  ticker = null;
}
onBeforeUnmount(() => {
  stopTicker();
  cancelAnimationFrame(raf);
});

watch(scoredLeads, async () => {
  ringsReady.value = false;
  await nextTick();
  setTimeout(() => (ringsReady.value = true), 80);
});

function scrollTo(id) {
  nextTick(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }));
}

/* ---------- API ---------- */
async function startRun() {
  if (!icpQuery.value.trim()) {
    error.value = "Enter what kind of companies or leads you are looking for.";
    return;
  }

  loading.value = true;
  error.value = "";
  scoredLeads.value = [];
  pendingLeads.value = [];
  selectedDomains.value = [];
  icpPlan.value = null;
  runId.value = null;
  status.value = "running";
  startTicker(["Reading your description", "Searching for matching companies", "Filtering weak fits before enrichment"]);

  try {
    const data = await apiFetch("/runs", {
      method: "POST",
      body: JSON.stringify({
        icp_query: icpQuery.value.trim(),
        max_leads: Number(maxLeads.value) || 5,
      }),
    });
    const leads = data.prefiltered_leads || data.pending_leads || data.leads || data.candidates || [];

    runId.value = data.run_id;
    status.value = data.status || "awaiting_approval";
    budgetSpent.value = data.budget_spent_usd || 0;
    icpPlan.value = data.icp_plan || null;
    pendingLeads.value = leads;
    selectedDomains.value = leads.map((l) => l.domain).filter(Boolean);
    scoredLeads.value = data.scored_leads || [];
    if (session.value?.access_token) await fetchHistory();
    scrollTo(status.value === "awaiting_approval" ? "review" : "results");
  } catch (err) {
    error.value = err.message;
    status.value = "idle";
  } finally {
    loading.value = false;
    stopTicker();
  }
}

async function handleDecision(approved) {
  if (!runId.value) return;
  loading.value = true;
  error.value = "";
  filter.value = "all";
  startTicker(approved ? ["Enriching approved leads", "Scoring fit", "Generating outreach angles"] : ["Closing the run"]);

  const keep = pendingLeads.value.filter((l) => selectedDomains.value.includes(l.domain));
  try {
    const data = await apiFetch(`/runs/${runId.value}/approve`, {
      method: "POST",
      body: JSON.stringify({
        approved,
        approved_domains: approved ? selectedDomains.value : [],
        approved_leads: approved ? keep : [],
      }),
    });
    stamp.value = approved ? "Approved" : "Rejected";
    setTimeout(() => (stamp.value = ""), 1500);
    status.value = data.status || (approved ? "completed" : "rejected");
    if (data.budget_spent_usd !== undefined) budgetSpent.value = data.budget_spent_usd;
    scoredLeads.value = data.scored_leads || [];

    if (session.value?.access_token) {
      await fetchHistory();
    } else {
      runHistory.value.unshift({
        id: runId.value,
        query: icpQuery.value.trim(),
        date: new Date().toLocaleDateString(),
        leadsCount: scoredLeads.value.length,
        spent: budgetSpent.value,
        status: status.value,
      });
    }
    scrollTo("results");
  } catch (err) {
    error.value = err.message;
  } finally {
    loading.value = false;
    stopTicker();
  }
}

/* ---------- actions ---------- */
function toggleAll(on) {
  selectedDomains.value = on ? pendingLeads.value.map((l) => l.domain).filter(Boolean) : [];
}
async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {}
}
function exportCsv() {
  const cols = ["company_name", "domain", "email", "score", "angle"];
  const cell = (v) => {
    v = v == null ? "" : String(v);
    if (/^[=+\-@]/.test(v)) v = "'" + v;
    return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  };
  const csv = [cols.join(","), ...sortedLeads.value.map((l) => cols.map((c) => cell(l[c])).join(","))].join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = "leads.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function reset() {
  status.value = "idle";
  runId.value = null;
  icpPlan.value = null;
  pendingLeads.value = [];
  scoredLeads.value = [];
  budgetSpent.value = 0;
  window.scrollTo({ top: 0, behavior: "smooth" });
}
</script>

<template>
  <!-- logo mark, reused everywhere with <use> -->
  <svg width="0" height="0" style="position: absolute" aria-hidden="true" focusable="false">
    <symbol id="sv-mark" viewBox="0 0 32 34">
      <g fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
        <path d="M3 11.5h26" />
        <path d="M4.5 11.5c0 7.2 5 12 11.5 12s11.5-4.8 11.5-12" />
      </g>
      <g fill="currentColor">
        <circle cx="10.5" cy="15" r="1.15" />
        <circle cx="16" cy="15" r="1.15" />
        <circle cx="21.5" cy="15" r="1.15" />
        <circle cx="13.2" cy="19.3" r="1.15" />
        <circle cx="18.8" cy="19.3" r="1.15" />
      </g>
      <circle cx="16" cy="29.6" r="2.2" style="fill: var(--grain, var(--ultra))" />
      <circle cx="10.8" cy="27.2" r="1.05" fill="currentColor" opacity="0.4" />
    </symbol>
  </svg>

  <!-- ==================== PUBLIC LANDING PAGE ==================== -->
  <div v-if="view === 'landing'" class="landing">
    <header :class="['lp-nav', { scrolled }]">
      <div class="lp-nav-inner">
        <div class="lp-brand" role="link" tabindex="0" @click="jump('top')" @keyup.enter="jump('top')">
          <svg class="brand-mark" width="26" height="28" viewBox="0 0 32 34" aria-hidden="true"><use href="#sv-mark" /></svg>
          <span class="brand-name">{{ BRAND }}</span>
        </div>

        <nav :class="['lp-links', { open: navOpen }]" aria-label="Primary">
          <button :class="['lp-link', { active: activeSection === 'features' }]" @click="jump('features')">What it does</button>
          <button :class="['lp-link', { active: activeSection === 'how' }]" @click="jump('how')">How it works</button>
          <button :class="['lp-link', { active: activeSection === 'control' }]" @click="jump('control')">Spending</button>
          <div class="lp-links-cta">
            <button class="btn" @click="openAuthScreen('login')">Sign in</button>
            <button class="btn primary" @click="openAuthScreen('register')">Start free</button>
          </div>
        </nav>

        <div class="lp-actions">
          <button class="btn ghost-dark" @click="openAuthScreen('login')">Sign in</button>
          <button class="btn primary" @click="openAuthScreen('register')">Start free</button>
        </div>
        <button class="lp-burger" aria-label="Menu" @click="navOpen = !navOpen">{{ navOpen ? "✕" : "☰" }}</button>
      </div>
      <div class="lp-progress" aria-hidden="true"><i :style="{ width: scrollPct + '%' }"></i></div>
    </header>

    <nav class="side-dots" aria-label="Page sections">
      <button
        v-for="s in SECTIONS"
        :key="s.id"
        type="button"
        :class="['dot-nav', { active: activeSection === s.id }]"
        :aria-label="s.label"
        @click="jump(s.id)"
      >
        <span>{{ s.label }}</span>
      </button>
    </nav>
    <button type="button" :class="['to-top', { show: showTop }]" aria-label="Back to top" @click="jump('top')">↑</button>

    <!-- HERO -->
    <section id="top" class="lp-hero">
      <div class="lp-wrap lp-hero-grid">
        <div class="lp-hero-copy">
          <span class="eyebrow reveal" style="--d: 0">A lead finder that asks before it spends</span>
          <h1 class="reveal" style="--d: 1">Find the companies <em>worth calling.</em></h1>
          <p class="lede reveal" style="--d: 2">
            {{ BRAND_NOTE }} Describe who you sell to and it builds a shortlist, then stops and waits for you. Only the
            companies you approve get looked up in depth, so you see what you are spending before you spend it.
          </p>
          <div class="lp-cta-row reveal" style="--d: 3">
            <button class="btn primary lg" @click="openAuthScreen('register')">Create a free account</button>
            <button class="btn lg" @click="skipAuthForNow">Try it as a guest</button>
          </div>
          <ul class="lp-trust reveal" style="--d: 4">
            <li>No card needed</li>
            <li>One spending cap per run</li>
            <li>CSV export</li>
          </ul>
        </div>

        <div class="lp-preview reveal right" style="--d: 2" aria-hidden="true">
          <div class="pv-window">
            <div class="pv-bar"><span>Example run</span><span>Sample data</span></div>
            <div class="pv-body">
              <p class="pv-query">“Series A SaaS startups in Europe selling to HR teams”</p>
              <div class="pv-meta">
                <span>4 companies scored</span>
                <span class="pv-spend">Spent <b>$0.04</b> of ${{ BUDGET_CAP.toFixed(2) }}</span>
              </div>
              <div class="pv-dist"><span class="hot" style="width: 50%"></span><span class="warm" style="width: 25%"></span><span class="cold" style="width: 25%"></span></div>
              <ul class="pv-list">
                <li v-for="(d, i) in DEMO_LEADS" :key="d.domain" :style="{ '--i': i }">
                  <span class="rank">{{ i + 1 }}</span>
                  <span class="logo"><b>{{ initials(d.name) }}</b></span>
                  <span class="pv-name"><strong>{{ d.name }}</strong><small>{{ d.domain }}</small></span>
                  <span :class="['pv-score', d.tier]">{{ d.score }}</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </div>

      <button type="button" class="scroll-cue" aria-label="Scroll to features" @click="jump('features')">
        <span>Scroll</span>
        <span class="mouse"><i></i></span>
      </button>
    </section>

    <!-- FACTS -->
    <section class="lp-strip">
      <div class="lp-wrap strip-grid">
        <div class="reveal" style="--d: 0"><b>3 steps</b><span>from a sentence to a scored list</span></div>
        <div class="reveal" style="--d: 1"><b>0–100</b><span>fit score for every lead</span></div>
        <div class="reveal" style="--d: 2"><b>${{ BUDGET_CAP.toFixed(2) }}</b><span>spending cap per run</span></div>
        <div class="reveal" style="--d: 3"><b>You first</b><span>nothing is enriched until you approve</span></div>
      </div>
    </section>

    <!-- FEATURES -->
    <section id="features" class="lp-section">
      <div class="lp-wrap">
        <div class="section-head reveal">
          <span class="kicker">What it does</span>
          <h2>A short list of things it does well</h2>
          <p>No maze of dashboards. You describe, you check, you take the list.</p>
        </div>
        <div class="feat-grid">
          <article v-for="(f, i) in FEATURES" :key="f.title" class="feat reveal" :style="{ '--d': i % 3 }">
            <span class="feat-icon">
              <svg v-if="f.icon === 'search'" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
              <svg v-else-if="f.icon === 'filter'" viewBox="0 0 24 24"><path d="M3 5h18l-7 8v6l-4-2v-4L3 5Z" /></svg>
              <svg v-else-if="f.icon === 'shield'" viewBox="0 0 24 24"><path d="M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6l-7-3Z" /><path d="m9 12 2 2 4-4" /></svg>
              <svg v-else-if="f.icon === 'score'" viewBox="0 0 24 24"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></svg>
              <svg v-else-if="f.icon === 'mail'" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></svg>
              <svg v-else viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="13" rx="2" /><path d="M16 12.5h2M3 10h18" /></svg>
            </span>
            <h3>{{ f.title }}</h3>
            <p>{{ f.text }}</p>
          </article>
        </div>
      </div>
    </section>

    <!-- HOW IT WORKS -->
    <section id="how" class="lp-section alt">
      <div class="lp-wrap">
        <div class="section-head reveal">
          <span class="kicker">How it works</span>
          <h2>From a sentence to a scored list</h2>
          <p>Three steps, and you are in charge of all of them.</p>
        </div>
        <ol class="how-grid">
          <li v-for="(h, i) in HOW" :key="h.n" class="reveal" :style="{ '--d': i }">
            <span class="how-n">{{ h.n }}</span>
            <h3>{{ h.title }}</h3>
            <p>{{ h.text }}</p>
          </li>
        </ol>
      </div>
    </section>

    <!-- SPENDING -->
    <section id="control" class="lp-section">
      <div class="lp-wrap control-grid">
        <div class="reveal left">
          <span class="kicker">Spending</span>
          <h2>See the cost before it happens</h2>
          <p class="lede dark">
            Most lead tools enrich everything and send the bill afterwards. Here a cheap first pass builds the shortlist,
            the run pauses, and you choose what gets enriched.
          </p>
          <ul class="check-list">
            <li><span class="tick">✓</span> A live spend meter on every screen</li>
            <li><span class="tick">✓</span> A cap on each run</li>
            <li><span class="tick">✓</span> Reject a run and skip the expensive part entirely</li>
          </ul>
        </div>
        <div class="control-card reveal right" aria-hidden="true">
          <div class="cc-title">Example run</div>
          <div class="cc-row"><span>First pass, find and filter</span><b>$0.01</b></div>
          <div class="cc-row"><span>Enrich 6 approved companies</span><b>$0.03</b></div>
          <div class="cc-row"><span>Score and write angles</span><b>$0.02</b></div>
          <div class="meter big"><i class="fill" style="--w: 24%"></i></div>
          <div class="cc-foot"><span>Illustrative numbers</span><b>$0.06 of ${{ BUDGET_CAP.toFixed(2) }} cap</b></div>
        </div>
      </div>
    </section>

    <!-- CLOSING -->
    <section class="lp-cta-band">
      <div class="lp-wrap cta-inner reveal">
        <h2>Try it on one search.</h2>
        <p>Make an account to keep your profiles and history, or just use it as a guest.</p>
        <div class="lp-cta-row">
          <button class="btn go lg" @click="openAuthScreen('register')">Start free</button>
          <button class="btn ghost lg" @click="skipAuthForNow">Continue as guest</button>
        </div>
      </div>
    </section>

    <footer class="lp-footer">
      <div class="lp-wrap lp-footer-inner">
        <div class="lp-brand light">
          <svg class="brand-mark" width="24" height="26" viewBox="0 0 32 34" aria-hidden="true"><use href="#sv-mark" /></svg>
          <span class="brand-name">{{ BRAND }}</span>
        </div>
        <span class="muted-light">© {{ YEAR }} · Built by {{ BUILT_BY }}</span>
        <div class="foot-links">
          <button class="foot-link" @click="jump('features')">What it does</button>
          <button class="foot-link" @click="jump('how')">How it works</button>
          <button class="foot-link" @click="openAuthScreen('login')">Sign in</button>
        </div>
      </div>
    </footer>
  </div>

  <!-- ==================== LOGIN / REGISTER PAGE ==================== -->
  <div v-else-if="view === 'auth'" class="auth-page">
    <aside class="auth-side">
      <div class="lp-brand light" role="link" tabindex="0" @click="goLanding" @keyup.enter="goLanding">
        <svg class="brand-mark" width="28" height="30" viewBox="0 0 32 34" aria-hidden="true"><use href="#sv-mark" /></svg>
        <span class="brand-name">{{ BRAND }}</span>
      </div>

      <div class="auth-side-copy">
        <h2>Pick up where you left off.</h2>
        <p>Sign in to keep your saved profiles and run history. Or skip it and use {{ BRAND }} as a guest for a quick try.</p>
        <ul class="side-points">
          <li><span class="tick">✓</span> Profiles you can reuse</li>
          <li><span class="tick">✓</span> A history of every run</li>
          <li><span class="tick">✓</span> CSV export, always</li>
        </ul>
      </div>

      <div class="auth-side-art" aria-hidden="true">
        <div class="sieve">
          <span v-for="n in 5" :key="'ag' + n" class="gate" :class="{ amber: n === 4 }"></span>
          <i
            v-for="n in 18"
            :key="'ad' + n"
            class="dot"
            :class="{ fall: n % 3 === 0 }"
            :style="{ '--d': n * 0.36 + 's', '--y': ((n * 37) % 70) + 12 + '%' }"
          ></i>
        </div>
      </div>
    </aside>

    <main class="auth-main">
      <button class="back-link" type="button" @click="goLanding">← Back to home</button>

      <div class="auth-card">
        <h1>{{ authMode === "register" ? "Make an account" : "Welcome back" }}</h1>
        <p class="muted sub">
          {{
            authMode === "register"
              ? "It takes a minute, and your profiles and history are saved."
              : "Sign in to load your profiles and past runs."
          }}
        </p>

        <div class="auth-tabs" role="tablist">
          <button type="button" role="tab" :aria-selected="authMode === 'login'" :class="['auth-tab', { active: authMode === 'login' }]" @click="authMode = 'login'; authError = ''">Sign in</button>
          <button type="button" role="tab" :aria-selected="authMode === 'register'" :class="['auth-tab', { active: authMode === 'register' }]" @click="authMode = 'register'; authError = ''">Create account</button>
        </div>

        <p v-if="authError" class="error compact" role="alert">{{ authError }}</p>

        <form class="profile-form" @submit.prevent="handleAuthSubmit">
          <label v-if="authMode === 'register'" class="field">
            Full name
            <input v-model="loginForm.name" autocomplete="name" placeholder="Jane Doe" required />
          </label>
          <label class="field">
            Email address
            <input v-model="loginForm.email" type="email" autocomplete="email" placeholder="you@company.com" required />
          </label>
          <label class="field">
            Password
            <span class="pw">
              <input
                v-model="loginForm.password"
                :type="showPassword ? 'text' : 'password'"
                :minlength="authMode === 'register' ? 8 : 1"
                :autocomplete="authMode === 'register' ? 'new-password' : 'current-password'"
                placeholder="Your password"
                required
              />
              <button type="button" class="pw-toggle" @click="showPassword = !showPassword">{{ showPassword ? "Hide" : "Show" }}</button>
            </span>
          </label>
          <label v-if="authMode === 'register'" class="field">
            Company or team <span class="opt">(optional)</span>
            <input v-model="loginForm.company" autocomplete="organization" placeholder="Where you work" />
          </label>
          <button type="submit" class="btn primary lg block" :disabled="authLoading">
            {{ authLoading ? "One moment…" : authMode === "register" ? "Create account" : "Sign in" }}
          </button>
        </form>

        <div class="auth-divider"><span>or</span></div>

        <button type="button" class="btn lg block skip-btn" @click="skipAuthForNow">Continue as guest</button>
        <small class="muted center-note">
          Guests can search and export straight away. Sign in later to keep profiles.
        </small>
      </div>
    </main>
  </div>

  <!-- ==================== MAIN WORKSPACE ==================== -->
  <div v-else class="app-shell">
    <!-- STICKY HEADER -->
    <header class="app-header">
      <div class="header-left">
        <button class="menu-toggle" aria-label="Toggle sidebar" @click="sidebarOpen = !sidebarOpen">☰</button>
        <div class="brand" @click="switchTab('discover')">
          <svg class="brand-mark" width="24" height="26" viewBox="0 0 32 34" aria-hidden="true"><use href="#sv-mark" /></svg>
          <div>
            <b>{{ BRAND }}</b>
            <small>Lead finder</small>
          </div>
        </div>
      </div>

      <div class="header-right">
        <span :class="['badge', 'st-' + status]"><i></i>{{ statusLabel }}</span>

        <div class="budget" :title="`Run budget cap: $${BUDGET_CAP}`">
          <div class="budget-row">
            <span>Spent</span><b>${{ fmt(displayBudget) }}</b><span class="cap">/${{ BUDGET_CAP.toFixed(2) }}</span>
          </div>
          <div class="meter"><i :class="{ warn: budgetPct > 70 }" :style="{ width: budgetPct + '%' }"></i></div>
        </div>

        <div class="auth-wrap">
          <div v-if="!user" class="row-gap">
            <span class="guest-pill">Guest</span>
            <button class="btn small primary" @click="openAuthScreen('login')">Sign in</button>
          </div>
          <div v-else class="user-menu">
            <button class="avatar-btn" @click="showAccountMenu = !showAccountMenu">
              <span class="avatar-circle">{{ initials(user.name) }}</span>
              <span class="avatar-name">{{ user.name }}</span>
            </button>
            <div v-if="showAccountMenu" class="dropdown">
              <div class="dropdown-head">
                <strong>{{ user.name }}</strong>
                <small class="muted">{{ user.email }}</small>
                <small v-if="user.company" class="muted">{{ user.company }}</small>
              </div>
              <button class="dropdown-item" @click="switchTab('profiles'); showAccountMenu = false">Customer Profiles</button>
              <button class="dropdown-item" @click="switchTab('history'); showAccountMenu = false">Run History</button>
              <button class="dropdown-item danger" @click="logout">Sign out</button>
            </div>
          </div>
        </div>
      </div>
      <div class="lp-progress" aria-hidden="true"><i :style="{ width: scrollPct + '%' }"></i></div>
    </header>

    <!-- BODY: SIDEBAR + SCROLLABLE MAIN -->
    <div class="app-body">
      <div v-if="sidebarOpen" class="sidebar-backdrop" @click="sidebarOpen = false"></div>

      <!-- LEFT SIDEBAR -->
      <aside :class="['sidebar', { open: sidebarOpen }]">
        <div class="side-section">
          <div class="side-label">Workspace</div>
          <nav class="side-nav" aria-label="Sidebar navigation">
            <button :class="['side-link', { active: activeTab === 'discover' }]" @click="switchTab('discover')">
              <span class="side-ico"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg></span>
              <span class="side-text">Discover Leads</span>
            </button>
            <button :class="['side-link', { active: activeTab === 'profiles' }]" @click="switchTab('profiles')">
              <span class="side-ico"><svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 3.5-7 8-7s8 3 8 7" /></svg></span>
              <span class="side-text">Customer Profiles</span>
              <span class="nav-count">{{ profiles.length }}</span>
            </button>
            <button :class="['side-link', { active: activeTab === 'history' }]" @click="switchTab('history')">
              <span class="side-ico"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg></span>
              <span class="side-text">Run History</span>
              <span v-if="runHistory.length" class="nav-count">{{ runHistory.length }}</span>
            </button>
          </nav>
        </div>

        <div class="side-section">
          <div class="side-label">Saved Profiles</div>
          <div class="side-profiles">
            <button
              v-for="p in profiles.slice(0, 5)"
              :key="p.id"
              :class="['side-profile-btn', { active: activeProfileId === p.id }]"
              @click="loadProfile(p)"
            >
              <strong>{{ p.name }}</strong>
              <small>{{ p.region }} · {{ p.maxLeads || p.max_leads || 5 }} leads</small>
            </button>
            <div v-if="!profiles.length" class="muted" style="padding: 0 8px; font-size: 12.5px">
              {{ user ? "No saved profiles yet." : "Sign in to save profiles." }}
            </div>
          </div>
        </div>

        <div v-if="!user" class="side-footer-card">
          <div class="side-label" style="padding: 0">Guest session</div>
          <button type="button" class="link" @click="openAuthScreen('register')">Create an account to save your work →</button>
        </div>
      </aside>

      <!-- SCROLLABLE CONTENT + FOOTER -->
      <div class="main-wrap">
        <main class="main-content">
          <div v-if="error" class="error" role="alert" style="margin: 0 0 18px">
            <b>Something went wrong.</b> {{ error }}
            <button class="link" style="margin-left: 8px" @click="error = ''">Dismiss</button>
          </div>

          <!-- TAB 1: DISCOVER -->
          <template v-if="activeTab === 'discover'">
            <div v-if="!user" class="guest-banner">
              <span>You are browsing in <b>Guest mode</b>. Runs work normally, and you can sign in anytime to save history &amp; profiles.</span>
              <button class="btn small primary" @click="openAuthScreen('login')">Sign in / Register</button>
            </div>

            <div v-if="activeProfileId" class="active-profile-bar">
              <span>Active customer profile: <b>{{ profiles.find((p) => p.id === activeProfileId)?.name }}</b></span>
              <button class="link" @click="activeProfileId = null">Clear</button>
            </div>

            <!-- Hero + Composer -->
            <section id="workspace-top" class="hero">
              <div class="hero-copy">
                <span class="eyebrow small"><i></i> {{ greeting }}</span>
                <h1>Who are you looking for?</h1>
                <p>
                  Describe the companies in your own words. You will see a shortlist first, and nothing is enriched, or
                  charged, until you approve it.
                </p>

                <form class="composer" @submit.prevent="startRun">
                  <textarea
                    v-model="icpQuery"
                    rows="3"
                    placeholder="Describe the companies or leads you want to find (any industry, stage, or region)..."
                    required
                    aria-label="Lead search description"
                  ></textarea>
                  <div class="chips">
                    <button v-for="ex in EXAMPLES.slice(0, 3)" :key="ex" type="button" class="chip" @click="icpQuery = ex">{{ ex }}</button>
                    <button type="button" class="chip save-chip" @click="saveCurrentAsProfile">+ Save as profile</button>
                  </div>
                  <div class="composer-row">
                    <label class="num">
                      Up to
                      <input v-model.number="maxLeads" type="number" min="1" max="25" />
                      leads
                    </label>
                    <button class="btn primary" :disabled="loading">
                      {{ loading ? "Agent is working" : "Start lead discovery" }}
                    </button>
                  </div>
                </form>
              </div>

              <div class="hero-art" :class="{ photo: HERO_PHOTO }" :style="heroStyle" aria-hidden="true">
                <div class="sieve big">
                  <span v-for="n in 5" :key="'g' + n" class="gate" :class="{ amber: n === 4 }"></span>
                  <i
                    v-for="n in 22"
                    :key="'d' + n"
                    class="dot"
                    :class="{ fall: n % 3 === 0 }"
                    :style="{ '--d': n * 0.42 + 's', '--y': ((n * 37) % 70) + 12 + '%' }"
                  ></i>
                </div>
                <div class="art-labels"><span>Search</span><span>Filter</span><span>You decide</span><span>Score</span></div>
              </div>
            </section>

            <!-- Overview Cards -->
            <section v-if="status === 'idle' && !loading" class="overview-grid">
              <div class="overview-card reveal" style="--d: 0">
                <span class="step-num">01</span>
                <h3>Describe it</h3>
                <p class="muted">Say who you are after, in your own words. Any industry, size or region.</p>
              </div>
              <div class="overview-card reveal" style="--d: 1">
                <span class="step-num">02</span>
                <h3>Check the shortlist</h3>
                <p class="muted">Untick the ones that do not fit. Nothing is enriched until you approve.</p>
              </div>
              <div class="overview-card reveal" style="--d: 2">
                <span class="step-num">03</span>
                <h3>Take the list</h3>
                <p class="muted">Approved companies are scored 0–100, each with a first line to open with. Download as CSV.</p>
              </div>
            </section>

            <!-- ABOUT: what this website is -->
            <button v-if="status === 'idle' && !loading" type="button" class="scroll-hint" @click="jump('about')">
              <span>What is {{ BRAND }}?</span>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M6 13l6 6 6-6" /></svg>
            </button>

            <div v-if="status === 'idle' && !loading" class="about">
              <section id="about" class="about-block">
                <div class="about-head reveal">
                  <span class="kicker">About this site</span>
                  <h2>{{ BRAND }} finds companies to sell to, and lets you decide what is worth paying for.</h2>
                  <p>
                    Most lead tools charge you to look up everything and hand over the bill afterwards. {{ BRAND }} works the
                    other way round. It builds a cheap shortlist from your description, stops, and only enriches the companies
                    you approve.
                  </p>
                </div>
                <div class="aud-grid">
                  <article v-for="(a, i) in AUDIENCE" :key="a.title" class="aud reveal" :style="{ '--d': i }">
                    <h3>{{ a.title }}</h3>
                    <p>{{ a.text }}</p>
                  </article>
                </div>
              </section>

              <section class="about-block">
                <div class="about-head reveal">
                  <span class="kicker">One run, start to finish</span>
                  <h2>What happens when you press Start</h2>
                </div>
                <ol class="stage-list">
                  <li v-for="(st, i) in STAGES" :key="st.name" class="stage reveal" :style="{ '--d': i }">
                    <span class="stage-n">{{ st.n }}</span>
                    <div>
                      <h3>{{ st.name }}</h3>
                      <p>{{ st.text }}</p>
                    </div>
                  </li>
                </ol>
              </section>

              <section class="about-block two">
                <div class="reveal left">
                  <span class="kicker">What you get back</span>
                  <h2>A ranked list, not a pile of rows</h2>
                  <p class="muted">
                    Each company comes with a score, a short reason to get in touch and, when one can be found, a contact
                    email. Filter by hot, warm or cold, and download the lot as a CSV.
                  </p>
                  <ul class="check-list small">
                    <li><span class="tick">✓</span> Score from 0 to 100</li>
                    <li><span class="tick">✓</span> A suggested opening line for each lead</li>
                    <li><span class="tick">✓</span> Spend shown for the run, and per lead</li>
                  </ul>
                </div>
                <div class="sample reveal right" aria-hidden="true">
                  <div class="sample-bar"><span>Sample result</span><span>Not real data</span></div>
                  <div v-for="(d, i) in DEMO_LEADS.slice(0, 3)" :key="d.domain" class="sample-row">
                    <span class="rank">{{ i + 1 }}</span>
                    <span class="logo"><b>{{ initials(d.name) }}</b></span>
                    <span class="pv-name"><strong>{{ d.name }}</strong><small>{{ d.domain }}</small></span>
                    <span :class="['pv-score', d.tier]">{{ d.score }}</span>
                  </div>
                </div>
              </section>

              <section class="about-block">
                <div class="about-head reveal">
                  <span class="kicker">Good to know</span>
                  <h2>Short answers</h2>
                </div>
                <div class="faq">
                  <details v-for="(f, i) in FAQ" :key="f.q" class="faq-item reveal" :style="{ '--d': i % 2 }">
                    <summary>{{ f.q }}<span class="faq-plus" aria-hidden="true"></span></summary>
                    <p>{{ f.a }}</p>
                  </details>
                </div>
                <div class="about-cta reveal">
                  <span>Ready? Describe who you are looking for.</span>
                  <button class="btn primary" @click="jump('workspace-top')">Back to the search box</button>
                </div>
              </section>
            </div>

            <!-- Progress -->
            <ol v-if="step > 0 || loading" class="steps" aria-label="Progress">
              <li v-for="(s, i) in STEPS" :key="s" :class="{ done: i < step, on: i === step }">
                <span>{{ i < step ? "✓" : i + 1 }}</span>{{ s }}
              </li>
            </ol>

            <!-- Working -->
            <section v-if="loading" class="card working" aria-live="polite">
              <div class="sieve">
                <span v-for="n in 5" :key="'g' + n" class="gate" :class="{ amber: n === 4 }"></span>
                <i
                  v-for="n in 16"
                  :key="'d' + n"
                  class="dot"
                  :class="{ fall: n % 3 === 0 }"
                  :style="{ '--d': n * 0.3 + 's', '--y': ((n * 41) % 70) + 12 + '%' }"
                ></i>
              </div>
              <p class="working-msg">{{ loadingMsg }}</p>
              <p class="muted">Working through your query and budget guardrails.</p>
            </section>

            <!-- ICP Plan -->
            <section v-if="icpPlan" class="card">
              <div class="card-head">
                <h2>Parsed search criteria</h2>
                <button class="link" type="button" @click="showRaw = !showRaw">{{ showRaw ? "Hide raw JSON" : "Show raw JSON" }}</button>
              </div>
              <pre v-if="showRaw" class="json">{{ JSON.stringify(icpPlan, null, 2) }}</pre>
              <dl v-else-if="planEntries.length" class="plan">
                <template v-for="[k, v] in planEntries" :key="String(k)">
                  <dt>{{ label(k) }}</dt>
                  <dd>
                    <template v-if="isList(v)"><span v-for="(x, idx) in v" :key="`${String(k)}-${idx}`" class="tag">{{ x }}</span></template>
                    <template v-else>{{ v }}</template>
                  </dd>
                </template>
              </dl>
              <p v-else class="muted">{{ String(icpPlan) }}</p>
            </section>

            <!-- Review Gate -->
            <section v-if="status === 'awaiting_approval'" id="review" class="card gate-card">
              <div class="card-head">
                <div>
                  <h2>Review {{ pendingLeads.length }} candidates</h2>
                  <p class="muted">Uncheck any company you do not want to enrich or score.</p>
                </div>
                <div class="row-gap">
                  <button type="button" class="btn small" @click="toggleAll(true)">Select all</button>
                  <button type="button" class="btn small" @click="toggleAll(false)">Clear</button>
                </div>
              </div>

              <TransitionGroup name="rise" tag="div" class="leads">
                <label
                  v-for="(l, i) in pendingLeads"
                  :key="l.domain || l.source_url || i"
                  class="lead"
                  :class="{ off: !selectedDomains.includes(l.domain) }"
                  :style="{ '--i': i }"
                >
                  <input v-model="selectedDomains" type="checkbox" :value="l.domain" />
                  <span class="logo" :style="{ '--h': hue(l.domain) }">
                    <b>{{ initials(l.company_name) }}</b>
                    <img v-if="l.domain && !broken.has(l.domain)" :src="logoUrl(l.domain)" alt="" loading="lazy" @error="broken.add(l.domain)" />
                  </span>
                  <span class="lead-body">
                    <strong>{{ l.company_name }}</strong>
                    <span class="muted"> {{ l.domain }}</span>
                    <span v-if="l.description" class="desc">{{ l.description }}</span>
                  </span>
                </label>
              </TransitionGroup>

              <div class="decide">
                <span>{{ selectedDomains.length }} of {{ pendingLeads.length }} selected</span>
                <div class="row-gap">
                  <button class="btn ghost" :disabled="loading" @click="handleDecision(false)">Reject run</button>
                  <button class="btn go" :disabled="loading || !selectedDomains.length" @click="handleDecision(true)">
                    {{ loading ? "Enriching and scoring" : `Approve ${selectedDomains.length} ${selectedDomains.length === 1 ? "lead" : "leads"}` }}
                  </button>
                </div>
              </div>
            </section>

            <!-- Results -->
            <section v-if="status === 'completed' || status === 'rejected'" id="results" class="card">
              <template v-if="status === 'rejected'">
                <h2>Run rejected</h2>
                <p class="muted">No enrichment was run. Spent ${{ fmt(budgetSpent) }}.</p>
                <button class="btn primary" style="margin-top: 12px" @click="reset">Start another run</button>
              </template>

              <template v-else-if="!scoredLeads.length">
                <h2>No scored leads returned</h2>
                <p class="muted">Try another query or select candidates at the review step.</p>
                <button class="btn primary" style="margin-top: 12px" @click="reset">Start another run</button>
              </template>

              <template v-else>
                <div class="card-head">
                  <div>
                    <h2 class="big">{{ counts.all }} {{ counts.all === 1 ? "lead" : "leads" }} scored, {{ counts.hot }} hot.</h2>
                    <p class="muted">
                      Spent ${{ fmt(budgetSpent) }} of ${{ BUDGET_CAP.toFixed(2) }}, about ${{ fmt(budgetSpent / counts.all) }} per lead. Hot is 75 or more.
                    </p>
                  </div>
                  <div class="row-gap">
                    <button class="btn small" @click="exportCsv">Download CSV</button>
                    <button class="btn small" @click="reset">New run</button>
                  </div>
                </div>

                <div class="dist" role="img" :aria-label="`${counts.hot} hot, ${counts.warm} warm, ${counts.cold} cold`">
                  <span class="hot" :style="{ width: (counts.hot / counts.all) * 100 + '%' }"></span>
                  <span class="warm" :style="{ width: (counts.warm / counts.all) * 100 + '%' }"></span>
                  <span class="cold" :style="{ width: (counts.cold / counts.all) * 100 + '%' }"></span>
                </div>

                <div class="chips tabs">
                  <button
                    v-for="f in ['all', 'hot', 'warm', 'cold']"
                    :key="f"
                    class="chip"
                    :class="{ on: filter === f }"
                    :aria-pressed="filter === f"
                    @click="filter = f"
                  >
                    {{ f[0].toUpperCase() + f.slice(1) }} {{ counts[f] }}
                  </button>
                </div>

                <TransitionGroup name="rise" tag="ol" class="results">
                  <li v-for="(l, i) in visibleLeads" :key="l.domain || l.company_name || i" :style="{ '--i': i }">
                    <button class="res" :aria-expanded="open === l.domain" @click="open = open === l.domain ? null : l.domain">
                      <span class="rank">{{ i + 1 }}</span>
                      <span class="logo" :style="{ '--h': hue(l.domain) }">
                        <b>{{ initials(l.company_name) }}</b>
                        <img v-if="l.domain && !broken.has(l.domain)" :src="logoUrl(l.domain)" alt="" loading="lazy" @error="broken.add(l.domain)" />
                      </span>
                      <span class="res-main">
                        <strong>{{ l.company_name }}</strong>
                        <span class="muted">{{ l.domain }}</span>
                      </span>
                      <svg class="ring" :class="tier(l.score)" viewBox="0 0 44 44" role="img" :aria-label="`Score ${l.score} out of 100`">
                        <circle cx="22" cy="22" r="18" class="track" />
                        <circle
                          cx="22"
                          cy="22"
                          r="18"
                          class="arc"
                          :style="{ strokeDasharray: (ringsReady ? (l.score || 0) * 1.131 : 0) + ' 113.1' }"
                        />
                        <text x="22" y="26.5" text-anchor="middle">{{ l.score }}</text>
                      </svg>
                    </button>
                    <div v-show="open === l.domain" class="more">
                      <p v-if="l.angle"><b>Outreach angle.</b> {{ l.angle }}</p>
                      <p v-if="l.email" class="mail">
                        {{ l.email }}
                        <button class="link" @click="copy(l.email)">Copy email</button>
                      </p>
                    </div>
                  </li>
                </TransitionGroup>
              </template>
            </section>
          </template>

          <!-- TAB 2: CUSTOMER PROFILES -->
          <template v-else-if="activeTab === 'profiles'">
            <div class="page-title">
              <h1>Customer profiles</h1>
              <p class="muted">Reusable target segments you can load into any search.</p>
            </div>

            <section v-if="!user" class="card empty-card">
              <h2>Sign in to save customer profiles</h2>
              <p class="muted" style="margin: 8px 0 14px">
                Customer profiles are stored privately per user. Sign in or create a free account to save and reuse search templates.
              </p>
              <div class="row-gap">
                <button class="btn primary" @click="openAuthScreen('login')">Sign in</button>
                <button class="btn" @click="openAuthScreen('register')">Create account</button>
              </div>
            </section>

            <template v-else>
              <section class="card" style="margin-top: 0">
                <div class="card-head">
                  <div>
                    <h2>Create customer profile</h2>
                    <p class="muted">Save reusable target queries to your account.</p>
                  </div>
                </div>
                <form class="profile-form" @submit.prevent="saveNewProfile">
                  <div class="grid-2">
                    <label class="field">
                      Profile name
                      <input v-model="newProfile.name" placeholder="Target segment name" required />
                    </label>
                    <label class="field">
                      Industry
                      <input v-model="newProfile.industry" placeholder="Industry or vertical" />
                    </label>
                    <label class="field">
                      Company size
                      <input v-model="newProfile.size" placeholder="Employee range" />
                    </label>
                    <label class="field">
                      Region
                      <input v-model="newProfile.region" placeholder="Country or region" />
                    </label>
                  </div>
                  <label class="field">
                    Search query
                    <textarea v-model="newProfile.query" rows="2" placeholder="Describe the companies you want to discover..." required></textarea>
                  </label>
                  <div class="composer-row" style="padding: 0">
                    <label class="num">
                      Default max leads
                      <input v-model.number="newProfile.maxLeads" type="number" min="1" max="25" />
                    </label>
                    <button type="submit" class="btn primary">Save profile</button>
                  </div>
                </form>
              </section>

              <section class="card">
                <h2>Saved profiles ({{ profiles.length }})</h2>
                <div v-if="!profiles.length" class="muted" style="margin-top: 10px">No saved profiles for this account yet.</div>
                <div v-else class="profile-grid">
                  <article v-for="p in profiles" :key="p.id" class="profile-card">
                    <div class="profile-top">
                      <strong>{{ p.name }}</strong>
                      <span class="tag">{{ p.industry }}</span>
                    </div>
                    <p class="muted profile-meta">{{ p.size }} · {{ p.region }} · Max {{ p.maxLeads || p.max_leads || 5 }} leads</p>
                    <p class="profile-query">“{{ p.query }}”</p>
                    <div class="row-gap" style="margin-top: 12px">
                      <button class="btn small primary" @click="loadProfile(p)">Load into search</button>
                      <button class="btn small" @click="deleteProfile(p.id)">Delete</button>
                    </div>
                  </article>
                </div>
              </section>
            </template>
          </template>

          <!-- TAB 3: RUN HISTORY -->
          <template v-else-if="activeTab === 'history'">
            <div class="page-title">
              <h1>Run history</h1>
              <p class="muted">
                {{ user ? "Your account's saved search runs." : "Session runs. Sign in to save runs permanently across sessions." }}
              </p>
            </div>
            <section class="card" style="margin-top: 0">
              <div class="card-head">
                <h2>All runs</h2>
                <button v-if="runHistory.length && user" class="btn small" @click="clearRunHistory">Clear history</button>
              </div>
              <div v-if="!runHistory.length" class="muted">No runs recorded yet.</div>
              <div v-else class="leads">
                <div v-for="h in runHistory" :key="h.id" class="history-row">
                  <div>
                    <strong>{{ h.query }}</strong>
                    <div class="muted">{{ h.date }} · {{ h.leadsCount ?? h.leads_count ?? 0 }} leads · Spent ${{ fmt(h.spent ?? h.spent_usd) }}</div>
                  </div>
                  <span :class="['badge', 'st-' + h.status]"><i></i>{{ h.status }}</span>
                </div>
              </div>
            </section>
          </template>
        </main>

        <!-- FOOTER -->
        <footer class="app-footer">
          <div class="footer-left">
            <b>{{ BRAND }}</b>
            <span class="muted">Built by {{ BUILT_BY }}. A lead finder that asks before it spends.</span>
          </div>
          <div class="footer-links">
            <button class="link" @click="switchTab('discover')">Discover</button>
            <button class="link" @click="switchTab('profiles')">Profiles</button>
            <button class="link" @click="switchTab('history')">History</button>
          </div>
        </footer>
      </div>
    </div>

    <button type="button" :class="['to-top', { show: showTop }]" aria-label="Back to top" @click="jump('workspace-top')">↑</button>

    <nav class="tabbar" aria-label="Main">
      <button :class="{ active: activeTab === 'discover' }" @click="switchTab('discover')">
        <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg><span>Discover</span>
      </button>
      <button :class="{ active: activeTab === 'profiles' }" @click="switchTab('profiles')">
        <svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 3.5-7 8-7s8 3 8 7" /></svg><span>Profiles</span>
      </button>
      <button :class="{ active: activeTab === 'history' }" @click="switchTab('history')">
        <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg><span>History</span>
      </button>
    </nav>

    <Transition name="stamp">
      <div v-if="stamp" class="stamp" :class="stamp.toLowerCase()" aria-hidden="true">{{ stamp }}</div>
    </Transition>
  </div>
</template>

<style>
@import url("https://fonts.googleapis.com/css2?family=Newsreader:ital,opsz,wght@0,6..72,400..700;1,6..72,400..600&family=Public+Sans:wght@400;500;600;700&display=swap");

:root {
  color-scheme: light;
  --paper: #f6f4ee;
  --surface: #fffdf9;
  --ink: #1d1c1a;
  --ink-2: #2e2c28;
  --muted: #66625a;
  --line: #dedacf;
  --ultra: #2a3f6f;
  --ultra-dark: #1d2d52;
  --ultra-soft: #ece9e0;
  --flame: #a3361f;
  --amber: #9a6b12;
  --hot: #1d1c1a;
  --warm: #8a8474;
  --cold: #b5b09f;
  --ok: #2f6b3f;
  --head: "Newsreader", Georgia, "Times New Roman", serif;
  --body: "Public Sans", "Segoe UI", system-ui, sans-serif;
  --header-h: 64px;
  --sidebar-w: 250px;
  --shadow-sm: 0 1px 0 rgba(29, 28, 26, 0.04);
  --shadow-md: 0 6px 18px rgba(29, 28, 26, 0.07);
  --shadow-lg: 0 18px 40px rgba(29, 28, 26, 0.1);
}

html { scroll-behavior: smooth; }
body {
  display: block;
  min-height: 100vh;
  margin: 0;
  background: var(--paper);
  color: var(--ink);
  font: 400 15px/1.55 var(--body);
  -webkit-font-smoothing: antialiased;
}
#app {
  display: block;
  min-height: 100vh;
  width: 100%;
  max-width: none;
  margin: 0;
  padding: 0;
  text-align: left;
}
*, *::before, *::after { box-sizing: border-box; }
button, input, textarea { font: inherit; color: inherit; }
:focus-visible { outline: 2px solid var(--ultra); outline-offset: 2px; }
h1, h2, h3 { font-family: var(--head); margin: 0; letter-spacing: -0.01em; }
.landing h1, .landing h2, .landing h3,
.auth-page h1, .auth-page h2, .auth-page h3,
.app-shell h1, .app-shell h2, .app-shell h3 { color: var(--ink); opacity: 1; }
.cta-inner h2, .auth-side-copy h2 { color: #fff; }
.lp-hero h1 { color: var(--ink); }
p { margin: 0; }
.muted { color: var(--muted); font-size: 0.9rem; }
.tick { display: inline-grid; place-items: center; width: 18px; height: 18px; border-radius: 50%; background: var(--ultra-soft); color: var(--ultra); font-size: 11px; font-weight: 600; flex-shrink: 0; }

.btn { border: 1px solid var(--line); background: var(--surface); border-radius: 6px; padding: 10px 18px; cursor: pointer; font-weight: 600; font-size: 14px; transition: all 0.15s; box-shadow: var(--shadow-sm); }
.btn:hover:not(:disabled) { border-color: var(--ink); transform: translateY(-1px); }
.btn.small { padding: 6px 12px; font-size: 13px; }
.btn.lg { padding: 13px 22px; font-size: 15px; border-radius: 8px; }
.btn.block { width: 100%; }
.btn.primary { background: var(--ultra); border-color: var(--ultra); color: #fff; box-shadow: 0 6px 18px rgba(30, 64, 175, 0.22); }
.btn.primary:hover:not(:disabled) { background: var(--ultra-dark); border-color: var(--ultra-dark); }
.btn.ghost { background: transparent; color: #fff; border-color: rgba(255, 255, 255, 0.35); box-shadow: none; }
.btn.ghost:hover:not(:disabled) { border-color: #fff; background: rgba(255, 255, 255, 0.08); }
.btn.ghost-dark { background: transparent; border-color: transparent; box-shadow: none; }
.btn.ghost-dark:hover:not(:disabled) { background: var(--paper); border-color: transparent; transform: none; }
.btn.go { background: #fff; color: var(--ink); border-color: #fff; }
.btn:disabled { opacity: 0.5; cursor: not-allowed; }
.link { background: none; border: 0; padding: 0; color: var(--ultra); cursor: pointer; font-size: 13px; text-decoration: underline; }

.eyebrow { display: inline-flex; align-items: center; gap: 8px; padding: 6px 14px; border-radius: 99px; background: var(--ultra-soft); color: var(--ultra); font-size: 13px; font-weight: 600; }
.eyebrow i { width: 7px; height: 7px; border-radius: 50%; background: var(--ultra); animation: pulse 1.6s infinite; }
.eyebrow.small { font-size: 12.5px; padding: 4px 12px; margin-bottom: 14px; }
.kicker { display: inline-block; color: var(--ultra); font: 700 13px var(--body); text-transform: uppercase; letter-spacing: 0.08em; margin-bottom: 10px; }

.landing { background: var(--paper); color: var(--ink); overflow-x: clip; }
.lp-wrap { max-width: 1120px; margin: 0 auto; padding: 0 clamp(18px, 4vw, 32px); }
.lp-hero, .lp-section, .lp-strip, .lp-cta-band { scroll-margin-top: 64px; }

.lp-nav { position: sticky; top: 0; z-index: 60; background: rgba(246, 244, 238, 0.92); backdrop-filter: blur(10px); border-bottom: 1px solid var(--line); transition: box-shadow 0.25s; }
.lp-nav.scrolled { box-shadow: 0 4px 18px rgba(29, 28, 26, 0.06); }
.lp-nav-inner { max-width: 1120px; margin: 0 auto; padding: 0 clamp(18px, 4vw, 32px); height: 64px; display: flex; align-items: center; justify-content: space-between; gap: 20px; }
.lp-brand { display: flex; align-items: center; gap: 10px; cursor: pointer; color: var(--ink); }
.lp-brand.light { color: #f6f4ee; --grain: #f6f4ee; }
.brand-mark { display: block; color: var(--ink); flex-shrink: 0; }
.lp-brand.light .brand-mark { color: #f6f4ee; }
.brand-name { font: 600 25px/1 var(--head); letter-spacing: -0.01em; }
.lp-links { display: flex; align-items: center; gap: 2px; margin-left: 28px; flex: 1; }
.lp-link { position: relative; background: none; border: 0; padding: 8px 12px; font-weight: 500; font-size: 14.5px; color: var(--muted); cursor: pointer; }
.lp-link:hover, .lp-link.active { color: var(--ink); }
.lp-link::after { content: ""; position: absolute; left: 12px; right: 12px; bottom: 2px; height: 1.5px; background: var(--ink); transform: scaleX(0); transform-origin: left; transition: transform 0.25s; }
.lp-link.active::after { transform: scaleX(1); }
.lp-links-cta { display: none; }
.lp-actions { display: flex; gap: 8px; }
.lp-burger { display: none; background: none; border: 1px solid var(--line); border-radius: 6px; padding: 6px 12px; font-size: 18px; cursor: pointer; }
.btn.ghost-dark { background: transparent; border-color: transparent; box-shadow: none; }
.btn.ghost-dark:hover:not(:disabled) { background: rgba(29, 28, 26, 0.06); border-color: transparent; }
.lp-progress { position: absolute; left: 0; right: 0; bottom: -1px; height: 2px; }
.lp-progress i { display: block; height: 100%; background: var(--ink); transition: width 0.12s linear; }

.lp-hero { position: relative; padding: clamp(40px, 7vw, 88px) 0 clamp(88px, 10vw, 120px); }
@media (min-width: 961px) and (min-height: 640px) {
  .lp-hero { min-height: calc(100vh - 64px); display: flex; align-items: center; }
  .lp-hero > .lp-wrap { width: 100%; }
}
.lp-hero-grid { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 0.9fr); gap: clamp(28px, 5vw, 72px); align-items: center; }
.eyebrow { display: inline-flex; align-items: center; gap: 10px; padding: 0; background: none; border-radius: 0; color: var(--muted); font: 600 12.5px var(--body); letter-spacing: 0.1em; text-transform: uppercase; }
.eyebrow::before { content: ""; width: 28px; height: 1px; background: var(--ink); }
.eyebrow i { display: none; }
.eyebrow.small { margin-bottom: 12px; padding: 0; }
.lp-hero h1 { font: 500 clamp(42px, 6vw, 76px)/1 var(--head); letter-spacing: -0.02em; margin: 20px 0 22px; color: var(--ink); }
.lp-hero h1 em { font-style: italic; color: var(--ultra); padding-bottom: 0.08em; background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 200 8' preserveAspectRatio='none'%3E%3Cpath d='M2 5.5C34 1.8 70 6.8 104 3.6S168 5.4 198 2.4' fill='none' stroke='%232a3f6f' stroke-width='2.2' stroke-linecap='round'/%3E%3C/svg%3E") no-repeat 0 100% / 100% 0.2em; }
.lede { font-size: clamp(16px, 1.5vw, 18px); color: var(--muted); max-width: 52ch; line-height: 1.65; }
.lede.dark { margin: 14px 0 20px; }
.lp-cta-row { display: flex; gap: 12px; flex-wrap: wrap; margin-top: 30px; }
.lp-trust { display: flex; flex-wrap: wrap; list-style: none; padding: 0; margin: 28px 0 0; font-size: 13.5px; color: var(--muted); }
.lp-trust li { padding-right: 18px; margin-right: 18px; border-right: 1px solid var(--line); }
.lp-trust li:last-child { border: 0; margin: 0; padding: 0; }

.pv-window { background: var(--surface); border: 1px solid var(--ink); border-radius: 6px; box-shadow: 8px 8px 0 var(--line); max-width: 100%; min-width: 0; }
.pv-bar { display: flex; justify-content: space-between; padding: 10px 16px; border-bottom: 1px solid var(--line); font-size: 11.5px; color: var(--muted); letter-spacing: 0.08em; text-transform: uppercase; }
.pv-body { padding: 18px 18px 8px; max-width: 100%; min-width: 0; }
.pv-query { font: italic 500 20px/1.3 var(--head); margin-bottom: 16px; max-width: 100%; overflow-wrap: anywhere; }
.pv-meta { display: flex; justify-content: space-between; margin-bottom: 10px; font-size: 12.5px; color: var(--muted); }
.pv-spend b { color: var(--ink); }
.pv-dist { display: flex; height: 6px; background: var(--line); overflow: hidden; margin-bottom: 8px; }
.pv-dist .hot { background: var(--hot); } .pv-dist .warm { background: var(--warm); } .pv-dist .cold { background: var(--cold); }
.pv-list { list-style: none; margin: 0; padding: 0; }
.pv-list li { display: grid; grid-template-columns: 20px 36px minmax(0, 1fr) auto; gap: 12px; align-items: center; padding: 11px 0; border-top: 1px solid var(--line); }
.pv-list .logo { width: 36px; height: 36px; font-size: 12px; }
.pv-name { min-width: 0; }
.pv-name strong { display: block; font-size: 14px; font-weight: 600; line-height: 1.2; overflow-wrap: anywhere; }
.pv-name small { color: var(--muted); font-size: 12px; overflow-wrap: anywhere; }
.pv-score { font: 600 18px var(--head); min-width: 34px; text-align: right; font-variant-numeric: tabular-nums; }
.pv-score.warm { color: var(--warm); } .pv-score.cold { color: var(--muted); }

.scroll-cue { position: absolute; left: 50%; bottom: 22px; transform: translateX(-50%); display: flex; flex-direction: column; align-items: center; gap: 8px; background: none; border: 0; color: var(--muted); font: 600 11.5px var(--body); letter-spacing: 0.1em; text-transform: uppercase; cursor: pointer; }
.scroll-cue:hover { color: var(--ink); }
.mouse { width: 22px; height: 34px; border: 1.5px solid currentColor; border-radius: 12px; position: relative; }
.mouse i { position: absolute; left: 50%; top: 6px; width: 3px; height: 7px; border-radius: 2px; background: var(--ink); transform: translateX(-50%); animation: wheel 1.6s ease-in-out infinite; }
@keyframes wheel { 0% { opacity: 0; transform: translate(-50%, 0); } 30% { opacity: 1; } 100% { opacity: 0; transform: translate(-50%, 12px); } }

.lp-strip { border-top: 1px solid var(--ink); border-bottom: 1px solid var(--line); }
.strip-grid { display: grid; grid-template-columns: repeat(4, 1fr); }
.strip-grid > div { padding: 22px 20px 22px 0; display: flex; flex-direction: column; gap: 2px; border-right: 1px solid var(--line); }
.strip-grid > div + div { padding-left: 20px; }
.strip-grid > div:last-child { border-right: 0; }
.strip-grid b { font: 500 clamp(28px, 3.4vw, 40px)/1.1 var(--head); }
.strip-grid span { color: var(--muted); font-size: 14px; }

.lp-section { padding: clamp(56px, 8vw, 104px) 0; }
.lp-section.alt { background: #efece3; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); }
.section-head { max-width: 620px; margin: 0 0 44px; text-align: left; }
.section-head h2, .control-grid h2 { font: 500 clamp(30px, 4vw, 46px)/1.08 var(--head); letter-spacing: -0.015em; }
.section-head p { color: var(--muted); margin-top: 12px; font-size: 16.5px; }
.kicker { display: block; color: var(--muted); font: 600 12.5px var(--body); text-transform: uppercase; letter-spacing: 0.1em; margin-bottom: 14px; }

.feat-grid { display: grid; grid-template-columns: repeat(3, 1fr); column-gap: 36px; row-gap: 40px; }
.feat { border-top: 1.5px solid var(--ink); padding-top: 18px; }
.feat-icon { display: block; width: 26px; height: 26px; margin-bottom: 14px; color: var(--ink); }
.feat-icon svg, .side-ico svg { fill: none; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
.feat-icon svg { width: 26px; height: 26px; stroke: currentColor; }
.feat h3 { font: 600 21px/1.2 var(--head); margin-bottom: 8px; }
.feat p { color: var(--muted); font-size: 15px; }

.how-grid { list-style: none; padding: 0; margin: 0; display: grid; grid-template-columns: repeat(3, 1fr); gap: 36px; }
.how-grid li { border-top: 1.5px solid var(--ink); padding-top: 16px; }
.how-n { display: block; font: italic 500 44px/1 var(--head); color: var(--muted); margin-bottom: 14px; }
.how-grid h3 { font: 600 21px/1.2 var(--head); margin-bottom: 8px; }
.how-grid p { color: var(--muted); font-size: 15px; }

.control-grid { display: grid; grid-template-columns: 1.05fr 0.95fr; gap: clamp(28px, 5vw, 72px); align-items: center; }
.check-list { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 12px; }
.check-list li { display: flex; align-items: flex-start; gap: 10px; font-weight: 500; }
.control-card { background: var(--surface); border: 1px solid var(--ink); border-radius: 6px; padding: 24px; box-shadow: 8px 8px 0 var(--line); }
.cc-title { font: 600 11.5px var(--body); letter-spacing: 0.1em; text-transform: uppercase; color: var(--muted); margin-bottom: 6px; }
.cc-row { display: flex; justify-content: space-between; gap: 12px; padding: 12px 0; border-bottom: 1px dashed var(--line); font-size: 15px; }
.cc-row span { color: var(--muted); }
.cc-row b { font-variant-numeric: tabular-nums; }
.meter.big { height: 6px; border-radius: 0; margin: 20px 0 10px; }
.meter.big i { border-radius: 0; background: var(--ink); }
.cc-foot { display: flex; justify-content: space-between; gap: 12px; font-size: 13px; color: var(--muted); }
.cc-foot b { color: var(--ink); }

.lp-cta-band { background: var(--ink); color: #f6f4ee; }
.cta-inner { padding-top: clamp(56px, 7vw, 88px); padding-bottom: clamp(56px, 7vw, 88px); max-width: 780px; margin-left: 0; }
.cta-inner h2 { font: 500 clamp(34px, 5vw, 58px)/1.04 var(--head); letter-spacing: -0.02em; }
.cta-inner p { color: #cfcabd; margin-top: 14px; font-size: 17px; max-width: 52ch; }
.lp-footer { background: #141311; color: #f6f4ee; padding: 26px 0; border-top: 1px solid rgba(255, 255, 255, 0.12); }
.lp-footer-inner { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 16px; }
.muted-light { color: #a39e90; font-size: 13.5px; }
.foot-links { display: flex; gap: 18px; flex-wrap: wrap; }
.foot-link { background: none; border: 0; padding: 0; color: #cfcabd; font-size: 13.5px; cursor: pointer; }
.foot-link:hover { color: #fff; text-decoration: underline; }

.reveal { opacity: 0; transform: translateY(28px); transition: opacity 0.7s cubic-bezier(0.2, 0.7, 0.2, 1), transform 0.7s cubic-bezier(0.2, 0.7, 0.2, 1); transition-delay: calc(var(--d, 0) * 110ms); }
.reveal.left { transform: translateX(-36px); }
.reveal.right { transform: translateX(36px); }
.reveal.in { opacity: 1; transform: none; }
.pv-list li { opacity: 0; transform: translateX(16px); transition: opacity 0.5s ease, transform 0.5s ease; transition-delay: calc(0.5s + var(--i, 0) * 0.15s); }
.lp-preview.in .pv-list li { opacity: 1; transform: none; }
.pv-dist span { transform-origin: left; transform: scaleX(0); transition: transform 1.1s cubic-bezier(0.2, 0.8, 0.2, 1) 0.35s; }
.lp-preview.in .pv-dist span { transform: none; }
.meter.big i.fill { width: 0; transition: width 1.5s cubic-bezier(0.2, 0.8, 0.2, 1) 0.5s; }
.control-card.in .meter.big i.fill { width: var(--w); }

.side-dots { position: fixed; right: 20px; top: 50%; transform: translateY(-50%); z-index: 55; display: flex; flex-direction: column; gap: 16px; }
.dot-nav { position: relative; width: 11px; height: 11px; padding: 0; border-radius: 50%; border: 1.5px solid #8f8a7d; background: var(--paper); cursor: pointer; transition: all 0.25s; }
.dot-nav:hover { border-color: var(--ink); }
.dot-nav.active { background: var(--ink); border-color: var(--ink); transform: scale(1.25); }
.dot-nav span { position: absolute; right: 22px; top: 50%; transform: translateY(-50%); white-space: nowrap; background: var(--ink); color: #f6f4ee; font-size: 12px; font-weight: 600; padding: 4px 10px; border-radius: 4px; opacity: 0; pointer-events: none; transition: opacity 0.2s; }
.dot-nav:hover span, .dot-nav.active span { opacity: 1; }
.to-top { position: fixed; right: 18px; bottom: 18px; z-index: 55; width: 44px; height: 44px; border-radius: 50%; border: 0; background: var(--ink); color: #f6f4ee; font-size: 20px; cursor: pointer; opacity: 0; pointer-events: none; transform: translateY(12px); transition: all 0.3s; }
.to-top.show { opacity: 1; pointer-events: auto; transform: none; }

.auth-page { min-height: 100vh; min-height: 100dvh; display: grid; grid-template-columns: minmax(0, 0.85fr) minmax(0, 1.15fr); background: var(--paper); }
.auth-side { background: var(--ink); color: #f6f4ee; padding: 36px clamp(28px, 4vw, 56px); display: flex; flex-direction: column; justify-content: space-between; gap: 28px; }
.auth-side-copy { animation: fadeUp 0.7s cubic-bezier(0.2, 0.7, 0.2, 1) both; }
.auth-side-copy h2 { font: 500 clamp(32px, 3.6vw, 46px)/1.06 var(--head); letter-spacing: -0.015em; margin-bottom: 14px; }
.auth-side-copy p { color: #cfcabd; font-size: 16px; max-width: 40ch; }
.side-points { list-style: none; padding: 0; margin: 24px 0 0; display: flex; flex-direction: column; gap: 12px; font-weight: 500; }
.side-points li { display: flex; align-items: center; gap: 10px; animation: fadeUp 0.6s both; }
.side-points li:nth-child(1) { animation-delay: 0.25s; } .side-points li:nth-child(2) { animation-delay: 0.4s; } .side-points li:nth-child(3) { animation-delay: 0.55s; }
.side-points .tick { background: rgba(255, 255, 255, 0.14); color: #fff; }
.auth-side-art { opacity: 0.85; }
.auth-side-art .sieve .gate { background: linear-gradient(to bottom, #f6f4ee 0 38%, transparent 38% 62%, #f6f4ee 62% 100%); opacity: 0.5; }
.auth-side-art .sieve .gate.amber { background: linear-gradient(to bottom, #f6f4ee 0 42%, transparent 42% 58%, #f6f4ee 58% 100%); opacity: 1; width: 4px; }
.auth-side-art .dot { background: #cfcabd; }
.auth-main { position: relative; display: flex; align-items: center; justify-content: center; padding: 72px clamp(18px, 4vw, 48px) 40px; }
.back-link { position: absolute; top: 24px; left: clamp(18px, 4vw, 48px); background: none; border: 0; color: var(--muted); font-weight: 600; font-size: 14px; cursor: pointer; }
.back-link:hover { color: var(--ink); }
.auth-card { width: 100%; max-width: 420px; animation: fadeUp 0.6s cubic-bezier(0.2, 0.7, 0.2, 1) both; }
.auth-card h1 { font: 500 40px/1.05 var(--head); letter-spacing: -0.015em; color: var(--ink); }
.auth-card .sub { margin: 8px 0 22px; font-size: 15px; }
.auth-tabs { display: flex; gap: 24px; border-bottom: 1px solid var(--line); margin-bottom: 20px; }
.auth-tab { background: none; border: 0; padding: 10px 0; margin-bottom: -1px; font-weight: 600; font-size: 14.5px; color: var(--muted); cursor: pointer; border-bottom: 2px solid transparent; }
.auth-tab.active { color: var(--ink); border-bottom-color: var(--ink); }
.pw { position: relative; display: block; }
.pw input { width: 100%; padding-right: 64px; }
.pw-toggle { position: absolute; right: 8px; top: 50%; transform: translateY(-50%); background: none; border: 0; color: var(--ultra); font-weight: 600; font-size: 13px; cursor: pointer; }
.opt { color: var(--muted); font-weight: 400; }
.auth-divider { display: flex; align-items: center; gap: 10px; margin: 20px 0 14px; color: var(--muted); font-size: 12.5px; }
.auth-divider::before, .auth-divider::after { content: ""; flex: 1; height: 1px; background: var(--line); }
.skip-btn:hover { border-color: var(--ink); }
.center-note { display: block; text-align: center; margin-top: 12px; font-size: 12.5px; }
.error.compact { margin: 0 0 14px; padding: 10px 12px; font-size: 14px; }
.guest-pill { background: var(--surface); border: 1px solid var(--line); color: var(--muted); font-size: 12px; font-weight: 600; padding: 4px 10px; border-radius: 99px; }
.guest-banner { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; background: var(--surface); border: 1px solid var(--line); border-radius: 8px; padding: 10px 14px; font-size: 13.5px; margin-bottom: 18px; }

.app-shell { min-height: 100vh; width: 100%; display: flex; flex-direction: column; }
.app-header { position: sticky; top: 0; z-index: 35; height: var(--header-h); background: rgba(246, 244, 238, 0.92); backdrop-filter: blur(12px); border-bottom: 1px solid var(--line); padding: 0 20px; display: flex; justify-content: space-between; align-items: center; gap: 14px; }
.header-left, .header-right { display: flex; align-items: center; gap: 14px; }
.menu-toggle { display: none; background: var(--paper); border: 1px solid var(--line); border-radius: 6px; padding: 4px 10px; font-size: 18px; cursor: pointer; }
.brand { display: flex; align-items: center; gap: 10px; cursor: pointer; }
.brand b { display: block; font: 600 20px/1 var(--head); letter-spacing: -0.012em; }
.brand small { color: var(--muted); font-size: 12px; }

.app-body { display: flex; flex: 1; align-items: stretch; }
.sidebar { width: var(--sidebar-w); flex-shrink: 0; background: var(--surface); border-right: 1px solid var(--line); padding: 20px 14px; display: flex; flex-direction: column; gap: 22px; position: sticky; top: var(--header-h); height: calc(100vh - var(--header-h)); overflow-y: auto; }
.side-label { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: var(--muted); margin-bottom: 8px; padding: 0 8px; }
.side-nav { display: flex; flex-direction: column; gap: 4px; }
.side-link { width: 100%; display: flex; align-items: center; gap: 10px; background: transparent; border: 0; padding: 9px 12px; border-radius: 6px; font-size: 14px; font-weight: 600; color: var(--muted); cursor: pointer; text-align: left; transition: background 0.15s, color 0.15s; }
.side-link .side-text { flex: 1; }
.side-ico svg { width: 18px; height: 18px; stroke: currentColor; }
.side-link:hover { background: var(--paper); color: var(--ink); }
.side-link.active { background: var(--ultra-soft); color: var(--ultra); }
.nav-count { background: var(--surface); color: var(--ultra); font-size: 11px; padding: 1px 7px; border-radius: 99px; border: 1px solid var(--line); }

.side-profiles { display: flex; flex-direction: column; gap: 6px; }
.side-profile-btn { width: 100%; text-align: left; background: #faf8f3; border: 1px solid var(--line); border-radius: 6px; padding: 8px 10px; cursor: pointer; }
.side-profile-btn:hover { border-color: var(--ultra); }
.side-profile-btn.active { border-color: var(--ultra); background: var(--ultra-soft); }
.side-profile-btn strong { display: block; font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.side-profile-btn small { color: var(--muted); font-size: 11.5px; }

.side-footer-card { margin-top: auto; background: var(--paper); border: 1px solid var(--line); border-radius: 8px; padding: 12px; }
.api-pill { display: flex; align-items: center; gap: 7px; font-size: 13px; font-weight: 600; word-break: break-all; }
.dot-ok { width: 8px; height: 8px; border-radius: 50%; background: var(--ok); display: inline-block; flex-shrink: 0; }
.dot-guest { width: 8px; height: 8px; border-radius: 50%; background: var(--amber); display: inline-block; flex-shrink: 0; }

.main-wrap { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.main-content { flex: 1; width: 100%; max-width: 1040px; margin: 0 auto; padding: 28px clamp(16px, 3.5vw, 36px) 56px; }
.page-title { margin-bottom: 20px; }
.page-title h1 { font-size: 30px; font-weight: 600; letter-spacing: -0.012em; }
.active-profile-bar { display: flex; justify-content: space-between; align-items: center; background: var(--ultra-soft); border: 1px solid var(--line); padding: 8px 14px; border-radius: 6px; font-size: 13.5px; margin-bottom: 18px; }

.overview-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; margin-top: 28px; }
.overview-card { background: var(--surface); border: 1px solid var(--line); border-radius: 8px; padding: 18px; box-shadow: var(--shadow-sm); transition: transform 0.2s, box-shadow 0.2s; }
.overview-card:hover { transform: translateY(-3px); box-shadow: var(--shadow-md); }
.overview-card h3 { font-size: 16px; margin: 8px 0 6px; }
.overview-card p { margin: 0; font-size: 13.5px; }
.step-num { display: inline-block; font: 600 12px var(--head); color: var(--ultra); background: var(--ultra-soft); padding: 2px 8px; border-radius: 99px; }

.app-footer { border-top: 1px solid var(--line); background: var(--surface); padding: 20px clamp(16px, 3.5vw, 36px); display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 14px; }
.footer-left { display: flex; flex-direction: column; gap: 2px; }
.footer-links, .footer-stack { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }

.auth-wrap { position: relative; }
.avatar-btn { display: inline-flex; align-items: center; gap: 8px; background: var(--paper); border: 1px solid var(--line); border-radius: 99px; padding: 4px 12px 4px 4px; cursor: pointer; font-size: 13.5px; font-weight: 600; }
.avatar-circle { width: 28px; height: 28px; border-radius: 50%; background: var(--ultra); color: #fff; display: grid; place-items: center; font: 700 12px var(--head); }
.dropdown { position: absolute; right: 0; top: calc(100% + 8px); width: 230px; background: var(--surface); border: 1px solid var(--line); border-radius: 8px; box-shadow: 0 12px 30px rgba(29, 28, 26, 0.14); padding: 8px; z-index: 50; }
.dropdown-head { padding: 8px; border-bottom: 1px solid var(--line); margin-bottom: 6px; display: flex; flex-direction: column; }
.dropdown-item { width: 100%; text-align: left; background: none; border: 0; padding: 8px; border-radius: 6px; cursor: pointer; font-size: 13.5px; }
.dropdown-item:hover { background: var(--paper); }
.dropdown-item.danger { color: var(--flame); }

.profile-form { display: flex; flex-direction: column; gap: 14px; }
.grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.field { display: flex; flex-direction: column; gap: 6px; font-size: 13.5px; font-weight: 600; }
.field input, .field textarea { border: 1px solid var(--line); border-radius: 6px; padding: 11px 13px; background: #fff; font-weight: 400; font-size: 15px; transition: border-color 0.15s, box-shadow 0.15s; }
.field input:focus, .field textarea:focus { outline: none; border-color: var(--ultra); box-shadow: 0 0 0 3px var(--ultra-soft); }
.profile-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 12px; margin-top: 14px; }
.profile-card { border: 1px solid var(--line); border-radius: 8px; padding: 14px; background: #faf8f3; transition: border-color 0.15s, box-shadow 0.15s; }
.profile-card:hover { border-color: #c7ceff; box-shadow: var(--shadow-sm); }
.profile-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }
.profile-meta { font-size: 12.5px; margin: 6px 0; }
.profile-query { font-size: 13.5px; margin: 0; color: var(--ink); }
.history-row { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 12px 14px; border: 1px solid var(--line); border-radius: 8px; }
.save-chip { border-style: dashed; border-color: var(--ultra); color: var(--ultra); background: transparent; }

.badge { display: inline-flex; align-items: center; gap: 8px; padding: 5px 12px; border-radius: 99px; background: var(--paper); border: 1px solid var(--line); font-size: 13px; font-weight: 500; }
.badge i { width: 8px; height: 8px; border-radius: 50%; background: var(--cold); }
.badge.st-running i { background: var(--ultra); animation: pulse 1.2s infinite; }
.badge.st-awaiting_approval i { background: var(--amber); animation: pulse 1.6s infinite; }
.badge.st-completed i { background: var(--ok); }
.badge.st-rejected i { background: var(--flame); }
@keyframes pulse { 50% { transform: scale(1.6); opacity: 0.5; } }
.budget { min-width: 150px; }
.budget-row { display: flex; align-items: baseline; gap: 5px; font-size: 12.5px; color: var(--muted); }
.budget-row b { color: var(--ink); font: 700 14px var(--head); font-variant-numeric: tabular-nums; }
.budget .cap { margin-left: auto; }
.meter { height: 5px; border-radius: 99px; background: var(--line); margin-top: 4px; overflow: hidden; }
.meter i { display: block; height: 100%; background: var(--ultra); border-radius: 99px; transition: width 0.7s cubic-bezier(0.2, 0.8, 0.2, 1), background 0.3s; }
.meter i.warn { background: var(--flame); }

.hero { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr); gap: clamp(20px, 3vw, 36px); align-items: center; }
.hero h1 { font-size: clamp(28px, 3.6vw, 42px); line-height: 1.06; font-weight: 600; letter-spacing: -0.012em; }
.hero p { color: var(--muted); max-width: 54ch; margin: 12px 0 18px; }
.composer { background: var(--surface); border: 1px solid var(--line); border-radius: 10px; padding: 8px 8px 8px 18px; box-shadow: var(--shadow-md); transition: border-color 0.15s, box-shadow 0.15s; }
.composer:focus-within { border-color: var(--ultra); box-shadow: 0 0 0 3px var(--ultra-soft), var(--shadow-md); }
.composer textarea { width: 100%; border: 0; outline: none; resize: none; background: none; padding: 10px 0 6px; font-size: 16px; line-height: 1.4; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; padding-right: 10px; }
.chip { border: 1px solid var(--line); background: var(--paper); border-radius: 99px; padding: 4px 12px; font-size: 12.5px; cursor: pointer; text-align: left; transition: all 0.15s; }
.chip:hover { border-color: var(--ultra); color: var(--ultra); }
.chip.on { background: var(--ink); border-color: var(--ink); color: #fff; }
.composer-row { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; padding: 10px 6px 4px 0; }
.num { display: flex; align-items: center; gap: 8px; color: var(--muted); font-size: 14px; }
.num input { width: 60px; border: 1px solid var(--line); border-radius: 6px; padding: 6px 8px; background: var(--paper); }

.hero-art { background: var(--surface); border: 1px solid var(--line); border-radius: 10px; padding: 18px 16px 12px; background-size: cover; background-position: center; box-shadow: var(--shadow-md); }
.sieve { position: relative; height: 150px; display: flex; justify-content: space-around; overflow: hidden; }
.sieve.big { height: 230px; }
.sieve .gate { width: 3px; height: 100%; background: linear-gradient(to bottom, var(--ink) 0 38%, transparent 38% 62%, var(--ink) 62% 100%); opacity: 0.85; }
.sieve .gate.amber { width: 5px; background: linear-gradient(to bottom, var(--amber) 0 42%, transparent 42% 58%, var(--amber) 58% 100%); }
.dot { position: absolute; left: -3%; top: var(--y); width: 8px; height: 8px; border-radius: 50%; background: var(--ultra); opacity: 0; animation: flow 6.5s linear var(--d) infinite; }
.dot.fall { animation-name: flowfall; }
@keyframes flow { 0% { left: -3%; opacity: 0; } 8% { opacity: 1; } 92% { opacity: 1; background: var(--ink); } 100% { left: 103%; opacity: 0; background: var(--ink); } }
@keyframes flowfall { 0% { left: -3%; top: var(--y); opacity: 0; } 8% { opacity: 1; } 52% { left: 50%; top: var(--y); opacity: 1; } 75% { left: 56%; top: calc(var(--y) + 45%); opacity: 0; } 100% { opacity: 0; } }
.art-labels { display: flex; justify-content: space-around; font-size: 12.5px; color: var(--muted); padding-top: 8px; border-top: 1px solid var(--line); }

.error { margin-top: 22px; background: #fff1ef; border: 1px solid var(--flame); color: #7a1f0b; border-radius: 8px; padding: 14px 16px; }
.steps { list-style: none; display: flex; gap: 8px; margin: 30px 0 0; padding: 0; flex-wrap: wrap; }
.steps li { display: flex; align-items: center; gap: 8px; font-size: 14px; color: var(--muted); padding-right: 18px; }
.steps li span { width: 24px; height: 24px; border-radius: 50%; display: grid; place-items: center; font-size: 12px; font-weight: 700; border: 1.5px solid var(--line); background: var(--surface); }
.steps li.on { color: var(--ink); font-weight: 600; }
.steps li.on span { border-color: var(--ultra); background: var(--ultra); color: #fff; }
.steps li.done span { border-color: var(--ink); background: var(--ink); color: #fff; }
.card { background: var(--surface); border: 1px solid var(--line); border-radius: 10px; padding: 22px; margin-top: 18px; position: relative; box-shadow: var(--shadow-sm); }
.card h2 { font-size: 22px; font-weight: 600; }
.card h2.big { font-size: clamp(24px, 3.2vw, 32px); line-height: 1.1; }
.card-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 14px; flex-wrap: wrap; margin-bottom: 16px; }
.card-head p { margin: 6px 0 0; }
.row-gap { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.working { text-align: center; }
.working-msg { font: 700 18px var(--head); margin: 10px 0 2px; }
.json { background: var(--paper); border-radius: 6px; padding: 14px; overflow-x: auto; font-size: 12.5px; margin: 0; }
.plan { display: grid; grid-template-columns: max-content 1fr; gap: 10px 22px; margin: 0; }
.plan dt { color: var(--muted); font-size: 14px; padding-top: 3px; }
.plan dd { margin: 0; display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.tag { background: var(--ultra-soft); color: var(--ultra-dark); border-radius: 99px; padding: 2px 11px; font-size: 12px; font-weight: 500; }

.gate-card { border-color: var(--ultra); box-shadow: 0 0 0 4px var(--ultra-soft); }
.leads { display: flex; flex-direction: column; gap: 8px; }
.lead { display: grid; grid-template-columns: 22px 46px minmax(0, 1fr); gap: 14px; align-items: center; padding: 12px 14px; border: 1px solid var(--line); border-radius: 8px; cursor: pointer; transition: opacity 0.2s, background 0.2s; }
.lead:hover { background: #f1eee6; }
.lead.off { opacity: 0.45; }
.lead input { width: 18px; height: 18px; accent-color: var(--ultra); margin: 0; }
.lead-body { min-width: 0; overflow-wrap: anywhere; }
.lead-body strong { font-weight: 600; }
.desc { display: block; font-size: 13.5px; color: var(--muted); margin-top: 2px; }
.logo { position: relative; width: 46px; height: 46px; border-radius: 8px; display: grid; place-items: center; overflow: hidden; background: hsl(var(--h) 70% 90%); color: hsl(var(--h) 55% 28%); font: 600 15px var(--head); border: 1px solid var(--line); }
.logo img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; padding: 9px; background: #fff; }
.decide { position: sticky; bottom: 14px; margin-top: 16px; background: var(--ink); color: #fff; border-radius: 8px; padding: 12px 14px 12px 20px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; box-shadow: 0 10px 30px rgba(29, 28, 26, 0.25); }
.decide > span { font-size: 14px; opacity: 0.85; }

.dist { display: flex; height: 14px; border-radius: 99px; overflow: hidden; background: var(--line); max-width: 560px; margin-bottom: 16px; }
.dist span { transition: width 0.9s cubic-bezier(0.2, 0.8, 0.2, 1); }
.dist .hot { background: var(--hot); }
.dist .warm { background: var(--warm); }
.dist .cold { background: var(--cold); }
.tabs { margin-bottom: 12px; }
.results { list-style: none; padding: 0; margin: 0; border: 1px solid var(--line); border-radius: 8px; overflow: hidden; }
.results li + li { border-top: 1px solid var(--line); }
.res { display: grid; grid-template-columns: 26px 46px minmax(0, 1fr) 56px; gap: 14px; align-items: center; width: 100%; text-align: left; background: none; border: 0; padding: 13px 16px; cursor: pointer; }
.res:hover { background: #f1eee6; }
.rank { font: 700 15px var(--head); color: var(--muted); }
.res-main { min-width: 0; overflow-wrap: anywhere; }
.res-main strong { display: block; font-weight: 600; }
.ring { width: 52px; height: 52px; transform: rotate(-90deg); }
.ring text { transform: rotate(90deg); transform-origin: 22px 22px; font: 600 13px var(--head); fill: var(--ink); }
.ring .track { fill: none; stroke: var(--paper); stroke-width: 4; }
.ring .arc { fill: none; stroke-width: 4; stroke-linecap: round; transition: stroke-dasharray 1s cubic-bezier(0.2, 0.8, 0.2, 1); }
.ring.hot .arc { stroke: var(--hot); }
.ring.warm .arc { stroke: var(--warm); }
.ring.cold .arc { stroke: var(--cold); }
.more { padding: 2px 16px 16px 102px; font-size: 14px; overflow-wrap: anywhere; }
.more p { margin: 8px 0; max-width: 70ch; }
.mail { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }

.rise-enter-active { transition: opacity 0.35s ease, transform 0.35s ease; transition-delay: calc(var(--i, 0) * 45ms); }
.rise-enter-from { opacity: 0; transform: translateY(8px); }
.stamp { position: fixed; left: 50%; top: 38%; transform: translate(-50%, -50%) rotate(-9deg); font: 600 clamp(44px, 9vw, 84px) var(--head); padding: 4px 30px; border: 6px solid var(--ok); color: var(--ok); border-radius: 8px; background: rgba(246, 244, 238, 0.92); pointer-events: none; z-index: 70; }
.stamp.rejected { border-color: var(--flame); color: var(--flame); }
.stamp-enter-active { transition: transform 0.35s cubic-bezier(0.2, 0.9, 0.3, 1.2), opacity 0.2s; }
.stamp-leave-active { transition: opacity 0.4s; }
.stamp-enter-from { opacity: 0; transform: translate(-50%, -50%) rotate(-9deg) scale(1.9); }
.stamp-leave-to { opacity: 0; }

.sidebar-backdrop { display: none; }

.btn { box-shadow: none; }
.btn:hover:not(:disabled) { transform: none; }
.btn.primary { background: var(--ink); border-color: var(--ink); color: #f6f4ee; box-shadow: none; }
.btn.primary:hover:not(:disabled) { background: #000; border-color: #000; }
.btn.go { background: #f6f4ee; border-color: #f6f4ee; }
.logo { background: #ebe8df; color: var(--ink-2); }
.hero h1, .page-title h1 { font-weight: 500; }
.brand b { font-size: 23px; }
.brand-mark { color: var(--ink); }
#workspace-top { scroll-margin-top: 90px; }
.hero, .page-title { animation: fadeUp 0.5s cubic-bezier(0.2, 0.7, 0.2, 1) both; }
@keyframes fadeUp { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: none; } }
.dist .cold, .pv-dist .cold { background: var(--cold); }

.app-header .lp-progress { bottom: -1px; }
.app-shell .to-top { bottom: 78px; }
.scroll-hint { display: flex; align-items: center; gap: 8px; margin: 34px auto 0; background: none; border: 0; color: var(--muted); font: 600 13px var(--body); letter-spacing: 0.08em; text-transform: uppercase; cursor: pointer; transition: color 0.2s; }
.scroll-hint svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; animation: nudge 1.8s ease-in-out infinite; }
.scroll-hint:hover { color: var(--ink); }
@keyframes nudge { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(4px); } }

.about { margin-top: 30px; border-top: 1px solid var(--ink); }
.about-block { padding: clamp(36px, 6vw, 64px) 0; border-bottom: 1px solid var(--line); scroll-margin-top: 80px; }
.about-block:last-child { border-bottom: 0; }
.about-head { max-width: 680px; margin-bottom: 28px; }
.about-head h2, .about-block.two h2 { font: 500 clamp(26px, 3.2vw, 38px)/1.12 var(--head); letter-spacing: -0.015em; }
.about-head p { color: var(--muted); margin-top: 12px; font-size: 16px; line-height: 1.65; }
.aud-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; }
.aud { border-top: 1.5px solid var(--ink); padding-top: 14px; }
.aud h3 { font: 600 19px/1.25 var(--head); margin-bottom: 6px; }
.aud p { color: var(--muted); font-size: 14.5px; }

.stage-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 0; border: 1px solid var(--line); border-radius: 8px; background: var(--surface); overflow: hidden; }
.stage { display: grid; grid-template-columns: 44px minmax(0, 1fr); gap: 16px; padding: 18px 20px; border-top: 1px solid var(--line); }
.stage:first-child { border-top: 0; }
.stage-n { font: italic 500 32px/1 var(--head); color: var(--muted); }
.stage h3 { font: 600 18px/1.2 var(--head); margin-bottom: 4px; }
.stage p { color: var(--muted); font-size: 14.5px; max-width: 64ch; }

.about-block.two { display: grid; grid-template-columns: 1.05fr 0.95fr; gap: clamp(24px, 4vw, 56px); align-items: center; }
.about-block.two .muted { margin: 12px 0 14px; line-height: 1.65; }
.check-list.small { gap: 8px; font-size: 14.5px; }
.sample { background: var(--surface); border: 1px solid var(--ink); border-radius: 6px; box-shadow: 6px 6px 0 var(--line); overflow: hidden; max-width: 100%; min-width: 0; }
.sample-bar { display: flex; justify-content: space-between; padding: 9px 16px; border-bottom: 1px solid var(--line); font-size: 11.5px; color: var(--muted); letter-spacing: 0.08em; text-transform: uppercase; }
.sample-row { display: grid; grid-template-columns: 20px 36px minmax(0, 1fr) auto; gap: 12px; align-items: center; padding: 11px 16px; border-top: 1px solid var(--line); transition: background 0.2s; }
.sample-bar + .sample-row { border-top: 0; }
.sample-row:hover { background: #f1eee6; }
.sample-row .logo { width: 36px; height: 36px; font-size: 12px; }

.faq { display: grid; gap: 10px; }
.faq-item { border: 1px solid var(--line); border-radius: 8px; background: var(--surface); }
.faq-item summary { list-style: none; cursor: pointer; padding: 15px 18px; font-weight: 600; display: flex; justify-content: space-between; align-items: center; gap: 12px; }
.faq-item summary::-webkit-details-marker { display: none; }
.faq-item summary:hover { background: #f6f3ea; }
.faq-item p { padding: 0 18px 16px; color: var(--muted); font-size: 14.5px; max-width: 70ch; }
.faq-plus { position: relative; width: 14px; height: 14px; flex-shrink: 0; }
.faq-plus::before, .faq-plus::after { content: ""; position: absolute; left: 0; right: 0; top: 6px; height: 1.6px; background: var(--ink); transition: transform 0.25s; }
.faq-plus::after { transform: rotate(90deg); }
.faq-item[open] .faq-plus::after { transform: rotate(0deg); }
.about-cta { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 14px; margin-top: 26px; padding: 18px 20px; background: var(--ink); color: #f6f4ee; border-radius: 8px; }

.reveal { transition: opacity 0.7s cubic-bezier(0.2, 0.7, 0.2, 1), transform 0.7s cubic-bezier(0.2, 0.7, 0.2, 1), translate 0.25s ease, box-shadow 0.25s ease, border-color 0.25s ease, background-color 0.25s ease; transition-delay: calc(var(--d, 0) * 110ms), calc(var(--d, 0) * 110ms), 0s, 0s, 0s, 0s; }
@media (hover: hover) {
  .feat:hover, .how-grid li:hover, .aud:hover { translate: 0 -4px; border-top-color: var(--ultra); }
  .overview-card:hover { translate: 0 -4px; transform: none; box-shadow: var(--shadow-md); border-color: var(--ink); }
  .pv-window:hover, .control-card:hover, .sample:hover { translate: -2px -2px; box-shadow: 10px 10px 0 var(--line); }
  .stage:hover { background: #f6f3ea; }
  .stage:hover .stage-n { color: var(--ultra); }
  .strip-grid > div:hover b { color: var(--ultra); }
  .side-link { position: relative; }
  .side-link:hover { padding-left: 16px; }
  .side-link.active::before { content: ""; position: absolute; left: 0; top: 8px; bottom: 8px; width: 3px; border-radius: 2px; background: var(--ultra); }
  .profile-card:hover { translate: 0 -2px; border-color: var(--ink); }
  .history-row:hover { background: #f6f3ea; border-color: var(--ink); }
  .chip:hover { translate: 0 -1px; }
  .btn.primary:hover:not(:disabled) { box-shadow: 3px 3px 0 var(--line); translate: -1px -1px; }
}
.side-link, .profile-card, .history-row, .chip, .btn { transition: background 0.2s, color 0.2s, border-color 0.2s, box-shadow 0.2s, translate 0.2s, padding 0.2s; }
.btn:active:not(:disabled) { translate: 0 1px; box-shadow: none; }
:focus-visible { outline: 2px solid var(--ultra); outline-offset: 2px; }

.tabbar { display: none; }
@media (max-width: 960px) {
  .tabbar { display: flex; position: fixed; left: 0; right: 0; bottom: 0; z-index: 48; background: rgba(255, 253, 249, 0.96); backdrop-filter: blur(10px); border-top: 1px solid var(--line); padding: 6px 8px calc(6px + env(safe-area-inset-bottom)); }
  .tabbar button { flex: 1; display: flex; flex-direction: column; align-items: center; gap: 3px; background: none; border: 0; padding: 6px 4px; border-radius: 8px; color: var(--muted); font: 600 11.5px var(--body); cursor: pointer; }
  .tabbar button svg { width: 21px; height: 21px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
  .tabbar button.active { color: var(--ink); }
  .tabbar button.active svg { stroke-width: 2.2; }
  .app-shell .main-content { padding-bottom: 112px; }
  .app-footer { padding-bottom: 88px; }
  .decide { bottom: 74px; }
  .aud-grid { grid-template-columns: 1fr; }
  .about-block.two { grid-template-columns: 1fr; }
  .sample, .pv-window { box-shadow: 4px 4px 0 var(--line); }
}
@media (max-width: 640px) {
  .to-top { width: 38px; height: 38px; font-size: 17px; right: 12px; bottom: 12px; }
  .app-shell .to-top { bottom: 72px; }
  .section-head, .feat p, .how-grid p, .about-head, .aud p, .faq-item p { padding-right: 44px; }
}
@media (max-width: 480px) {
  .stage { grid-template-columns: 34px minmax(0, 1fr); padding: 14px; gap: 12px; }
  .about-cta .btn { width: 100%; }
  .scroll-hint { margin-top: 24px; }
}

@media (min-width: 1500px) {
  .lp-wrap, .lp-nav-inner { max-width: 1240px; }
  .main-content { max-width: 1160px; }
  .lp-hero h1 { font-size: 84px; }
}
@media (max-width: 1100px) {
  .side-dots { display: none; }
}
@media (max-width: 960px) {
  .menu-toggle { display: inline-block; }
  .sidebar { position: fixed; left: 0; top: var(--header-h); z-index: 45; transform: translateX(-100%); transition: transform 0.25s ease; box-shadow: 10px 0 30px rgba(29, 28, 26, 0.15); }
  .sidebar.open { transform: translateX(0); }
  .sidebar-backdrop { display: block; position: fixed; inset: var(--header-h) 0 0 0; background: rgba(29, 28, 26, 0.35); z-index: 40; }
  .hero, .overview-grid, .grid-2 { grid-template-columns: 1fr; }
  .hero-art { order: -1; }
  .sieve.big { height: 170px; }
  .more { padding-left: 16px; }
  .plan { grid-template-columns: 1fr; gap: 4px; }
  .lp-hero-grid, .control-grid { grid-template-columns: 1fr; }
  .lp-hero { padding-top: 36px; padding-bottom: 64px; }
  .scroll-cue { display: none; }
  .pv-window, .control-card { box-shadow: 5px 5px 0 var(--line); }
  .reveal.left, .reveal.right { transform: translateY(28px); }
  .feat-grid, .how-grid { grid-template-columns: 1fr 1fr; }
  .strip-grid { grid-template-columns: 1fr 1fr; }
  .strip-grid > div:nth-child(2) { border-right: 0; }
  .strip-grid > div:nth-child(odd) { padding-left: 0; }
  .strip-grid > div:nth-child(n + 3) { border-top: 1px solid var(--line); }
  .lp-actions { display: none; }
  .lp-burger { display: inline-block; }
  .lp-links { display: none; position: absolute; top: 64px; left: 0; right: 0; flex-direction: column; align-items: stretch; margin: 0; padding: 12px 18px 18px; background: var(--paper); border-bottom: 1px solid var(--line); box-shadow: var(--shadow-md); }
  .lp-links.open { display: flex; }
  .lp-links-cta { display: flex; gap: 8px; margin-top: 8px; }
  .lp-links-cta .btn { flex: 1; }
  .auth-page { grid-template-columns: 1fr; }
  .auth-side { padding: 20px 24px; }
  .auth-side-copy, .auth-side-art { display: none; }
  .auth-main { padding-top: 64px; align-items: flex-start; }
}
@media (max-width: 768px) {
  .lp-hero h1 { font-size: clamp(36px, 9vw, 52px); }
  .composer-row .btn { flex: 1; }
  .app-footer { flex-direction: column; align-items: flex-start; }
  .history-row { flex-direction: column; align-items: flex-start; }
}
@media (max-width: 640px) {
  .feat-grid, .how-grid { grid-template-columns: 1fr; }
  .lp-footer-inner { flex-direction: column; align-items: flex-start; }
}
@media (max-width: 600px) {
  .app-header .budget, .app-header .badge { display: none; }
}
@media (max-width: 480px) {
  .lp-nav-inner { height: 58px; }
  .lp-links { top: 58px; }
  .lp-cta-row .btn { width: 100%; }
  .lp-trust { gap: 6px 0; }
  .lp-trust li { padding-right: 12px; margin-right: 12px; }
  .strip-grid > div { padding-right: 12px; }
  .strip-grid > div + div { padding-left: 14px; }
  .auth-card h1 { font-size: 32px; }
  .auth-main { padding-left: 16px; padding-right: 16px; }
  .app-header { padding: 0 12px; }
  .avatar-name { display: none; }
  .avatar-btn { padding: 4px; }
  .main-content { padding-top: 18px; }
  .card { padding: 16px; }
  .hero h1 { font-size: 30px; }
  .composer { padding-left: 14px; }
  .chip { font-size: 12px; }
  .res { grid-template-columns: 20px 40px minmax(0, 1fr) 48px; gap: 10px; padding: 12px; }
  .logo { width: 40px; height: 40px; }
  .ring { width: 46px; height: 46px; }
  .lead { grid-template-columns: 20px 40px minmax(0, 1fr); gap: 10px; padding: 10px; }
  .decide { padding: 12px; }
  .decide .row-gap, .decide .row-gap .btn { width: 100%; }
  .steps li { padding-right: 8px; font-size: 13px; }
  .stamp { padding: 4px 18px; border-width: 4px; }
}
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation: none !important; transition: none !important; }
  .reveal, .pv-list li { opacity: 1 !important; transform: none !important; }
  .pv-dist span { transform: none !important; }
  .meter.big i.fill { width: var(--w) !important; }
}
</style>