/**
 * パズル盤面ロジック・マッチ検出・スペシャル計算 (puzzleBoard.js)
 */
window.PuzzleDefs = {
  TILE_TYPES: ["gold", "frame", "skin", "parts", "accessory", "dress"],
  SPECIAL_DEFS: {
    line_4: { id: "line_4", rank: "J", icon: "💥", name: "ボム", tapActivatable: true, color: "#38bdf8" },
    line_5: { id: "line_5", rank: "Q", icon: "↕", name: "縦アロー", tapActivatable: true, color: "#fbbf24" },
    lt_5: { id: "lt_5", rank: "K", icon: "↔", name: "横アロー", tapActivatable: true, color: "#c084fc" },
    mega_6: { id: "mega_6", rank: "A", icon: "⚡", name: "サンダー", tapActivatable: false, color: "#fb7185" }
  }
};

class FloweroidPuzzleBoard {
  constructor() {
    this.rows = 8;
    this.cols = 8;
    this.minMatchLength = 3;
    this.timings = { swap: 200, matchPop: 260, fall: 300 };

    this.grid = [];
    this.moves = 25;
    this.combo = 0;
    this.isBusy = false;
    this.stageCleared = false;
    this.selectedCell = null;
    this.lastSwappedCells = [];
    this.dragStart = null;
    this.nextUid = 1;

    this.sessionLoot = { gold: 0, frame: 0, skin: 0, parts: 0, accessory: 0, dress: 0 };

    this.boardContainer = document.getElementById("puzzle-board-container");
    this.gridBg = document.getElementById("grid-bg");
    this.tileLayer = document.getElementById("tile-layer");
    this.fxLayer = document.getElementById("fx-layer");
    this.resultModal = document.getElementById("puzzle-result-modal");
  }

  initGridBackground() {
    this.gridBg.innerHTML = "";
    for (let i = 0; i < this.rows * this.cols; i++) {
      const cell = document.createElement("div");
      cell.className = "grid-cell";
      this.gridBg.appendChild(cell);
    }
  }

  getRandomTileType(forbidden = new Set()) {
    const types = window.PuzzleDefs.TILE_TYPES;
    const candidates = types.filter((t) => !forbidden.has(t));
    const pool = candidates.length > 0 ? candidates : types;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  applyTileCoordinates(el, row, col) {
    const cellW = 100 / this.cols;
    const cellH = 100 / this.rows;
    el.style.width = `calc(${cellW}% - 3px)`;
    el.style.height = `calc(${cellH}% - 3px)`;
    el.style.left = `calc(${col * cellW}% + 1.5px)`;
    el.style.top = `calc(${row * cellH}% + 1.5px)`;
  }

  updateTilePosition(tile, newRow, newCol, isFalling = false) {
    if (!tile) return;
    tile.row = newRow;
    tile.col = newCol;
    tile.el.classList.toggle("falling", isFalling);
    this.applyTileCoordinates(tile.el, newRow, newCol);
  }

  createTileObject(type, targetRow, targetCol, spawnRow = targetRow, specialId = null) {
    const uid = this.nextUid++;
    const el = document.createElement("div");
    const spec = specialId ? window.PuzzleDefs.SPECIAL_DEFS[specialId] : null;
    const baseIcon = window.App.getResourceIcon(type);

    el.className = "card-tile";
    el.dataset.type = type;
    el.dataset.uid = uid;

    if (spec) {
      el.classList.add("special-card", `rank-${spec.rank}`);
      el.innerHTML = `<span>${spec.icon}</span><span class="special-badge-sub">${baseIcon}</span>`;
    } else {
      el.innerHTML = `<span>${baseIcon}</span>`;
    }

    const tileObj = { uid, type, specialId, row: targetRow, col: targetCol, el };
    this.applyTileCoordinates(el, spawnRow, targetCol);
    this.tileLayer.appendChild(el);
    return tileObj;
  }

  upgradeTileToSpecial(tile, specialId) {
    const spec = window.PuzzleDefs.SPECIAL_DEFS[specialId];
    if (!tile || !spec) return;
    const baseIcon = window.App.getResourceIcon(tile.type);
    tile.specialId = specialId;
    tile.el.classList.remove("matched", "selected", "rank-J", "rank-Q", "rank-K", "rank-A");
    tile.el.classList.add("special-card", `rank-${spec.rank}`);
    tile.el.innerHTML = `<span>${spec.icon}</span><span class="special-badge-sub">${baseIcon}</span>`;
  }

  getCellFromEvent(e) {
    const rect = this.tileLayer.getBoundingClientRect();
    const c = Math.floor(((e.clientX - rect.left) / rect.width) * this.cols);
    const r = Math.floor(((e.clientY - rect.top) / rect.height) * this.rows);
    return this.isValidCell(r, c) ? { r, c } : null;
  }

  isValidCell(r, c) {
    return r >= 0 && r < this.rows && c >= 0 && c < this.cols;
  }

  isAdjacent(a, b) {
    return Math.abs(a.r - b.r) + Math.abs(a.c - b.c) === 1;
  }

  selectCell(r, c) {
    this.clearSelection();
    this.selectedCell = { r, c };
    const tile = this.grid[r]?.[c];
    if (tile) tile.el.classList.add("selected");
  }

  clearSelection() {
    if (this.selectedCell) {
      const tile = this.grid[this.selectedCell.r]?.[this.selectedCell.c];
      if (tile) tile.el.classList.remove("selected");
      this.selectedCell = null;
    }
  }

  swapTilesInGrid(posA, posB) {
    const tileA = this.grid[posA.r][posA.c];
    const tileB = this.grid[posB.r][posB.c];
    this.grid[posA.r][posA.c] = tileB;
    this.grid[posB.r][posB.c] = tileA;
    this.updateTilePosition(tileB, posA.r, posA.c, false);
    this.updateTilePosition(tileA, posB.r, posB.c, false);
  }

  findAllMatches() {
    const horizSet = new Set();
    const vertSet = new Set();
    const allSet = new Set();

    for (let r = 0; r < this.rows; r++) {
      let run = [{ r, c: 0 }];
      for (let c = 1; c <= this.cols; c++) {
        const curr = c < this.cols ? this.grid[r][c] : null;
        const prev = this.grid[r][c - 1];
        if (curr && prev && curr.type === prev.type) {
          run.push({ r, c });
        } else {
          if (run.length >= this.minMatchLength) {
            run.forEach((p) => {
              const k = `${p.r},${p.c}`;
              horizSet.add(k);
              allSet.add(k);
            });
          }
          if (curr) run = [{ r, c }];
        }
      }
    }

    for (let c = 0; c < this.cols; c++) {
      let run = [{ r: 0, c }];
      for (let r = 1; r <= this.rows; r++) {
        const curr = r < this.rows ? this.grid[r][c] : null;
        const prev = this.grid[r - 1][c];
        if (curr && prev && curr.type === prev.type) {
          run.push({ r, c });
        } else {
          if (run.length >= this.minMatchLength) {
            run.forEach((p) => {
              const k = `${p.r},${p.c}`;
              vertSet.add(k);
              allSet.add(k);
            });
          }
          if (curr) run = [{ r, c }];
        }
      }
    }

    const visited = new Set();
    const groups = [];
    for (const key of allSet) {
      if (visited.has(key)) continue;
      const [sr, sc] = key.split(",").map(Number);
      const type = this.grid[sr][sc].type;
      const queue = [{ r: sr, c: sc }];
      visited.add(key);

      const groupCells = [];
      let hasHoriz = false;
      let hasVert = false;

      while (queue.length > 0) {
        const curr = queue.shift();
        const cKey = `${curr.r},${curr.c}`;
        groupCells.push(curr);
        if (horizSet.has(cKey)) hasHoriz = true;
        if (vertSet.has(cKey)) hasVert = true;

        for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
          const nr = curr.r + dr;
          const nc = curr.c + dc;
          const nKey = `${nr},${nc}`;
          if (allSet.has(nKey) && !visited.has(nKey) && this.grid[nr][nc].type === type) {
            visited.add(nKey);
            queue.push({ r: nr, c: nc });
          }
        }
      }
      groups.push({ type, cells: groupCells, hasHoriz, hasVert });
    }

    const cells = Array.from(allSet).map((k) => {
      const [r, c] = k.split(",").map(Number);
      return { r, c };
    });

    return { cells, groups };
  }

  planSpecialSpawns(groups) {
    const spawnPlans = [];
    const protectedKeys = new Set();

    const pickPivot = (cells) => {
      for (const sw of this.lastSwappedCells) {
        const found = cells.find((p) => p.r === sw.r && p.c === sw.c);
        if (found) return found;
      }
      return cells[Math.floor(cells.length / 2)];
    };

    for (const group of groups) {
      const count = group.cells.length;
      if (count < 4) continue;

      const uniqueRows = new Set(group.cells.map((p) => p.r));
      const uniqueCols = new Set(group.cells.map((p) => p.c));
      const isStraight = uniqueRows.size === 1 || uniqueCols.size === 1;
      const pivot = pickPivot(group.cells);
      const pivotKey = `${pivot.r},${pivot.c}`;

      if (this.grid[pivot.r]?.[pivot.c]?.specialId) continue;

      let specialId = null;
      if (count >= 6) specialId = "mega_6";
      else if (count === 5 && group.hasHoriz && group.hasVert && !isStraight) specialId = "lt_5";
      else if (count === 5 && isStraight) specialId = "line_5";
      else if (count === 4 && isStraight) specialId = "line_4";

      if (specialId && !protectedKeys.has(pivotKey)) {
        protectedKeys.add(pivotKey);
        spawnPlans.push({ r: pivot.r, c: pivot.c, specialId });
      }
    }

    return { spawnPlans, protectedKeys };
  }

  computeSingleSkillEffect(trigger, alreadyDestroyed) {
    const { r, c, specialId, swappedWithType } = trigger;
    const skill = window.PuzzleDefs.SPECIAL_DEFS[specialId];
    const targets = [];
    let orientation = null;

    const canHit = (tr, tc) =>
      this.isValidCell(tr, tc) && this.grid[tr][tc] !== null && !alreadyDestroyed.has(`${tr},${tc}`);

    if (specialId === "line_4") {
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          if (canHit(r + dr, c + dc)) targets.push({ r: r + dr, c: c + dc });
        }
      }
    } else if (specialId === "line_5") {
      orientation = "vertical";
      for (let row = 0; row < this.rows; row++) {
        if (canHit(row, c)) targets.push({ r: row, c });
      }
    } else if (specialId === "lt_5") {
      orientation = "horizontal";
      for (let col = 0; col < this.cols; col++) {
        if (canHit(r, col)) targets.push({ r, c: col });
      }
    } else if (specialId === "mega_6") {
      let targetType = swappedWithType;
      if (!targetType) {
        const present = new Set();
        for (let row = 0; row < this.rows; row++) {
          for (let col = 0; col < this.cols; col++) {
            const t = this.grid[row][col];
            if (t && !(row === r && col === c)) present.add(t.type);
          }
        }
        const arr = Array.from(present);
        targetType = arr.length > 0 ? arr[Math.floor(Math.random() * arr.length)] : null;
      }
      if (targetType) {
        for (let row = 0; row < this.rows; row++) {
          for (let col = 0; col < this.cols; col++) {
            if (canHit(row, col) && this.grid[row][col]?.type === targetType) {
              targets.push({ r: row, c: col });
            }
          }
        }
      }
    }

    return { skill, pivot: { r, c }, orientation, targets };
  }

  async applyGravityAndRefill() {
    const newTiles = [];

    for (let c = 0; c < this.cols; c++) {
      let writeRow = this.rows - 1;
      for (let r = this.rows - 1; r >= 0; r--) {
        if (this.grid[r][c] !== null) {
          if (writeRow !== r) {
            const tile = this.grid[r][c];
            this.grid[writeRow][c] = tile;
            this.grid[r][c] = null;
            this.updateTilePosition(tile, writeRow, c, true);
          }
          writeRow--;
        }
      }

      for (let r = writeRow; r >= 0; r--) {
        const type = this.getRandomTileType();
        const spawnRow = -(writeRow - r + 1) - 0.3;
        const tile = this.createTileObject(type, r, c, spawnRow);
        this.grid[r][c] = tile;
        newTiles.push({ tile, r, c });
      }
    }

    if (newTiles.length > 0) {
      await this.sleep(25);
      newTiles.forEach((item) => this.updateTilePosition(item.tile, item.r, item.c, true));
    }

    await this.sleep(this.timings.fall);
  }

  findValidMove() {
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const curr = this.grid[r][c];
        if (!curr) continue;
        if (curr.specialId) return [{ r, c }];
        if (c + 1 < this.cols && this.wouldMatchAfterSwap({ r, c }, { r, c: c + 1 })) return [{ r, c }];
        if (r + 1 < this.rows && this.wouldMatchAfterSwap({ r, c }, { r: r + 1, c })) return [{ r, c }];
      }
    }
    return null;
  }

  wouldMatchAfterSwap(a, b) {
    const tA = this.grid[a.r][a.c];
    const tB = this.grid[b.r][b.c];
    if (!tA || !tB || tA.type === tB.type) return false;
    this.grid[a.r][a.c] = tB;
    this.grid[b.r][b.c] = tA;
    const ok = this.findAllMatches().cells.length > 0;
    this.grid[a.r][a.c] = tA;
    this.grid[b.r][b.c] = tB;
    return ok;
  }

  sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

window.FloweroidPuzzleBoard = FloweroidPuzzleBoard;
