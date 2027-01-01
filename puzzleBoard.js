/**
 * パズル盤面ロジック・マッチ検出・スペシャル計算 (puzzleBoard.js)
 */
window.PuzzleDefs = {
  TILE_TYPES: ["frame", "skin", "parts", "accessory", "dress"],
  SPECIAL_DEFS: {
    line_4: { id: "line_4", rank: "J", icon: "💥", name: "ボム", tapActivatable: true, color: "#38bdf8" },
    line_5: { id: "line_5", rank: "Q", icon: "↕", name: "縦アロー", tapActivatable: true, color: "#fbbf24" },
    lt_5: { id: "lt_5", rank: "K", icon: "↔", name: "横アロー", tapActivatable: true, color: "#c084fc" },
    mega_6: { id: "mega_6", rank: "A", icon: "⚡", name: "サンダー", tapActivatable: false, color: "#fb7185" }
  }
};

window.BOARD_DEFS = [
  { mats:["frame","skin","parts"], gold:true, gimmick:"穴", desc:"四隅が欠けた盤面", cond:{parts:[{kind:"mat",mat:"frame",n:40},{kind:"special",n:5}],label:"フレーム40個＋スペシャル5個"}, map:["##....##","#......#","........","........","........","........","#......#","##....##"] },
  { mats:["frame","skin","accessory"], gimmick:"木箱", desc:"隣で消すと壊れる木箱", cond:{parts:[{kind:"crate",n:8},{kind:"mat",mat:"skin",n:70}],label:"木箱8個＋スキン70個"}, map:["........","..C..C..","........","...CC...","...CC...","........","..C..C..","........"] },
  { mats:["frame","skin","dress"], gimmick:"凍結", desc:"凍ったタイルは動かせない", cond:{parts:[{kind:"mat",mat:"dress",n:90},{kind:"special",n:5}],label:"ドレス90個＋スペシャル5個"}, map:["........",".F....F.","........","...FF...","...FF...","........",".F....F.","........"] },
  { mats:["frame","parts","accessory"], gold:true, gimmick:"仕切り", desc:"仕切りは入れ替えだけ止まる（並べば消える）", cond:{parts:[{kind:"special",n:8},{kind:"mat",mat:"parts",n:35}],label:"スペシャル8個＋パーツ35個"}, map:["........","........","........","........","........","........","........","........"], vWalls:["1,3","2,3","3,3","4,3","5,3","6,3"] },
  { mats:["frame","parts","dress"], gimmick:"床", desc:"床は入れ替え・落下だけ止まる（並べば消える）", cond:{parts:[{kind:"mat",mat:"parts",n:110},{kind:"mat",mat:"frame",n:80}],label:"パーツ110個＋フレーム80個"}, map:["........","........","........","........","........","........","........","........"], hWalls:["3,1","3,2","3,3","3,4","3,5","3,6"] },
  { mats:["frame","accessory","dress"], gold:true, gimmick:"反転", desc:"反転タイルは毎手素材⇄葉に変わる", cond:{parts:[{kind:"mat",mat:"accessory",n:45},{kind:"mat",mat:"dress",n:30}],label:"アクセサリー45個＋ドレス30個"}, map:["........","..X..X..","........",".X....X.",".X....X.","........","..X..X..","........"] },
  { mats:["skin","parts","accessory"], gold:true, gimmick:"ワープ", desc:"左右の端がつながって揃う", cond:{parts:[{kind:"mat",mat:"skin",n:45},{kind:"special",n:5}],label:"スキン45個＋スペシャル5個"}, map:["#......#","........","........","........","........","........","........","#......#"], wrap:true },
  { mats:["skin","parts","dress"], gimmick:"穴", desc:"中央に大きな穴", cond:{parts:[{kind:"special",n:8},{kind:"mat",mat:"dress",n:30}],label:"スペシャル8個＋ドレス30個"}, map:["........","........","..####..","..####..","..####..","..####..","........","........"] },
  { mats:["skin","accessory","dress"], gimmick:"木箱（硬）", desc:"2回当てないと壊れない木箱", cond:{parts:[{kind:"crate",n:4},{kind:"mat",mat:"accessory",n:90}],label:"木箱4個＋アクセサリー90個"}, map:["........","........","..D..D..","........","........","..D..D..","........","........"] },
  { mats:["parts","accessory","dress"], gold:true, gimmick:"床", desc:"階段状の床", cond:{parts:[{kind:"mat",mat:"dress",n:35},{kind:"mat",mat:"parts",n:35}],label:"ドレス35個＋パーツ35個"}, map:["........","........","........","........","........","........","........","........"], hWalls:["1,0","1,1","3,3","3,4","5,6","5,7"] },
];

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
    this.holes = new Set(); this.vWalls = new Set(); this.hWalls = new Set(); this.wrap = false; this.boardIndex = 0;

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
      el.innerHTML = `<span>${spec.icon}</span>`;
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
    if (tile.frozen) {
      tile.frozen = false;
      if (this.stats) this.stats.thawed++;
      tile.el.classList.remove("frozen-tile");
    }
    tile.el.classList.remove("matched", "skill-targeted", "skill-activating", "selected", "rank-J", "rank-Q", "rank-K", "rank-A");
    tile.el.classList.add("special-card", `rank-${spec.rank}`);
    tile.el.innerHTML = `<span>${spec.icon}</span>`;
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

    const matchable = (t) => t && t.type !== "crate" && !t.specialId; // スペシャルは連鎖・マッチ対象外
    for (let r = 0; r < this.rows; r++) {
      if (this.wrap) {
        // 左右端がつながる円環ラン
        for (let start = 0; start < this.cols; start++) {
          const t0 = this.grid[r][start];
          if (!matchable(t0)) continue;
          const prevT = this.grid[r][(start + this.cols - 1) % this.cols];
          if (matchable(prevT) && prevT.type === t0.type) continue; // ランの先頭のみ
          const run = [{ r, c: start }];
          for (let i = 1; i < this.cols; i++) {
            const c = (start + i) % this.cols;
            const t = this.grid[r][c];
            if (matchable(t) && t.type === t0.type) run.push({ r, c }); else break;
          }
          if (run.length >= this.minMatchLength) { if (start + run.length > this.cols && this.stats) this.stats.wrapMatch = true; run.forEach((p) => { horizSet.add(`${p.r},${p.c}`); allSet.add(`${p.r},${p.c}`); }); }
        }
        continue;
      }
      let run = [];
      for (let c = 0; c <= this.cols; c++) {
        const curr = c < this.cols ? this.grid[r][c] : null;
        if (matchable(curr) && run.length > 0 && this.grid[run[0].r][run[0].c].type === curr.type) {
          run.push({ r, c });
        } else {
          if (run.length >= this.minMatchLength) {
            run.forEach((p) => { horizSet.add(`${p.r},${p.c}`); allSet.add(`${p.r},${p.c}`); });
          }
          run = matchable(curr) ? [{ r, c }] : [];
        }
      }
    }

    for (let c = 0; c < this.cols; c++) {
      let run = [];
      for (let r = 0; r <= this.rows; r++) {
        const curr = r < this.rows ? this.grid[r][c] : null;
        if (matchable(curr) && run.length > 0 && this.grid[run[0].r][run[0].c].type === curr.type) {
          run.push({ r, c });
        } else {
          if (run.length >= this.minMatchLength) {
            run.forEach((p) => { vertSet.add(`${p.r},${p.c}`); allSet.add(`${p.r},${p.c}`); });
          }
          run = matchable(curr) ? [{ r, c }] : [];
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
          const nc = this.wrap && dc !== 0 ? (curr.c + dc + this.cols) % this.cols : curr.c + dc;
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
            if (canHit(row, col) && this.grid[row][col]?.type === targetType && !this.grid[row][col]?.specialId) {
              targets.push({ r: row, c: col });
            }
          }
        }
      }
    }

    return { skill, pivot: { r, c }, orientation, targets };
  }

  async applyGravityAndRefill() {
    // 自己修復: 同じタイルが2マスを占める／表示が消えたタイルを直す
    const seen = new Set();
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const t = this.grid[r][c];
        if (!t) continue;
        if (seen.has(t)) { this.grid[r][c] = null; continue; }
        seen.add(t);
        t.el.classList.remove("matched", "skill-targeted", "skill-activating");
        if (!t.el.isConnected) this.tileLayer.appendChild(t.el);
        this.updateTilePosition(t, r, c, false);
      }
    }
    const newTiles = [];
    for (let c = 0; c < this.cols; c++) {
      // 穴・木箱・床で区切られたセグメントごとに落下＋補充
      const segments = [];
      let start = null;
      for (let r = 0; r < this.rows; r++) {
        const barrier = this.holes.has(`${r},${c}`) || this.grid[r][c]?.type === "crate";
        if (barrier) {
          if (start !== null) { segments.push([start, r - 1]); start = null; }
          continue;
        }
        if (start === null) start = r;
        if (this.hWalls.has(`${r},${c}`) && r < this.rows - 1) {
          segments.push([start, r]); start = null;
        }
      }
      if (start !== null) segments.push([start, this.rows - 1]);

      for (const [segTop, segBottom] of segments) {
        let writeRow = segBottom;
        for (let rr = segBottom; rr >= segTop; rr--) {
          if (this.grid[rr][c] !== null) {
            if (writeRow !== rr) {
              const tile = this.grid[rr][c];
              this.grid[writeRow][c] = tile;
              this.grid[rr][c] = null;
              this.updateTilePosition(tile, writeRow, c, true);
            }
            writeRow--;
          }
        }
        for (let rr = writeRow; rr >= segTop; rr--) {
          const type = this.getRandomTileType();
          const spawnRow = segTop - (writeRow - rr + 1) - 0.3;
          const tile = this.createTileObject(type, rr, c, spawnRow);
          this.grid[rr][c] = tile;
          newTiles.push({ tile, r: rr, c });
        }
      }
    }
    if (newTiles.length > 0) {
      await this.sleep(25);
      newTiles.forEach((item) => this.updateTilePosition(item.tile, item.r, item.c, true));
    }
    await this.sleep(this.timings.fall);
  }

  canSwap(a, b) {
    const tA = this.grid[a.r]?.[a.c];
    const tB = this.grid[b.r]?.[b.c];
    if (!tA || !tB) return false;
    if (tA.type === "crate" || tB.type === "crate") return false;
    if (tA.frozen || tB.frozen) return false;
    if (a.r === b.r && this.vWalls.has(`${a.r},${Math.min(a.c, b.c)}`)) return false;
    if (a.c === b.c && this.hWalls.has(`${Math.min(a.r, b.r)},${a.c}`)) return false;
    return true;
  }

  findValidMove() {
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const curr = this.grid[r][c];
        if (!curr) continue;
        if (curr.specialId) return [{ r, c }];
        if (c + 1 < this.cols && this.canSwap({ r, c }, { r, c: c + 1 }) && this.wouldMatchAfterSwap({ r, c }, { r, c: c + 1 })) return [{ r, c }];
        if (r + 1 < this.rows && this.canSwap({ r, c }, { r: r + 1, c }) && this.wouldMatchAfterSwap({ r, c }, { r: r + 1, c })) return [{ r, c }];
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
