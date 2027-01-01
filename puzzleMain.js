/**
 * パズル進行・コンボ処理・演出・目標達成判定 (puzzleMain.js)
 */
(function () {
  class FloweroidPuzzleGame extends window.FloweroidPuzzleBoard {
    constructor() {
      super();
      this.initGridBackground();
      this.bindEvents();
    }

    startNewStage(boardIndex = this.boardIndex || 0) {
      this.boardIndex = boardIndex;
      const def = window.BOARD_DEFS[boardIndex] || window.BOARD_DEFS[0];
      this.boardDef = def;
      this.holes = new Set();
      this.vWalls = new Set(def.vWalls || []);
      this.hWalls = new Set(def.hWalls || []);
      this.wrap = Boolean(def.wrap);
      const cfg = window.App.gameState.config?.puzzleConfig || {};
      this.moves = cfg.maxMoves || 25;
      this.combo = 0;
      this.isBusy = false;
      this.stageCleared = false;
      this.selectedCell = null;
      this.lastSwappedCells = [];
      this.sessionLoot = { gold: 0, frame: 0, skin: 0, parts: 0, accessory: 0, dress: 0 };
      this.sessionTickets = 0;
      this.condAwarded = false;
      this.stats = { cratesBroken: 0, thawed: 0, maxCombo: 0, flipMatch: false, wrapMatch: false, specials: 0 };
      this.boardDef = def;

      this.stageMaterials = [...def.mats];
      window.PuzzleDefs.TILE_TYPES = [...this.stageMaterials, "leaf", ...(def.gold ? ["gold"] : [])];

      this.resultModal.classList.add("hidden");
      this.tileLayer.innerHTML = "";
      this.fxLayer.innerHTML = "";

      this.grid = Array.from({ length: this.rows }, () => Array(this.cols).fill(null));
      for (let r = 0; r < this.rows; r++) {
        for (let c = 0; c < this.cols; c++) {
          const cell = def.map[r][c];
          if (cell === "#") { this.holes.add(`${r},${c}`); continue; }
          if (cell === "C" || cell === "D") {
            const crate = this.createTileObject("crate", r, c, r);
            crate.hp = cell === "D" ? 2 : 1;
            crate.el.innerHTML = `<span>${cell === "D" ? "🧱" : "📦"}</span>`;
            crate.el.classList.add("crate-tile");
            this.grid[r][c] = crate;
            continue;
          }
          const forbidden = new Set();
          if (c >= 2 && this.grid[r][c - 1]?.type && this.grid[r][c - 1].type === this.grid[r][c - 2]?.type) forbidden.add(this.grid[r][c - 1].type);
          if (r >= 2 && this.grid[r - 1][c]?.type && this.grid[r - 1][c].type === this.grid[r - 2][c]?.type) forbidden.add(this.grid[r - 1][c].type);
          const type = this.getRandomTileType(forbidden);
          const tile = this.createTileObject(type, r, c, r);
          if (cell === "F") { tile.frozen = true; tile.el.classList.add("frozen-tile"); }
          if (cell === "X") { tile.flip = true; tile.flipMat = type === "leaf" ? this.stageMaterials[0] : type; tile.el.classList.add("flip-tile"); }
          this.grid[r][c] = tile;
        }
      }
      this.totalCrates = def.map.join("").split("").filter((ch) => ch === "C" || ch === "D").length;
      this.totalFrozen = def.map.join("").split("").filter((ch) => ch === "F").length;
      this.renderBoardDecor();

      this.ensurePlayableBoard();
      this.updateHUD();
      this.renderGoalPanel();
      this.renderSessionLoot();
      const icons = this.stageMaterials.map((m) => window.App.getResourceIcon(m)).join(" ");
      this.showCutin(`${icons} ＋ 🌿${def.gold ? " 🪙" : ""}【${def.gimmick}】`, "#a7f3d0");
    }

    renderBoardDecor() {
      this.fxLayer.querySelectorAll(".wall-overlay").forEach((el) => el.remove());
      const mkWall = (r, c, vertical) => {
        const el = document.createElement("div");
        el.className = "wall-overlay";
        const span = 100 / this.cols;
        if (vertical) {
          el.style.left = `calc(${(c + 1) * span}% - 3px)`;
          el.style.top = `${r * span}%`;
          el.style.width = "6px";
          el.style.height = `${span}%`;
        } else {
          el.style.left = `${c * span}%`;
          el.style.top = `calc(${(r + 1) * span}% - 3px)`;
          el.style.width = `${span}%`;
          el.style.height = "6px";
        }
        this.fxLayer.appendChild(el);
      };
      this.vWalls.forEach((k) => { const [r, c] = k.split(",").map(Number); mkWall(r, c, true); });
      this.hWalls.forEach((k) => { const [r, c] = k.split(",").map(Number); mkWall(r, c, false); });
      const cells = this.gridBg.children;
      for (let r = 0; r < this.rows; r++) {
        for (let c = 0; c < this.cols; c++) {
          const el = cells[r * this.cols + c];
          if (!el) continue;
          el.classList.toggle("hole-cell", this.holes.has(`${r},${c}`));
          el.classList.toggle("wall-right", this.vWalls.has(`${r},${c}`));
          el.classList.toggle("wall-bottom", this.hWalls.has(`${r},${c}`));
        }
      }
    }

    flipAllTiles() {
      for (let r = 0; r < this.rows; r++) {
        for (let c = 0; c < this.cols; c++) {
          const t = this.grid[r][c];
          if (!t?.flip || t.specialId) continue;
          t.type = t.type === "leaf" ? t.flipMat : "leaf";
          t.el.dataset.type = t.type;
          t.el.innerHTML = `<span>${window.App.getResourceIcon(t.type)}</span>`;
        }
      }
    }

    bindEvents() {
      this.boardContainer.addEventListener("pointerdown", (e) => {
        if (this.isBusy || this.moves <= 0 || this.stageCleared) return;
        const cell = this.getCellFromEvent(e);
        if (!cell) return;
        this.dragStart = { x: e.clientX, y: e.clientY, cell, swiped: false };
      });

      this.boardContainer.addEventListener("pointermove", (e) => {
        if (!this.dragStart || this.dragStart.swiped || this.isBusy) return;
        const dx = e.clientX - this.dragStart.x;
        const dy = e.clientY - this.dragStart.y;
        if (Math.abs(dx) > 20 || Math.abs(dy) > 20) {
          this.dragStart.swiped = true;
          const origin = this.dragStart.cell;
          let targetR = origin.r;
          let targetC = origin.c;
          if (Math.abs(dx) > Math.abs(dy)) targetC += dx > 0 ? 1 : -1;
          else targetR += dy > 0 ? 1 : -1;

          this.clearSelection();
          if (this.isValidCell(targetR, targetC)) {
            this.attemptSwap(origin, { r: targetR, c: targetC });
          }
        }
      });

      window.addEventListener("pointerup", () => {
        if (!this.dragStart) return;
        const { cell, swiped } = this.dragStart;
        this.dragStart = null;
        if (!swiped && !this.isBusy && this.moves > 0 && !this.stageCleared) {
          this.handleCellTap(cell);
        }
      });

      document.getElementById("btn-retry-puzzle").addEventListener("click", () => {
        this.startNewStage();
      });
    }

    async handleCellTap(cell) {
      const tapped = this.grid[cell.r]?.[cell.c];
      if (!tapped || tapped.type === "crate" || tapped.frozen) return;
      const specDefs = window.PuzzleDefs.SPECIAL_DEFS;

      if (this.selectedCell) {
        if (this.selectedCell.r === cell.r && this.selectedCell.c === cell.c) {
          if (tapped.specialId && specDefs[tapped.specialId]?.tapActivatable) {
            this.clearSelection();
            await this.activateSingleSpecialByTap(cell.r, cell.c);
          } else {
            this.clearSelection();
          }
          return;
        } else if (this.isAdjacent(this.selectedCell, cell)) {
          const from = { ...this.selectedCell };
          this.clearSelection();
          await this.attemptSwap(from, cell);
          return;
        }
      }

      if (tapped.specialId && specDefs[tapped.specialId]?.tapActivatable) {
        this.clearSelection();
        await this.activateSingleSpecialByTap(cell.r, cell.c);
        return;
      }

      this.selectCell(cell.r, cell.c);
    }

    async activateSingleSpecialByTap(r, c) {
      try {
        await this.activateSingleSpecialByTapInner(r, c);
      } catch (err) {
        console.error(err);
        this.showCutin(`エラー: ${err.message}`, "#f87171");
        await this.applyGravityAndRefill();
      } finally {
        this.isBusy = false;
      }
    }

    async activateSingleSpecialByTapInner(r, c) {
      const tile = this.grid[r]?.[c];
      if (!tile || !tile.specialId) return;

      this.isBusy = true;
      this.moves = Math.max(0, this.moves - 1);
      this.combo = 1;
      this.updateHUD();

      await this.triggerSpecialActivationsAndCascade([
        { r, c, specialId: tile.specialId, swappedWithType: null }
      ]);

      await this.finishTurnCheck();
      this.isBusy = false;
    }

    async attemptSwap(posA, posB) {
      try {
        await this.attemptSwapInner(posA, posB);
      } catch (err) {
        console.error(err);
        this.showCutin(`エラー: ${err.message}`, "#f87171");
        await this.applyGravityAndRefill();
      } finally {
        this.isBusy = false;
      }
    }

    async attemptSwapInner(posA, posB) {
      if (!this.canSwap(posA, posB)) return;
      this.isBusy = true;

      const beforeA = this.grid[posA.r][posA.c];
      const beforeB = this.grid[posB.r][posB.c];
      const isSpecA = Boolean(beforeA?.specialId);
      const isSpecB = Boolean(beforeB?.specialId);

      this.swapTilesInGrid(posA, posB);
      await this.sleep(this.timings.swap);

      const movedA = this.grid[posB.r][posB.c];
      const movedB = this.grid[posA.r][posA.c];

      if (isSpecA && isSpecB) {
        this.moves = Math.max(0, this.moves - 1);
        this.combo = 1;
        this.updateHUD();
        await this.executeSpecialPairCombo(
          { r: posB.r, c: posB.c, tile: movedA },
          { r: posA.r, c: posA.c, tile: movedB }
        );
        await this.finishTurnCheck();
        this.isBusy = false;
        return;
      }

      if (isSpecA || isSpecB) {
        this.moves = Math.max(0, this.moves - 1);
        this.combo = 1;
        this.updateHUD();

        const triggers = [];
        if (movedA?.specialId) {
          triggers.push({ r: posB.r, c: posB.c, specialId: movedA.specialId, swappedWithType: movedB?.type || null });
        }
        if (movedB?.specialId) {
          triggers.push({ r: posA.r, c: posA.c, specialId: movedB.specialId, swappedWithType: movedA?.type || null });
        }
        const simMatches = this.findAllMatches();
        await this.triggerSpecialActivationsAndCascade(triggers, simMatches);
        await this.finishTurnCheck();
        this.isBusy = false;
        return;
      }

      const matchData = this.findAllMatches();
      if (matchData.cells.length === 0) {
        this.swapTilesInGrid(posA, posB);
        await this.sleep(this.timings.swap);
        this.isBusy = false;
        return;
      }

      this.lastSwappedCells = [posA, posB];
      this.moves = Math.max(0, this.moves - 1);
      this.combo = 0;
      this.updateHUD();

      await this.resolveCascadeLoop(matchData);
      this.lastSwappedCells = [];

      await this.finishTurnCheck();
      this.isBusy = false;
    }

    async triggerSpecialActivationsAndCascade(initialTriggers, simMatches = { cells: [], groups: [] }) {
      const destroySet = new Set();
      const visuals = [];
      const queue = [...initialTriggers];
      const activated = new Set();

      for (const cell of simMatches.cells) {
        const k = `${cell.r},${cell.c}`;
        destroySet.add(k);
        const t = this.grid[cell.r]?.[cell.c];
        if (t?.specialId && !activated.has(k)) {
          queue.push({ r: cell.r, c: cell.c, specialId: t.specialId, swappedWithType: null });
        }
      }

      while (queue.length > 0) {
        const curr = queue.shift();
        const k = `${curr.r},${curr.c}`;
        if (activated.has(k)) continue;
        activated.add(k);
        destroySet.add(k);

        const origin = this.grid[curr.r]?.[curr.c];
        if (origin) origin.el.classList.add("skill-activating");

        const eff = this.computeSingleSkillEffect(curr, destroySet);
        visuals.push(eff);

        for (const t of eff.targets) {
          const tk = `${t.r},${t.c}`;
          const targetTile = this.grid[t.r]?.[t.c];
          if (targetTile?.specialId === "mega_6") continue; // 稲妻は効果で発動・破壊されない
          destroySet.add(tk);
          if (curr.specialId === "mega_6") continue; // 稲妻の範囲外連鎖なし
          if (targetTile?.specialId && !activated.has(tk)) {
            queue.push({ r: t.r, c: t.c, specialId: targetTile.specialId, swappedWithType: null });
          }
        }
      }

      this.awardTickets(activated.size);
      this.playSkillEffects(visuals, true);
      await this.sleep(220);

      for (const k of destroySet) {
        const [r, c] = k.split(",").map(Number);
        const tile = this.grid[r]?.[c];
        if (!tile) continue;
        if (!tile.el.classList.contains("skill-activating")) tile.el.classList.add("matched");
        this.spawnSparkles(r, c);
      }

      await this.sleep(this.timings.matchPop);

      this.crateHits = new Set();
      for (const k of destroySet) {
        const [r, c] = k.split(",").map(Number);
        this.collectAndRemoveTile(r, c);
      }

      await this.applyGravityAndRefill();
      const nextMatches = this.findAllMatches();
      if (nextMatches.cells.length > 0) {
        await this.resolveCascadeLoop(nextMatches);
      }
    }

    async executeSpecialPairCombo(primary, secondary) {
      const specDefs = window.PuzzleDefs.SPECIAL_DEFS;
      const rank1 = specDefs[primary.tile.specialId]?.rank;
      const rank2 = specDefs[secondary.tile.specialId]?.rank;
      const ranks = [rank1, rank2];

      const destroySet = new Set();
      const preserved = new Set();
      const queue = [];
      const activated = new Set([`${primary.r},${primary.c}`, `${secondary.r},${secondary.c}`]);

      let title = "SPECIAL COMBO!";
      let color = "#fbbf24";
      let rectBounds = null;
      const beams = [];

      const addDestroy = (r, c, chain = true) => {
        if (!this.isValidCell(r, c) || !this.grid[r][c]) return;
        const k = `${r},${c}`;
        if (preserved.has(k)) return;
        const t = this.grid[r][c];
        if (t?.specialId === "mega_6" && !activated.has(k)) return; // 稲妻はマージ以外で発動・破壊されない
        destroySet.add(k);
        if (chain && t?.specialId && !activated.has(k)) {
          queue.push({ r, c, specialId: t.specialId, swappedWithType: null });
        }
      };

      const collectRect = () => {
        const startR = Math.max(0, Math.min(primary.r, secondary.r) - 2);
        const endR = Math.min(this.rows - 1, Math.max(primary.r, secondary.r) + 2);
        const startC = Math.max(0, Math.min(primary.c, secondary.c) - 2);
        const endC = Math.min(this.cols - 1, Math.max(primary.c, secondary.c) + 2);
        rectBounds = { startR, endR, startC, endC };
        for (let r = startR; r <= endR; r++) {
          for (let c = startC; c <= endC; c++) addDestroy(r, c);
        }
      };

      if (rank1 === "A" && rank2 === "A") {
        title = "GRAND ALL CLEAR!";
        color = "#fb7185";
        for (let r = 0; r < this.rows; r++) {
          for (let c = 0; c < this.cols; c++) addDestroy(r, c);
        }
      } else if (ranks.includes("A")) {
        title = "2種資源全採集！";
        color = "#f43f5e";
        addDestroy(primary.r, primary.c);
        addDestroy(secondary.r, secondary.c);
        const types = [...window.PuzzleDefs.TILE_TYPES].sort(() => Math.random() - 0.5).slice(0, 2);
        for (let r = 0; r < this.rows; r++) {
          for (let c = 0; c < this.cols; c++) {
            if (types.includes(this.grid[r][c]?.type) && !this.grid[r][c]?.specialId) addDestroy(r, c, false);
          }
        }
      } else if (rank1 === "J" && rank2 === "J") {
        title = "MEGA BLAST!";
        color = "#38bdf8";
        collectRect();
      } else if (ranks.includes("J") && (ranks.includes("Q") || ranks.includes("K"))) {
        const qOrK = rank1 === "Q" || rank1 === "K" ? primary : secondary;
        activated.delete(`${qOrK.r},${qOrK.c}`);
        queue.push({ r: qOrK.r, c: qOrK.c, specialId: qOrK.tile.specialId, swappedWithType: null });
        title = "MEGA BLAST & ARROW!";
        color = "#fbbf24";
        collectRect();
      } else if (rank1 === "Q" && rank2 === "Q") {
        title = "縦3列一掃！";
        color = "#fbbf24";
        for (let dc = -1; dc <= 1; dc++) {
          const col = primary.c + dc;
          if (col >= 0 && col < this.cols) {
            beams.push({ type: "vertical", index: col, styleClass: "" });
            for (let r = 0; r < this.rows; r++) addDestroy(r, col);
          }
        }
        addDestroy(secondary.r, secondary.c);
      } else if (rank1 === "K" && rank2 === "K") {
        title = "横3行一掃！";
        color = "#c084fc";
        for (let dr = -1; dr <= 1; dr++) {
          const row = primary.r + dr;
          if (row >= 0 && row < this.rows) {
            beams.push({ type: "horizontal", index: row, styleClass: "king" });
            for (let c = 0; c < this.cols; c++) addDestroy(row, c);
          }
        }
        addDestroy(secondary.r, secondary.c);
      } else {
        title = "ROYAL CROSS!";
        color = "#f59e0b";
        Array.from(new Set([primary.c, secondary.c])).forEach((col) => {
          beams.push({ type: "vertical", index: col, styleClass: "" });
          for (let r = 0; r < this.rows; r++) addDestroy(r, col);
        });
        Array.from(new Set([primary.r, secondary.r])).forEach((row) => {
          beams.push({ type: "horizontal", index: row, styleClass: "king" });
          for (let c = 0; c < this.cols; c++) addDestroy(row, c);
        });
      }

      [primary, secondary].forEach((node) => {
        if (!preserved.has(`${node.r},${node.c}`)) node.tile.el.classList.add("skill-activating");
      });

      const visuals = [];
      while (queue.length > 0) {
        const trig = queue.shift();
        const k = `${trig.r},${trig.c}`;
        if (activated.has(k) || preserved.has(k)) continue;
        activated.add(k);
        destroySet.add(k);
        const eff = this.computeSingleSkillEffect(trig, destroySet);
        visuals.push(eff);
        eff.targets.forEach((t) => {
          const tk = `${t.r},${t.c}`;
          if (preserved.has(tk)) return;
          const tt = this.grid[t.r]?.[t.c];
          if (tt?.specialId === "mega_6" && !activated.has(tk)) return;
          destroySet.add(tk);
          if (tt?.specialId && !activated.has(tk)) {
            queue.push({ r: t.r, c: t.c, specialId: tt.specialId, swappedWithType: null });
          }
        });
      }

      this.awardTickets(activated.size);
      this.showCutin(title, color);
      this.renderComboBeamsAndZone(beams, rectBounds, destroySet, preserved);
      if (visuals.length > 0) this.playSkillEffects(visuals, false);

      await this.sleep(260);

      for (const k of destroySet) {
        if (preserved.has(k)) continue;
        const [r, c] = k.split(",").map(Number);
        const tile = this.grid[r]?.[c];
        if (tile) {
          tile.el.classList.add("matched");
          this.spawnSparkles(r, c);
        }
      }

      await this.sleep(this.timings.matchPop);

      this.crateHits = new Set();
      for (const k of destroySet) {
        if (preserved.has(k)) continue;
        const [r, c] = k.split(",").map(Number);
        this.collectAndRemoveTile(r, c);
      }

      await this.applyGravityAndRefill();
      const nextMatches = this.findAllMatches();
      if (nextMatches.cells.length > 0) {
        await this.resolveCascadeLoop(nextMatches);
      }
    }

    async resolveCascadeLoop(initialMatchData) {
      const specDefs = window.PuzzleDefs.SPECIAL_DEFS;
      let current = initialMatchData;
      let cascadeGuard = 0;

      while (current.cells.length > 0 && cascadeGuard++ < 60) {
        this.combo++;
        if (this.stats) this.stats.maxCombo = Math.max(this.stats.maxCombo, this.combo);
        this.updateHUD(true);

        const { spawnPlans, protectedKeys } = this.planSpecialSpawns(current.groups);
        const triggers = [];
        const destroySet = new Set();

        for (const { r, c } of current.cells) {
          const k = `${r},${c}`;
          if (!protectedKeys.has(k)) destroySet.add(k);
          const tile = this.grid[r][c];
          if (tile?.specialId) {
            triggers.push({ r, c, specialId: tile.specialId, swappedWithType: null });
          }
        }

        const activated = new Set();
        const visuals = [];
        while (triggers.length > 0) {
          const trig = triggers.shift();
          const k = `${trig.r},${trig.c}`;
          if (activated.has(k)) continue;
          activated.add(k);
          destroySet.add(k);

          const eff = this.computeSingleSkillEffect(trig, destroySet);
          visuals.push(eff);
          for (const t of eff.targets) {
            const tk = `${t.r},${t.c}`;
            if (protectedKeys.has(tk)) continue;
            const tt = this.grid[t.r]?.[t.c];
            if (tt?.specialId === "mega_6") continue; // 稲妻は効果で発動・破壊されない
            destroySet.add(tk);
            if (trig.specialId === "mega_6") continue; // 稲妻の範囲外連鎖なし
            if (tt?.specialId && !activated.has(tk)) {
              triggers.push({ r: t.r, c: t.c, specialId: tt.specialId, swappedWithType: null });
            }
          }
        }

        if (activated.size > 0) this.awardTickets(activated.size);
        if (visuals.length > 0) {
          this.playSkillEffects(visuals, true);
          await this.sleep(190);
        }

        for (const k of destroySet) {
          const [r, c] = k.split(",").map(Number);
          const tile = this.grid[r]?.[c];
          if (tile) {
            tile.el.classList.add("matched");
            this.spawnSparkles(r, c);
          }
        }

        for (const plan of spawnPlans) {
          const spec = specDefs[plan.specialId];
          if (spec) {
            this.spawnSparkles(plan.r, plan.c);
            this.showCutin(`${spec.icon} ${spec.name} 誕生！`, spec.color);
          }
        }

        await this.sleep(this.timings.matchPop);

        let removedCount = 0;
        this.crateHits = new Set();
        for (const k of destroySet) {
          const [r, c] = k.split(",").map(Number);
          if (this.collectAndRemoveTile(r, c)) removedCount++;
        }
        if (removedCount === 0 && spawnPlans.length === 0) break;

        let spawnBonusTotal = 0;
        for (const plan of spawnPlans) {
          const tile = this.grid[plan.r]?.[plan.c];
          if (tile) {
            this.upgradeTileToSpecial(tile, plan.specialId);
            const bonus = window.App.gameState.config?.puzzleConfig?.specialSpawnBonus || 50;
            window.App.gameState.gold += bonus;
            this.sessionLoot.gold += bonus;
            spawnBonusTotal += bonus;
          }
        }
        if (spawnBonusTotal > 0) {
          if (typeof window.renderStatus === "function") window.renderStatus();
          this.renderGoalPanel();
          this.renderSessionLoot();
        }

        this.lastSwappedCells = [];
        await this.applyGravityAndRefill();
        current = this.findAllMatches();
      }
    }

    collectAndRemoveTile(r, c) {
      const tile = this.grid[r]?.[c];
      if (!tile || tile.type === "crate") return false;
      if (tile.frozen) {
        tile.frozen = false;
        if (this.stats) this.stats.thawed++;
        tile.el.classList.remove("frozen-tile");
        tile.el.classList.remove("matched");
        return false;
      }

      const state = window.App.gameState;
      const cfg = state.config?.puzzleConfig || {};
      const comboMul = 1 + Math.max(0, this.combo - 1) * 0.5;
      let earned = tile.type === "gold" ? Math.round((cfg.goldTileValue || 500) * comboMul) : 0;
      if (tile.specialId) earned += cfg.specialClearBonus || 30;
      state.gold += earned;
      this.sessionLoot.gold += earned;
      if (["frame","skin","parts","accessory","dress"].includes(tile.type)) {
        state.materials[tile.type] = (state.materials[tile.type] || 0) + 1;
        this.sessionLoot[tile.type] = (this.sessionLoot[tile.type] || 0) + 1;
      }

      tile.el.remove();
      this.grid[r][c] = null;
      if (!this.crateHits) this.crateHits = new Set();
      for (const [dr, dc] of [[-1,0],[1,0],[0,-1],[0,1]]) {
        const ct = this.grid[r + dr]?.[c + dc];
        const crateKey = `${r + dr},${c + dc}`;
        if (ct?.type === "crate" && !this.crateHits.has(crateKey)) {
          this.crateHits.add(crateKey);
          ct.hp -= 1;
          if (ct.hp <= 0) {
            if (this.stats) this.stats.cratesBroken++;
            ct.el.remove();
            this.grid[r + dr][c + dc] = null;
            state.gold += 100;
            this.sessionLoot.gold += 100;
          } else {
            ct.el.innerHTML = `<span>📦</span>`;
          }
        }
      }

      if (typeof window.renderStatus === "function") window.renderStatus();
      this.renderGoalPanel();
      this.renderSessionLoot();
      return true;
    }

    async ensurePlayableBoard() {
      if (this.findValidMove()) return;
      this.showCutin("SHUFFLE! 盤面再配置", "#f3d078");
      await this.sleep(500);

      const coords = [];
      for (let r = 0; r < this.rows; r++) {
        for (let c = 0; c < this.cols; c++) {
          const t = this.grid[r][c];
          if (t && t.type !== "crate" && !t.frozen) coords.push({ r, c });
        }
      }
      const tiles = coords.map((p) => this.grid[p.r][p.c]);

      for (let attempt = 0; attempt < 40; attempt++) {
        for (let i = tiles.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
        }
        coords.forEach((p, idx) => {
          this.grid[p.r][p.c] = tiles[idx];
        });
        if (this.findAllMatches().cells.length === 0 && this.findValidMove()) break;
      }

      coords.forEach((p) => this.updateTilePosition(this.grid[p.r][p.c], p.r, p.c, false));
      await this.sleep(250);
    }

    checkStageEnd() {
      if (this.checkBoardCondition()) {
        this.stageCleared = true;
        this.showResultModal(true);
        return true;
      }
      // 終了はクリア条件達成か手数切れのみ。目標ドールが製作可能になっても
      // パズルは続けられ、目標パネルに「製作可能！」と出る
      return false;
    }

    async finishTurnCheck() {
      if (this.checkStageEnd()) return;

      // 反転は手の解決の一部。最終手でも反転連鎖まで解決してから終了判定する
      this.flipAllTiles();
      const flipMatches = this.findAllMatches();
      if (flipMatches.cells.length > 0) {
        if (this.stats) this.stats.flipMatch = true;
        this.combo = 0;
        await this.resolveCascadeLoop(flipMatches);
        if (this.checkStageEnd()) return;
      }

      if (this.moves <= 0) {
        this.showResultModal(false);
        return;
      }
      // 空きマス・表示消失タイルがあれば補充してから次へ
      let needsRepair = false;
      for (let r = 0; r < this.rows && !needsRepair; r++) {
        for (let c = 0; c < this.cols; c++) {
          const t = this.grid[r][c];
          if (!this.holes.has(`${r},${c}`) && (!t || !t.el.isConnected)) { needsRepair = true; break; }
        }
      }
      if (needsRepair) {
        await this.applyGravityAndRefill();
        const repairMatches = this.findAllMatches();
        if (repairMatches.cells.length > 0) await this.resolveCascadeLoop(repairMatches);
        if (this.checkStageEnd()) return;
      }
      await this.ensurePlayableBoard();
    }

    playSkillEffects(skills, showCutin = true) {
      const cellSpan = 100 / this.cols;
      skills.forEach((entry, idx) => {
        const { skill, pivot, orientation, targets } = entry;
        if (!skill) return;
        if (showCutin && idx === 0) {
          this.showCutin(`${skill.icon} ${skill.name} 発動！`, skill.color);
        }
        if (orientation === "horizontal") {
          const beam = document.createElement("div");
          beam.className = "skill-beam king";
          beam.style.left = "0%";
          beam.style.width = "100%";
          beam.style.top = `${(pivot.r + 0.25) * cellSpan}%`;
          beam.style.height = `${cellSpan * 0.5}%`;
          this.fxLayer.appendChild(beam);
          setTimeout(() => beam.remove(), 480);
        }
        if (orientation === "vertical") {
          const beam = document.createElement("div");
          beam.className = "skill-beam vertical";
          beam.style.top = "0%";
          beam.style.height = "100%";
          beam.style.left = `${(pivot.c + 0.25) * cellSpan}%`;
          beam.style.width = `${cellSpan * 0.5}%`;
          this.fxLayer.appendChild(beam);
          setTimeout(() => beam.remove(), 480);
        }
        targets?.forEach((t) => {
          const tile = this.grid[t.r]?.[t.c];
          if (tile && !tile.el.classList.contains("skill-activating")) {
            tile.el.classList.add("skill-targeted");
          }
        });
      });
    }

    renderComboBeamsAndZone(beams, rectBounds, destroySet, preserved) {
      const cellSpan = 100 / this.cols;
      if (rectBounds) {
        const zone = document.createElement("div");
        zone.className = "combo-rect-zone";
        zone.style.left = `${rectBounds.startC * cellSpan}%`;
        zone.style.top = `${rectBounds.startR * cellSpan}%`;
        zone.style.width = `${(rectBounds.endC - rectBounds.startC + 1) * cellSpan}%`;
        zone.style.height = `${(rectBounds.endR - rectBounds.startR + 1) * cellSpan}%`;
        this.fxLayer.appendChild(zone);
        setTimeout(() => zone.remove(), 500);
      }
      beams.forEach((b) => {
        const beam = document.createElement("div");
        if (b.type === "horizontal") {
          beam.className = `skill-beam ${b.styleClass || ""}`;
          beam.style.left = "0%";
          beam.style.width = "100%";
          beam.style.top = `${(b.index + 0.2) * cellSpan}%`;
          beam.style.height = `${cellSpan * 0.6}%`;
        } else {
          beam.className = `skill-beam vertical ${b.styleClass || ""}`;
          beam.style.top = "0%";
          beam.style.height = "100%";
          beam.style.left = `${(b.index + 0.2) * cellSpan}%`;
          beam.style.width = `${cellSpan * 0.6}%`;
        }
        this.fxLayer.appendChild(beam);
        setTimeout(() => beam.remove(), 500);
      });
      destroySet.forEach((k) => {
        if (preserved.has(k)) return;
        const [r, c] = k.split(",").map(Number);
        const tile = this.grid[r]?.[c];
        if (tile && !tile.el.classList.contains("skill-activating")) {
          tile.el.classList.add("skill-targeted");
        }
      });
    }

    showCutin(text, color = "#f3d078") {
      const banner = document.createElement("div");
      banner.className = "skill-cutin-banner";
      banner.style.setProperty("--skill-color", color);
      banner.textContent = text;
      this.fxLayer.appendChild(banner);
      setTimeout(() => banner.remove(), 1250);
    }

    spawnSparkles(r, c) {
      const cellSpan = 100 / this.cols;
      const cx = (c + 0.5) * cellSpan;
      const cy = (r + 0.5) * cellSpan;
      for (let i = 0; i < 5; i++) {
        const p = document.createElement("div");
        p.className = "sparkle-particle";
        p.style.left = `${cx}%`;
        p.style.top = `${cy}%`;
        const angle = (Math.PI * 2 * i) / 5 + Math.random() * 0.4;
        const dist = 16 + Math.random() * 14;
        p.style.setProperty("--tx", `${Math.cos(angle) * dist}px`);
        p.style.setProperty("--ty", `${Math.sin(angle) * dist}px`);
        this.fxLayer.appendChild(p);
        setTimeout(() => p.remove(), 550);
      }
    }

    updateHUD(animateCombo = false) {
      document.getElementById("puzzle-moves").textContent = this.moves;
      const comboEl = document.getElementById("combo-indicator");
      comboEl.textContent = `x${Math.max(1, this.combo)}`;
      if (animateCombo && this.combo > 1) {
        comboEl.classList.remove("combo-active");
        void comboEl.offsetWidth;
        comboEl.classList.add("combo-active");
      } else {
        comboEl.classList.remove("combo-active");
      }
    }

    renderGoalPanel() {
      const state = window.App.gameState;
      const panel = document.getElementById("puzzle-goal-panel");
      const titleEl = document.getElementById("goal-doll-title");
      const statusEl = document.getElementById("goal-status-badge");
      const reqGrid = document.getElementById("goal-requirements");

      const target = window.App.getTargetDoll();
      const stageMats = this.stageMaterials || [];
      if (!target) {
        panel.classList.remove("goal-cleared");
        titleEl.textContent = "🎯 フリー採集モード";
        statusEl.textContent = "自由採集";
        statusEl.classList.remove("cleared", "blocked");
        reqGrid.innerHTML = stageMats
          .map((key) => `<div class="goal-chip met">${window.App.getResourceIcon(key)}採集可</div>`)
          .join("") + (this.boardDef?.gold ? `<div class="goal-chip met">🪙採集可</div>` : "") + `<div class="goal-chip">🌿素材・資金なし</div><div class="goal-chip ${this.condAwarded ? "met" : ""}">🎫${this.boardDef?.cond?.label || ""} ${this.conditionProgress().text}${this.condAwarded ? " ✓" : ""}</div>`;
        return;
      }

      const isMetAll = window.App.canCraftDoll(target);
      titleEl.textContent = `🎯 目標：${target.icon} ${target.name}`;

      const missingOutsideStage = window.App.MATERIAL_KEYS.some(
        (key) => !stageMats.includes(key) && (state.materials[key] || 0) < target.requirements[key]
      );
      if (isMetAll) {
        panel.classList.add("goal-cleared");
        statusEl.textContent = "製作可能！";
        statusEl.classList.add("cleared");
        statusEl.classList.remove("blocked");
      } else if (missingOutsideStage) {
        panel.classList.remove("goal-cleared");
        statusEl.textContent = "不足素材はこの面に無い";
        statusEl.classList.remove("cleared");
        statusEl.classList.add("blocked");
      } else {
        panel.classList.remove("goal-cleared");
        statusEl.textContent = "採集中";
        statusEl.classList.remove("cleared", "blocked");
      }

      const goldMet = state.gold >= target.cost;
      const goldChip = `<div class="goal-chip ${goldMet ? "met" : ""}">🪙${state.gold}/${target.cost}</div>`;
      const matChips = window.App.MATERIAL_KEYS.map((key) => {
        const icon = window.App.getResourceIcon(key);
        const cur = state.materials[key] || 0;
        const req = target.requirements[key];
        const inStage = stageMats.includes(key);
        const cls = cur >= req ? "met" : inStage ? "" : "not-in-stage";
        const suffix = !inStage && cur < req ? "・無" : "";
        return `<div class="goal-chip ${cls}">${icon}${cur}/${req}${suffix}</div>`;
      }).join("");

      const condChip = `<div class="goal-chip ${this.condAwarded ? "met" : ""}">🎫${this.boardDef?.cond?.label || ""} ${this.conditionProgress().text}${this.condAwarded ? " ✓" : ""}</div>`;
      reqGrid.innerHTML = goldChip + matChips + condChip;
    }

    renderSessionLoot() {
      const container = document.getElementById("session-loot-list");
      const parts = [];
      if (this.sessionLoot.gold > 0) parts.push(`🪙+${this.sessionLoot.gold}G`);
      window.App.MATERIAL_KEYS.forEach((key) => {
        if (this.sessionLoot[key] > 0) {
          parts.push(`${window.App.getResourceIcon(key)}+${this.sessionLoot[key]}`);
        }
      });
      container.innerHTML =
        parts.length > 0
          ? parts.map((p) => `<span class="loot-badge">${p}</span>`).join("")
          : `<span class="loot-title">4個以上でスペシャル生成！</span>`;
    }

    awardTickets(n, isActivation = true) {
      if (!n) return;
      if (isActivation && this.stats) this.stats.specials += n;
      const state = window.App.gameState;
      state.tickets = (state.tickets || 0) + n;
      this.sessionTickets = (this.sessionTickets || 0) + n;
      if (typeof window.renderStatus === "function") window.renderStatus();
    }

    conditionProgress() {
      const cond = this.boardDef?.cond;
      if (!cond) return { cur: 0, n: 0, ok: false, text: "" };
      const parts = cond.parts || [cond];
      const vals = parts.map((p) => {
        let cur = 0;
        if (p.kind === "mat") cur = this.sessionLoot[p.mat] || 0;
        else if (p.kind === "crate") cur = this.stats?.cratesBroken || 0;
        else if (p.kind === "special") cur = this.stats?.specials || 0;
        return { cur, n: p.n, ok: cur >= p.n };
      });
      return {
        cur: vals[0].cur, n: vals[0].n,
        ok: vals.every((v) => v.ok),
        text: vals.map((v) => `${v.cur}/${v.n}`).join("・"),
      };
    }

    checkBoardCondition() {
      if (this.condAwarded || !this.boardDef) return false;
      if (!this.conditionProgress().ok) return false;
      this.condAwarded = true;
      this.awardTickets(5, false);
      this.showCutin("🎫 クリア条件達成！チケット+5", "#fbbf24");
      return true;
    }

    showResultModal(isStageCleared) {
      const state = window.App.gameState;
      const titleEl = document.getElementById("result-title");
      const subEl = document.getElementById("result-sub");
      const summaryEl = document.getElementById("result-summary");
      const target = window.App.getTargetDoll();

      if (isStageCleared && this.condAwarded) {
        titleEl.textContent = `🎫 クリア！「${this.boardDef?.cond?.label || ""}」`;
        subEl.textContent = "クリア条件を達成しました！チケット+5枚。";
      } else if (target && window.App.canCraftDoll(target)) {
        titleEl.textContent = `✨ 目標達成！「${target.name}」`;
        subEl.textContent = "必要な資金と素材がすべて揃いました！工房で製作できます。";
      } else {
        titleEl.textContent = "採集終了";
        subEl.textContent = target
          ? `「${target.name}」の必要数まであと少しです`
          : "今回のパズルで獲得した資源";
      }

      summaryEl.innerHTML = `<div>🎫 チケット: <strong>+${this.sessionTickets || 0}枚</strong>（所持 ${state.tickets || 0}枚）</div>` + state.config.resources
        .map((res) => {
          const val = this.sessionLoot[res.id] || 0;
          return `<div>${res.icon} ${res.name}: <strong>+${val}${res.unit}</strong></div>`;
        })
        .join("");

      if (typeof window.renderStatus === "function") window.renderStatus();
      this.resultModal.classList.remove("hidden");
    }
  }

  let engineInstance = null;

  window.setupPuzzleControls = function () {
    if (!engineInstance) {
      engineInstance = new FloweroidPuzzleGame();
    }
  };

  window.startNewPuzzle = function (boardIndex = 0) {
    if (!engineInstance) {
      engineInstance = new FloweroidPuzzleGame();
    }
    engineInstance.startNewStage(boardIndex);
  };
})();
