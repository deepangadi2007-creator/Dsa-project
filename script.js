// Frontend interactions and API integration for FoodLoop

// Connects to Render-hosted backend in production, or localhost:3000 during local development.
function getApiBaseUrl() {
  if (typeof window !== "undefined") {
    const hostname = window.location && window.location.hostname;
    const protocol = window.location && window.location.protocol;
    const port = window.location && window.location.port;

    // 1. Explicit manual override via window object
    if (window.FOODLOOP_API_BASE_URL) {
      return String(window.FOODLOOP_API_BASE_URL).replace(/\/+$/, "");
    }

    // 2. Localhost / local file environments always connect to the local Express backend
    if (protocol === "file:") {
      return "http://localhost:3000/api";
    }
    if (hostname === "localhost" || hostname === "127.0.0.1") {
      // If served directly by Express on port 3000, use relative /api (same origin)
      if (port === "3000") {
        return "/api";
      }
      // If served by Live Server (port 5500, etc.), match the current host on port 3000
      return `http://${hostname}:3000/api`;
    }

    // 3. Explicit manual override via browser localStorage for non-local hosts
    try {
      const storedUrl = localStorage.getItem("foodloop_api_base_url");
      if (storedUrl) {
        return storedUrl.replace(/\/+$/, "");
      }
    } catch {
      // Ignore storage errors
    }

    // 4. If served directly by the backend Web Service on Render (same origin)
    // or if deployed on any external web host (e.g. Render Static Site, GitHub Pages, Vercel)
    if (hostname === "foodloop-so4l.onrender.com") {
      return "/api";
    }
  }

  // Deployed production backend default
  return "https://foodloop-so4l.onrender.com/api";
}

const API_BASE_URL = getApiBaseUrl();
const AUTH_TOKEN_STORAGE_KEY = "foodloop_auth_token";
const AUTH_USER_STORAGE_KEY = "foodloop_auth_user";
const SELECTED_DONATION_STORAGE_KEY = "foodloop_selected_donation";

document.addEventListener("DOMContentLoaded", () => {
  initStickyHeader();
  initMobileNav();
  initNavAuthLinks();
  initPasswordToggles();
  initStatCounters();
  initWorkflowTabs();
  initLoginPage();
  initRegisterPage();
  initDonateForm();
  initAvailableFoodPage();
  initRequestForm();
  initRoleDashboards();
  initDashboardPage();
  initFooterYear();
});

/**
 * Performs a JSON fetch request against the FoodLoop Express API.
 */
async function apiFetch(endpoint, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  const token = getStoredAuthToken();
  if (token && !headers.Authorization) {
    headers.Authorization = `Bearer ${token}`;
  }

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${endpoint}`, {
      cache: "no-store",
      ...options,
      headers
    });
  } catch (netErr) {
    throw new Error(
      `Cannot connect to FoodLoop backend server at ${API_BASE_URL}. Please ensure your backend is running on port 3000 (run: node server.js).`
    );
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    let message = (data && (data.error || data.message)) || "";
    if (!message) {
      if (response.status === 401) {
        message = "Invalid email or password.";
      } else if (response.status === 404) {
        message = "The requested backend service or endpoint was not found.";
      } else if (response.status === 502 || response.status === 503 || response.status === 504) {
        message = "Backend service is starting up or temporarily unavailable on Render. Please wait a moment and try again.";
      } else {
        message = `Request failed with status ${response.status}`;
      }
    }
    const err = new Error(message);
    err.status = response.status;
    throw err;
  }

  return data;
}

function getStoredAuthToken() {
  try {
    return localStorage.getItem(AUTH_TOKEN_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

function getStoredAuthUser() {
  try {
    const raw = localStorage.getItem(AUTH_USER_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function clearStoredAuth() {
  try {
    localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
    localStorage.removeItem(AUTH_USER_STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
}

function getRequestStatusTone(status) {
  if (status === "Completed" || status === "Accepted") return "completed";
  if (status === "Rejected") return "rejected";
  return "pending";
}

function getSafePostLoginUrl(redirectTarget, role) {
  const defaultDashboard = getDashboardUrlForRole(role);
  if (!redirectTarget || typeof redirectTarget !== "string") return defaultDashboard;
  const trimmed = redirectTarget.trim();
  if (!trimmed || /^[a-zA-Z]+:/.test(trimmed) || trimmed.startsWith("//")) {
    return defaultDashboard;
  }
  const pageName = trimmed.split("?")[0];
  const allowedPages = [
    "donate.html",
    "request.html",
    "available-food.html",
    "dashboard.html",
    "restaurant-dashboard.html",
    "ngo-dashboard.html",
    "index.html"
  ];
  if (!allowedPages.includes(pageName)) return defaultDashboard;
  if (pageName === "donate.html" && !isDonorRole(role) && role !== "admin") {
    return defaultDashboard;
  }
  if (pageName === "request.html" && role !== "ngo" && role !== "admin") {
    return defaultDashboard;
  }
  if (pageName === "restaurant-dashboard.html" && !isDonorRole(role) && role !== "admin") {
    return defaultDashboard;
  }
  if (pageName === "ngo-dashboard.html" && role !== "ngo" && role !== "admin") {
    return defaultDashboard;
  }
  return trimmed;
}

function isDonorRole(role) {
  return role === "restaurant" || role === "donor";
}

function getDashboardUrlForRole(role) {
  if (isDonorRole(role)) return "restaurant-dashboard.html";
  if (role === "ngo") return "ngo-dashboard.html";
  return "dashboard.html";
}

/**
 * Auth API helpers connected to /api/auth/*.
 */
window.FoodLoopAuth = {
  async register(payload) {
    const normalizedPayload = {
      ...payload,
      email: String((payload && payload.email) || "").trim().toLowerCase()
    };
    return apiFetch("/auth/register", {
      method: "POST",
      body: JSON.stringify(normalizedPayload)
    });
  },

  async login(email, password) {
    const normalizedEmail = String(email || "").trim().toLowerCase();
    const data = await apiFetch("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: normalizedEmail, password })
    });
    if (!data || typeof data !== "object") {
      throw new Error("Invalid login response from server: empty response.");
    }
    // Normalize user object if returned directly or under data.user or data.data
    const user = data.user || data.data || (data.id && data.role ? data : null);
    const token = data.token || data.accessToken || data.jwt || "";
    if (token) {
      try {
        localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
      } catch {
        // Ignore storage errors
      }
    }
    if (user) {
      try {
        localStorage.setItem(AUTH_USER_STORAGE_KEY, JSON.stringify(user));
      } catch {
        // Ignore storage errors
      }
    }
    return { ...data, user, token };
  },

  async getCurrentUser() {
    return apiFetch("/auth/me");
  },

  async logout(redirectToLogin = true) {
    try {
      if (getStoredAuthToken()) {
        await apiFetch("/auth/logout", { method: "POST" });
      }
    } catch {
      // Proceed with clearing client session even if token already expired.
    } finally {
      clearStoredAuth();
      if (redirectToLogin) {
        window.location.href = "login.html?loggedOut=1";
      }
    }
  },

  getStoredUser: getStoredAuthUser,
  getDashboardUrlForRole
};

/**
 * Updates navbar links according to login status and role (Visitor / Restaurant / NGO),
 * and verifies stored session tokens on public pages.
 */
function initNavAuthLinks() {
  const navList = document.querySelector(".primary-nav .nav-list");
  if (!navList) return;

  const currentPage = window.location.pathname.split("/").pop() || "index.html";
  const isAuthPage = currentPage === "login.html" || currentPage === "register.html";

  const renderNavState = (user, isLoggedIn) => {
    const donateItem = navList.querySelector('a[href="donate.html"]')?.closest("li");
    const requestItem = navList.querySelector('a[href="request.html"]')?.closest("li");
    const dashLink = navList.querySelector('a[href="dashboard.html"], a[href="restaurant-dashboard.html"], a[href="ngo-dashboard.html"]');
    const dashItem = dashLink?.closest("li");

    // Remove dynamically injected auth items before re-rendering
    navList.querySelectorAll("[data-dynamic-auth]").forEach((el) => el.remove());

    const pageDonateLinks = document.querySelectorAll('main a[href^="donate.html"], footer a[href="donate.html"]');
    const pageRequestLinks = document.querySelectorAll('main a[href^="request.html"], footer a[href="request.html"]');

    if (isLoggedIn && user) {
      if (dashLink) {
        dashLink.href = getDashboardUrlForRole(user.role);
      }
      if (dashItem) dashItem.hidden = false;

      if (isDonorRole(user.role)) {
        if (donateItem) donateItem.hidden = false;
        if (requestItem) requestItem.hidden = true;
        pageDonateLinks.forEach((el) => { el.hidden = false; });
        pageRequestLinks.forEach((el) => { el.hidden = true; });
      } else if (user.role === "ngo") {
        if (donateItem) donateItem.hidden = true;
        if (requestItem) requestItem.hidden = false;
        pageDonateLinks.forEach((el) => { el.hidden = true; });
        pageRequestLinks.forEach((el) => { el.hidden = false; });
      } else {
        if (donateItem) donateItem.hidden = false;
        if (requestItem) requestItem.hidden = false;
        pageDonateLinks.forEach((el) => { el.hidden = false; });
        pageRequestLinks.forEach((el) => { el.hidden = false; });
      }

      // Hide static Login/Register buttons when logged in
      navList.querySelectorAll(".nav-auth-item").forEach((el) => {
        el.hidden = true;
      });

      if (!isAuthPage) {
        const roleLabel = user.role === "ngo" ? "NGO" : isDonorRole(user.role) ? "Restaurant" : "User";

        const userLi = document.createElement("li");
        userLi.className = "nav-auth-item";
        userLi.setAttribute("data-dynamic-auth", "true");
        const pill = document.createElement("span");
        pill.className = "nav-user-pill";
        pill.textContent = `${user.name} (${roleLabel})`;
        userLi.appendChild(pill);

        const logoutLi = document.createElement("li");
        logoutLi.className = "nav-auth-item";
        logoutLi.setAttribute("data-dynamic-auth", "true");
        const logoutBtn = document.createElement("button");
        logoutBtn.type = "button";
        logoutBtn.className = "nav-link nav-btn-logout";
        logoutBtn.setAttribute("data-nav-logout", "true");
        logoutBtn.textContent = "Logout";
        logoutBtn.addEventListener("click", () => window.FoodLoopAuth.logout(true));
        logoutLi.appendChild(logoutBtn);

        navList.append(userLi, logoutLi);
      }
    } else {
      // Visitor state: browse Home & Available Food; Donate/Request redirect to Login
      if (donateItem) donateItem.hidden = false;
      if (requestItem) requestItem.hidden = false;
      if (dashItem) dashItem.hidden = true;
      pageDonateLinks.forEach((el) => { el.hidden = false; });
      pageRequestLinks.forEach((el) => { el.hidden = false; });

      navList.querySelectorAll(".nav-auth-item").forEach((el) => {
        el.hidden = false;
      });

      if (!isAuthPage) {
        if (!navList.querySelector('a[href="login.html"]')) {
          const liLogin = document.createElement("li");
          liLogin.className = "nav-auth-item";
          liLogin.setAttribute("data-dynamic-auth", "true");
          const loginA = document.createElement("a");
          loginA.href = "login.html";
          loginA.className = "nav-link nav-btn-login";
          loginA.textContent = "Login";
          liLogin.appendChild(loginA);
          navList.appendChild(liLogin);
        }
        if (!navList.querySelector('a[href="register.html"]')) {
          const liReg = document.createElement("li");
          liReg.className = "nav-auth-item";
          liReg.setAttribute("data-dynamic-auth", "true");
          const regA = document.createElement("a");
          regA.href = "register.html";
          regA.className = "nav-link nav-btn-register";
          regA.textContent = "Register";
          liReg.appendChild(regA);
          navList.appendChild(liReg);
        }
      }
    }
  };

  const token = getStoredAuthToken();
  const cachedUser = getStoredAuthUser();
  renderNavState(cachedUser, Boolean(token && cachedUser));

  if (token) {
    window.FoodLoopAuth.getCurrentUser()
      .then((data) => {
        if (data && data.user) {
          try {
            localStorage.setItem(AUTH_USER_STORAGE_KEY, JSON.stringify(data.user));
          } catch {
            // Ignore storage errors.
          }
          renderNavState(data.user, true);
        } else {
          clearStoredAuth();
          renderNavState(null, false);
        }
      })
      .catch((err) => {
        if (err && (err.status === 401 || err.status === 403 || err.status === 404)) {
          clearStoredAuth();
          renderNavState(null, false);
        }
      });
  }

  initRoleActionGuards();
}

/**
 * Redirects unauthenticated visitors to Login when clicking Donate or Request Food links.
 */
function initRoleActionGuards() {
  if (document.body && document.body.dataset.roleGuardsBound === "true") return;
  if (document.body) document.body.dataset.roleGuardsBound = "true";

  document.addEventListener("click", (event) => {
    const anchor = event.target.closest("a[href]");
    if (!anchor) return;

    const href = anchor.getAttribute("href") || "";
    const isDonateLink = href === "donate.html" || href.startsWith("donate.html?");
    const isRequestLink = href === "request.html" || href.startsWith("request.html?");
    if (!isDonateLink && !isRequestLink) return;

    const token = getStoredAuthToken();
    const user = getStoredAuthUser();

    if (!token || !user) {
      event.preventDefault();
      const reason = isDonateLink ? "donate" : "request";
      const params = new URLSearchParams({ reason, redirect: href });
      window.location.href = `login.html?${params.toString()}`;
      return;
    }

    if (isDonateLink && !isDonorRole(user.role) && user.role !== "admin") {
      event.preventDefault();
      window.location.href = `${getDashboardUrlForRole(user.role)}?notice=restaurant-only`;
      return;
    }

    if (isRequestLink && user.role !== "ngo" && user.role !== "admin") {
      event.preventDefault();
      window.location.href = `${getDashboardUrlForRole(user.role)}?notice=ngo-only`;
    }
  });
}

/**
 * Enables Show/Hide toggling on password fields.
 */
function initPasswordToggles() {
  document.querySelectorAll("[data-toggle-password]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetId = btn.getAttribute("data-toggle-password");
      const input = targetId ? document.getElementById(targetId) : null;
      if (!input) return;

      const isHidden = input.type === "password";
      input.type = isHidden ? "text" : "password";
      btn.textContent = isHidden ? "Hide" : "Show";
      btn.setAttribute("aria-label", isHidden ? "Hide password" : "Show password");
    });
  });
}

/**
 * Redirects unauthenticated or wrong-role users away from protected pages.
 */
async function verifyProtectedPageAccess(expectedRole, reason = "auth") {
  const currentPage = window.location.pathname.split("/").pop() || "dashboard.html";
  const redirectToLogin = () => {
    clearStoredAuth();
    const params = new URLSearchParams({ reason, redirect: currentPage });
    window.location.replace(`login.html?${params.toString()}`);
  };

  if (!getStoredAuthToken()) {
    redirectToLogin();
    return null;
  }

  try {
    const data = await window.FoodLoopAuth.getCurrentUser();
    const user = data && data.user;
    if (!user) {
      redirectToLogin();
      return null;
    }

    try {
      localStorage.setItem(AUTH_USER_STORAGE_KEY, JSON.stringify(user));
    } catch {
      // Ignore storage errors.
    }

    if (
      expectedRole &&
      user.role !== expectedRole &&
      !(expectedRole === "restaurant" && isDonorRole(user.role)) &&
      user.role !== "admin"
    ) {
      const notice = expectedRole === "restaurant" ? "restaurant-only" : "ngo-only";
      window.location.replace(`${getDashboardUrlForRole(user.role)}?notice=${notice}`);
      return null;
    }

    return user;
  } catch (err) {
    if (!err || !err.status) {
      const mainEl = document.querySelector("main");
      if (mainEl) {
        mainEl.style.visibility = "visible";
        mainEl.hidden = false;
        const container = mainEl.querySelector(".container") || mainEl;
        if (!container.querySelector(".backend-offline-banner")) {
          const banner = document.createElement("div");
          banner.className = "api-error-banner backend-offline-banner";
          banner.setAttribute("role", "alert");
          banner.style.padding = "1rem 1.2rem";
          banner.style.margin = "1.25rem auto";
          banner.style.borderRadius = "10px";
          banner.style.backgroundColor = "#fef2f2";
          banner.style.border = "1px solid #fecaca";
          banner.style.color = "#b91c1c";
          banner.style.fontWeight = "600";
          banner.textContent = err && err.message ? err.message : `Cannot connect to FoodLoop backend server at ${API_BASE_URL}.`;
          container.prepend(banner);
        }
      }
      return null;
    }
    redirectToLogin();
    return null;
  }
}

/**
 * Adds a subtle shadow to the sticky header when the page is scrolled.
 */
function initStickyHeader() {
  const header = document.getElementById("site-header");
  if (!header) return;

  const updateHeaderState = () => {
    header.classList.toggle("scrolled", window.scrollY > 12);
  };

  updateHeaderState();
  window.addEventListener("scroll", updateHeaderState, { passive: true });
}

/**
 * Handles mobile hamburger menu toggling, outside clicks, and Escape key closing.
 */
function initMobileNav() {
  const toggleBtn = document.getElementById("nav-toggle");
  const navMenu = document.getElementById("primary-nav");
  if (!toggleBtn || !navMenu) return;

  const setMenuOpen = (isOpen) => {
    toggleBtn.setAttribute("aria-expanded", String(isOpen));
    navMenu.classList.toggle("open", isOpen);
  };

  toggleBtn.addEventListener("click", () => {
    const currentlyOpen = toggleBtn.getAttribute("aria-expanded") === "true";
    setMenuOpen(!currentlyOpen);
  });

  navMenu.querySelectorAll(".nav-link").forEach((link) => {
    link.addEventListener("click", () => setMenuOpen(false));
  });

  document.addEventListener("click", (event) => {
    if (!navMenu.classList.contains("open")) return;
    if (!navMenu.contains(event.target) && !toggleBtn.contains(event.target)) {
      setMenuOpen(false);
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && navMenu.classList.contains("open")) {
      setMenuOpen(false);
      toggleBtn.focus();
    }
  });
}

/**
 * Animates homepage statistics cards smoothly when they enter the viewport.
 */
function initStatCounters() {
  const statValues = document.querySelectorAll(".stat-value[data-target]");
  if (!statValues.length) return;

  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const formatValue = (num, suffix = "") => `${num.toLocaleString("en-US")}${suffix}`;

  const animateCounter = (el) => {
    if (el.dataset.animated === "true") return;
    el.dataset.animated = "true";

    const target = Number(el.dataset.target);
    const suffix = el.dataset.suffix || "";

    if (prefersReducedMotion || Number.isNaN(target)) {
      el.textContent = formatValue(target, suffix);
      return;
    }

    const duration = 1100;
    const startTime = performance.now();

    const step = (now) => {
      const progress = Math.min((now - startTime) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = Math.round(target * eased);
      el.textContent = formatValue(current, suffix);

      if (progress < 1) {
        requestAnimationFrame(step);
      } else {
        el.textContent = formatValue(target, suffix);
      }
    };

    requestAnimationFrame(step);
  };

  if (!("IntersectionObserver" in window)) {
    statValues.forEach(animateCounter);
    return;
  }

  const observer = new IntersectionObserver(
    (entries, obs) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          animateCounter(entry.target);
          obs.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.35 }
  );

  statValues.forEach((el) => observer.observe(el));
}

/**
 * Allows users to switch the "How It Works" view between Overview, Donors, and Recipients.
 */
function initWorkflowTabs() {
  const tabs = document.querySelectorAll(".role-tab[data-role]");
  const stepCards = document.querySelectorAll(".step-card");
  if (!tabs.length || !stepCards.length) return;

  tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      const selectedRole = tab.dataset.role;

      tabs.forEach((btn) => {
        const isSelected = btn === tab;
        btn.classList.toggle("active", isSelected);
        btn.setAttribute("aria-selected", String(isSelected));
      });

      stepCards.forEach((card) => {
        const titleEl = card.querySelector(".step-title");
        const descEl = card.querySelector(".step-desc");

        if (titleEl && titleEl.dataset[selectedRole]) {
          titleEl.textContent = titleEl.dataset[selectedRole];
        }
        if (descEl && descEl.dataset[selectedRole]) {
          descEl.textContent = descEl.dataset[selectedRole];
        }
      });
    });
  });
}

/**
 * Shared form error binding helper for Donate and Request forms.
 */
function createFormValidator(fields, errorEls) {
  const setFieldError = (key, message) => {
    const inputEl = fields[key];
    const errorEl = errorEls[key];
    if (!inputEl || !errorEl) return;

    errorEl.textContent = message;
    const hasError = Boolean(message);
    inputEl.classList.toggle("input-invalid", hasError);
    inputEl.setAttribute("aria-invalid", String(hasError));
  };

  const clearAllErrors = () => {
    Object.keys(errorEls).forEach((key) => setFieldError(key, ""));
  };

  Object.keys(errorEls).forEach((key) => {
    const inputEl = fields[key];
    if (!inputEl) return;
    const eventName = inputEl.tagName === "SELECT" ? "change" : "input";
    inputEl.addEventListener(eventName, () => setFieldError(key, ""));
  });

  return { setFieldError, clearAllErrors };
}

/**
 * Displays or hides an API error notice above a form without altering HTML/CSS files.
 */
function showFormApiError(form, message, shouldFocus = true) {
  let errBox = form.parentElement.querySelector(".api-error-banner");
  if (!message) {
    if (errBox) errBox.remove();
    return;
  }

  if (!errBox) {
    errBox = document.createElement("div");
    errBox.className = "api-error-banner";
    errBox.setAttribute("role", "alert");
    errBox.setAttribute("tabindex", "-1");
    errBox.style.padding = "0.95rem 1.1rem";
    errBox.style.marginBottom = "1.25rem";
    errBox.style.borderRadius = "10px";
    errBox.style.backgroundColor = "#fef2f2";
    errBox.style.border = "1px solid #fecaca";
    errBox.style.color = "#b91c1c";
    errBox.style.fontSize = "0.92rem";
    errBox.style.fontWeight = "600";
    form.parentElement.insertBefore(errBox, form);
  }
  errBox.textContent = message;
  if (shouldFocus) {
    errBox.scrollIntoView({ behavior: "smooth", block: "center" });
    errBox.focus({ preventScroll: true });
  }
}

/**
 * Validates phone numbers with 10 to 15 digits.
 */
function isValidPhoneNumber(contactNumber) {
  const digitsOnly = contactNumber.replace(/\D/g, "");
  return /^[+\d\s()-]{7,20}$/.test(contactNumber) && digitsOnly.length >= 10 && digitsOnly.length <= 15;
}

/**
 * Classifies a donation's expiry state relative to current time and status.
 */
function getExpiryStatus(expiryValue, status = "Available", quantity = 1) {
  if (status === "Claimed" || quantity <= 0) {
    return { label: "Claimed", tone: "expired", isUnavailable: true, isExpired: false, diffHours: Infinity };
  }

  const expiryMs = new Date(expiryValue).getTime();
  if (Number.isNaN(expiryMs)) {
    return { label: "Check Expiry", tone: "fresh", isUnavailable: false, isExpired: false, diffHours: Infinity };
  }

  const diffHours = (expiryMs - Date.now()) / (1000 * 60 * 60);
  if (diffHours <= 0) {
    return { label: "Expired", tone: "expired", isUnavailable: true, isExpired: true, diffHours };
  }
  if (diffHours <= 6) {
    return { label: "Expires Soon", tone: "urgent", isUnavailable: false, isExpired: false, diffHours };
  }
  return {
    label: status === "Partially Claimed" ? "Partially Claimed" : "Fresh",
    tone: status === "Partially Claimed" ? "urgent" : "fresh",
    isUnavailable: false,
    isExpired: false,
    diffHours
  };
}

/**
 * Validates and submits food donations to POST /api/donations.
 */
function initDonateForm() {
  const form = document.getElementById("donate-form");
  if (!form) return;

  const mainEl = document.querySelector("main");
  if (mainEl) {
    mainEl.style.visibility = "hidden";
  }

  const successBanner = document.getElementById("donation-success");
  const successDetails = document.getElementById("donation-success-details");
  const resetBtn = document.getElementById("reset-donate-form");
  const submitBtn = form.querySelector('button[type="submit"]');
  const submitBtnOriginalNodes = submitBtn
    ? Array.from(submitBtn.childNodes).map((node) => node.cloneNode(true))
    : [];
  let isSubmitting = false;

  const setSubmittingState = (loading) => {
    isSubmitting = loading;
    if (submitBtn) {
      submitBtn.disabled = loading;
      submitBtn.setAttribute("aria-busy", String(loading));
      submitBtn.textContent = "";
      if (loading) {
        submitBtn.textContent = "Submitting Donation...";
      } else {
        submitBtnOriginalNodes.forEach((node) => submitBtn.appendChild(node.cloneNode(true)));
      }
    }
    if (resetBtn) {
      resetBtn.disabled = loading;
    }

    let loadingNotice = form.querySelector(".submit-loading-status");
    if (loading) {
      if (!loadingNotice) {
        loadingNotice = document.createElement("p");
        loadingNotice.className = "submit-loading-status";
        loadingNotice.setAttribute("role", "status");
        loadingNotice.setAttribute("aria-live", "polite");
        loadingNotice.style.marginTop = "0.75rem";
        loadingNotice.style.fontSize = "0.9rem";
        loadingNotice.style.fontWeight = "600";
        loadingNotice.style.color = "#15803d";
        form.appendChild(loadingNotice);
      }
      loadingNotice.textContent = "Saving your donation to the database, please wait...";
    } else if (loadingNotice) {
      loadingNotice.remove();
    }
  };

  const fields = {
    donorName: document.getElementById("donor-name"),
    foodName: document.getElementById("food-name"),
    foodCategory: document.getElementById("food-category"),
    quantity: document.getElementById("food-quantity"),
    quantityUnit: document.getElementById("quantity-unit"),
    location: document.getElementById("pickup-location"),
    contactNumber: document.getElementById("contact-number"),
    prepDateTime: document.getElementById("prep-datetime"),
    expiryDateTime: document.getElementById("expiry-datetime"),
    description: document.getElementById("food-description")
  };

  const errorEls = {
    donorName: document.getElementById("donor-name-error"),
    foodName: document.getElementById("food-name-error"),
    foodCategory: document.getElementById("food-category-error"),
    quantity: document.getElementById("food-quantity-error"),
    location: document.getElementById("pickup-location-error"),
    contactNumber: document.getElementById("contact-number-error"),
    prepDateTime: document.getElementById("prep-datetime-error"),
    expiryDateTime: document.getElementById("expiry-datetime-error")
  };

  const { setFieldError, clearAllErrors } = createFormValidator(fields, errorEls);

  const validateDonationForm = () => {
    clearAllErrors();
    let firstInvalidField = null;

    const fail = (key, message) => {
      setFieldError(key, message);
      if (!firstInvalidField) {
        firstInvalidField = fields[key];
      }
    };

    const donorName = fields.donorName.value.trim();
    const foodName = fields.foodName.value.trim();
    const foodCategory = fields.foodCategory.value;
    const quantityValue = Number(fields.quantity.value);
    const location = fields.location.value.trim();
    const contactNumber = fields.contactNumber.value.trim();
    const prepVal = fields.prepDateTime.value;
    const expiryVal = fields.expiryDateTime.value;

    if (donorName.length < 2) {
      fail("donorName", "Please enter a valid donor name (at least 2 characters).");
    }

    if (foodName.length < 2) {
      fail("foodName", "Please enter the food name (at least 2 characters).");
    }

    const allowedCategories = ["Vegetarian", "Non-Vegetarian", "Snacks", "Fruits"];
    if (!allowedCategories.includes(foodCategory)) {
      fail("foodCategory", "Please select a food category.");
    }

    if (!fields.quantity.value || Number.isNaN(quantityValue) || quantityValue <= 0 || !Number.isInteger(quantityValue)) {
      fail("quantity", "Please enter a valid whole quantity greater than 0.");
    }

    if (location.length < 3) {
      fail("location", "Please enter a pickup location (at least 3 characters).");
    }

    if (!isValidPhoneNumber(contactNumber)) {
      fail("contactNumber", "Please enter a valid contact number (10 to 15 digits).");
    }

    const prepDate = prepVal ? new Date(prepVal) : null;
    const expiryDate = expiryVal ? new Date(expiryVal) : null;

    if (!prepVal || !prepDate || Number.isNaN(prepDate.getTime())) {
      fail("prepDateTime", "Please select the food preparation date and time.");
    }

    if (!expiryVal || !expiryDate || Number.isNaN(expiryDate.getTime())) {
      fail("expiryDateTime", "Please select the food expiry date and time.");
    } else if (prepDate && !Number.isNaN(prepDate.getTime()) && expiryDate <= prepDate) {
      fail("expiryDateTime", "Expiry date & time must be after the preparation date & time.");
    } else if (expiryDate <= new Date()) {
      fail("expiryDateTime", "Expiry date & time must be in the future.");
    }

    if (firstInvalidField) {
      firstInvalidField.focus();
      return false;
    }

    return true;
  };

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (isSubmitting) return;

    showFormApiError(form, "");
    if (successBanner) {
      successBanner.hidden = true;
    }

    if (!validateDonationForm()) {
      showFormApiError(form, "Please fix the highlighted errors below before submitting your donation.", false);
      return;
    }

    const payload = {
      donorName: fields.donorName.value.trim(),
      foodName: fields.foodName.value.trim(),
      category: fields.foodCategory.value,
      quantity: Number(fields.quantity.value),
      unit: fields.quantityUnit.value,
      location: fields.location.value.trim(),
      contactNumber: fields.contactNumber.value.trim(),
      prepDateTime: fields.prepDateTime.value,
      expiryDateTime: fields.expiryDateTime.value,
      description: fields.description.value.trim()
    };

    try {
      setSubmittingState(true);
      const result = await apiFetch("/donations", {
        method: "POST",
        body: JSON.stringify(payload)
      });
      const donation = result && result.donation;
      if (!donation || !donation.id) {
        throw new Error("Unexpected response from server while saving donation.");
      }

      if (successBanner && successDetails) {
        successDetails.textContent =
          `${donation.foodName} (${donation.quantity} ${donation.unit}, ${donation.category}) from ${donation.donorName} ` +
          `has been saved to the SQLite database (Reference ID: ${donation.id}) and is now listed on Available Food.`;
        successBanner.hidden = false;
        successBanner.removeAttribute("hidden");
        successBanner.setAttribute("tabindex", "-1");
        successBanner.scrollIntoView({ behavior: "smooth", block: "center" });
        successBanner.focus({ preventScroll: true });
      }

      form.reset();
      const currentUser = getStoredAuthUser();
      if (fields.donorName && currentUser) {
        fields.donorName.value = currentUser.organizationName || currentUser.name || "";
      }
      await loadAndRenderRecentDonations();
    } catch (err) {
      showFormApiError(form, `Failed to submit donation: ${err.message}`);
    } finally {
      setSubmittingState(false);
    }
  });

  if (resetBtn) {
    resetBtn.addEventListener("click", () => {
      clearAllErrors();
      showFormApiError(form, "");
      if (successBanner) {
        successBanner.hidden = true;
      }
    });
  }

  (async () => {
    const user = await verifyProtectedPageAccess("restaurant", "donate");
    if (!user) return;
    if (mainEl) {
      mainEl.style.visibility = "visible";
    }
    if (fields.donorName && !fields.donorName.value.trim()) {
      fields.donorName.value = user.organizationName || user.name || "";
    }
    await loadAndRenderRecentDonations();
  })();
}

/**
 * Fetches, searches, filters, and sorts donations from GET /api/donations.
 */
function initAvailableFoodPage() {
  const grid = document.getElementById("available-food-grid");
  if (!grid) return;

  const searchInput = document.getElementById("food-search-input");
  const filterButtons = document.querySelectorAll(".filter-pill[data-category]");
  const sortSelect = document.getElementById("food-sort-select");
  const resultsCountEl = document.getElementById("available-results-count");
  const emptyCard = document.getElementById("available-empty-state");
  const emptyTitle = document.getElementById("empty-state-title");
  const emptyMessage = document.getElementById("empty-state-message");
  const resetFiltersBtn = document.getElementById("reset-filters-btn");

  let activeCategory = "All";
  let searchQuery = "";
  let sortMode = "expiry-asc";
  let cachedDonations = [];

  const createMetaRow = (labelText, valueText) => {
    const row = document.createElement("div");
    row.className = "food-meta-row";

    const label = document.createElement("span");
    label.className = "food-meta-label";
    label.textContent = labelText;

    const value = document.createElement("span");
    value.className = "food-meta-value";
    value.textContent = valueText;

    row.append(label, value);
    return row;
  };

  const renderCards = () => {
    const allDonations = cachedDonations;
    const normalizedQuery = searchQuery.trim().toLowerCase();

    const filtered = allDonations.filter((item) => {
      const matchesCategory = activeCategory === "All" || item.category === activeCategory;
      const foodName = String(item.foodName || "").toLowerCase();
      const donorName = String(item.donorName || "").toLowerCase();
      const location = String(item.location || "").toLowerCase();
      const matchesSearch =
        !normalizedQuery ||
        foodName.includes(normalizedQuery) ||
        donorName.includes(normalizedQuery) ||
        location.includes(normalizedQuery);
      return matchesCategory && matchesSearch;
    });

    filtered.sort((a, b) => {
      if (sortMode === "newest") {
        return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
      }
      const aExpiry = new Date(a.expiryDateTime || 0).getTime() || Number.MAX_SAFE_INTEGER;
      const bExpiry = new Date(b.expiryDateTime || 0).getTime() || Number.MAX_SAFE_INTEGER;
      return aExpiry - bExpiry;
    });

    grid.textContent = "";

    if (resultsCountEl) {
      if (!allDonations.length) {
        resultsCountEl.textContent = "0 donations available";
      } else {
        resultsCountEl.textContent = `Showing ${filtered.length} of ${allDonations.length} food donation${allDonations.length === 1 ? "" : "s"}`;
      }
    }

    if (!filtered.length) {
      if (emptyCard && emptyTitle && emptyMessage) {
        emptyCard.hidden = false;
        if (!allDonations.length) {
          emptyTitle.textContent = "No Food Available Right Now";
          emptyMessage.textContent =
            "There are currently no food donations in the database. Submit a donation to see it listed here.";
          if (resetFiltersBtn) resetFiltersBtn.hidden = true;
        } else {
          emptyTitle.textContent = "No Matching Food Found";
          emptyMessage.textContent =
            "No donations match your current search or category filter. Try clearing your filters to see all available food.";
          if (resetFiltersBtn) resetFiltersBtn.hidden = false;
        }
      }
      return;
    }

    if (emptyCard) {
      emptyCard.hidden = true;
    }

    filtered.forEach((item) => {
      const card = document.createElement("article");
      card.className = "food-card";

      const cardBody = document.createElement("div");

      const topRow = document.createElement("div");
      topRow.className = "food-card-top";

      const categoryBadge = document.createElement("span");
      categoryBadge.className = "food-category-badge";
      categoryBadge.textContent = item.category || "Food";

      const expiryState = getExpiryStatus(item.expiryDateTime, item.status, item.quantity);
      const expiryBadge = document.createElement("span");
      expiryBadge.className = `food-expiry-badge ${expiryState.tone}`;
      expiryBadge.textContent = expiryState.label;

      topRow.append(categoryBadge, expiryBadge);

      const title = document.createElement("h2");
      title.className = "food-card-title";
      title.textContent = item.foodName || "Unnamed Food Item";

      cardBody.append(topRow, title);

      if (item.description) {
        const desc = document.createElement("p");
        desc.className = "food-card-desc";
        desc.textContent = item.description;
        cardBody.appendChild(desc);
      }

      const metaList = document.createElement("div");
      metaList.className = "food-meta-list";
      const quantityText = `${item.quantity ?? "-"} ${item.unit || ""}`.trim();
      metaList.append(
        createMetaRow("Quantity", quantityText),
        createMetaRow("Donor", item.donorName || "Anonymous Donor"),
        createMetaRow("Location", item.location || "Not specified"),
        createMetaRow("Expires", formatDisplayDateTime(item.expiryDateTime))
      );

      cardBody.appendChild(metaList);

      const footer = document.createElement("div");
      footer.className = "food-card-footer";

      const refSpan = document.createElement("span");
      refSpan.className = "food-ref-id";
      refSpan.textContent = item.id || "Donation";

      const currentUser = getStoredAuthUser();
      const isRestaurantUser = Boolean(getStoredAuthToken() && currentUser && isDonorRole(currentUser.role));

      if (expiryState.isUnavailable) {
        const disabledBtn = document.createElement("a");
        disabledBtn.className = "btn btn-primary btn-request-food";
        disabledBtn.textContent = expiryState.label;
        disabledBtn.setAttribute("aria-disabled", "true");
        disabledBtn.href = "#";
        disabledBtn.addEventListener("click", (event) => event.preventDefault());
        footer.append(refSpan, disabledBtn);
      } else if (isRestaurantUser) {
        const roleNote = document.createElement("span");
        roleNote.className = "food-ref-id";
        roleNote.textContent = "Open for NGOs";
        footer.append(refSpan, roleNote);
      } else {
        const requestBtn = document.createElement("a");
        requestBtn.className = "btn btn-primary btn-request-food";
        const params = new URLSearchParams({
          donationId: item.id || "",
          food: item.foodName || ""
        });
        requestBtn.href = `request.html?${params.toString()}`;
        requestBtn.textContent = "Request Food";
        requestBtn.addEventListener("click", () => {
          try {
            localStorage.setItem(SELECTED_DONATION_STORAGE_KEY, JSON.stringify(item));
          } catch {
            // Ignore storage errors if unavailable.
          }
        });
        footer.append(refSpan, requestBtn);
      }
      card.append(cardBody, footer);
      grid.appendChild(card);
    });
  };

  const fetchAndRender = async () => {
    try {
      const data = await apiFetch("/donations");
      cachedDonations = Array.isArray(data.donations) ? data.donations : [];
      renderCards();
    } catch (err) {
      grid.textContent = "";
      if (resultsCountEl) resultsCountEl.textContent = "Unable to connect to backend API";
      if (emptyCard && emptyTitle && emptyMessage) {
        emptyCard.hidden = false;
        emptyTitle.textContent = "Backend Server Not Reachable";
        emptyMessage.textContent = `${err.message}. Start the Node.js server (npm start) and open http://localhost:3000/available-food.html.`;
        if (resetFiltersBtn) resetFiltersBtn.hidden = true;
      }
    }
  };

  if (searchInput) {
    searchInput.addEventListener("input", (event) => {
      searchQuery = event.target.value;
      renderCards();
    });
  }

  filterButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      activeCategory = btn.dataset.category || "All";
      filterButtons.forEach((pill) => {
        pill.classList.toggle("active", pill === btn);
      });
      renderCards();
    });
  });

  if (sortSelect) {
    sortSelect.addEventListener("change", (event) => {
      sortMode = event.target.value;
      renderCards();
    });
  }

  if (resetFiltersBtn) {
    resetFiltersBtn.addEventListener("click", () => {
      activeCategory = "All";
      searchQuery = "";
      if (searchInput) searchInput.value = "";
      filterButtons.forEach((pill) => {
        pill.classList.toggle("active", pill.dataset.category === "All");
      });
      renderCards();
    });
  }

  fetchAndRender();
}

/**
 * Connects Request Food page with GET /api/donations/available and POST /api/requests.
 */
function initRequestForm() {
  const form = document.getElementById("request-form");
  if (!form) return;

  const mainEl = document.querySelector("main");
  if (mainEl) {
    mainEl.style.visibility = "hidden";
  }

  const availableSelect = document.getElementById("available-food-select");
  const selectedPreview = document.getElementById("selected-donation-preview");
  const selectedSummary = document.getElementById("selected-donation-summary");
  const successBanner = document.getElementById("request-success");
  const successDetails = document.getElementById("request-success-details");
  const resetBtn = document.getElementById("reset-request-form");
  const submitBtn = form.querySelector('button[type="submit"]');

  const fields = {
    requesterName: document.getElementById("req-name"),
    organizationName: document.getElementById("req-org"),
    contactNumber: document.getElementById("req-contact"),
    foodItem: document.getElementById("req-food-item"),
    foodCategory: document.getElementById("req-food-category"),
    requiredQuantity: document.getElementById("req-quantity"),
    quantityUnit: document.getElementById("req-quantity-unit"),
    peopleCount: document.getElementById("req-people"),
    location: document.getElementById("req-location"),
    requiredDateTime: document.getElementById("req-datetime"),
    additionalInfo: document.getElementById("req-notes")
  };

  const errorEls = {
    requesterName: document.getElementById("req-name-error"),
    contactNumber: document.getElementById("req-contact-error"),
    foodItem: document.getElementById("req-food-item-error"),
    foodCategory: document.getElementById("req-food-category-error"),
    requiredQuantity: document.getElementById("req-quantity-error"),
    peopleCount: document.getElementById("req-people-error"),
    location: document.getElementById("req-location-error"),
    requiredDateTime: document.getElementById("req-datetime-error")
  };

  const { setFieldError, clearAllErrors } = createFormValidator(fields, errorEls);

  let availableDonations = [];

  const applySelectedDonation = (donation) => {
    if (!donation) {
      if (selectedPreview) selectedPreview.hidden = true;
      return;
    }

    fields.foodItem.value = donation.foodName || "";
    if (donation.category) {
      fields.foodCategory.value = donation.category;
    }
    if (donation.unit && fields.quantityUnit) {
      const unitExists = Array.from(fields.quantityUnit.options).some((opt) => opt.value === donation.unit);
      if (unitExists) {
        fields.quantityUnit.value = donation.unit;
      }
    }
    if (!fields.requiredQuantity.value && donation.quantity) {
      fields.requiredQuantity.value = String(donation.quantity);
    }

    setFieldError("foodItem", "");
    setFieldError("foodCategory", "");

    if (selectedPreview && selectedSummary) {
      selectedSummary.textContent =
        `${donation.foodName} (${donation.quantity} ${donation.unit}, ${donation.category}) — ` +
        `Donor: ${donation.donorName} • Location: ${donation.location} • Expires ${formatDisplayDateTime(donation.expiryDateTime)}`;
      selectedPreview.hidden = false;
    }
  };

  const loadAvailableDropdown = async () => {
    if (!availableSelect) return;

    try {
      const data = await apiFetch("/donations/available");
      availableDonations = Array.isArray(data.donations) ? data.donations : [];
    } catch {
      availableDonations = [];
    }

    availableSelect.textContent = "";

    const defaultOpt = document.createElement("option");
    defaultOpt.value = "";
    defaultOpt.textContent = availableDonations.length
      ? "Custom request (enter food details manually)"
      : "No non-expired donations available — enter custom request";
    availableSelect.appendChild(defaultOpt);

    availableDonations.forEach((item) => {
      const opt = document.createElement("option");
      opt.value = item.id || "";
      opt.textContent = `${item.foodName} (${item.quantity} ${item.unit} • ${item.category}) — ${item.location}`;
      availableSelect.appendChild(opt);
    });
  };

  const prefillFromAvailablePage = () => {
    const params = new URLSearchParams(window.location.search);
    const paramDonationId = params.get("donationId");
    const paramFood = params.get("food");

    let storedSelection = null;
    try {
      const raw = localStorage.getItem(SELECTED_DONATION_STORAGE_KEY);
      storedSelection = raw ? JSON.parse(raw) : null;
    } catch {
      storedSelection = null;
    }

    const targetId = paramDonationId || (storedSelection && storedSelection.id) || "";
    const matchedDonation = targetId
      ? availableDonations.find((item) => item.id === targetId)
      : null;

    if (matchedDonation && availableSelect) {
      availableSelect.value = matchedDonation.id;
      applySelectedDonation(matchedDonation);
    } else if (storedSelection && storedSelection.id === targetId && targetId) {
      applySelectedDonation(storedSelection);
    } else if (paramFood) {
      fields.foodItem.value = paramFood;
    }
  };

  if (availableSelect) {
    availableSelect.addEventListener("change", () => {
      const chosenId = availableSelect.value;
      const chosen = availableDonations.find((item) => item.id === chosenId) || null;
      applySelectedDonation(chosen);
    });
  }

  const validateRequestForm = () => {
    clearAllErrors();
    let firstInvalidField = null;

    const fail = (key, message) => {
      setFieldError(key, message);
      if (!firstInvalidField) {
        firstInvalidField = fields[key];
      }
    };

    const requesterName = fields.requesterName.value.trim();
    const contactNumber = fields.contactNumber.value.trim();
    const foodItem = fields.foodItem.value.trim();
    const foodCategory = fields.foodCategory.value;
    const requiredQuantity = Number(fields.requiredQuantity.value);
    const peopleCount = Number(fields.peopleCount.value);
    const location = fields.location.value.trim();
    const requiredDateVal = fields.requiredDateTime.value;

    if (requesterName.length < 2) {
      fail("requesterName", "Please enter a valid requester name (at least 2 characters).");
    }

    if (!isValidPhoneNumber(contactNumber)) {
      fail("contactNumber", "Please enter a valid contact number (10 to 15 digits).");
    }

    if (foodItem.length < 2) {
      fail("foodItem", "Please specify the food item required (at least 2 characters).");
    }

    const allowedCategories = ["Vegetarian", "Non-Vegetarian", "Snacks", "Fruits", "Any"];
    if (!allowedCategories.includes(foodCategory)) {
      fail("foodCategory", "Please select a food category.");
    }

    if (!fields.requiredQuantity.value || Number.isNaN(requiredQuantity) || requiredQuantity <= 0 || !Number.isInteger(requiredQuantity)) {
      fail("requiredQuantity", "Please enter a whole required quantity greater than 0.");
    }

    if (!fields.peopleCount.value || Number.isNaN(peopleCount) || peopleCount < 1 || !Number.isInteger(peopleCount)) {
      fail("peopleCount", "Please enter a whole number of people (at least 1).");
    }

    if (location.length < 3) {
      fail("location", "Please enter a delivery or pickup location (at least 3 characters).");
    }

    const reqDate = requiredDateVal ? new Date(requiredDateVal) : null;
    if (!requiredDateVal || !reqDate || Number.isNaN(reqDate.getTime())) {
      fail("requiredDateTime", "Please select when the food is required.");
    } else if (reqDate <= new Date()) {
      fail("requiredDateTime", "Required date & time must be in the future.");
    }

    if (firstInvalidField) {
      firstInvalidField.focus();
      return false;
    }

    return true;
  };

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    showFormApiError(form, "");
    if (successBanner) {
      successBanner.hidden = true;
    }

    if (!validateRequestForm()) return;

    const linkedDonationId = availableSelect && availableSelect.value ? availableSelect.value : null;

    const payload = {
      requesterName: fields.requesterName.value.trim(),
      organizationName: fields.organizationName.value.trim(),
      contactNumber: fields.contactNumber.value.trim(),
      foodItem: fields.foodItem.value.trim(),
      category: fields.foodCategory.value,
      requiredQuantity: Number(fields.requiredQuantity.value),
      unit: fields.quantityUnit.value,
      peopleCount: Number(fields.peopleCount.value),
      location: fields.location.value.trim(),
      requiredDateTime: fields.requiredDateTime.value,
      additionalInfo: fields.additionalInfo.value.trim(),
      linkedDonationId
    };

    try {
      if (submitBtn) submitBtn.disabled = true;
      const result = await apiFetch("/requests", {
        method: "POST",
        body: JSON.stringify(payload)
      });
      const requestRecord = result.request;

      try {
        localStorage.removeItem(SELECTED_DONATION_STORAGE_KEY);
      } catch {
        // Ignore storage removal errors.
      }

      if (successBanner && successDetails) {
        const orgPart = requestRecord.organizationName ? ` (${requestRecord.organizationName})` : "";
        const linkedPart = requestRecord.linkedDonationId
          ? ` linked to donation ${requestRecord.linkedDonationId}`
          : "";
        successDetails.textContent =
          `Request ${requestRecord.id} for ${requestRecord.requiredQuantity} ${requestRecord.unit} of ${requestRecord.foodItem} ` +
          `(${requestRecord.peopleCount} people) by ${requestRecord.requesterName}${orgPart}${linkedPart} has been saved to the database.`;
        successBanner.hidden = false;
        successBanner.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }

      form.reset();
      const currentUser = getStoredAuthUser();
      if (currentUser) {
        if (fields.requesterName) fields.requesterName.value = currentUser.name || "";
        if (fields.organizationName && currentUser.organizationName) {
          fields.organizationName.value = currentUser.organizationName;
        }
      }
      if (selectedPreview) selectedPreview.hidden = true;
      await loadAndRenderRecentRequests();
    } catch (err) {
      showFormApiError(form, `Failed to submit request: ${err.message}`);
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  if (resetBtn) {
    resetBtn.addEventListener("click", () => {
      clearAllErrors();
      showFormApiError(form, "");
      if (selectedPreview) selectedPreview.hidden = true;
      if (successBanner) successBanner.hidden = true;
    });
  }

  (async () => {
    const user = await verifyProtectedPageAccess("ngo", "request");
    if (!user) return;
    if (mainEl) {
      mainEl.style.visibility = "visible";
    }
    if (fields.requesterName && !fields.requesterName.value.trim()) {
      fields.requesterName.value = user.name || "";
    }
    if (fields.organizationName && !fields.organizationName.value.trim() && user.organizationName) {
      fields.organizationName.value = user.organizationName;
    }
    await loadAvailableDropdown();
    prefillFromAvailablePage();
    await loadAndRenderRecentRequests();
  })();
}

/**
 * Fetches live dashboard data from GET /api/dashboard and renders all panels.
 */
function initDashboardPage() {
  const totalDonationsEl = document.getElementById("stat-total-donations");
  if (!totalDonationsEl) return;

  const mainEl = document.querySelector("main");
  if (mainEl) {
    mainEl.style.visibility = "hidden";
  }

  const availableItemsEl = document.getElementById("stat-available-items");
  const totalRequestsEl = document.getElementById("stat-total-requests");
  const completedRequestsEl = document.getElementById("stat-completed-requests");
  const lastUpdatedEl = document.getElementById("dashboard-last-updated");
  const refreshBtn = document.getElementById("dashboard-refresh-btn");

  const categoryStatsEl = document.getElementById("category-stats-list");
  const categoryTotalBadge = document.getElementById("category-total-badge");
  const expiryAlertsEl = document.getElementById("expiry-alerts-list");
  const expiryAlertCountEl = document.getElementById("expiry-alert-count");
  const donationsListEl = document.getElementById("dashboard-donations-list");
  const requestsListEl = document.getElementById("dashboard-requests-list");
  const activityListEl = document.getElementById("dashboard-activity-list");
  const activityBadgeEl = document.getElementById("activity-count-badge");

  const createEmptyPanelMsg = (text, linkHref, linkText) => {
    const box = document.createElement("div");
    box.className = "panel-empty-state";
    box.append(document.createTextNode(text));
    if (linkHref && linkText) {
      box.append(document.createTextNode(" "));
      const link = document.createElement("a");
      link.href = linkHref;
      link.textContent = linkText;
      box.append(link);
    }
    return box;
  };

  const formatTimeRemaining = (diffHours) => {
    if (diffHours <= 0) return "Expired";
    const totalMinutes = Math.max(1, Math.round(diffHours * 60));
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    if (hours === 0) return `${minutes}m left`;
    if (minutes === 0) return `${hours}h left`;
    return `${hours}h ${minutes}m left`;
  };

  const renderCategoryStats = (categoryCounts, totalDonations) => {
    if (!categoryStatsEl) return;
    categoryStatsEl.textContent = "";

    const categories = ["Vegetarian", "Non-Vegetarian", "Snacks", "Fruits"];
    if (categoryTotalBadge) {
      categoryTotalBadge.textContent = `${totalDonations} donation${totalDonations === 1 ? "" : "s"}`;
    }

    categories.forEach((cat) => {
      const count = (categoryCounts && categoryCounts[cat]) || 0;
      const percent = totalDonations > 0 ? Math.round((count / totalDonations) * 100) : 0;

      const row = document.createElement("div");
      row.className = "category-stat-row";

      const top = document.createElement("div");
      top.className = "category-stat-top";

      const nameEl = document.createElement("span");
      nameEl.className = "category-stat-name";
      nameEl.textContent = cat;

      const countEl = document.createElement("span");
      countEl.className = "category-stat-count";
      countEl.textContent = `${count} (${percent}%)`;

      top.append(nameEl, countEl);

      const track = document.createElement("div");
      track.className = "category-bar-track";

      const fill = document.createElement("div");
      fill.className = "category-bar-fill";
      fill.style.width = `${percent}%`;

      track.appendChild(fill);
      row.append(top, track);
      categoryStatsEl.appendChild(row);
    });
  };

  const renderExpiryAlerts = (expiryAlerts, totalDonations) => {
    if (!expiryAlertsEl) return;
    expiryAlertsEl.textContent = "";

    if (expiryAlertCountEl) {
      expiryAlertCountEl.textContent = `${expiryAlerts.length} expiring soon`;
      expiryAlertCountEl.classList.toggle("has-urgent", expiryAlerts.some((entry) => entry.diffHours <= 6));
    }

    if (!expiryAlerts.length) {
      expiryAlertsEl.appendChild(
        createEmptyPanelMsg(
          totalDonations
            ? "No non-expired food items are expiring within the next 24 hours."
            : "No food donations recorded yet.",
          "donate.html",
          "Add Donation"
        )
      );
      return;
    }

    expiryAlerts.forEach((item) => {
      const alertCard = document.createElement("article");
      alertCard.className = `expiry-alert-item${item.diffHours <= 6 ? " critical" : ""}`;

      const info = document.createElement("div");
      info.className = "expiry-alert-info";

      const title = document.createElement("h3");
      title.textContent = item.foodName || "Food Item";

      const details = document.createElement("p");
      details.textContent = `${item.quantity} ${item.unit} • ${item.location} • Donor: ${item.donorName}`;

      info.append(title, details);

      const actions = document.createElement("div");
      actions.className = "expiry-alert-actions";

      const countdown = document.createElement("span");
      countdown.className = "expiry-countdown";
      countdown.textContent = formatTimeRemaining(item.diffHours);

      const requestLink = document.createElement("a");
      requestLink.className = "btn-mini";
      const params = new URLSearchParams({
        donationId: item.id || "",
        food: item.foodName || ""
      });
      requestLink.href = `request.html?${params.toString()}`;
      requestLink.textContent = "Request Now";

      actions.append(countdown, requestLink);
      alertCard.append(info, actions);
      expiryAlertsEl.appendChild(alertCard);
    });
  };

  const renderDonationsList = (donations) => {
    if (!donationsListEl) return;
    donationsListEl.textContent = "";

    if (!donations.length) {
      donationsListEl.appendChild(
        createEmptyPanelMsg("No food donations saved in the database yet.", "donate.html", "Donate Food")
      );
      return;
    }

    donations.forEach((item) => {
      const card = document.createElement("article");
      card.className = "dashboard-record-card";

      const top = document.createElement("div");
      top.className = "record-top";

      const title = document.createElement("span");
      title.className = "record-title";
      title.textContent = item.foodName || "Unnamed Food";

      const badges = document.createElement("div");
      badges.className = "record-badges";

      const catBadge = document.createElement("span");
      catBadge.className = "recent-category-pill";
      catBadge.textContent = item.category || "Food";

      const expiryState = getExpiryStatus(item.expiryDateTime, item.status, item.quantity);
      const expBadge = document.createElement("span");
      expBadge.className = `food-expiry-badge ${expiryState.tone}`;
      expBadge.textContent = expiryState.label;

      badges.append(catBadge, expBadge);
      top.append(title, badges);

      const meta = document.createElement("p");
      meta.className = "record-meta";
      meta.textContent =
        `${item.quantity} ${item.unit} • Donor: ${item.donorName} • Location: ${item.location}`;

      const footer = document.createElement("div");
      footer.className = "record-footer";

      const ref = document.createElement("span");
      ref.textContent = `${item.id || "Donation"} • Expires ${formatDisplayDateTime(item.expiryDateTime)}`;

      const deleteBtn = document.createElement("button");
      deleteBtn.type = "button";
      deleteBtn.className = "btn-mini";
      deleteBtn.textContent = "Delete";
      deleteBtn.addEventListener("click", async () => {
        try {
          deleteBtn.disabled = true;
          await apiFetch(`/donations/${encodeURIComponent(item.id)}`, { method: "DELETE" });
          await fetchAndRenderDashboard();
        } catch (err) {
          alert(`Could not delete donation: ${err.message}`);
          deleteBtn.disabled = false;
        }
      });

      footer.append(ref, deleteBtn);
      card.append(top, meta, footer);
      donationsListEl.appendChild(card);
    });
  };

  const renderRequestsList = (requests) => {
    if (!requestsListEl) return;
    requestsListEl.textContent = "";

    if (!requests.length) {
      requestsListEl.appendChild(
        createEmptyPanelMsg("No food requests saved in the database yet.", "request.html", "Request Food")
      );
      return;
    }

    requests.forEach((reqItem) => {
      const card = document.createElement("article");
      card.className = "dashboard-record-card";

      const status = reqItem.status || "Pending";
      const badgeTone = getRequestStatusTone(status);

      const top = document.createElement("div");
      top.className = "record-top";

      const title = document.createElement("span");
      title.className = "record-title";
      title.textContent = reqItem.foodItem || "Food Request";

      const badges = document.createElement("div");
      badges.className = "record-badges";

      const catBadge = document.createElement("span");
      catBadge.className = "recent-category-pill";
      catBadge.textContent = reqItem.category || "Any";

      const statusBadge = document.createElement("span");
      statusBadge.className = `status-badge ${badgeTone}`;
      statusBadge.textContent = status;

      badges.append(catBadge, statusBadge);
      top.append(title, badges);

      const who = reqItem.organizationName
        ? `${reqItem.requesterName} (${reqItem.organizationName})`
        : reqItem.requesterName;

      const meta = document.createElement("p");
      meta.className = "record-meta";
      meta.textContent =
        `${reqItem.requiredQuantity} ${reqItem.unit} for ${reqItem.peopleCount} people • ${who} • ${reqItem.location}`;

      const footer = document.createElement("div");
      footer.className = "record-footer";

      const infoSpan = document.createElement("span");
      infoSpan.textContent = `${reqItem.id || "Request"} • Needed ${formatDisplayDateTime(reqItem.requiredDateTime)}`;

      const actionGroup = document.createElement("div");
      actionGroup.style.display = "flex";
      actionGroup.style.flexWrap = "wrap";
      actionGroup.style.gap = "0.4rem";

      const runRequestAction = async (actionPath, btn) => {
        try {
          btn.disabled = true;
          await apiFetch(`/requests/${encodeURIComponent(reqItem.id)}/${actionPath}`, {
            method: "PATCH",
            body: JSON.stringify({})
          });
          await fetchAndRenderDashboard();
        } catch (err) {
          alert(`Action failed: ${err.message}`);
          btn.disabled = false;
        }
      };

      if (status === "Pending") {
        const acceptBtn = document.createElement("button");
        acceptBtn.type = "button";
        acceptBtn.className = "btn-mini";
        acceptBtn.textContent = "Accept";
        acceptBtn.addEventListener("click", () => runRequestAction("accept", acceptBtn));

        const rejectBtn = document.createElement("button");
        rejectBtn.type = "button";
        rejectBtn.className = "btn-mini is-completed";
        rejectBtn.textContent = "Reject";
        rejectBtn.addEventListener("click", () => runRequestAction("reject", rejectBtn));

        const completeBtn = document.createElement("button");
        completeBtn.type = "button";
        completeBtn.className = "btn-mini";
        completeBtn.textContent = "Mark Completed";
        completeBtn.addEventListener("click", () => runRequestAction("complete", completeBtn));

        actionGroup.append(acceptBtn, rejectBtn, completeBtn);
      } else if (status === "Accepted") {
        const completeBtn = document.createElement("button");
        completeBtn.type = "button";
        completeBtn.className = "btn-mini";
        completeBtn.textContent = "Mark Completed";
        completeBtn.addEventListener("click", () => runRequestAction("complete", completeBtn));
        actionGroup.append(completeBtn);
      } else {
        const reopenBtn = document.createElement("button");
        reopenBtn.type = "button";
        reopenBtn.className = "btn-mini is-completed";
        reopenBtn.textContent = "Reopen";
        reopenBtn.addEventListener("click", () => runRequestAction("reopen", reopenBtn));
        actionGroup.append(reopenBtn);
      }

      footer.append(infoSpan, actionGroup);
      card.append(top, meta, footer);
      requestsListEl.appendChild(card);
    });
  };

  const renderRecentActivity = (events) => {
    if (!activityListEl) return;
    activityListEl.textContent = "";

    if (activityBadgeEl) {
      activityBadgeEl.textContent = `${events.length} event${events.length === 1 ? "" : "s"}`;
    }

    if (!events.length) {
      activityListEl.appendChild(
        createEmptyPanelMsg(
          "No recent activity yet. Submit a donation or request to see live timeline updates.",
          "donate.html",
          "Start by Donating"
        )
      );
      return;
    }

    events.forEach((evt) => {
      const row = document.createElement("div");
      row.className = "activity-item";

      const main = document.createElement("div");
      main.className = "activity-main";

      const dot = document.createElement("span");
      dot.className = `activity-dot ${evt.type}`;
      dot.setAttribute("aria-hidden", "true");

      const textBox = document.createElement("div");

      const title = document.createElement("p");
      title.className = "activity-text";
      title.textContent = evt.title;

      const sub = document.createElement("p");
      sub.className = "activity-sub";
      sub.textContent = evt.subtitle;

      textBox.append(title, sub);
      main.append(dot, textBox);

      const time = document.createElement("span");
      time.className = "activity-time";
      time.textContent = formatDisplayDateTime(evt.timestamp);

      row.append(main, time);
      activityListEl.appendChild(row);
    });
  };

  const fetchAndRenderDashboard = async () => {
    try {
      const data = await apiFetch("/dashboard");
      const stats = data.stats || {};
      const donations = Array.isArray(data.donations) ? data.donations : [];
      const requests = Array.isArray(data.requests) ? data.requests : [];
      const expiryAlerts = Array.isArray(data.expiryAlerts) ? data.expiryAlerts : [];
      const activity = Array.isArray(data.activity) ? data.activity : [];

      totalDonationsEl.textContent = String(stats.totalDonations ?? donations.length);
      if (availableItemsEl) availableItemsEl.textContent = String(stats.availableItems ?? 0);
      if (totalRequestsEl) totalRequestsEl.textContent = String(stats.totalRequests ?? requests.length);
      if (completedRequestsEl) completedRequestsEl.textContent = String(stats.completedRequests ?? 0);

      if (lastUpdatedEl) {
        lastUpdatedEl.textContent = `Last updated: ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`;
      }

      renderCategoryStats(data.categoryCounts || {}, donations.length);
      renderExpiryAlerts(expiryAlerts, donations.length);
      renderDonationsList(donations);
      renderRequestsList(requests);
      renderRecentActivity(activity);
    } catch (err) {
      if (lastUpdatedEl) {
        lastUpdatedEl.textContent = "Backend offline";
      }
      if (donationsListEl) {
        donationsListEl.textContent = "";
        donationsListEl.appendChild(
          createEmptyPanelMsg(`Could not reach backend API (${err.message}). Start the Node.js server at http://localhost:3000.`)
        );
      }
    }
  };

  if (refreshBtn) {
    refreshBtn.addEventListener("click", fetchAndRenderDashboard);
  }

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && getStoredAuthToken()) {
      fetchAndRenderDashboard();
    }
  });

  (async () => {
    const user = await verifyProtectedPageAccess(null);
    if (!user) return;
    if (isDonorRole(user.role) || user.role === "ngo") {
      window.location.replace(getDashboardUrlForRole(user.role));
      return;
    }
    if (mainEl) {
      mainEl.style.visibility = "visible";
    }
    await fetchAndRenderDashboard();
  })();
}

/**
 * Loads and renders the latest donations from GET /api/donations in the Donate page sidebar.
 */
async function loadAndRenderRecentDonations() {
  const container = document.getElementById("recent-donations-list");
  if (!container) return;

  try {
    const data = await apiFetch("/donations");
    const donations = Array.isArray(data.donations) ? data.donations : [];
    container.textContent = "";

    if (!donations.length) {
      const emptyMsg = document.createElement("p");
      emptyMsg.className = "empty-state";
      emptyMsg.textContent = "No donations submitted yet.";
      container.appendChild(emptyMsg);
      return;
    }

    donations.slice(0, 4).forEach((item) => {
      const card = document.createElement("article");
      card.className = "recent-item";

      const topRow = document.createElement("div");
      topRow.className = "recent-item-top";

      const title = document.createElement("span");
      title.className = "recent-item-title";
      title.textContent = item.foodName;

      const categoryBadge = document.createElement("span");
      categoryBadge.className = "recent-category-pill";
      categoryBadge.textContent = item.category;

      topRow.append(title, categoryBadge);

      const meta = document.createElement("p");
      meta.className = "recent-item-meta";
      const expiryFormatted = formatDisplayDateTime(item.expiryDateTime);
      meta.textContent = `${item.quantity} ${item.unit} • ${item.location} • Expires ${expiryFormatted}`;

      card.append(topRow, meta);
      container.appendChild(card);
    });
  } catch {
    container.textContent = "";
    const msg = document.createElement("p");
    msg.className = "empty-state";
    msg.textContent = "Start the backend server to view recent donations.";
    container.appendChild(msg);
  }
}

/**
 * Loads and renders the latest requests from GET /api/requests in the Request page sidebar.
 */
async function loadAndRenderRecentRequests() {
  const container = document.getElementById("recent-requests-list");
  if (!container) return;

  try {
    const data = await apiFetch("/requests");
    const requests = Array.isArray(data.requests) ? data.requests : [];
    container.textContent = "";

    if (!requests.length) {
      const emptyMsg = document.createElement("p");
      emptyMsg.className = "empty-state";
      emptyMsg.textContent = "No food requests submitted yet.";
      container.appendChild(emptyMsg);
      return;
    }

    requests.slice(0, 4).forEach((reqItem) => {
      const card = document.createElement("article");
      card.className = "recent-item";

      const topRow = document.createElement("div");
      topRow.className = "recent-item-top";

      const title = document.createElement("span");
      title.className = "recent-item-title";
      title.textContent = reqItem.foodItem;

      const statusBadge = document.createElement("span");
      statusBadge.className = "recent-category-pill";
      statusBadge.textContent = `${reqItem.category} • ${reqItem.status}`;

      topRow.append(title, statusBadge);

      const meta = document.createElement("p");
      meta.className = "recent-item-meta";
      const who = reqItem.organizationName ? `${reqItem.requesterName} (${reqItem.organizationName})` : reqItem.requesterName;
      meta.textContent = `${reqItem.requiredQuantity} ${reqItem.unit} for ${reqItem.peopleCount} people • ${who} • Needed ${formatDisplayDateTime(reqItem.requiredDateTime)}`;

      card.append(topRow, meta);
      container.appendChild(card);
    });
  } catch {
    container.textContent = "";
    const msg = document.createElement("p");
    msg.className = "empty-state";
    msg.textContent = "Start the backend server to view recent requests.";
    container.appendChild(msg);
  }
}

/**
 * Formats an ISO or datetime-local string into a concise readable timestamp.
 */
function formatDisplayDateTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value || "Not specified";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

/**
 * Handles FoodLoop login page validation, authentication, and role redirection.
 */
function initLoginPage() {
  const form = document.getElementById("login-form");
  if (!form) return;

  const noticeBanner = document.getElementById("login-notice");
  const successBanner = document.getElementById("login-success");
  const successDetails = document.getElementById("login-success-details");
  const submitBtn = form.querySelector('button[type="submit"]');
  const originalBtnText = submitBtn ? submitBtn.textContent : "Log In to Dashboard";

  const fields = {
    email: document.getElementById("login-email"),
    password: document.getElementById("login-password")
  };
  const errorEls = {
    email: document.getElementById("login-email-error"),
    password: document.getElementById("login-password-error")
  };

  const { setFieldError, clearAllErrors } = createFormValidator(fields, errorEls);
  let isSubmitting = false;

  const params = new URLSearchParams(window.location.search);
  const prefillEmail = params.get("email");
  if (prefillEmail && fields.email) {
    fields.email.value = prefillEmail;
  }

  if (noticeBanner) {
    const reason = params.get("reason");
    if (params.get("registered") === "1") {
      noticeBanner.textContent = "Registration successful! Please log in with your email and password.";
      noticeBanner.hidden = false;
    } else if (params.get("loggedOut") === "1") {
      noticeBanner.textContent = "You have been logged out safely.";
      noticeBanner.hidden = false;
    } else if (reason === "donate") {
      noticeBanner.textContent = "Only logged-in Restaurant accounts can donate food. Please log in as a Restaurant to continue.";
      noticeBanner.hidden = false;
    } else if (reason === "request") {
      noticeBanner.textContent = "Only logged-in NGO accounts can request food. Please log in as an NGO to continue.";
      noticeBanner.hidden = false;
    } else if (reason === "auth") {
      noticeBanner.textContent = "Please log in to access your protected dashboard.";
      noticeBanner.hidden = false;
    }
  }

  if (getStoredAuthToken()) {
    window.FoodLoopAuth.getCurrentUser()
      .then((data) => {
        if (data && data.user && data.user.role) {
          window.location.replace(getDashboardUrlForRole(data.user.role));
        }
      })
      .catch((err) => {
        if (err && (err.status === 401 || err.status === 403 || err.status === 404)) {
          clearStoredAuth();
        }
      });
  }

  const validateLogin = () => {
    clearAllErrors();
    let firstInvalid = null;

    const emailVal = fields.email.value.trim();
    const passVal = fields.password.value;

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal)) {
      setFieldError("email", "Please enter a valid email address.");
      firstInvalid = firstInvalid || fields.email;
    }
    if (!passVal) {
      setFieldError("password", "Please enter your password.");
      firstInvalid = firstInvalid || fields.password;
    }

    if (firstInvalid) {
      firstInvalid.focus();
      return false;
    }
    return true;
  };

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (isSubmitting) return;

    showFormApiError(form, "");
    if (noticeBanner) noticeBanner.hidden = true;
    if (successBanner) successBanner.hidden = true;

    if (!validateLogin()) {
      showFormApiError(form, "Please fix the highlighted errors below.", false);
      return;
    }

    try {
      isSubmitting = true;
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = "Signing In...";
      }

      const result = await window.FoodLoopAuth.login(fields.email.value.trim(), fields.password.value);
      // Support result.user, result.data, or top-level user properties
      let user = result && (result.user || result.data || (result.id && result.role ? result : null));

      // If user object or role is still not populated, fallback to decoding the JWT/HMAC token
      if ((!user || !user.role) && result && result.token) {
        try {
          const parts = String(result.token).split(".");
          if (parts[0]) {
            const jsonStr = atob(parts[0].replace(/-/g, "+").replace(/_/g, "/"));
            const decoded = JSON.parse(jsonStr);
            if (decoded && (decoded.role || decoded.sub)) {
              user = {
                id: decoded.sub || decoded.id,
                name: decoded.name || user?.name || "User",
                email: decoded.email || fields.email.value.trim(),
                role: decoded.role
              };
            }
          }
        } catch {
          // Ignore decoding errors
        }
      }

      if (!user || !user.role) {
        throw new Error("Invalid login response from server: user role missing.");
      }

      const normalizedRole = String(user.role).toLowerCase().trim();
      const targetUrl = getSafePostLoginUrl(params.get("redirect"), normalizedRole);
      const roleLabel = normalizedRole === "ngo" ? "NGO" : isDonorRole(normalizedRole) ? "Restaurant" : "User";

      if (successBanner && successDetails) {
        const destLabel = targetUrl.includes("dashboard") ? `your ${roleLabel} Dashboard` : "your requested page";
        successDetails.textContent = `Welcome back, ${user.name}! Redirecting to ${destLabel}...`;
        successBanner.hidden = false;
      }

      setTimeout(() => {
        window.location.replace(targetUrl);
      }, 650);
    } catch (err) {
      showFormApiError(form, err.message || "Login failed. Please check your credentials.");
    } finally {
      isSubmitting = false;
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = originalBtnText;
      }
    }
  });
}

/**
 * Handles FoodLoop registration for Restaurant and NGO accounts.
 */
function initRegisterPage() {
  const form = document.getElementById("register-form");
  if (!form) return;

  const successBanner = document.getElementById("register-success");
  const successDetails = document.getElementById("register-success-details");
  const submitBtn = form.querySelector('button[type="submit"]');
  const originalBtnText = submitBtn ? submitBtn.textContent : "Create Account";

  const fields = {
    name: document.getElementById("reg-name"),
    email: document.getElementById("reg-email"),
    password: document.getElementById("reg-password"),
    confirmPassword: document.getElementById("reg-confirm-password")
  };
  const errorEls = {
    name: document.getElementById("reg-name-error"),
    email: document.getElementById("reg-email-error"),
    password: document.getElementById("reg-password-error"),
    confirmPassword: document.getElementById("reg-confirm-password-error")
  };
  const roleErrorEl = document.getElementById("reg-role-error");

  const { setFieldError, clearAllErrors } = createFormValidator(fields, errorEls);
  let isSubmitting = false;

  if (getStoredAuthToken()) {
    window.FoodLoopAuth.getCurrentUser()
      .then((data) => {
        if (data && data.user && data.user.role) {
          window.location.replace(getDashboardUrlForRole(data.user.role));
        }
      })
      .catch((err) => {
        if (err && (err.status === 401 || err.status === 403 || err.status === 404)) {
          clearStoredAuth();
        }
      });
  }

  const getSelectedRole = () => {
    const checked = form.querySelector('input[name="role"]:checked');
    return checked ? checked.value : "";
  };

  const validateRegister = () => {
    clearAllErrors();
    if (roleErrorEl) roleErrorEl.textContent = "";
    let firstInvalid = null;

    const role = getSelectedRole();
    const nameVal = fields.name.value.trim();
    const emailVal = fields.email.value.trim();
    const passVal = fields.password.value;
    const confirmVal = fields.confirmPassword.value;

    if (role !== "restaurant" && role !== "ngo") {
      if (roleErrorEl) roleErrorEl.textContent = "Please choose Restaurant or NGO.";
    }
    if (nameVal.length < 2) {
      setFieldError("name", "Please enter your name (at least 2 characters).");
      firstInvalid = firstInvalid || fields.name;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal)) {
      setFieldError("email", "Please enter a valid email address.");
      firstInvalid = firstInvalid || fields.email;
    }
    if (passVal.length < 6) {
      setFieldError("password", "Password must be at least 6 characters.");
      firstInvalid = firstInvalid || fields.password;
    }
    if (confirmVal !== passVal || !confirmVal) {
      setFieldError("confirmPassword", "Passwords do not match.");
      firstInvalid = firstInvalid || fields.confirmPassword;
    }

    if (firstInvalid || (role !== "restaurant" && role !== "ngo")) {
      if (firstInvalid) firstInvalid.focus();
      return false;
    }
    return true;
  };

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (isSubmitting) return;

    showFormApiError(form, "");
    if (successBanner) successBanner.hidden = true;

    if (!validateRegister()) {
      showFormApiError(form, "Please fix the highlighted errors below.", false);
      return;
    }

    const role = getSelectedRole();
    const email = fields.email.value.trim();

    try {
      isSubmitting = true;
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = "Creating Account...";
      }

      const result = await window.FoodLoopAuth.register({
        name: fields.name.value.trim(),
        email,
        password: fields.password.value,
        role
      });

      const user = result && result.user;
      const roleLabel = role === "ngo" ? "NGO" : "Restaurant";

      if (successBanner && successDetails) {
        successDetails.textContent =
          `${roleLabel} account created for ${(user && user.name) || fields.name.value.trim()} (${email}). ` +
          `Redirecting to the login page...`;
        successBanner.hidden = false;
        successBanner.scrollIntoView({ behavior: "smooth", block: "center" });
      }

      form.reset();
      setTimeout(() => {
        const params = new URLSearchParams({ registered: "1", email });
        window.location.href = `login.html?${params.toString()}`;
      }, 1200);
    } catch (err) {
      showFormApiError(form, err.message || "Registration failed. Please try again.");
    } finally {
      isSubmitting = false;
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = originalBtnText;
      }
    }
  });
}

/**
 * Initializes the protected Restaurant and NGO role-specific dashboards.
 */
function initRoleDashboards() {
  const expectedRole = document.body ? document.body.getAttribute("data-protected-role") : "";
  if (expectedRole !== "restaurant" && expectedRole !== "ngo") return;

  const contentEl = document.getElementById("protected-dashboard-content");
  const userNameEl = document.getElementById("auth-user-name");
  const userEmailEl = document.getElementById("auth-user-email");
  const logoutBtn = document.getElementById("logout-btn");

  const makeEmptyBox = (text, href, linkText) => {
    const box = document.createElement("div");
    box.className = "panel-empty-state";
    box.append(document.createTextNode(text));
    if (href && linkText) {
      box.append(document.createTextNode(" "));
      const a = document.createElement("a");
      a.href = href;
      a.textContent = linkText;
      box.append(a);
    }
    return box;
  };

  const renderActivityFeed = (container, events) => {
    if (!container) return;
    container.textContent = "";
    if (!events.length) {
      container.appendChild(makeEmptyBox("No activity recorded yet."));
      return;
    }
    events.forEach((evt) => {
      const row = document.createElement("div");
      row.className = "activity-item";

      const main = document.createElement("div");
      main.className = "activity-main";

      const dot = document.createElement("span");
      dot.className = `activity-dot ${evt.type}`;
      dot.setAttribute("aria-hidden", "true");

      const textBox = document.createElement("div");
      const title = document.createElement("p");
      title.className = "activity-text";
      title.textContent = evt.title;
      const sub = document.createElement("p");
      sub.className = "activity-sub";
      sub.textContent = evt.subtitle;
      textBox.append(title, sub);
      main.append(dot, textBox);

      const time = document.createElement("span");
      time.className = "activity-time";
      time.textContent = formatDisplayDateTime(evt.timestamp);

      row.append(main, time);
      container.appendChild(row);
    });
  };

  const renderRestaurantView = async () => {
    const data = await apiFetch("/dashboard/restaurant");
    const stats = data.stats || {};
    const donations = Array.isArray(data.donations) ? data.donations : [];
    const requests = Array.isArray(data.requests) ? data.requests : [];
    const expiryAlerts = Array.isArray(data.expiryAlerts) ? data.expiryAlerts : [];
    const activity = Array.isArray(data.activity) ? data.activity : [];

    document.getElementById("rest-stat-donations").textContent = String(stats.totalDonations ?? 0);
    document.getElementById("rest-stat-available").textContent = String(stats.availableItems ?? 0);
    document.getElementById("rest-stat-pending").textContent = String(stats.pendingRequests ?? 0);
    document.getElementById("rest-stat-fulfilled").textContent = String(
      (stats.acceptedRequests ?? 0) + (stats.completedRequests ?? 0)
    );
    document.getElementById("rest-last-updated").textContent =
      `Last updated: ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`;
    document.getElementById("rest-requests-badge").textContent = `${requests.length} requests`;
    document.getElementById("rest-expiry-badge").textContent = `${expiryAlerts.length} urgent`;

    const reqList = document.getElementById("rest-requests-list");
    reqList.textContent = "";
    if (!requests.length) {
      reqList.appendChild(makeEmptyBox("No NGO food requests received yet."));
    } else {
      requests.forEach((reqItem) => {
        const card = document.createElement("article");
        card.className = "dashboard-record-card";

        const status = reqItem.status || "Pending";
        const tone = getRequestStatusTone(status);

        const top = document.createElement("div");
        top.className = "record-top";
        const title = document.createElement("span");
        title.className = "record-title";
        title.textContent = reqItem.foodItem;
        const badges = document.createElement("div");
        badges.className = "record-badges";
        const cat = document.createElement("span");
        cat.className = "recent-category-pill";
        cat.textContent = reqItem.category;
        const st = document.createElement("span");
        st.className = `status-badge ${tone}`;
        st.textContent = status;
        badges.append(cat, st);
        top.append(title, badges);

        const who = reqItem.organizationName ? `${reqItem.requesterName} (${reqItem.organizationName})` : reqItem.requesterName;
        const linkedPart = reqItem.linkedDonationId ? ` • Linked: ${reqItem.linkedDonationId}` : "";
        const meta = document.createElement("p");
        meta.className = "record-meta";
        meta.textContent = `${reqItem.requiredQuantity} ${reqItem.unit} for ${reqItem.peopleCount} people • ${who} • ${reqItem.location}${linkedPart}`;

        const footer = document.createElement("div");
        footer.className = "record-footer";
        const info = document.createElement("span");
        info.textContent = `${reqItem.id} • Needed ${formatDisplayDateTime(reqItem.requiredDateTime)}`;

        const actions = document.createElement("div");
        actions.style.display = "flex";
        actions.style.gap = "0.4rem";
        actions.style.flexWrap = "wrap";

        const runAction = async (path, btn) => {
          try {
            btn.disabled = true;
            await apiFetch(`/requests/${encodeURIComponent(reqItem.id)}/${path}`, {
              method: "PATCH",
              body: JSON.stringify({})
            });
            await renderRestaurantView();
          } catch (err) {
            alert(err.message);
            btn.disabled = false;
          }
        };

        if (status === "Pending") {
          const acceptBtn = document.createElement("button");
          acceptBtn.type = "button";
          acceptBtn.className = "btn-mini";
          acceptBtn.textContent = "Accept";
          acceptBtn.addEventListener("click", () => runAction("accept", acceptBtn));

          const rejectBtn = document.createElement("button");
          rejectBtn.type = "button";
          rejectBtn.className = "btn-mini is-completed";
          rejectBtn.textContent = "Reject";
          rejectBtn.addEventListener("click", () => runAction("reject", rejectBtn));

          actions.append(acceptBtn, rejectBtn);
        } else if (status === "Accepted") {
          const compBtn = document.createElement("button");
          compBtn.type = "button";
          compBtn.className = "btn-mini";
          compBtn.textContent = "Mark as Completed";
          compBtn.addEventListener("click", () => runAction("complete", compBtn));
          actions.append(compBtn);
        }

        footer.append(info, actions);
        card.append(top, meta, footer);
        reqList.appendChild(card);
      });
    }

    const donList = document.getElementById("rest-donations-list");
    donList.textContent = "";
    if (!donations.length) {
      donList.appendChild(makeEmptyBox("No donations posted yet.", "donate.html", "Donate Food"));
    } else {
      donations.forEach((item) => {
        const card = document.createElement("article");
        card.className = "dashboard-record-card";

        const top = document.createElement("div");
        top.className = "record-top";
        const title = document.createElement("span");
        title.className = "record-title";
        title.textContent = item.foodName;
        const expState = getExpiryStatus(item.expiryDateTime, item.status, item.quantity);
        const badge = document.createElement("span");
        badge.className = `food-expiry-badge ${expState.tone}`;
        badge.textContent = expState.label;
        top.append(title, badge);

        const meta = document.createElement("p");
        meta.className = "record-meta";
        meta.textContent = `${item.quantity} ${item.unit} • ${item.category} • ${item.location}`;

        const footer = document.createElement("div");
        footer.className = "record-footer";
        const ref = document.createElement("span");
        ref.textContent = `${item.id} • Expires ${formatDisplayDateTime(item.expiryDateTime)}`;
        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "btn-mini";
        delBtn.textContent = "Delete";
        delBtn.addEventListener("click", async () => {
          try {
            delBtn.disabled = true;
            await apiFetch(`/donations/${encodeURIComponent(item.id)}`, { method: "DELETE" });
            await renderRestaurantView();
          } catch (err) {
            alert(err.message);
            delBtn.disabled = false;
          }
        });

        footer.append(ref, delBtn);
        card.append(top, meta, footer);
        donList.appendChild(card);
      });
    }

    const expList = document.getElementById("rest-expiry-list");
    expList.textContent = "";
    if (!expiryAlerts.length) {
      expList.appendChild(makeEmptyBox("No food items expiring within the next 24 hours."));
    } else {
      expiryAlerts.forEach((item) => {
        const row = document.createElement("article");
        row.className = `expiry-alert-item${item.diffHours <= 6 ? " critical" : ""}`;
        const info = document.createElement("div");
        info.className = "expiry-alert-info";
        const h3 = document.createElement("h3");
        h3.textContent = item.foodName;
        const p = document.createElement("p");
        p.textContent = `${item.quantity} ${item.unit} • ${item.location}`;
        info.append(h3, p);
        const cd = document.createElement("span");
        cd.className = "expiry-countdown";
        cd.textContent = `${Math.max(1, Math.round(item.diffHours))}h left`;
        row.append(info, cd);
        expList.appendChild(row);
      });
    }

    renderActivityFeed(document.getElementById("rest-activity-list"), activity);
  };

  const renderNgoView = async () => {
    const data = await apiFetch("/dashboard/ngo");
    const stats = data.stats || {};
    const available = Array.isArray(data.availableDonations) ? data.availableDonations : [];
    const requests = Array.isArray(data.requests) ? data.requests : [];
    const expiryAlerts = Array.isArray(data.expiryAlerts) ? data.expiryAlerts : [];
    const activity = Array.isArray(data.activity) ? data.activity : [];

    document.getElementById("ngo-stat-available").textContent = String(stats.availableItems ?? available.length);
    document.getElementById("ngo-stat-expiring").textContent = String(expiryAlerts.length);
    document.getElementById("ngo-stat-requests").textContent = String(stats.totalRequests ?? requests.length);
    document.getElementById("ngo-stat-approved").textContent = String(
      (stats.acceptedRequests ?? 0) + (stats.completedRequests ?? 0)
    );
    document.getElementById("ngo-last-updated").textContent =
      `Last updated: ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`;

    const availList = document.getElementById("ngo-available-list");
    availList.textContent = "";
    if (!available.length) {
      availList.appendChild(makeEmptyBox("No available surplus food right now.", "available-food.html", "Check Listings"));
    } else {
      available.forEach((item) => {
        const card = document.createElement("article");
        card.className = "dashboard-record-card";

        const top = document.createElement("div");
        top.className = "record-top";
        const title = document.createElement("span");
        title.className = "record-title";
        title.textContent = item.foodName;
        const expState = getExpiryStatus(item.expiryDateTime, item.status, item.quantity);
        const badge = document.createElement("span");
        badge.className = `food-expiry-badge ${expState.tone}`;
        badge.textContent = expState.label;
        top.append(title, badge);

        const meta = document.createElement("p");
        meta.className = "record-meta";
        meta.textContent = `${item.quantity} ${item.unit} • ${item.category} • Donor: ${item.donorName} • ${item.location}`;

        const footer = document.createElement("div");
        footer.className = "record-footer";
        const ref = document.createElement("span");
        ref.textContent = `${item.id} • Expires ${formatDisplayDateTime(item.expiryDateTime)}`;
        const reqLink = document.createElement("a");
        reqLink.className = "btn-mini";
        const params = new URLSearchParams({ donationId: item.id, food: item.foodName });
        reqLink.href = `request.html?${params.toString()}`;
        reqLink.textContent = "Request Food";
        footer.append(ref, reqLink);
        card.append(top, meta, footer);
        availList.appendChild(card);
      });
    }

    const reqList = document.getElementById("ngo-requests-list");
    reqList.textContent = "";
    if (!requests.length) {
      reqList.appendChild(makeEmptyBox("No food requests submitted yet.", "request.html", "Submit a Request"));
    } else {
      requests.forEach((reqItem) => {
        const card = document.createElement("article");
        card.className = "dashboard-record-card";

        const status = reqItem.status || "Pending";
        const tone = getRequestStatusTone(status);

        const top = document.createElement("div");
        top.className = "record-top";
        const title = document.createElement("span");
        title.className = "record-title";
        title.textContent = reqItem.foodItem;
        const st = document.createElement("span");
        st.className = `status-badge ${tone}`;
        st.textContent = status;
        top.append(title, st);

        const donorPart = reqItem.linkedDonorName ? ` • Restaurant: ${reqItem.linkedDonorName}` : "";
        const notePart = reqItem.decisionNote ? ` • Note: ${reqItem.decisionNote}` : "";
        const statusTimePart =
          status === "Completed" && reqItem.completedAt
            ? ` • Completed ${formatDisplayDateTime(reqItem.completedAt)}`
            : (status === "Accepted" || status === "Rejected") && reqItem.decidedAt
              ? ` • ${status} ${formatDisplayDateTime(reqItem.decidedAt)}`
              : "";
        const meta = document.createElement("p");
        meta.className = "record-meta";
        meta.textContent = `${reqItem.requiredQuantity} ${reqItem.unit} for ${reqItem.peopleCount} people • ${reqItem.location}${donorPart}${statusTimePart}${notePart}`;

        const footer = document.createElement("div");
        footer.className = "record-footer";
        const ref = document.createElement("span");
        ref.textContent = `${reqItem.id} • Needed ${formatDisplayDateTime(reqItem.requiredDateTime)}`;
        footer.appendChild(ref);

        if (status === "Accepted") {
          const compBtn = document.createElement("button");
          compBtn.type = "button";
          compBtn.className = "btn-mini";
          compBtn.textContent = "Confirm Received";
          compBtn.addEventListener("click", async () => {
            try {
              compBtn.disabled = true;
              await apiFetch(`/requests/${encodeURIComponent(reqItem.id)}/complete`, {
                method: "PATCH",
                body: JSON.stringify({})
              });
              await renderNgoView();
            } catch (err) {
              alert(err.message);
              compBtn.disabled = false;
            }
          });
          footer.appendChild(compBtn);
        }

        card.append(top, meta, footer);
        reqList.appendChild(card);
      });
    }

    renderActivityFeed(document.getElementById("ngo-activity-list"), activity);
  };

  (async () => {
    const user = await verifyProtectedPageAccess(expectedRole);
    if (!user) return;

    if (userNameEl) userNameEl.textContent = user.name;
    if (userEmailEl) userEmailEl.textContent = user.email;
    if (contentEl) contentEl.hidden = false;

    const urlParams = new URLSearchParams(window.location.search);
    const roleNotice = urlParams.get("notice");
    if (roleNotice === "restaurant-only" || roleNotice === "ngo-only") {
      const metaBar = contentEl ? contentEl.querySelector(".dashboard-meta-bar") : null;
      if (metaBar && metaBar.parentElement) {
        const noticeBox = document.createElement("div");
        noticeBox.className = "auth-info-banner";
        noticeBox.setAttribute("role", "status");
        noticeBox.textContent =
          roleNotice === "restaurant-only"
            ? "Only Restaurant accounts can donate food. You are viewing your NGO Dashboard."
            : "Only NGO accounts can request food. You are viewing your Restaurant Dashboard.";
        metaBar.parentElement.insertBefore(noticeBox, metaBar);
      }
    }

    if (logoutBtn) {
      logoutBtn.addEventListener("click", () => window.FoodLoopAuth.logout(true));
    }

    const loadCurrentView = expectedRole === "restaurant" ? renderRestaurantView : renderNgoView;
    const refreshBtn = document.getElementById(expectedRole === "restaurant" ? "rest-refresh-btn" : "ngo-refresh-btn");
    if (refreshBtn) {
      refreshBtn.addEventListener("click", loadCurrentView);
    }

    try {
      await loadCurrentView();
    } catch (err) {
      alert(`Could not load dashboard data: ${err.message}`);
    }
  })();
}

/**
 * Sets the footer copyright year dynamically.
 */
function initFooterYear() {
  const yearEl = document.getElementById("current-year");
  if (yearEl) {
    yearEl.textContent = String(new Date().getFullYear());
  }
}
