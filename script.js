const SAVE_STORAGE_KEY = "floweroid_garden_save_v1";

window.App = {
  MATERIAL_KEYS: ["frame", "skin", "parts", "accessory", "dress"],
  gameState: {
    config: null,
    dolls: [],
    gold: 0,
    tickets: 0,
    materials: {
      frame: 0,
      skin: 0,
      parts: 0,
      accessory: 0,
      dress: 0
    },
    unlockedRecipes: [],
    unlockedDolls: [],
    targetDollId: null,
    showcaseDollId: null,
    selectedSeason: "all",
    workshopIndex: 0
  },
  getResourceIcon(typeId) {
    const res = window.App.gameState.config.resources.find((r) => r.id === typeId);
    return res ? res.icon : (typeId === "leaf" ? "🌿" : typeId === "gold" ? "🪙" : "?");
  },
  getResourceName(typeId) {
    const res = window.App.gameState.config.resources.find((r) => r.id === typeId);
    return res ? res.name : typeId;
  },
  getTargetDoll() {
    const state = window.App.gameState;
    return state.dolls.find((d) => d.id === state.targetDollId) || null;
  },
  canCraftDoll(doll) {
    const state = window.App.gameState;
    if (!doll) return false;
    if (!state.unlockedRecipes.includes(doll.id)) return false;
    if (state.unlockedDolls.includes(doll.id)) return false;
    if (state.gold < doll.cost) return false;
    return window.App.MATERIAL_KEYS.every(
      (key) => (state.materials[key] || 0) >= doll.requirements[key]
    );
  }
};

function saveGameData() {
  const state = window.App.gameState;
  const payload = {
    gold: state.gold,
    tickets: state.tickets,
    materials: state.materials,
    unlockedRecipes: state.unlockedRecipes,
    unlockedDolls: state.unlockedDolls,
    targetDollId: state.targetDollId,
    showcaseDollId: state.showcaseDollId
  };
  try {
    localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(payload));
  } catch (e) {
    console.warn("セーブ保存エラー:", e);
  }
}
window.saveGameData = saveGameData;

function loadGameData() {
  const state = window.App.gameState;
  try {
    const raw = localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return false;
    const saved = JSON.parse(raw);
    state.gold = saved.gold ?? state.config.initialStatus.gold;
    state.tickets = saved.tickets ?? 0;
    state.materials = { ...state.config.initialStatus.materials, ...(saved.materials || {}) };
    state.unlockedRecipes = Array.isArray(saved.unlockedRecipes) ? saved.unlockedRecipes : [];
    state.unlockedDolls = Array.isArray(saved.unlockedDolls) ? saved.unlockedDolls : [];
    state.targetDollId = saved.targetDollId || null;
    state.showcaseDollId = saved.showcaseDollId || null;
    return true;
  } catch (e) {
    console.warn("セーブ読み込みエラー:", e);
    return false;
  }
}

async function initGame() {
  const state = window.App.gameState;

  try {
    const [configRes, flowersRes] = await Promise.all([
      fetch("./data.json?v=47"),
      fetch("./flowers.json?v=47")
    ]);
    if (!configRes.ok || !flowersRes.ok) {
      throw new Error("JSONの読み込みに失敗しました");
    }
    state.config = await configRes.json();
    const flowersData = await flowersRes.json();
    buildDollCatalog(flowersData);
  } catch (err) {
    console.error("データ読み込みエラー:", err);
    return;
  }

  const loaded = loadGameData();
  if (!loaded) {
    state.gold = state.config.initialStatus.gold;
    state.tickets = 0;
    state.materials = { ...state.config.initialStatus.materials };
    state.unlockedRecipes = [];
    state.unlockedDolls = [];
    state.targetDollId = null;
    state.showcaseDollId = null;
  }

  document.getElementById("game-title").textContent = state.config.gameTitle;
  const subEl2 = document.getElementById("game-subtitle"); if (subEl2) subEl2.textContent = state.config.gameSubtitle;
  document.getElementById("garden-total").textContent = state.dolls.length;

  renderStatus();
  updateHomeTargetDisplay();
  setupNavigation();
  setupWorkshopControls();
  if (typeof window.setupGardenControls === "function") {
    window.setupGardenControls();
  }
  if (typeof window.setupPuzzleControls === "function") {
    window.setupPuzzleControls();
  }

  document.getElementById("btn-reset-save").addEventListener("click", () => {
    if (confirm("セーブデータを初期化して最初からやり直しますか？")) {
      localStorage.removeItem(SAVE_STORAGE_KEY);
      location.reload();
    }
  });
}

function buildDollCatalog(flowersData) {
  const state = window.App.gameState;
  const presets = state.config.seasonPresets;
  const catalog = [];

  Object.entries(flowersData).forEach(([season, list]) => {
    const preset = presets[season] || { icon: "❀", baseCost: 2000, baseReq: 20, tierStep: 2 };
    list.forEach((flower, idx) => {
      const tier = Math.floor(idx / 10);
      const base = preset.baseReq + tier * preset.tierStep;

      catalog.push({
        id: `${season}_${idx}`,
        season,
        icon: preset.icon,
        name: flower["名前"],
        kana: flower["ふりがな"],
        cost: preset.baseCost + tier * 4200,
        requirements: {
          frame: base,
          skin: Math.round(base * 0.8),
          parts: Math.round(base * 1.15),
          accessory: Math.round(base * 0.7),
          dress: Math.round(base * 0.6)
        }
      });
    });
  });

  state.dolls = catalog;
}

function renderStatus() {
  const state = window.App.gameState;
  document.getElementById("status-gold").textContent = state.gold.toLocaleString();
  const ticketEl = document.getElementById("status-tickets");
  if (ticketEl) ticketEl.textContent = (state.tickets || 0).toLocaleString();

  const container = document.getElementById("status-materials");
  container.innerHTML = "";

  const materialDefs = state.config.resources.filter((r) => r.id !== "gold");
  const onBoardSelect = document.getElementById("screen-board-select")?.classList.contains("active") || document.getElementById("screen-puzzle")?.classList.contains("active");
  const targetDoll = onBoardSelect ? window.App.getTargetDoll() : null;
  materialDefs.forEach((mat) => {
    const count = state.materials[mat.id] ?? 0;
    const chip = document.createElement("div");
    chip.className = "mat-chip";
    if (targetDoll) {
      const req = targetDoll.requirements[mat.id] ?? 0;
      chip.innerHTML = `
        <span class="mat-icon">${mat.icon}</span>
        <span class="mat-val" style="color:${count >= req ? "#4ade80" : "#fbbf24"}">${count}/${req}</span>
      `;
    } else {
      return;
    }
    container.appendChild(chip);
  });

  document.getElementById("garden-count").textContent = state.unlockedDolls.length;
  document.getElementById("workshop-progress").textContent =
    `レシピ ${state.unlockedRecipes.length}/${state.dolls.length}`;

  updateAcquireButtonsState();
  saveGameData();
}
window.renderStatus = renderStatus;

function updateAcquireButtonsState() {
  const state = window.App.gameState;
  if (!state.config) return;

  const gachaBtn = document.getElementById("btn-recipe-gacha");
  const selectBtn = document.getElementById("btn-recipe-select");
  if (!gachaBtn || !selectBtn) return;

  const unobtainedCount = state.dolls.length - state.unlockedRecipes.length;
  const gachaCost = state.config.recipeConfig.gachaCost;
  const selectTickets = state.config.recipeConfig.selectTickets || 100;

  gachaBtn.disabled = unobtainedCount <= 0 || state.gold < gachaCost;
  selectBtn.disabled = unobtainedCount <= 0 || (state.tickets || 0) < selectTickets;
}

function updateHomeTargetDisplay() {
  const state = window.App.gameState;
  const target = window.App.getTargetDoll();
  const showcaseDoll = state.dolls.find((d) => d.id === state.showcaseDollId) || null;

  const iconEl = document.getElementById("home-showcase-icon");
  const titleEl = document.getElementById("home-showcase-name");
  const infoEl = document.getElementById("home-target-info");
  const subEl = document.getElementById("home-puzzle-sub");

  // 展示ドール表示は廃止

  // 現在の目標表示は廃止
}
window.updateHomeTargetDisplay = updateHomeTargetDisplay;

function setupNavigation() {
  document.querySelectorAll("[data-target]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetId = btn.getAttribute("data-target");
      switchScreen(targetId);
    });
  });

  document.getElementById("btn-home-puzzle").addEventListener("click", () => {
    switchScreen("screen-board-select");
  });

  document.getElementById("btn-result-boards").addEventListener("click", () => {
    switchScreen("screen-board-select");
  });

  document.getElementById("btn-result-workshop").addEventListener("click", () => {
    switchScreen("screen-workshop");
  });
}

function switchScreen(screenId) {
  document.querySelectorAll(".screen").forEach((sec) => sec.classList.remove("active"));
  setTimeout(() => { if (screenId !== "screen-board-select") renderStatus(); }, 0);
  const target = document.getElementById(screenId);
  if (target) {
    target.classList.add("active");
  }
  if (screenId === "screen-workshop") {
    focusTargetDollInWorkshop();
    renderWorkshopSingle();
    updateAcquireButtonsState();
  } else if (screenId === "screen-garden" && typeof window.renderGardenGrid === "function") {
    window.renderGardenGrid();
  } else if (screenId === "screen-board-select") {
    renderBoardSelect();
    renderStatus();
  } else if (screenId === "screen-puzzle" && typeof window.startNewPuzzle === "function") {
    window.startNewPuzzle(window.selectedBoardIndex || 0);
  } else if (screenId === "screen-home") {
    updateHomeTargetDisplay();
  }
}

/* =========================================
   ドール工房・1体フォーカス台帳 ロジック
   ========================================= */

function getFilteredUnlockedDolls() {
  const state = window.App.gameState;
  const unlockedList = state.dolls.filter((d) => state.unlockedRecipes.includes(d.id));
  return state.selectedSeason === "all"
    ? unlockedList
    : unlockedList.filter((d) => d.season === state.selectedSeason);
}

function focusDollById(dollId) {
  const state = window.App.gameState;
  state.selectedSeason = "all";
  const tabsContainer = document.getElementById("season-tabs");
  tabsContainer.querySelectorAll(".season-tab").forEach((t) => {
    t.classList.toggle("active", t.dataset.season === "all");
  });

  const list = getFilteredUnlockedDolls();
  const idx = list.findIndex((d) => d.id === dollId);
  state.workshopIndex = idx >= 0 ? idx : 0;
}

function focusTargetDollInWorkshop() {
  const state = window.App.gameState;
  if (!state.targetDollId) return;
  const list = getFilteredUnlockedDolls();
  const idx = list.findIndex((d) => d.id === state.targetDollId);
  if (idx >= 0) {
    state.workshopIndex = idx;
  }
}

function setupWorkshopControls() {
  const state = window.App.gameState;

  const tabsContainer = document.getElementById("season-tabs");
  tabsContainer.addEventListener("click", (e) => {
    const tab = e.target.closest(".season-tab");
    if (!tab) return;

    tabsContainer.querySelectorAll(".season-tab").forEach((t) => t.classList.remove("active"));
    tab.classList.add("active");
    state.selectedSeason = tab.dataset.season;
    state.workshopIndex = 0;
    renderWorkshopSingle();
  });

  document.getElementById("btn-recipe-gacha").addEventListener("click", pullRecipeGacha);
  document.getElementById("btn-close-gacha").addEventListener("click", () => {
    document.getElementById("gacha-modal").classList.add("hidden");
  });

  document.getElementById("btn-recipe-select").addEventListener("click", openSelectRecipeModal);
  document.getElementById("btn-close-select").addEventListener("click", () => {
    document.getElementById("select-recipe-modal").classList.add("hidden");
  });
}

function getUnobtainedDolls() {
  const state = window.App.gameState;
  return state.dolls.filter((d) => !state.unlockedRecipes.includes(d.id));
}

function pullRecipeGacha() {
  const state = window.App.gameState;
  const cost = state.config.recipeConfig.gachaCost;
  const unobtained = getUnobtainedDolls();

  if (state.gold < cost || unobtained.length === 0) return;

  state.gold -= cost;
  const wonDoll = unobtained[Math.floor(Math.random() * unobtained.length)];
  state.unlockedRecipes.push(wonDoll.id);

  if (!state.targetDollId) {
    state.targetDollId = wonDoll.id;
  }

  focusDollById(wonDoll.id);
  renderStatus();
  updateHomeTargetDisplay();
  renderWorkshopSingle();

  const bodyEl = document.getElementById("gacha-result-body");
  bodyEl.innerHTML = `
    <div class="gacha-doll-icon">${wonDoll.icon}</div>
    <div class="gacha-doll-meta">${wonDoll.kana}（${wonDoll.season}のドール）</div>
    <div class="gacha-doll-name">${wonDoll.name}</div>
    <div class="gacha-doll-meta">製作費用：🪙 ${wonDoll.cost.toLocaleString()} G</div>
  `;
  document.getElementById("gacha-modal").classList.remove("hidden");
}

function openSelectRecipeModal() {
  const state = window.App.gameState;
  const cost = state.config.recipeConfig.selectTickets || 100;
  const unobtained = getUnobtainedDolls();

  if ((state.tickets || 0) < cost || unobtained.length === 0) return;

  const listEl = document.getElementById("unobtained-recipe-list");
  listEl.innerHTML = "";

  unobtained.forEach((doll) => {
    const row = document.createElement("div");
    row.className = "unobtained-item";
    row.innerHTML = `
      <div class="unobtained-info">
        <span>${doll.icon}</span>
        <div>
          <div class="unobtained-name">${doll.name}</div>
          <div class="unobtained-sub">${doll.kana}・${doll.season} / 製作費 ${doll.cost.toLocaleString()}G</div>
        </div>
      </div>
      <button class="pick-recipe-btn">解放する</button>
    `;

    row.querySelector(".pick-recipe-btn").addEventListener("click", () => {
      if ((state.tickets || 0) < cost) return;
      state.tickets -= cost;
      state.unlockedRecipes.push(doll.id);
      if (!state.targetDollId) {
        state.targetDollId = doll.id;
      }
      focusDollById(doll.id);
      document.getElementById("select-recipe-modal").classList.add("hidden");
      renderStatus();
      updateHomeTargetDisplay();
      renderWorkshopSingle();
    });

    listEl.appendChild(row);
  });

  document.getElementById("select-recipe-modal").classList.remove("hidden");
}

function renderWorkshopSingle() {
  const state = window.App.gameState;
  const stageEl = document.getElementById("workshop-stage") || document.getElementById("workshop-list");
  if (!stageEl) return;
  stageEl.innerHTML = "";

  const filtered = getFilteredUnlockedDolls();
  const hasUnfinished = state.dolls.some(
    (d) => state.unlockedRecipes.includes(d.id) && !state.unlockedDolls.includes(d.id)
  );

  // 設計図が1枚もない開始直後だけ、最初の1枚への案内を出す
  if (state.unlockedRecipes.length === 0) {
    stageEl.innerHTML = `
      <div class="empty-workshop-msg">
        <p>表示できるドール設計図がありません。</p>
        <p>上の「🔮 設計図ガチャ (2,000G)」を回して<br>最初のドールレシピを手に入れましょう！</p>
      </div>
    `;
    return;
  }

  if (!hasUnfinished) {
    const rows = [
      { icon: "🪙", name: "資金", owned: state.gold, unit: "G" },
      ...window.App.MATERIAL_KEYS.map((key) => ({
        icon: window.App.getResourceIcon(key),
        name: window.App.getResourceName(key),
        owned: state.materials[key] || 0,
        unit: "個"
      }))
    ].map((item) => `
        <div class="req-stat-row">
          <div class="req-stat-top">
            <span class="req-stat-label">${item.icon} ${item.name}</span>
            <span class="req-stat-numbers">${item.owned.toLocaleString()} ${item.unit}</span>
          </div>
        </div>`).join("");
    stageEl.innerHTML = `
      <div class="blueprint-sheet">
        <div class="blueprint-hero">
          <div class="blueprint-emblem">❔</div>
          <div class="blueprint-identity">
            <span class="blueprint-season-tag">&nbsp;</span>
            <div class="blueprint-name">&nbsp;</div>
            <span class="blueprint-kana">&nbsp;</span>
          </div>
        </div>
        <div class="blueprint-reqs-box">${rows}</div>
      </div>`;
    return;
  }

  // 未完成の設計図はあるが、選んだ季節にはまだ1枚もない
  if (filtered.length === 0) {
    stageEl.innerHTML = `
      <div class="empty-workshop-msg">
        <p>この季節の設計図はまだありません。</p>
      </div>
    `;
    return;
  }

  if (state.workshopIndex < 0) state.workshopIndex = 0;
  if (state.workshopIndex >= filtered.length) state.workshopIndex = filtered.length - 1;

  const doll = filtered[state.workshopIndex];
  const isCrafted = state.unlockedDolls.includes(doll.id);
  const isTarget = state.targetDollId === doll.id;
  const craftable = window.App.canCraftDoll(doll);

  const statItems = [
    {
      icon: "🪙",
      name: "製作資金",
      owned: state.gold,
      req: doll.cost,
      unit: "G"
    },
    ...window.App.MATERIAL_KEYS.map((key) => ({
      icon: window.App.getResourceIcon(key),
      name: window.App.getResourceName(key),
      owned: state.materials[key] || 0,
      req: doll.requirements[key],
      unit: "個"
    }))
  ];

  const reqRowsHtml = statItems
    .map((item) => {
      const ok = isCrafted || item.owned >= item.req;
      const cls = ok ? "enough" : "short";
      const pct = isCrafted ? 100 : Math.min(100, Math.round((item.owned / item.req) * 100));
      const ownedText = isCrafted ? item.req.toLocaleString() : item.owned.toLocaleString();
      const reqText = item.req.toLocaleString();

      return `
        <div class="req-stat-row">
          <div class="req-stat-top">
            <span class="req-stat-label">${item.icon} ${item.name}</span>
            <span class="req-stat-numbers ${cls}">${ownedText} / ${reqText} ${item.unit}</span>
          </div>
          <div class="req-bar-track">
            <div class="req-bar-fill ${cls}" style="width: ${pct}%"></div>
          </div>
        </div>
      `;
    })
    .join("");

  const actionsHtml = isCrafted
    ? `<button class="crafted-label crafted-btn" id="btn-single-garden">❀ 製作完了（秘密の花園に展示中）→</button>`
    : `
      <div class="blueprint-actions">
        <button class="card-btn target-btn" id="btn-single-target">
          ${isTarget ? "🎯 目標中・パズルへ" : "🎯 目標にして採集"}
        </button>
        <button class="card-btn craft-btn" id="btn-single-craft" ${craftable ? "" : "disabled"}>
          ✨ ドールを製作
        </button>
      </div>
    `;

  const sheet = document.createElement("div");
  sheet.className = "blueprint-sheet";
  if (isTarget && !isCrafted) sheet.classList.add("is-target");
  if (isCrafted) sheet.classList.add("is-crafted");

  sheet.innerHTML = `
    <div class="sheet-nav-bar">
      <button class="nav-arrow-btn" id="btn-prev-doll" ${filtered.length <= 1 ? "disabled" : ""}>◀</button>
      <div class="sheet-page-info">
        <span>設計図 ${state.workshopIndex + 1} / ${filtered.length}</span>
        ${isTarget && !isCrafted ? '<span class="target-ribbon">🎯 現在の目標</span>' : ""}
      </div>
      <button class="nav-arrow-btn" id="btn-next-doll" ${filtered.length <= 1 ? "disabled" : ""}>▶</button>
    </div>

    <div class="blueprint-hero">
      <div class="blueprint-emblem">${doll.icon}</div>
      <div class="blueprint-identity">
        <span class="blueprint-season-tag">${doll.season}の自動人形</span>
        <div class="blueprint-name">${doll.name}</div>
        <span class="blueprint-kana">${doll.kana}</span>
      </div>
    </div>

    <div class="blueprint-reqs-box">
      ${reqRowsHtml}
    </div>

    ${actionsHtml}
  `;

  sheet.querySelector("#btn-prev-doll")?.addEventListener("click", () => {
    state.workshopIndex = (state.workshopIndex - 1 + filtered.length) % filtered.length;
    renderWorkshopSingle();
  });

  sheet.querySelector("#btn-next-doll")?.addEventListener("click", () => {
    state.workshopIndex = (state.workshopIndex + 1) % filtered.length;
    renderWorkshopSingle();
  });

  sheet.querySelector("#btn-single-target")?.addEventListener("click", () => {
    state.targetDollId = doll.id;
    updateHomeTargetDisplay();
    saveGameData();
    switchScreen("screen-board-select");
  });

  sheet.querySelector("#btn-single-garden")?.addEventListener("click", () => {
    if (typeof window.focusGardenSeason === "function") {
      window.focusGardenSeason(doll.season);
    }
    switchScreen("screen-garden");
  });

  sheet.querySelector("#btn-single-craft")?.addEventListener("click", () => {
    craftDoll(doll.id);
  });

  stageEl.appendChild(sheet);
}

function craftDoll(dollId) {
  const state = window.App.gameState;
  const doll = state.dolls.find((d) => d.id === dollId);
  if (!window.App.canCraftDoll(doll)) return;

  state.gold -= doll.cost;
  window.App.MATERIAL_KEYS.forEach((key) => {
    state.materials[key] -= doll.requirements[key];
  });
  state.unlockedDolls.push(doll.id);

  if (state.targetDollId === doll.id) {
    const nextDoll = state.dolls.find(
      (d) => state.unlockedRecipes.includes(d.id) && !state.unlockedDolls.includes(d.id)
    );
    state.targetDollId = nextDoll ? nextDoll.id : null;
  }

  renderStatus();
  updateHomeTargetDisplay();
  renderWorkshopSingle();
}

document.addEventListener("DOMContentLoaded", initGame);

function renderBoardSelect() {
  const grid = document.getElementById("board-select-grid");
  if (!grid || !window.BOARD_DEFS) return;
  grid.innerHTML = "";
  const state = window.App.gameState;
  const targetDoll = window.App.getTargetDoll();
  const shortMats = targetDoll
    ? window.App.MATERIAL_KEYS.filter((k) => (state.materials[k] || 0) < (targetDoll.requirements[k] ?? 0))
    : [];
  const goldShort = targetDoll ? state.gold < targetDoll.cost : false;
  window.BOARD_DEFS.forEach((def, idx) => {
    const icons = def.mats.map((m) => {
      const cls = !targetDoll ? "" : shortMats.includes(m) ? "mat-needed" : "mat-enough";
      return `<span class="${cls}">${window.App.getResourceIcon(m)}</span>`;
    }).join(" ") + (def.gold ? ` <span class="${targetDoll && goldShort ? "mat-needed" : targetDoll ? "mat-enough" : ""}">🪙</span>` : "");
    let mini = "";
    def.map.forEach((row, r) => {
      [...row].forEach((ch, c) => {
        let cls = "mini-cell";
        if (ch === "#") cls += " mini-hole";
        else if (ch === "C" || ch === "D") cls += " mini-crate";
        else if (ch === "F") cls += " mini-frozen";
        else if (ch === "X") cls += " mini-flip";
        if ((def.vWalls || []).includes(`${r},${c}`)) cls += " mini-wall-r";
        if ((def.hWalls || []).includes(`${r},${c}`)) cls += " mini-wall-b";
        mini += `<span class="${cls}"></span>`;
      });
    });
    const card = document.createElement("button");
    const suppliesNeeded = def.mats.some((m) => shortMats.includes(m)) || (def.gold && goldShort);
    const anythingShort = shortMats.length > 0 || goldShort;
    card.className = "board-card" + (targetDoll && anythingShort ? (suppliesNeeded ? " board-needed" : " board-unneeded") : "");
    card.innerHTML = `<div class="board-card-icons">${icons} 🌿</div><div class="mini-board">${mini}</div><div class="board-card-gimmick">【${def.gimmick}】</div><div class="board-card-desc">${def.desc}</div><div class="board-card-desc">🎫 クリア条件：${def.cond?.label || ""}（+5枚）</div>`;
    card.addEventListener("click", () => {
      window.selectedBoardIndex = idx;
      switchScreen("screen-puzzle");
    });
    grid.appendChild(card);
  });
}
