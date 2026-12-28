/**
 * 秘密の花園（カリフの宮廷庭園・回遊システム） (garden.js)
 */
(function () {
  const SEASON_THEMES = {
    春: { className: "season-spring", title: "✦ 春の薔薇と桃の離宮 ✦", petal: "🌸" },
    夏: { className: "season-summer", title: "✦ 夏の瑠璃と翡翠の離宮 ✦", petal: "🍃" },
    秋: { className: "season-autumn", title: "✦ 秋の琥珀と柘榴の離宮 ✦", petal: "🍁" },
    冬: { className: "season-winter", title: "✦ 冬の銀月と白檀の離宮 ✦", petal: "❄️" }
  };

  const WHISPER_LINES = [
    "今宵の月光は甘く香りますね…",
    "泉の水音が心地よいですわ",
    "あなた様のお越しをお待ちしておりました",
    "歯車の鼓動が、花びらのように舞います",
    "この離宮の風はいつも穏やかですの"
  ];

  let selectedGardenSeason = "春";
  let inspectingDollId = null;
  let roamTimerId = null;
  let roamingEntities = [];

  function setupGardenControls() {
    const tabsContainer = document.getElementById("garden-season-tabs");
    if (tabsContainer) {
      tabsContainer.addEventListener("click", (e) => {
        const tab = e.target.closest(".season-tab");
        if (!tab) return;

        tabsContainer.querySelectorAll(".season-tab").forEach((t) => t.classList.remove("active"));
        tab.classList.add("active");
        selectedGardenSeason = tab.dataset.season;
        renderGardenGrid();
      });
    }

    document.getElementById("palace-fountain").addEventListener("click", openZukan);
    document.getElementById("btn-close-zukan").addEventListener("click", () => {
      document.getElementById("garden-zukan-modal").classList.add("hidden");
    });

    document.getElementById("btn-close-garden-detail").addEventListener("click", () => {
      document.getElementById("garden-detail-modal").classList.add("hidden");
    });

    document.getElementById("btn-set-showcase").addEventListener("click", () => {
      if (!inspectingDollId) return;
      window.App.gameState.showcaseDollId = inspectingDollId;
      if (typeof window.saveGameData === "function") window.saveGameData();
      if (typeof window.updateHomeTargetDisplay === "function") window.updateHomeTargetDisplay();
      document.getElementById("garden-detail-modal").classList.add("hidden");
      renderGardenGrid();
    });
  }

  function stopRoamingLoop() {
    if (roamTimerId) {
      clearInterval(roamTimerId);
      roamTimerId = null;
    }
  }

  function renderPetals(petalChar) {
    const layer = document.getElementById("palace-petals-layer");
    if (!layer) return;
    layer.innerHTML = "";

    for (let i = 0; i < 9; i++) {
      const p = document.createElement("span");
      p.className = "floating-petal";
      p.textContent = petalChar;
      p.style.left = `${8 + Math.random() * 84}%`;
      p.style.animationDuration = `${6 + Math.random() * 6}s`;
      p.style.animationDelay = `${-Math.random() * 8}s`;
      layer.appendChild(p);
    }
  }

  // 中央の泉を避けつつ庭園内のランダムな散策座標（%）を返す
  function pickGardenWaypoint() {
    for (let i = 0; i < 15; i++) {
      const x = 14 + Math.random() * 72;
      const y = 16 + Math.random() * 72;
      const distFromCenter = Math.hypot(x - 50, y - 46);
      if (distFromCenter > 19) {
        return { x, y };
      }
    }
    return { x: 22, y: 72 };
  }

  function renderGardenGrid() {
    stopRoamingLoop();
    const state = window.App.gameState;
    const theme = SEASON_THEMES[selectedGardenSeason] || SEASON_THEMES["春"];

    document.getElementById("garden-badge-progress").textContent =
      `展示 ${state.unlockedDolls.length}/${state.dolls.length}`;

    // 宮廷ステージの季節雰囲気を切り替え
    const stageEl = document.getElementById("harem-palace-stage");
    stageEl.className = `harem-palace-stage ${theme.className}`;
    document.getElementById("palace-wing-title").textContent = theme.title;
    renderPetals(theme.petal);

    // 選択された季節のドール一覧
    const seasonDolls = state.dolls.filter((d) => d.season === selectedGardenSeason);
    const unlockedInSeason = seasonDolls.filter((d) => state.unlockedDolls.includes(d.id));

    const emptyNote = document.getElementById("garden-empty-note");
    if (unlockedInSeason.length === 0) {
      emptyNote.classList.remove("hidden");
    } else {
      emptyNote.classList.add("hidden");
    }

    // 回遊レイヤーに完成ドールを配置
    const roamLayer = document.getElementById("roaming-dolls-layer");
    roamLayer.innerHTML = "";
    roamingEntities = [];

    unlockedInSeason.forEach((doll) => {
      const pos = pickGardenWaypoint();
      const isShowcase = state.showcaseDollId === doll.id;

      const el = document.createElement("div");
      el.className = "roaming-doll";
      if (isShowcase) el.classList.add("is-showcase");
      el.style.left = `${pos.x}%`;
      el.style.top = `${pos.y}%`;

      el.innerHTML = `
        <div class="doll-avatar-orb">${doll.icon}</div>
        <div class="doll-floor-shadow"></div>
        <div class="doll-name-tag">${isShowcase ? "👑 " : ""}${doll.name}</div>
      `;

      const entity = {
        doll,
        el,
        x: pos.x,
        y: pos.y,
        pausedUntil: 0
      };

      // タップで立ち止まって囁きを表示（2回目タップで詳細カード表示）
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        const now = Date.now();
        if (entity.pausedUntil > now) {
          openDollDetail(doll);
          return;
        }
        entity.pausedUntil = now + 4500;
        el.classList.remove("walking");
        el.classList.add("paused");
        showDollWhisper(el, doll);
      });

      roamLayer.appendChild(el);
      roamingEntities.push(entity);
    });

    // 気ままな散策タイマー開始
    if (roamingEntities.length > 0) {
      roamTimerId = setInterval(stepRoamingDolls, 2400);
      setTimeout(stepRoamingDolls, 300);
    }

  }

  function stepRoamingDolls() {
    // 花園画面が非表示になったらループ停止
    const gardenScreen = document.getElementById("screen-garden");
    if (!gardenScreen || !gardenScreen.classList.contains("active")) {
      stopRoamingLoop();
      return;
    }

    const now = Date.now();
    roamingEntities.forEach((ent) => {
      if (ent.pausedUntil > now) return;
      ent.el.classList.remove("paused");

      // 70%の確率で気ままに別の場所へ散歩、30%はその場で佇む
      if (Math.random() < 0.7) {
        const next = pickGardenWaypoint();
        ent.x = next.x;
        ent.y = next.y;
        ent.el.classList.add("walking");
        ent.el.style.left = `${next.x}%`;
        ent.el.style.top = `${next.y}%`;
        setTimeout(() => {
          ent.el.classList.remove("walking");
        }, 3600);
      } else {
        ent.el.classList.remove("walking");
      }
    });
  }

  function showDollWhisper(dollEl, doll) {
    dollEl.querySelector(".doll-whisper-bubble")?.remove();
    const line = WHISPER_LINES[Math.floor(Math.random() * WHISPER_LINES.length)];
    const bubble = document.createElement("div");
    bubble.className = "doll-whisper-bubble";
    bubble.textContent = `「${line}」`;
    dollEl.appendChild(bubble);

    setTimeout(() => {
      bubble.remove();
      dollEl.classList.remove("paused");
    }, 3800);
  }

  function openZukan() {
    const state = window.App.gameState;
    document.getElementById("zukan-title").textContent =
      `📖 ${selectedGardenSeason}のドール図鑑（${state.unlockedDolls.filter((id) => state.dolls.find((d) => d.id === id)?.season === selectedGardenSeason).length}/25）`;
    const grid = document.getElementById("zukan-grid");
    grid.innerHTML = "";
    state.dolls.filter((d) => d.season === selectedGardenSeason).forEach((doll) => {
      const unlocked = state.unlockedDolls.includes(doll.id);
      const cell = document.createElement("button");
      cell.className = unlocked ? "zukan-cell" : "zukan-cell locked";
      if (unlocked) {
        cell.innerHTML = `<span class="zukan-icon">${doll.icon}</span><span>${doll.name}</span>`;
        cell.addEventListener("click", () => {
          document.getElementById("garden-zukan-modal").classList.add("hidden");
          openDollDetail(doll);
        });
      } else {
        const hasRecipe = state.unlockedRecipes.includes(doll.id);
        cell.innerHTML = `<span class="zukan-icon">${hasRecipe ? "🔒" : "？"}</span><span>${hasRecipe ? doll.name : "未発見"}</span>`;
      }
      grid.appendChild(cell);
    });
    document.getElementById("garden-zukan-modal").classList.remove("hidden");
  }

  function openDollDetail(doll) {
    inspectingDollId = doll.id;
    const state = window.App.gameState;

    document.getElementById("detail-season-tag").textContent = `${doll.icon} ${doll.season}の離宮`;
    document.getElementById("detail-doll-icon").textContent = doll.icon;
    document.getElementById("detail-doll-kana").textContent = doll.kana;
    document.getElementById("detail-doll-name").textContent = doll.name;
    document.getElementById("detail-doll-desc").textContent =
      `「${doll.name}（${doll.kana}）」の精髄を宿した${doll.season}の自動人形。月明かりの宮廷庭園を気ままに散策し、甘く妖しい芳香を振りまいています。`;

    const showcaseBtn = document.getElementById("btn-set-showcase");
    if (state.showcaseDollId === doll.id) {
      showcaseBtn.textContent = "👑 現在ホーム画面に展示中";
      showcaseBtn.disabled = true;
    } else {
      showcaseBtn.textContent = "🌟 ホーム画面に飾る";
      showcaseBtn.disabled = false;
    }

    document.getElementById("garden-detail-modal").classList.remove("hidden");
  }

  // 指定した季節の離宮を開く（工房の製作完了ボタンから遷移する時に使う）
  function focusGardenSeason(season) {
    if (!SEASON_THEMES[season]) return;
    selectedGardenSeason = season;
    const tabsContainer = document.getElementById("garden-season-tabs");
    if (tabsContainer) {
      tabsContainer.querySelectorAll(".season-tab").forEach((t) => {
        t.classList.toggle("active", t.dataset.season === season);
      });
    }
  }

  window.setupGardenControls = setupGardenControls;
  window.renderGardenGrid = renderGardenGrid;
  window.focusGardenSeason = focusGardenSeason;
})();
