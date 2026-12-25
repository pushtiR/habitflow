(() => {
  const THEME_KEY = "daypilot_theme";
  const GUEST_KEY = "daypilot_guest_v1";
  const FEEDBACK_FACTOR = { shorter: 0.75, right: 1, longer: 1.35 };
  const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const FULL_DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const EMOJI_CHOICES = ["🎯", "🚶", "📚", "💧", "📝", "🧘", "😴", "🧹", "💪", "🌿"];
  const SWATCHES = [
    { id: "forest", label: "Forest" },
    { id: "cobalt", label: "Cobalt" },
    { id: "terracotta", label: "Terracotta" },
    { id: "ochre", label: "Ochre" },
    { id: "plum", label: "Plum" },
    { id: "teal", label: "Teal" }
  ];
  const VALID_TONES = new Set(SWATCHES.map((s) => s.id));
  const ScheduleProtection = window.ScheduleProtection;
  const LEGACY_HEX_MAP = {
    "#6366f1": "cobalt",
    "#8b5cf6": "plum",
    "#10b981": "forest",
    "#14b8a6": "teal",
    "#f59e0b": "ochre",
    "#ec4899": "plum",
    "#0ea5e9": "teal",
    "#06b6d4": "teal",
    "#f97316": "terracotta",
    "#ef4444": "terracotta"
  };

  const DAILY_HABIT_PRESETS = [
    { id: "preset:focus", name: "Focused Study / Work", category: "Focus", icon: "🎯", color: "cobalt", target: 7 },
    { id: "preset:walk", name: "Daily Walk / Exercise", category: "Health", icon: "🚶", color: "forest", target: 7 },
    { id: "preset:read", name: "Read / Learn 20 Min", category: "Growth", icon: "📚", color: "ochre", target: 7 },
    { id: "preset:water", name: "Hydrate (8 Glasses)", category: "Health", icon: "💧", color: "teal", target: 7 },
    { id: "preset:plan", name: "Plan & Review Day", category: "Focus", icon: "📝", color: "plum", target: 7 },
    { id: "preset:mind", name: "Mindfulness / Stretch", category: "Mindset", icon: "🧘", color: "terracotta", target: 7 },
    { id: "preset:sleep", name: "Sleep On Time (7–8 hrs)", category: "Health", icon: "😴", color: "cobalt", target: 7 },
    { id: "preset:tidy", name: "Tidy Workspace (10m)", category: "Focus", icon: "🧹", color: "ochre", target: 7 },
    { id: "preset:inbox", name: "Clear Messages / Inbox", category: "Focus", icon: "🌿", color: "forest", target: 7 }
  ];

  /* ---------------- THEME ---------------- */
  function getInitialTheme() {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === "dark" || saved === "light") return saved;
    } catch {
      // Storage unavailable
    }
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  }

  let currentTheme = getInitialTheme();

  function applyTheme(theme, { persistLocal = true, syncServer = false } = {}) {
    const normalized = theme === "dark" ? "dark" : "light";
    currentTheme = normalized;
    document.documentElement.setAttribute("data-theme", normalized);

    document.querySelectorAll("[data-set-theme]").forEach((btn) => {
      const active = btn.dataset.setTheme === normalized;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    });

    if (persistLocal) {
      try {
        localStorage.setItem(THEME_KEY, normalized);
      } catch {
        // Ignore storage errors
      }
    }

    if (syncServer) {
      state.theme = normalized;
      saveState();
    }
  }

  /* ---------------- DATE & GENERAL HELPERS ---------------- */
  function getTodayIndex() {
    const jsDay = new Date().getDay();
    return jsDay === 0 ? 6 : jsDay - 1;
  }

  function toDateKey(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function parseDateKey(key) {
    const [y, m, d] = key.split("-").map(Number);
    return new Date(y, m - 1, d);
  }

  function getMondayKey(date = new Date()) {
    const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const diff = (copy.getDay() + 6) % 7;
    copy.setDate(copy.getDate() - diff);
    return toDateKey(copy);
  }

  function getDateKeyForWeekDay(weekStartKey, dayIdx) {
    const d = parseDateKey(weekStartKey);
    d.setDate(d.getDate() + dayIdx);
    return toDateKey(d);
  }

  function formatDisplayDate(dateKey) {
    return parseDateKey(dateKey).toLocaleDateString(undefined, {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric"
    });
  }

  function createDefaultHabits() {
    return [
      { id: "h1", name: "Focused Study / Work", category: "Focus", icon: "🎯", color: "cobalt", target: 7, logs: [false, false, false, false, false, false, false] },
      { id: "h2", name: "Daily Walk / Exercise", category: "Health", icon: "🚶", color: "forest", target: 7, logs: [false, false, false, false, false, false, false] },
      { id: "h3", name: "Read / Learn 20 Min", category: "Growth", icon: "📚", color: "ochre", target: 7, logs: [false, false, false, false, false, false, false] },
      { id: "h4", name: "Hydrate (8 Glasses)", category: "Health", icon: "💧", color: "teal", target: 7, logs: [false, false, false, false, false, false, false] },
      { id: "h5", name: "Plan & Review Day", category: "Focus", icon: "📝", color: "plum", target: 7, logs: [false, false, false, false, false, false, false] },
      { id: "h6", name: "Mindfulness / Stretch", category: "Mindset", icon: "🧘", color: "terracotta", target: 7, logs: [false, false, false, false, false, false, false] },
      { id: "h7", name: "Sleep On Time (7–8 hrs)", category: "Health", icon: "😴", color: "forest", target: 7, logs: [false, false, false, false, false, false, false] }
    ];
  }

  function normalizeTone(color) {
    const val = String(color || "").trim().toLowerCase();
    if (VALID_TONES.has(val)) return val;
    return LEGACY_HEX_MAP[val] || "forest";
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function timeToMinutes(hhmm) {
    if (typeof hhmm !== "string" || !/^\d{2}:\d{2}$/.test(hhmm)) return 0;
    const [h, m] = hhmm.split(":").map(Number);
    return h * 60 + m;
  }

    let audioCtx = null;

  function playChime() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;
      if (!audioCtx || audioCtx.state === "closed") {
        audioCtx = new AudioCtx();
      }

      const scheduleNotes = () => {
        const startBase = audioCtx.currentTime + 0.01;
        [523.25, 659.25, 783.99].forEach((freq, idx) => {
          const osc = audioCtx.createOscillator();
          const gain = audioCtx.createGain();
          osc.type = "sine";
          osc.frequency.value = freq;
          const start = startBase + idx * 0.14;
          gain.gain.setValueAtTime(0.001, start);
          gain.gain.exponentialRampToValueAtTime(0.14, start + 0.03);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.45);
          osc.connect(gain);
          gain.connect(audioCtx.destination);
          osc.start(start);
          osc.stop(start + 0.46);
        });
      };

      if (audioCtx.state === "suspended") {
        audioCtx.resume().then(scheduleNotes).catch(() => {});
      } else {
        scheduleNotes();
      }
      return true;
    } catch {
      return false;
    }
  }

  function triggerNotification(title, body, { allowWhenDisabled = false } = {}) {
  const canNotify = Boolean(state.remindersEnabled) || allowWhenDisabled;
  if (!canNotify) return false;

  playChime();
  try {
    if ("Notification" in window && Notification.permission === "granted" && state.remindersEnabled) {
      new Notification(title, { body });
      return true;
    }
  } catch {
    // Blocked or unsupported
  }
  return false;
}



  function createDefaultState() {
    const todayKey = toDateKey();
    return {
      theme: currentTheme,
      activeTab: "planner",
      activeCategory: "All",
      chartMode: "bars",
      selectedDay: getTodayIndex(),
      weekStart: getMondayKey(),
      lastActiveDate: todayKey,
      history: {},
      historyYear: "rolling",
      historyMode: "all",
      selectedHistoryDate: todayKey,
      slots: [],
      tasks: [],
      feedback: [],
      schedule: [],
      unscheduled: [],
      notifiedIds: [],
      remindersEnabled: false,
      habits: createDefaultHabits(),
      goalsByDay: {
        0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: []
      },
      reflectionsByDay: { 0: "", 1: "", 2: "", 3: "", 4: "", 5: "", 6: "" }
    };
  }

  let isSignedIn = false;
  let userEmail = "";
  let isRegisterMode = false;
  let saveTimer = null;
  let saveChain = Promise.resolve();
  let planSeq = 0;
  let pendingFeedback = null;
  const dirtyDays = new Set();
  let state = createDefaultState();

  function showToast(message) {
    const container = document.getElementById("toast-container");
    if (!container) return;
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => el.remove(), 4200);
  }

  function showAuthError(message) {
    const box = document.getElementById("auth-error");
    if (!box) return;
    box.textContent = message || "";
    box.classList.toggle("hidden", !message);
  }

  function updateAuthUI() {
    const badge = document.getElementById("user-badge");
    const logoutBtn = document.getElementById("logout-btn");
    badge.textContent = userEmail || "";
    badge.title = userEmail || "";
    badge.classList.toggle("hidden", !isSignedIn);
    logoutBtn.classList.toggle("hidden", !isSignedIn);
    document.getElementById("open-auth-btn").classList.toggle("hidden", isSignedIn);
  }

  function setSaveStatus(text, isSaving = false) {
    const el = document.getElementById("save-status");
    if (!el) return;
    el.textContent = text;
    el.classList.toggle("is-saving", isSaving);
  }

  function openAuth(message = "") {
    showAuthError(message);
    document.getElementById("auth-modal").classList.remove("hidden");
    document.getElementById("auth-email").focus();
  }

  function closeAuth() {
    document.getElementById("auth-password").value = "";
    showAuthError("");
    document.getElementById("auth-modal").classList.add("hidden");
  }

  /* ---------------- GUEST STORAGE (this device only) ---------------- */
  function readGuest() {
    try {
      return JSON.parse(localStorage.getItem(GUEST_KEY));
    } catch {
      return null;
    }
  }

  function loadGuest() {
    state = normalizeRemoteState(readGuest()).merged;
    state.theme = currentTheme;
    dirtyDays.clear();
  }

  function resetToSignedOut(message = "") {
    clearTimeout(saveTimer);
    planSeq++;
    pendingFeedback = null;
    isSignedIn = false;
    userEmail = "";
    loadGuest();
    updateAuthUI();
    applyActiveTab();
    renderAll();
    if (message) openAuth(message);
    else closeAuth();
  }

  /* ---------------- HISTORY ARCHIVING & HEATMAP ---------------- */
  function writeDaySnapshot(targetState, dateKey, dayIdx, { includeSchedule = false } = {}) {
    const prev = targetState.history[dateKey] || {};
    const habitsDone = targetState.habits
      .filter((h) => Boolean(h.logs[dayIdx]))
      .map((h) => `${h.icon} ${h.name}`);
    const goals = targetState.goalsByDay[dayIdx] || [];
    const goalsDone = goals.filter((g) => g.done).map((g) => g.text);
    const note = String(targetState.reflectionsByDay[dayIdx] || "").trim();

    let blocksDone = Array.isArray(prev.blocksDone) ? prev.blocksDone : [];
    let minutesDone = Number(prev.minutesDone || 0);
    if (includeSchedule) {
      const doneBlocks = targetState.schedule.filter((b) => b.done);
      blocksDone = doneBlocks.map((b) => ({ title: b.title, duration: Number(b.duration || 0) }));
      minutesDone = blocksDone.reduce((sum, b) => sum + b.duration, 0);
    }

    const before = JSON.stringify(targetState.history[dateKey] || null);
    const hasContent = habitsDone.length || blocksDone.length || goalsDone.length || note;
    if (hasContent) {
      targetState.history[dateKey] = {
        habitsDone,
        totalHabits: targetState.habits.length,
        blocksDone,
        minutesDone,
        goalsDone,
        goalsTotal: goals.length,
        note
      };
    } else {
      delete targetState.history[dateKey];
    }
    if (JSON.stringify(targetState.history[dateKey] || null) !== before) dirtyDays.add(dateKey);
  }

  function rolloverIfNeeded(targetState) {
    const currentWeekStart = getMondayKey();
    const todayKey = toDateKey();
    let changed = false;

    if (targetState.lastActiveDate !== todayKey) {
      const prevBlocks = targetState.schedule.filter((b) => b.done);
      if (prevBlocks.length) {
        const prevEntry = targetState.history[targetState.lastActiveDate] || {
          habitsDone: [],
          totalHabits: targetState.habits.length,
          goalsDone: [],
          goalsTotal: 0,
          note: ""
        };
        prevEntry.blocksDone = prevBlocks.map((b) => ({ title: b.title, duration: Number(b.duration || 0) }));
        prevEntry.minutesDone = prevEntry.blocksDone.reduce((sum, b) => sum + b.duration, 0);
        targetState.history[targetState.lastActiveDate] = prevEntry;
        dirtyDays.add(targetState.lastActiveDate);
      }
      // Finished tasks and one-off "free now" windows end with their day.
      targetState.tasks = targetState.tasks.filter((t) => !t.completedOn);
      targetState.slots = targetState.slots.filter((sl) => !sl.onlyOn || sl.onlyOn === todayKey);
      targetState.schedule = [];
      targetState.unscheduled = [];
      targetState.notifiedIds = [];
      targetState.lastActiveDate = todayKey;
      changed = true;
    }

    if (targetState.weekStart !== currentWeekStart) {
      for (let d = 0; d < 7; d++) {
        writeDaySnapshot(targetState, getDateKeyForWeekDay(targetState.weekStart, d), d, { includeSchedule: false });
      }
      targetState.habits = targetState.habits.map((h) => ({
        ...h,
        logs: [false, false, false, false, false, false, false]
      }));
      targetState.goalsByDay = { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };
      targetState.reflectionsByDay = { 0: "", 1: "", 2: "", 3: "", 4: "", 5: "", 6: "" };
      targetState.weekStart = currentWeekStart;
      changed = true;
    }

    return changed;
  }

  function syncDayToHistory(dayIdx) {
    const key = getDateKeyForWeekDay(state.weekStart, dayIdx);
    writeDaySnapshot(state, key, dayIdx, { includeSchedule: key === toDateKey() });
  }

  function syncCurrentWeekToHistory(targetState = state) {
    const todayKey = toDateKey();
    for (let d = 0; d < 7; d++) {
      const key = getDateKeyForWeekDay(targetState.weekStart, d);
      writeDaySnapshot(targetState, key, d, { includeSchedule: key === todayKey });
    }
  }

  function getDayIntensityLevel(entry, mode) {
    if (!entry) return 0;
    const habitPct = entry.totalHabits > 0
      ? (entry.habitsDone?.length || 0) / entry.totalHabits
      : 0;
    const mins = Number(entry.minutesDone || 0);
    const hasNoteOrGoal = Boolean(entry.note || (entry.goalsDone?.length || 0) > 0);

    if (mode === "habits") {
      if (habitPct <= 0) return 0;
      if (habitPct < 0.34) return 1;
      if (habitPct < 0.67) return 2;
      if (habitPct < 1) return 3;
      return 4;
    }
    if (mode === "work") {
      if (mins <= 0) return 0;
      if (mins < 30) return 1;
      if (mins < 60) return 2;
      if (mins < 120) return 3;
      return 4;
    }
    const score = Math.round(habitPct * 60 + Math.min(40, (mins / 120) * 40) + (hasNoteOrGoal ? 5 : 0));
    if (score <= 0) return 0;
    if (score <= 25) return 1;
    if (score <= 50) return 2;
    if (score <= 79) return 3;
    return 4;
  }

  function getActivityTooltip(dateKey, entry) {
    if (!entry) return `${dateKey}: No activity logged`;
    const parts = [];
    if (entry.habitsDone?.length) parts.push(`${entry.habitsDone.length}/${entry.totalHabits || "?"} habits`);
    if (entry.minutesDone > 0) parts.push(`${entry.minutesDone}m focused`);
    if (entry.goalsDone?.length) parts.push(`${entry.goalsDone.length} reminders done`);
    if (entry.note) parts.push("journal note");
    return `${dateKey}: ${parts.join(" · ") || "Activity logged"}`;
  }

  function computeHistoryStats(mode) {
    const todayKey = toDateKey();
    const activeKeys = Object.keys(state.history)
      .filter((k) => getDayIntensityLevel(state.history[k], mode) > 0 && k <= todayKey)
      .sort();
    const activeSet = new Set(activeKeys);

    let currentStreak = 0;
    const cursor = parseDateKey(todayKey);
    if (!activeSet.has(todayKey)) cursor.setDate(cursor.getDate() - 1);
    while (activeSet.has(toDateKey(cursor))) {
      currentStreak++;
      cursor.setDate(cursor.getDate() - 1);
    }

    let longestStreak = 0;
    let run = 0;
    let prevDate = null;
    for (const key of activeKeys) {
      const d = parseDateKey(key);
      if (prevDate && Math.round((d - prevDate) / 86_400_000) === 1) {
        run++;
      } else {
        run = 1;
      }
      if (run > longestStreak) longestStreak = run;
      prevDate = d;
    }

    const totalMinutes = Object.values(state.history).reduce(
      (sum, entry) => sum + Number(entry?.minutesDone || 0),
      0
    );

    return {
      activeDays: activeKeys.length,
      currentStreak,
      longestStreak,
      totalHours: (totalMinutes / 60).toFixed(1)
    };
  }

  function renderHistoryView() {
    const yearSelect = document.getElementById("history-year-select");
    const gridEl = document.getElementById("heatmap-grid");
    const monthsEl = document.getElementById("heatmap-months");
    if (!yearSelect || !gridEl || !monthsEl) return;

    const todayKey = toDateKey();
    const currentYear = new Date().getFullYear();
    const years = new Set([currentYear]);
    Object.keys(state.history).forEach((k) => years.add(Number(k.slice(0, 4))));
    const sortedYears = [...years].sort((a, b) => b - a);

    yearSelect.innerHTML =
      `<option value="rolling">Past 12 months</option>` +
      sortedYears.map((y) => `<option value="${y}">${y}</option>`).join("");
    if (state.historyYear !== "rolling" && !years.has(Number(state.historyYear))) {
      state.historyYear = "rolling";
    }
    yearSelect.value = state.historyYear;

    document.querySelectorAll("[data-hist-mode]").forEach((btn) =>
      btn.classList.toggle("active", btn.dataset.histMode === state.historyMode)
    );

    const stats = computeHistoryStats(state.historyMode);
    document.getElementById("hist-active-days").textContent = String(stats.activeDays);
    document.getElementById("hist-current-streak").textContent = `${stats.currentStreak} day${stats.currentStreak === 1 ? "" : "s"}`;
    document.getElementById("hist-longest-streak").textContent = `${stats.longestStreak} day${stats.longestStreak === 1 ? "" : "s"}`;
    document.getElementById("hist-total-hours").textContent = `${stats.totalHours}h`;

    let startDate;
    let endDate;
    const isRolling = state.historyYear === "rolling";
    const targetYear = Number(state.historyYear);

    if (isRolling) {
      startDate = parseDateKey(getMondayKey());
      startDate.setDate(startDate.getDate() - 52 * 7);
      endDate = parseDateKey(getMondayKey());
      endDate.setDate(endDate.getDate() + 6);
    } else {
      startDate = parseDateKey(getMondayKey(new Date(targetYear, 0, 1)));
      const dec31 = new Date(targetYear, 11, 31);
      endDate = parseDateKey(getMondayKey(dec31));
      endDate.setDate(endDate.getDate() + 6);
    }

    const weeks = [];
    const cursor = new Date(startDate);
    while (cursor <= endDate) {
      const days = [];
      for (let i = 0; i < 7; i++) {
        days.push(new Date(cursor));
        cursor.setDate(cursor.getDate() + 1);
      }
      weeks.push(days);
    }

    const monthLabels = weeks.map((week, idx) => {
      const firstOfMonth = week.find((d) => d.getDate() === 1 && (isRolling || d.getFullYear() === targetYear));
      if (firstOfMonth) return MONTH_NAMES[firstOfMonth.getMonth()];
      if (idx === 0) {
        const nextStartsMonth = weeks[1]?.some((d) => d.getDate() === 1);
        const firstValid = week.find((d) => isRolling || d.getFullYear() === targetYear);
        if (firstValid && !nextStartsMonth) return MONTH_NAMES[firstValid.getMonth()];
      }
      return "";
    });

    monthsEl.innerHTML = monthLabels.map((m) => `<span>${m}</span>`).join("");

    let activeInRange = 0;
    gridEl.innerHTML = weeks.flatMap((week) =>
      week.map((d) => {
        const key = toDateKey(d);
        const outside = !isRolling && d.getFullYear() !== targetYear;
        const isFuture = key > todayKey;
        const entry = state.history[key];
        const level = outside || isFuture ? 0 : getDayIntensityLevel(entry, state.historyMode);
        if (level > 0) activeInRange++;

        const classes = [
          "hm-cell",
          `hm-${level}`,
          outside ? "is-outside" : "",
          isFuture ? "is-future" : "",
          key === state.selectedHistoryDate && !outside ? "is-selected" : ""
        ].filter(Boolean).join(" ");

        const title = getActivityTooltip(key, entry);
        return `<button type="button" class="${classes}" data-hist-date="${key}" title="${escapeHtml(title)}" aria-label="${escapeHtml(title)}" ${outside || isFuture ? "disabled" : ""}></button>`;
      })
    ).join("");

    document.getElementById("heatmap-range-summary").textContent =
      `${activeInRange} active day${activeInRange === 1 ? "" : "s"} in ${isRolling ? "the past 12 months" : targetYear}.`;

    renderHistoryInspector();
  }

  function renderHistoryInspector() {
    const titleEl = document.getElementById("inspector-date-title");
    const metaEl = document.getElementById("inspector-date-meta");
    const contentEl = document.getElementById("inspector-content");
    if (!titleEl || !metaEl || !contentEl) return;

    const key = state.selectedHistoryDate || toDateKey();
    const entry = state.history[key];
    titleEl.textContent = formatDisplayDate(key);

    if (!entry) {
      metaEl.textContent = "No habits, completed blocks, or notes were logged on this date.";
      contentEl.innerHTML = "";
      return;
    }

    metaEl.textContent =
      `${entry.habitsDone?.length || 0}/${entry.totalHabits || 0} habits · ${entry.minutesDone || 0} min focused · ${entry.goalsDone?.length || 0} reminders completed`;

    const habitsHtml = entry.habitsDone?.length
      ? entry.habitsDone.map((name) => `<li>✓ ${escapeHtml(name)}</li>`).join("")
      : `<li class="hint">None logged</li>`;

    const blocksHtml = entry.blocksDone?.length
      ? entry.blocksDone.map((b) => `<li>${escapeHtml(b.title)} <span class="mono-time hint">(${escapeHtml(b.duration)}m)</span></li>`).join("")
      : `<li class="hint">None completed</li>`;

    const goalsHtml = entry.goalsDone?.length
      ? entry.goalsDone.map((g) => `<li>✓ ${escapeHtml(g)}</li>`).join("")
      : `<li class="hint">None completed</li>`;

    const noteHtml = entry.note
      ? `<div class="inspector-box inspector-note"><h4>Journal note</h4><p>${escapeHtml(entry.note)}</p></div>`
      : "";

    contentEl.innerHTML = `
      <div class="inspector-box"><h4>Habits completed</h4><ul class="inspector-list">${habitsHtml}</ul></div>
      <div class="inspector-box"><h4>Work blocks completed</h4><ul class="inspector-list">${blocksHtml}</ul></div>
      <div class="inspector-box"><h4>One-off reminders done</h4><ul class="inspector-list">${goalsHtml}</ul></div>
      ${noteHtml}
    `;
  }

  /* ---------------- API (HttpOnly Cookie + CSRF Header) ---------------- */
  async function apiFetch(path, options = {}, { silentAuthFail = false } = {}) {
    let res;
    try {
      res = await fetch(path, {
        ...options,
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "HabitFlow",
          ...(options.headers || {})
        }
      });
    } catch {
      throw new Error("Cannot reach server. Make sure FastAPI is running.");
    }

    const contentType = res.headers.get("content-type") || "";
    const data = contentType.includes("application/json")
      ? await res.json().catch(() => ({}))
      : {};

    if (res.status === 401 && !path.startsWith("/api/auth/")) {
      if (silentAuthFail || !isSignedIn) {
        if (isSignedIn) resetToSignedOut("");
        throw new Error("UNAUTHENTICATED");
      }
      resetToSignedOut("Your session expired. Please sign in again.");
      throw new Error("Your session expired. Please sign in again.");
    }

    if (!res.ok) {
      let msg = "Something went wrong. Please try again.";
      if (typeof data.detail === "string" && data.detail.trim()) {
        msg = data.detail;
      } else if (Array.isArray(data.detail) && data.detail.length) {
        msg = data.detail
          .map((e) => (e.msg || "Invalid input").replace(/^Value error,\s*/i, ""))
          .join(" · ");
      }
      throw new Error(msg);
    }
    return data;
  }

  function saveState() {
    clearTimeout(saveTimer);
    if (!isSignedIn) {
      try {
        localStorage.setItem(GUEST_KEY, JSON.stringify(state));
        setSaveStatus("Saved on this device");
      } catch {
        setSaveStatus("Not saved: browser storage is unavailable");
      }
      dirtyDays.clear();
      return;
    }
    setSaveStatus("Saving...", true);
    saveTimer = setTimeout(flushSave, 350);
  }

  // Saves run one at a time, so an older save can never overwrite a newer one.
  function flushSave() {
    clearTimeout(saveTimer);
    saveTimer = null;
    const owner = userEmail;
    saveChain = saveChain.then(async () => {
      if (!isSignedIn || userEmail !== owner) return;
      const days = [...dirtyDays];
      dirtyDays.clear();
      const historyChanges = Object.fromEntries(days.map((d) => [d, state.history[d] || null]));
      const { history, ...rest } = state;
      try {
        await apiFetch("/api/state", {
          method: "PUT",
          body: JSON.stringify({ state: rest, historyChanges })
        });
        setSaveStatus("Saved");
      } catch (err) {
        days.forEach((d) => dirtyDays.add(d));
        setSaveStatus("Save failed");
        showToast(err.message);
      }
    });
    return saveChain;
  }

  function normalizeRemoteState(remote) {
    const base = createDefaultState();
    if (!remote || typeof remote !== "object") {
      syncCurrentWeekToHistory(base);
      return { merged: base, didRollover: false };
    }

    const merged = { ...base, ...remote };
    merged.activeTab = ["planner", "habits", "history"].includes(merged.activeTab)
      ? merged.activeTab
      : "planner";
    merged.chartMode = merged.chartMode === "trend" ? "trend" : "bars";
    merged.selectedDay = Number.isInteger(merged.selectedDay) && merged.selectedDay >= 0 && merged.selectedDay <= 6
      ? merged.selectedDay
      : getTodayIndex();
    if (!Array.isArray(merged.habits)) merged.habits = base.habits;
    merged.habits = merged.habits.map((h) => ({
      ...h,
      color: normalizeTone(h.color),
      logs: Array.isArray(h.logs) && h.logs.length === 7
        ? h.logs.map(Boolean)
        : [false, false, false, false, false, false, false]
    }));
      if (typeof merged.remindersEnabled !== "boolean") {
  merged.remindersEnabled = false;
}


    if (!Array.isArray(merged.feedback)) merged.feedback = [];
    if (!Array.isArray(merged.slots)) merged.slots = base.slots;
    if (!Array.isArray(merged.tasks)) merged.tasks = base.tasks;
    if (!Array.isArray(merged.schedule)) merged.schedule = [];
    merged.schedule = merged.schedule.map((block) => ({
      ...block,
      running: Boolean(block.running),
      pinned: Boolean(block.pinned),
    }));
    if (!Array.isArray(merged.unscheduled)) merged.unscheduled = [];
    if (!Array.isArray(merged.notifiedIds)) merged.notifiedIds = [];
    if (!merged.goalsByDay || typeof merged.goalsByDay !== "object") merged.goalsByDay = base.goalsByDay;
    if (!merged.reflectionsByDay || typeof merged.reflectionsByDay !== "object") merged.reflectionsByDay = base.reflectionsByDay;
    if (!merged.history || typeof merged.history !== "object") merged.history = {};
    if (!merged.weekStart || !/^\d{4}-\d{2}-\d{2}$/.test(merged.weekStart)) {
      merged.weekStart = getMondayKey();
    }
    if (!merged.lastActiveDate || !/^\d{4}-\d{2}-\d{2}$/.test(merged.lastActiveDate)) {
      merged.lastActiveDate = toDateKey();
    }
    if (!["all", "habits", "work"].includes(merged.historyMode)) merged.historyMode = "all";
    if (!merged.selectedHistoryDate || !/^\d{4}-\d{2}-\d{2}$/.test(merged.selectedHistoryDate)) {
      merged.selectedHistoryDate = toDateKey();
    }

    const didRollover = rolloverIfNeeded(merged);
    syncCurrentWeekToHistory(merged);
    return { merged, didRollover };
  }

  async function hydrateFromServer({ adoptGuest = false } = {}) {
    try {
      const data = await apiFetch("/api/state", {}, { silentAuthFail: true });
      isSignedIn = true;
      userEmail = data.email || "";
      dirtyDays.clear();

      // A brand-new account takes over what was tried as a guest.
      const guest = adoptGuest && !data.state ? readGuest() : null;
      const remote = guest || (data.state ? { ...data.state, history: data.history || {} } : null);
      state = normalizeRemoteState(remote).merged;

      if (data.state && (data.state.theme === "dark" || data.state.theme === "light")) {
        applyTheme(data.state.theme, { persistLocal: true, syncServer: false });
      } else {
        state.theme = currentTheme;
      }
      if (guest) Object.keys(state.history).forEach((d) => dirtyDays.add(d));

      closeAuth();
      updateAuthUI();
      applyActiveTab();
      renderAll();
      saveState();
      if (guest) {
        await flushSave();
        if (!dirtyDays.size) {
          try { localStorage.removeItem(GUEST_KEY); } catch { /* ignore */ }
        }
      }
      planIfEmpty();
    } catch (err) {
      if (err.message !== "UNAUTHENTICATED") showToast(err.message);
    }
  }

  /* ---------------- PLANNING ---------------- */
  function nowMinutes() {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  }

  function remainingMin(task) {
    return Math.max(0, Number(task.duration) - Number(task.doneMin || 0));
  }

  function openTasks() {
    return state.tasks.filter((t) => !t.completedOn && remainingMin(t) > 0);
  }

  // Plans only the time that is left. Finished blocks stay as they are.
  async function replan({ silent = false, notBeforeMin = 0 } = {}) {
    const seq = ++planSeq;
    const today = toDateKey();
    const nowMin = nowMinutes();
    const body = {
      slots: state.slots.filter((s) => !s.onlyOn || s.onlyOn === today),
      tasks: ScheduleProtection.unprotectedTasksForReplan(openTasks(), state.schedule).slice(0, 50).map((t) => ({
        id: t.id,
        title: t.title,
        duration: remainingMin(t),
        priority: t.priority,
        linkedHabitId: t.linkedHabitId || "",
        notBefore: t.notBeforeDay === today ? t.notBefore : 0,
        noSplit: Boolean(t.noSplit)
      })),
      busy: ScheduleProtection.busyBlocksForReplan(state.schedule, nowMin),
      protected: ScheduleProtection.protectedBlocksForReplan(state.schedule),
      nowMin: ScheduleProtection.replanStartMinute(nowMin, notBeforeMin)
    };
    try {
      const { blocks, unscheduled } = await apiFetch("/api/schedule/generate", {
        method: "POST",
        body: JSON.stringify(body)
      });
      if (seq !== planSeq) return false; // a newer request replaced this one
      state.schedule = [...state.schedule.filter((b) => b.done), ...blocks].sort((a, b) => a.startMin - b.startMin);
      state.unscheduled = unscheduled;
      syncDayToHistory(getTodayIndex());
      saveState();
      renderSchedule();
      updateLiveBanner();
      return true;
    } catch (err) {
      if (!silent) showToast(err.message);
      return false;
    }
  }

  function planIfEmpty() {
    if (!state.schedule.length && state.slots.length && openTasks().length) replan({ silent: true });
  }

  function addFreeWindow(minutes) {
    const start = Math.ceil(nowMinutes() / 5) * 5;
    const end = Math.min(start + minutes, 23 * 60 + 59);
    if (end - start < 10) return showToast("Not enough time left today.");
    const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
    state.slots.push({ id: `s-${Date.now()}`, start: hhmm(start), end: hhmm(end), label: "Free now", onlyOn: toDateKey() });
    saveState();
    renderSlots();
    replan();
  }

  /* "DBMS revision 1.5h high" -> title, minutes, priority */
  function parseQuickTask(text) {
    let title = ` ${text.trim()} `;
    let duration = 30;
    let priority = "Med";
    title = title.replace(/\s(\d+(?:\.\d+)?)\s?(h|hr|hrs|hour|hours|m|min|mins|minutes)(?=\s)/i, (_, n, unit) => {
      duration = Math.round(Number(n) * (unit[0].toLowerCase() === "h" ? 60 : 1));
      return "";
    });
    title = title.replace(/\s!?(high|medium|med|low)(?=\s*$)/i, (_, p) => {
      priority = { high: "High", medium: "Med", med: "Med", low: "Low" }[p.toLowerCase()];
      return "";
    });
    return { title: title.trim().slice(0, 140), duration: Math.min(720, Math.max(10, duration)), priority };
  }

  /* ---------------- TIME FEEDBACK ---------------- */
  // Median of the last 20 answers. Stays at 1 until there are at least 5.
  function timeFactor() {
    const values = state.feedback.slice(-20).map((f) => FEEDBACK_FACTOR[f.answer]).filter(Boolean).sort((a, b) => a - b);
    if (values.length < 5) return 1;
    const mid = Math.floor(values.length / 2);
    return values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2;
  }

  function setBlockDone(blockId, done) {
    const block = state.schedule.find((b) => b.id === blockId);
    if (!block || Boolean(block.done) === done) return;
    block.done = done;
    if (done) block.completedAtMin = nowMinutes();
    else delete block.completedAtMin;

    const task = state.tasks.find((t) => t.id === block.taskId);
    if (task) {
      task.doneMin = Math.max(0, Number(task.doneMin || 0) + (done ? 1 : -1) * Number(block.duration));
      task.completedOn = remainingMin(task) === 0 ? toDateKey() : "";
    }
    pendingFeedback = done ? { taskId: block.taskId, minutes: block.duration, title: block.title } : null;

    if (done && block.linkedHabitId) {
      const habit = state.habits.find((h) => h.id === block.linkedHabitId);
      if (habit && !habit.logs[getTodayIndex()]) {
        habit.logs[getTodayIndex()] = true;
        showToast(`Checked off habit "${habit.name}" for today.`);
      }
    }
    syncDayToHistory(getTodayIndex());
    saveState();
    renderTasks();
    renderSchedule();
    renderAllHabits();
    if (state.activeTab === "history") renderHistoryView();
    updateLiveBanner();

    if (done) replan({ notBeforeMin: block.completedAtMin + 5 });
  }

  function recordFeedback(answer) {
    const item = pendingFeedback;
    if (!item) return;
    pendingFeedback = null;
    if (FEEDBACK_FACTOR[answer]) {
      state.feedback = [...state.feedback, { answer, minutes: item.minutes, on: toDateKey() }].slice(-100);
    }
    if (answer === "unfinished") {
      const task = state.tasks.find((t) => t.id === item.taskId);
      if (task) {
        task.duration = Math.min(1440, Number(task.duration) + 30);
        task.completedOn = "";
        showToast("Added 30 more minutes.");
      }
    }
    saveState();
    renderTasks();
    updateLiveBanner();
    if (answer === "unfinished") replan();
  }

  function postpone(blockId) {
    const block = state.schedule.find((b) => b.id === blockId);
    const task = block && state.tasks.find((t) => t.id === block.taskId);
    if (!task) return;
    task.notBefore = Math.min(1440, Math.max(nowMinutes(), block.startMin) + 30);
    task.notBeforeDay = toDateKey();
    saveState();
    showToast("Moved back by at least 30 minutes.");
    replan();
  }

  function currentBlock() {
    const nowMin = nowMinutes();
    return state.schedule.find((b) => !b.done && nowMin >= b.startMin && nowMin < b.endMin)
      || state.schedule.find((b) => !b.done && b.startMin > nowMin)
      || null;
  }

  function renderFocusActions() {
    const block = currentBlock();
    const hasTasks = openTasks().length > 0;
    const missed = state.schedule.some((b) => !b.done && b.endMin <= nowMinutes());
    const show = (id, on) => document.getElementById(id).classList.toggle("hidden", !on);

    show("feedback-row", Boolean(pendingFeedback));
    if (pendingFeedback) {
      document.getElementById("feedback-question").textContent = `How long did "${pendingFeedback.title}" take?`;
    }
    show("focus-done-btn", Boolean(block));
    show("focus-skip-btn", Boolean(block));
    show("focus-behind-btn", hasTasks && (Boolean(block) || missed));
    show("free-row", hasTasks && !block);
    for (const id of ["focus-done-btn", "focus-skip-btn"]) {
      document.getElementById(id).dataset.blockId = block ? block.id : "";
    }
  }

  function applyActiveTab() {
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      const active = btn.dataset.tab === state.activeTab;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", String(active));
    });
    document.querySelectorAll(".tab-panel").forEach((panel) => {
      panel.classList.toggle("active", panel.id === `tab-${state.activeTab}`);
    });
  }

  function clearOrphanHabitLinks() {
    const validIds = new Set(state.habits.map((h) => h.id));
    state.tasks.forEach((t) => {
      if (t.linkedHabitId && !validIds.has(t.linkedHabitId)) t.linkedHabitId = "";
    });
    state.schedule.forEach((b) => {
      if (b.linkedHabitId && !validIds.has(b.linkedHabitId)) b.linkedHabitId = "";
    });
  }

  /* ---------------- RENDER: PLANNER ---------------- */
  function renderHabitLinkDropdown() {
    const select = document.getElementById("task-habit-link");
    const current = select.value;
    const existingNames = new Set(state.habits.map((h) => h.name.trim().toLowerCase()));
    const quickAdd = DAILY_HABIT_PRESETS.filter((p) => !existingNames.has(p.name.toLowerCase()));

    const trackedHtml = state.habits
      .map((h) => `<option value="${escapeHtml(h.id)}">${escapeHtml(h.icon)} ${escapeHtml(h.name)}</option>`)
      .join("");
    const presetHtml = quickAdd
      .map((p) => `<option value="${escapeHtml(p.id)}">+ Add: ${escapeHtml(p.icon)} ${escapeHtml(p.name)}</option>`)
      .join("");

    select.innerHTML =
      `<option value="">No linked habit</option>` +
      (trackedHtml ? `<optgroup label="Your Habits">${trackedHtml}</optgroup>` : "") +
      (presetHtml ? `<optgroup label="Quick-Add Everyday Habits">${presetHtml}</optgroup>` : "");
    if (current) select.value = current;
  }

  function renderSlots() {
    const list = document.getElementById("slot-list");
    if (!state.slots.length) {
      list.innerHTML = `<li class="hint">No time slots added yet.</li>`;
      return;
    }
    list.innerHTML = state.slots.map((s) => {
      const mins = Math.max(0, timeToMinutes(s.end) - timeToMinutes(s.start));
      return `
        <li class="list-item">
          <div class="list-item-meta">
            <span class="mono-time">${escapeHtml(s.start)} – ${escapeHtml(s.end)}</span>
            <span>${escapeHtml(s.label || "Open slot")}</span>
            <span class="badge badge-Low">${mins}m</span>
          </div>
          <button class="delete-btn" type="button" data-del-slot="${escapeHtml(s.id)}" aria-label="Remove slot">✕</button>
        </li>`;
    }).join("");
  }

  function renderTasks() {
    const list = document.getElementById("task-list");
    if (!state.tasks.length) {
      list.innerHTML = `<li class="hint">No tasks added yet.</li>`;
      return;
    }
    list.innerHTML = state.tasks.map((t) => {
      const habit = state.habits.find((h) => h.id === t.linkedHabitId);
      const left = remainingMin(t);
      const likely = Math.round((left * timeFactor()) / 5) * 5;
      return `
        <li class="list-item">
          <div class="list-item-meta ${t.completedOn ? "is-done" : ""}">
            <strong>${escapeHtml(t.title)}</strong>
            <span class="badge badge-${escapeHtml(t.priority)}">${escapeHtml(t.priority)}</span>
            <span class="mono-time hint">${t.completedOn ? "finished" : `${left}m left`}</span>
            ${!t.completedOn && likely !== left && likely >= 10 ? `<span class="hint">usually about ${likely}m for you</span>
            <button type="button" class="chip" data-use-estimate="${escapeHtml(t.id)}">Use it</button>` : ""}
            ${habit ? `<span class="badge badge-habit">${escapeHtml(habit.icon)} ${escapeHtml(habit.name)}</span>` : ""}
          </div>
          ${!t.completedOn && left > 45 ? `<button type="button" class="chip ${t.noSplit ? "active" : ""}" data-toggle-split="${escapeHtml(t.id)}" aria-pressed="${Boolean(t.noSplit)}">One sitting</button>` : ""}
          <button class="delete-btn" type="button" data-del-task="${escapeHtml(t.id)}" aria-label="Remove task">✕</button>
        </li>`;
    }).join("");
  }

  function renderSchedule() {
    const timeline = document.getElementById("schedule-timeline");
    const summary = document.getElementById("schedule-summary");
    const warning = document.getElementById("unscheduled-warning");

    if (!state.schedule.length) {
      summary.innerHTML = "";
      timeline.innerHTML = `<p class="hint">Add a task and a free window, then click <strong>Generate Schedule</strong>.</p>`;
      renderUnscheduled(warning);
      return;
    }

    const totalMin = state.schedule.reduce((acc, b) => acc + Number(b.duration || 0), 0);
    const splitCount = new Set(state.schedule.filter((b) => b.totalParts > 1).map((b) => b.taskId)).size;
    summary.innerHTML = `
      <span><strong>${state.schedule.length}</strong> blocks</span>
      <span><strong>${totalMin}</strong> min scheduled</span>
      <span><strong>${splitCount}</strong> split across slots</span>
    `;

    timeline.innerHTML = state.schedule.map((b) => {
      const habit = state.habits.find((h) => h.id === b.linkedHabitId);
      const priorityClass = ["High", "Med", "Low"].includes(b.priority) ? `priority-${b.priority}` : "priority-Med";
      const completedEndMin = b.done && Number.isInteger(b.completedAtMin)
        ? Math.max(Number(b.startMin), b.completedAtMin)
        : null;
      const end = completedEndMin === null
        ? b.end
        : `${String(Math.floor(completedEndMin / 60)).padStart(2, "0")}:${String(completedEndMin % 60).padStart(2, "0")}`;
      return `
        <article class="timeline-block ${priorityClass} ${b.done ? "done" : ""}">
          <div class="timeline-top">
            <div>
              <div class="timeline-time">${escapeHtml(b.start)} – ${escapeHtml(end)} · ${escapeHtml(b.duration)} min · ${escapeHtml(b.slotLabel)}</div>
              <h4>${escapeHtml(b.title)}</h4>
              <div class="timeline-meta">
                <span class="badge badge-${escapeHtml(b.priority)}">${escapeHtml(b.priority)}</span>
                ${b.totalParts > 1 ? `<span class="badge badge-split">Part ${b.partIndex} of ${b.totalParts}</span>` : ""}
                ${habit ? `<span class="badge badge-habit">${escapeHtml(habit.icon)} ${escapeHtml(habit.name)}</span>` : ""}
              </div>
            </div>
            <label class="done-toggle">
              <input type="checkbox" data-toggle-block="${escapeHtml(b.id)}" ${b.done ? "checked" : ""} />
              Done
            </label>
          </div>
          <div class="strategy-box">
            <strong>Split strategy</strong>
            ${escapeHtml(b.splitStrategy)}
          </div>
          <div class="strategy-box">
            <strong>How to approach this block</strong>
            ${escapeHtml(b.tackleGuide)}
          </div>
        </article>`;
    }).join("");

    renderUnscheduled(warning);
  }

  function renderUnscheduled(warning) {
    warning.classList.toggle("hidden", !state.unscheduled.length);
    warning.innerHTML = state.unscheduled.length
      ? `<strong>Doesn't fit today:</strong> ` +
        state.unscheduled.map((u) => `${escapeHtml(u.title)} (${escapeHtml(u.remainingMin)}m)`).join(", ") +
        `. Add free time, or leave it for tomorrow.`
      : "";
  }

  /* ---------------- RENDER: HABITS & ADD-HABIT SECTION ---------------- */
  function renderAddHabitPickers() {
    const emojiContainer = document.getElementById("emoji-picker");
    const currentIcon = document.getElementById("habit-icon").value;
    emojiContainer.innerHTML = EMOJI_CHOICES.map(
      (emoji) => `<button type="button" class="emoji-btn ${emoji === currentIcon ? "active" : ""}" data-pick-emoji="${emoji}" aria-label="Icon ${emoji}">${emoji}</button>`
    ).join("");

    const swatchContainer = document.getElementById("swatch-picker");
    const currentTone = normalizeTone(document.getElementById("habit-color").value);
    swatchContainer.innerHTML = SWATCHES.map(
      (sw) => `<button type="button" class="swatch-btn tone-${sw.id} ${sw.id === currentTone ? "active" : ""}" data-pick-swatch="${sw.id}" title="${sw.label}" aria-label="${sw.label} color"></button>`
    ).join("");

    const shelf = document.getElementById("preset-shelf");
    const existingNames = new Set(state.habits.map((h) => h.name.trim().toLowerCase()));
    const available = DAILY_HABIT_PRESETS.filter((p) => !existingNames.has(p.name.toLowerCase()));
    shelf.innerHTML = available.length
      ? available.map((p) => `<button type="button" class="preset-btn" data-quick-preset="${escapeHtml(p.id)}">+ ${escapeHtml(p.icon)} ${escapeHtml(p.name)}</button>`).join("")
      : `<span class="hint">All suggested everyday habits are already in your matrix.</span>`;
  }

  function getDailyPercentages() {
    if (!state.habits.length) return DAYS.map(() => 0);
    return DAYS.map((_, dIdx) => {
      const done = state.habits.filter((h) => h.logs[dIdx]).length;
      return Math.round((done / state.habits.length) * 100);
    });
  }

  function renderHabitStats() {
    const pcts = getDailyPercentages();
    const avg = Math.round(pcts.reduce((a, b) => a + b, 0) / 7);
    const todayIdx = getTodayIndex();
    const todayDone = state.habits.filter((h) => h.logs[todayIdx]).length;
    const benchmarkDays = pcts.filter((p) => p >= 80).length;

    let streak = 0;
    for (let i = todayIdx; i >= 0; i--) {
      if (pcts[i] > 0) streak++;
      else break;
    }

    document.getElementById("stat-weekly-pct").textContent = `${avg}%`;
    document.getElementById("stat-streak").textContent = `${streak} day${streak === 1 ? "" : "s"}`;
    document.getElementById("stat-today").textContent = `${todayDone} / ${state.habits.length}`;
    document.getElementById("stat-benchmark").textContent = `${benchmarkDays} / 7`;
  }

  function renderHabitMatrix() {
    const todayIdx = getTodayIndex();
    document.getElementById("habit-matrix-head").innerHTML =
      `<th>Habit</th>` +
      DAYS.map((d, i) => `<th class="${i === todayIdx ? "is-today-col" : ""}">${d}</th>`).join("") +
      `<th>Goal</th><th></th>`;

    const tbody = document.getElementById("habit-matrix-body");
    const filtered = state.activeCategory === "All"
      ? state.habits
      : state.habits.filter((h) => h.category === state.activeCategory);

    if (!filtered.length) {
      tbody.innerHTML = `<tr><td colspan="10" class="empty-cell">No habits in this category yet. Use <strong>Add a New Habit</strong> below.</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered.map((h) => {
      const tone = normalizeTone(h.color);
      const count = h.logs.filter(Boolean).length;
      return `
        <tr>
          <td>
            <strong>${escapeHtml(h.icon)} ${escapeHtml(h.name)}</strong>
            <div class="hint">${escapeHtml(h.category)}</div>
          </td>
          ${DAYS.map((_, dIdx) => `
            <td class="${dIdx === todayIdx ? "is-today-col" : ""}">
              <button
                type="button"
                class="habit-check ${h.logs[dIdx] ? `checked tone-${tone}` : ""}"
                data-habit-id="${escapeHtml(h.id)}"
                data-day-idx="${dIdx}"
                aria-label="${escapeHtml(h.name)} on ${FULL_DAYS[dIdx]}"
                aria-pressed="${h.logs[dIdx] ? "true" : "false"}">✓</button>
            </td>`).join("")}
          <td class="mono-time"><strong>${count}/${escapeHtml(h.target)}</strong></td>
          <td><button type="button" class="delete-btn" data-del-habit="${escapeHtml(h.id)}" aria-label="Delete ${escapeHtml(h.name)}">✕</button></td>
        </tr>`;
    }).join("");
  }

  function renderStreakChart() {
    const container = document.getElementById("streak-chart-container");
    const pcts = getDailyPercentages();
    const w = 440, h = 195, padL = 32, padR = 14, padT = 20, padB = 28;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    const benchY = padT + plotH * (1 - 0.8);
    const stepX = plotW / 7;
    const todayIdx = getTodayIndex();

    const points = pcts.map((p, i) => ({
      x: padL + stepX * i + stepX / 2,
      y: padT + plotH * (1 - p / 100),
      pct: p,
      day: DAYS[i]
    }));

    const barsSvg = points.map((pt) => {
      const barW = 28;
      const barH = Math.max(2, padT + plotH - pt.y);
      const classes = [
        "chart-bar",
        pt.pct >= 80 ? "is-hit" : "",
        state.chartMode === "trend" ? "is-dim" : ""
      ].filter(Boolean).join(" ");
      return `
        <rect class="${classes}" x="${pt.x - barW / 2}" y="${pt.y}" width="${barW}" height="${barH}" rx="4" />
        <text class="chart-value" x="${pt.x}" y="${pt.y - 6}" text-anchor="middle">${pt.pct}%</text>`;
    }).join("");

    const pathD = points.map((pt, i) => `${i === 0 ? "M" : "L"} ${pt.x} ${pt.y}`).join(" ");
    const trendSvg = state.chartMode === "trend"
      ? `<path class="chart-trend-line" d="${pathD}" />` +
        points.map((pt) => `<circle class="chart-trend-dot" cx="${pt.x}" cy="${pt.y}" r="4.5" />`).join("")
      : "";

    const labelsSvg = points.map((pt, i) =>
      `<text class="chart-day ${i === todayIdx ? "is-today" : ""}" x="${pt.x}" y="${h - 8}" text-anchor="middle">${pt.day}</text>`
    ).join("");

    container.innerHTML = `
      <svg viewBox="0 0 ${w} ${h}" width="100%" height="100%" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Weekly habit consistency chart">
        <line class="chart-axis" x1="${padL}" y1="${padT + plotH}" x2="${w - padR}" y2="${padT + plotH}" />
        <line class="chart-bench" x1="${padL}" y1="${benchY}" x2="${w - padR}" y2="${benchY}" />
        <text class="chart-bench-label" x="${padL - 5}" y="${benchY + 3}" text-anchor="end">80%</text>
        ${barsSvg}
        ${trendSvg}
        ${labelsSvg}
      </svg>`;
  }

  function renderGoalsAndReflection() {
    const todayIdx = getTodayIndex();
    const selector = document.getElementById("day-selector");
    selector.innerHTML = DAYS.map((d, i) => {
      const hasGoals = (state.goalsByDay[i] || []).length > 0;
      const hasNote = Boolean((state.reflectionsByDay[i] || "").trim());
      return `
        <button
          type="button"
          class="chip day-chip ${state.selectedDay === i ? "active" : ""} ${hasGoals || hasNote ? "has-data" : ""}"
          data-select-day="${i}"
          role="tab"
          aria-selected="${state.selectedDay === i ? "true" : "false"}">${d}</button>`;
    }).join("");

    const dayLabel = `${FULL_DAYS[state.selectedDay]}${state.selectedDay === todayIdx ? " (Today)" : ""}`;
    document.getElementById("goal-day-heading").textContent = `One-off reminders · ${dayLabel}`;
    document.getElementById("journal-day-heading").textContent = `End-of-day journal · ${dayLabel}`;

    const goals = state.goalsByDay[state.selectedDay] || [];
    const list = document.getElementById("goal-list");
    list.innerHTML = goals.length
      ? goals.map((g) => `
          <li class="list-item">
            <label class="list-item-meta ${g.done ? "is-done" : ""}">
              <input type="checkbox" data-toggle-goal="${escapeHtml(g.id)}" ${g.done ? "checked" : ""} />
              <span>${escapeHtml(g.text)}</span>
              <span class="badge badge-${escapeHtml(g.priority)}">${escapeHtml(g.priority)}</span>
            </label>
            <button type="button" class="delete-btn" data-del-goal="${escapeHtml(g.id)}" aria-label="Remove reminder">✕</button>
          </li>`).join("")
      : `<li class="hint">Nothing listed for ${FULL_DAYS[state.selectedDay]}.</li>`;

    document.getElementById("daily-reflection").value = state.reflectionsByDay[state.selectedDay] || "";
  }

  function renderAllHabits() {
    renderHabitLinkDropdown();
    renderAddHabitPickers();
    renderHabitStats();
    renderHabitMatrix();
    renderStreakChart();
    renderGoalsAndReflection();
  }

    function renderReminderToggle() {
    const btn = document.getElementById("enable-notify-btn");
    if (!btn) return;
    const on = Boolean(state.remindersEnabled);
    btn.textContent = on ? "Disable Alerts" : "Enable Alerts";
    btn.setAttribute("aria-pressed", String(on));
    btn.classList.toggle("btn-danger-outline", on);
    btn.classList.toggle("btn-outline", !on);
  }

  function renderAll() {
    renderSlots();
    renderTasks();
    renderSchedule();
    renderAllHabits();
    renderHistoryView();
    renderReminderToggle();
    updateLiveBanner();
  }

  /* ---------------- LIVE CLOCK & REMINDERS ---------------- */
  function updateLiveBanner() {
    if (state.lastActiveDate !== toDateKey()) {
      if (rolloverIfNeeded(state)) {
        syncCurrentWeekToHistory(state);
        saveState();
        renderAll();
        planIfEmpty();
        return;
      }
    }

    const now = new Date();
    document.getElementById("live-clock").textContent = now.toTimeString().slice(0, 8);
    const nowSec = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
    const nowMin = Math.floor(nowSec / 60);
    state.schedule = ScheduleProtection.markRunningBlock(state.schedule, nowMin);

    const statusEl = document.getElementById("next-up-status");
    const titleEl = document.getElementById("next-up-title");
    const tipEl = document.getElementById("next-up-tip");
    const cdEl = document.getElementById("next-up-countdown");

    const active = state.schedule.find((b) => !b.done && nowSec >= b.startMin * 60 && nowSec < b.endMin * 60);
    const upcoming = state.schedule.find((b) => !b.done && b.startMin * 60 > nowSec);

    const fmt = (sec) => `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;

    if (active) {
      statusEl.textContent = "IN PROGRESS";
      statusEl.className = "status-tag live";
      titleEl.textContent = `${active.title}${active.totalParts > 1 ? ` (Part ${active.partIndex}/${active.totalParts})` : ""}`;
      tipEl.textContent = active.tackleGuide;
      cdEl.textContent = fmt(active.endMin * 60 - nowSec);

      if (state.remindersEnabled && !state.notifiedIds.includes(active.id)) {
        state.notifiedIds.push(active.id);
        saveState();
        triggerNotification(`Time for: ${active.title}`, active.tackleGuide);
        showToast(`Starting now: ${active.title}`);
      }
    } else if (upcoming) {
      statusEl.textContent = `NEXT · ${upcoming.start}`;
      statusEl.className = "status-tag";
      titleEl.textContent = `${upcoming.title}${upcoming.totalParts > 1 ? ` (Part ${upcoming.partIndex}/${upcoming.totalParts})` : ""}`;
      tipEl.textContent = upcoming.tackleGuide;
      cdEl.textContent = fmt(upcoming.startMin * 60 - nowSec);
    } else {
      const tasks = openTasks().length;
      statusEl.textContent = tasks ? "WAITING" : "START";
      statusEl.className = "status-tag";
      titleEl.textContent = tasks
        ? "When are you free?"
        : state.schedule.length ? "Everything planned is done" : "What do you need to do?";
      tipEl.textContent = tasks
        ? `${tasks} task${tasks === 1 ? "" : "s"} waiting. Pick how long you have from now.`
        : 'Type it in one line, for example "DBMS revision 90m high".';
      cdEl.textContent = "--:--";
    }
    renderFocusActions();
  }


  /* ---------------- EVENT BINDINGS ---------------- */
  function bindEvents() {
    document.getElementById("logout-btn").addEventListener("click", async () => {
      try {
        if (saveTimer) await flushSave();
        await apiFetch("/api/auth/logout", { method: "POST" });
      } catch {
        return showToast("Could not log out. Check your connection and try again.");
      }
      resetToSignedOut("");
      showToast("You have been logged out.");
    });

    ["auth-email", "auth-password"].forEach((id) => {
      document.getElementById(id).addEventListener("input", () => showAuthError(""));
    });

    document.getElementById("toggle-auth-mode").addEventListener("click", () => {
      isRegisterMode = !isRegisterMode;
      showAuthError("");
      document.getElementById("auth-title").textContent = isRegisterMode ? "Create account" : "Sign in";
      document.getElementById("auth-subtitle").textContent = isRegisterMode
        ? "Start syncing your daily plan, habits, and journal notes."
        : "Access your saved schedule, habits, and daily notes.";
      document.getElementById("auth-submit-btn").textContent = isRegisterMode ? "Create account" : "Sign in";
      document.getElementById("auth-password").setAttribute("autocomplete", isRegisterMode ? "new-password" : "current-password");
      document.getElementById("auth-password-hint").classList.toggle("hidden", !isRegisterMode);
      document.getElementById("toggle-auth-mode").textContent = isRegisterMode
        ? "Already have an account? Sign in"
        : "New here? Create an account";
    });

    document.getElementById("auth-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      showAuthError("");

      const email = document.getElementById("auth-email").value.trim();
      const password = document.getElementById("auth-password").value;
      const btn = document.getElementById("auth-submit-btn");

      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return showAuthError("Please enter a valid email address.");
      }
      if (!password) {
        return showAuthError("Please enter your password.");
      }
      if (isRegisterMode && password.length < 8) {
        return showAuthError("Password must be at least 8 characters long.");
      }
      if (new TextEncoder().encode(password).length > 72) {
        return showAuthError("Password must be 72 bytes or fewer.");
      }

      btn.disabled = true;
      btn.textContent = isRegisterMode ? "Creating account..." : "Signing in...";
      try {
        await apiFetch(isRegisterMode ? "/api/auth/register" : "/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ email, password })
        });
        document.getElementById("auth-password").value = "";
        await hydrateFromServer({ adoptGuest: isRegisterMode });
        if (!isSignedIn) throw new Error("Signed in, but your data did not load. Please refresh.");
        showToast(isRegisterMode ? "Account created." : "Welcome back.");
      } catch (err) {
        showAuthError(err.message);
      } finally {
        btn.disabled = false;
        btn.textContent = isRegisterMode ? "Create account" : "Sign in";
      }
    });

    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeTab = btn.dataset.tab;
        applyActiveTab();
        if (state.activeTab === "history") renderHistoryView();
        saveState();
      });
    });

    document.getElementById("history-year-select")?.addEventListener("change", (e) => {
      state.historyYear = e.target.value;
      saveState();
      renderHistoryView();
    });

         document.getElementById("enable-notify-btn")?.addEventListener("click", async () => {
      if (state.remindersEnabled) {
        state.remindersEnabled = false;
        renderReminderToggle();
        saveState();
        showToast("Reminders disabled.");
        return;
      }

      if (!("Notification" in window)) {
        state.remindersEnabled = true;
        renderReminderToggle();
        saveState();
        showToast("In-page reminders and chime enabled (desktop alerts unsupported here).");
        return;
      }

      let perm = Notification.permission;
      if (perm === "default") {
        try {
          perm = await Notification.requestPermission();
        } catch {
          perm = Notification.permission;
        }
      }

      state.remindersEnabled = true;
      renderReminderToggle();
      saveState();
      showToast(
        perm === "granted"
          ? "Reminders enabled."
          : "Desktop alerts blocked in browser — using in-page alerts and chime."
      );
    });

    document.getElementById("test-reminder-btn")?.addEventListener("click", () => {
      const sample = state.schedule.find((b) => !b.done);
      const title = sample ? `Next: ${sample.title}` : "DayPilot reminder test";
      const body = sample ? sample.tackleGuide : "Your reminder chime and notification are working.";
      const desktopSent = triggerNotification(title, body);
      const note = !state.remindersEnabled
        ? " (Auto-alerts are currently disabled.)"
        : desktopSent
          ? ""
          : " (Desktop pop-ups are off — showing in-page alert.)";
      showToast(`${title} — ${body}${note}`);
    });


    document.getElementById("slot-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const start = document.getElementById("slot-start").value;
      const end = document.getElementById("slot-end").value;
      const label = document.getElementById("slot-label").value.trim();
      if (timeToMinutes(end) <= timeToMinutes(start)) {
        return showToast("End time must be later than start time.");
      }
      state.slots.push({ id: `s-${Date.now()}`, start, end, label });
      e.target.reset();
      saveState();
      renderSlots();
      replan();
    });

    document.getElementById("task-form").addEventListener("submit", (e) => {
      e.preventDefault();
      let linkedHabitId = document.getElementById("task-habit-link").value;
      if (linkedHabitId.startsWith("preset:")) {
        const preset = DAILY_HABIT_PRESETS.find((p) => p.id === linkedHabitId);
        if (preset) {
          const newHabit = {
            id: `h-${Date.now()}`,
            name: preset.name,
            category: preset.category,
            icon: preset.icon,
            color: preset.color,
            target: preset.target,
            logs: [false, false, false, false, false, false, false]
          };
          state.habits.push(newHabit);
          linkedHabitId = newHabit.id;
          syncCurrentWeekToHistory(state);
          renderAllHabits();
          if (state.activeTab === "history") renderHistoryView();
          showToast(`Added habit: ${newHabit.name}`);
        } else {
          linkedHabitId = "";
        }
      }

      state.tasks.push({
        id: `t-${Date.now()}`,
        title: document.getElementById("task-title").value.trim(),
        duration: Number(document.getElementById("task-duration").value),
        priority: document.getElementById("task-priority").value,
        linkedHabitId
      });
      e.target.reset();
      document.getElementById("task-duration").value = 60;
      saveState();
      renderTasks();
      updateLiveBanner();
      replan();
    });

    document.getElementById("generate-schedule-btn").addEventListener("click", async () => {
      const btn = document.getElementById("generate-schedule-btn");
      btn.disabled = true;
      btn.textContent = "Generating...";
      state.notifiedIds = [];
      if (await replan()) showToast("Plan updated from now.");
      btn.disabled = false;
      btn.textContent = "Generate Schedule";
    });

    document.getElementById("quick-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const task = parseQuickTask(document.getElementById("quick-input").value);
      if (!task.title) return showToast("Add a few words about the task.");
      if (openTasks().length >= 50) return showToast("Finish or remove a task first.");
      state.tasks.push({ id: `t-${Date.now()}`, ...task, linkedHabitId: "" });
      e.target.reset();
      saveState();
      renderTasks();
      updateLiveBanner();
      showToast(`Added "${task.title}", ${task.duration} min.`);
      if (state.slots.length) replan();
    });

    document.getElementById("focus-done-btn").addEventListener("click", (e) => setBlockDone(e.currentTarget.dataset.blockId, true));
    document.getElementById("focus-skip-btn").addEventListener("click", (e) => postpone(e.currentTarget.dataset.blockId));
    document.getElementById("focus-behind-btn").addEventListener("click", async () => {
      if (await replan()) showToast("Replanned from now.");
    });
    document.getElementById("open-auth-btn").addEventListener("click", () => openAuth());
    document.getElementById("close-auth-btn").addEventListener("click", closeAuth);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeAuth();
    });
    // Do not lose the last change when the tab is hidden or closed.
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden" && saveTimer) flushSave();
    });

    document.getElementById("reset-habits-btn").addEventListener("click", () => {
      if (!confirm("Replace your current habits with the 7 default daily habits?")) return;
      state.habits = createDefaultHabits();
      clearOrphanHabitLinks();
      syncCurrentWeekToHistory(state);
      saveState();
      renderTasks();
      renderSchedule();
      renderAllHabits();
      renderHistoryView();
      showToast("Reset to default daily habits.");
    });

    document.getElementById("habit-icon").addEventListener("input", renderAddHabitPickers);

    document.getElementById("habit-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const name = document.getElementById("habit-name").value.trim();
      if (!name) return;
      state.habits.push({
        id: `h-${Date.now()}`,
        name,
        category: document.getElementById("habit-category").value,
        icon: document.getElementById("habit-icon").value.trim() || "🎯",
        color: normalizeTone(document.getElementById("habit-color").value),
        target: Math.min(7, Math.max(1, Number(document.getElementById("habit-target").value) || 7)),
        logs: [false, false, false, false, false, false, false]
      });
      e.target.reset();
      document.getElementById("habit-icon").value = "🎯";
      document.getElementById("habit-color").value = "forest";
      document.getElementById("habit-target").value = 7;
      syncCurrentWeekToHistory(state);
      saveState();
      renderAllHabits();
      if (state.activeTab === "history") renderHistoryView();
      showToast(`Added "${name}" to your habit matrix.`);
    });

    document.getElementById("goal-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const text = document.getElementById("goal-text").value.trim();
      if (!text) return;
      if (!Array.isArray(state.goalsByDay[state.selectedDay])) state.goalsByDay[state.selectedDay] = [];
      state.goalsByDay[state.selectedDay].push({
        id: `g-${Date.now()}`,
        text,
        priority: document.getElementById("goal-priority").value,
        done: false
      });
      e.target.reset();
      syncDayToHistory(state.selectedDay);
      saveState();
      renderGoalsAndReflection();
      if (state.activeTab === "history") renderHistoryView();
    });

    document.getElementById("daily-reflection").addEventListener("input", (e) => {
      state.reflectionsByDay[state.selectedDay] = e.target.value;
      syncDayToHistory(state.selectedDay);
      saveState();
    });

    document.getElementById("copy-report-btn").addEventListener("click", async () => {
      const pcts = getDailyPercentages();
      const avg = Math.round(pcts.reduce((a, b) => a + b, 0) / 7);
      const report = [
        `Weekly Habit Report (${avg}% average)`,
        ...state.habits.map((h) => `- ${h.name}: ${h.logs.filter(Boolean).length}/${h.target} days`)
      ].join("\n");
      try {
        await navigator.clipboard.writeText(report);
        showToast("Weekly habit report copied.");
      } catch {
        showToast("Could not access clipboard.");
      }
    });

    document.body.addEventListener("click", (e) => {
      const themeBtn = e.target.closest("[data-set-theme]");
      if (themeBtn) {
        applyTheme(themeBtn.dataset.setTheme, { persistLocal: true, syncServer: isSignedIn });
        return;
      }

      const t = e.target;
      if (t.dataset.free) {
        addFreeWindow(Number(t.dataset.free));
      } else if (t.dataset.feedback) {
        recordFeedback(t.dataset.feedback);
      } else if (t.dataset.toggleSplit) {
        const task = state.tasks.find((x) => x.id === t.dataset.toggleSplit);
        if (task) {
          task.noSplit = !task.noSplit;
          saveState();
          renderTasks();
          replan();
        }
      } else if (t.dataset.useEstimate) {
        const task = state.tasks.find((x) => x.id === t.dataset.useEstimate);
        if (task) {
          const likely = Math.round((remainingMin(task) * timeFactor()) / 5) * 5;
          task.duration = Math.min(1440, Number(task.doneMin || 0) + likely);
          state.feedback = []; // start measuring again against the corrected estimates
          saveState();
          renderTasks();
          replan();
        }
      } else if (t.dataset.delSlot) {
        state.slots = state.slots.filter((s) => s.id !== t.dataset.delSlot);
        saveState();
        renderSlots();
        replan();
      } else if (t.dataset.delTask) {
        state.tasks = state.tasks.filter((x) => x.id !== t.dataset.delTask);
        state.schedule = state.schedule.filter((b) => b.done || b.taskId !== t.dataset.delTask);
        state.unscheduled = [];
        saveState();
        renderTasks();
        renderSchedule();
        updateLiveBanner();
        replan({ silent: true });
      } else if (t.dataset.delHabit) {
        state.habits = state.habits.filter((h) => h.id !== t.dataset.delHabit);
        clearOrphanHabitLinks();
        syncCurrentWeekToHistory(state);
        saveState();
        renderTasks();
        renderSchedule();
        renderAllHabits();
        renderHistoryView();
      } else if (t.dataset.habitId) {
        const habit = state.habits.find((h) => h.id === t.dataset.habitId);
        const dIdx = Number(t.dataset.dayIdx);
        if (habit && dIdx >= 0 && dIdx <= 6) {
          habit.logs[dIdx] = !habit.logs[dIdx];
          syncDayToHistory(dIdx);
          saveState();
          renderAllHabits();
          if (state.activeTab === "history") renderHistoryView();
        }
      } else if (t.dataset.pickEmoji) {
        document.getElementById("habit-icon").value = t.dataset.pickEmoji;
        renderAddHabitPickers();
      } else if (t.dataset.pickSwatch) {
        document.getElementById("habit-color").value = t.dataset.pickSwatch;
        renderAddHabitPickers();
      } else if (t.dataset.quickPreset) {
        const preset = DAILY_HABIT_PRESETS.find((p) => p.id === t.dataset.quickPreset);
        if (preset) {
          state.habits.push({
            id: `h-${Date.now()}`,
            name: preset.name,
            category: preset.category,
            icon: preset.icon,
            color: preset.color,
            target: preset.target,
            logs: [false, false, false, false, false, false, false]
          });
          syncCurrentWeekToHistory(state);
          saveState();
          renderAllHabits();
          if (state.activeTab === "history") renderHistoryView();
          showToast(`Added "${preset.name}".`);
        }
      } else if (t.dataset.cat) {
        state.activeCategory = t.dataset.cat;
        document.querySelectorAll("#category-filters .chip").forEach((c) => c.classList.toggle("active", c === t));
        renderHabitMatrix();
      } else if (t.dataset.chart) {
        state.chartMode = t.dataset.chart;
        document.querySelectorAll(".chart-toggle .chip").forEach((c) => c.classList.toggle("active", c === t));
        renderStreakChart();
      } else if (t.dataset.selectDay !== undefined) {
        state.selectedDay = Number(t.dataset.selectDay);
        saveState();
        renderGoalsAndReflection();
      } else if (t.dataset.delGoal) {
        state.goalsByDay[state.selectedDay] = (state.goalsByDay[state.selectedDay] || []).filter((g) => g.id !== t.dataset.delGoal);
        syncDayToHistory(state.selectedDay);
        saveState();
        renderGoalsAndReflection();
        if (state.activeTab === "history") renderHistoryView();
      } else if (t.dataset.histMode) {
        state.historyMode = t.dataset.histMode;
        saveState();
        renderHistoryView();
      } else if (t.dataset.histDate) {
        state.selectedHistoryDate = t.dataset.histDate;
        saveState();
        renderHistoryView();
      }
    });

    document.body.addEventListener("change", (e) => {
      const t = e.target;
      if (t.dataset.toggleBlock) {
        setBlockDone(t.dataset.toggleBlock, t.checked);
      } else if (t.dataset.toggleGoal) {
        const goal = (state.goalsByDay[state.selectedDay] || []).find((g) => g.id === t.dataset.toggleGoal);
        if (goal) {
          goal.done = t.checked;
          syncDayToHistory(state.selectedDay);
          saveState();
          renderGoalsAndReflection();
          if (state.activeTab === "history") renderHistoryView();
        }
      }
    });
  }

  /* ---------------- INIT ---------------- */
  applyTheme(currentTheme, { persistLocal: false, syncServer: false });
  loadGuest();
  updateAuthUI();
  applyActiveTab();
  renderAll();
  bindEvents();
  hydrateFromServer().then(planIfEmpty);
  setInterval(updateLiveBanner, 1000);
})();