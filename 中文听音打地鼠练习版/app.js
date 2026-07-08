const QUESTION_COUNT = 15;
const TIMER_SECONDS = 90;
const STORAGE_KEY = "zh-mole-practice-v1";

const state = {
  view: "play",
  libraries: [],
  selectedLibraryId: "",
  playSetup: {
    timeMode: "untimed"
  },
  recorder: {
    mediaRecorder: null,
    chunks: [],
    isRecording: false,
    itemId: ""
  },
  game: null,
  toast: ""
};

const $app = document.querySelector("#app");

function uid(prefix = "id") {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function nowIso() {
  return new Date().toISOString();
}

function escapeHtml(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function sampleLibraries() {
  const words = ["山", "水", "月", "日", "火", "木", "田", "口", "人", "手", "鸟", "鱼", "花", "草", "云", "风", "雨", "米"];
  return [
    {
      id: uid("lib"),
      name: "常见汉字示例",
      items: words.map((text) => ({ id: uid("item"), text, audioDataUrl: "" })),
      createdAt: nowIso(),
      updatedAt: nowIso()
    }
  ];
}

function loadData() {
  const raw = localStorage.getItem(STORAGE_KEY);
  state.libraries = raw ? JSON.parse(raw).libraries || [] : sampleLibraries();
  state.selectedLibraryId = state.libraries[0]?.id || "";
  saveData();
}

function saveData() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ libraries: state.libraries }));
}

function setToast(message) {
  state.toast = message;
  render();
  window.clearTimeout(setToast.timer);
  setToast.timer = window.setTimeout(() => {
    state.toast = "";
    render();
  }, 2600);
}

function getLibrary(id = state.selectedLibraryId) {
  return state.libraries.find((library) => library.id === id);
}

function updateLibrary(library) {
  state.libraries = state.libraries.map((entry) => (entry.id === library.id ? { ...library, updatedAt: nowIso() } : entry));
  saveData();
}

function shuffle(values) {
  const copy = [...values];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[swapIndex]] = [copy[swapIndex], copy[index]];
  }
  return copy;
}

function speakText(text) {
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "zh-CN";
  utterance.rate = 0.82;
  window.speechSynthesis.speak(utterance);
}

function playItemAudio(item) {
  if (item.audioDataUrl) {
    const audio = new Audio(item.audioDataUrl);
    audio.play().catch(() => speakText(item.text));
    return;
  }
  speakText(item.text);
}

function chooseRoundItems(library) {
  const items = shuffle(library.items.filter((item) => item.text?.trim()));
  const selected = [];
  for (let index = 0; index < QUESTION_COUNT; index += 1) {
    selected.push(items[index % items.length]);
  }
  return selected;
}

function buildOptions(library, target) {
  const pool = shuffle(library.items.filter((item) => item.id !== target.id));
  const options = [{ item: target, kind: "answer" }];
  pool.slice(0, 4).forEach((item) => options.push({ item, kind: "normal" }));
  pool.slice(4, 5).forEach((item) => options.push({ item, kind: "bomb" }));
  while (options.length < 6 && pool.length) {
    options.push({ item: pool[Math.floor(Math.random() * pool.length)], kind: "normal" });
  }
  return shuffle(options).slice(0, 6);
}

function beginGame() {
  const library = getLibrary();
  if (!library) {
    setToast("请先选择或创建一个词库");
    return;
  }
  if (library.items.length < 6) {
    setToast("练习至少需要 6 个字词");
    return;
  }

  const questions = chooseRoundItems(library);
  state.game = {
    libraryId: library.id,
    questions,
    index: 0,
    score: 0,
    correct: 0,
    wrong: 0,
    bomb: 0,
    mistakes: [],
    startedAt: Date.now(),
    ended: false,
    feedback: "听录音，点击正确的地鼠",
    options: buildOptions(library, questions[0]),
    timeMode: state.playSetup.timeMode,
    secondsLeft: state.playSetup.timeMode === "timed" ? TIMER_SECONDS : null,
    timerId: null
  };

  if (state.game.timeMode === "timed") {
    state.game.timerId = window.setInterval(tickTimer, 1000);
  }

  render();
  window.setTimeout(() => playItemAudio(questions[0]), 250);
}

function tickTimer() {
  if (!state.game || state.game.ended) return;
  state.game.secondsLeft -= 1;
  if (state.game.secondsLeft <= 0) finishGame("时间到！");
  else render();
}

function handleMole(option) {
  if (!state.game || state.game.ended) return;
  const target = state.game.questions[state.game.index];

  if (option.kind === "bomb") {
    state.game.bomb += 1;
    state.game.score = Math.max(0, state.game.score - 5);
    state.game.mistakes.push({ expected: target.text, selected: option.item.text, reason: "点到炸弹" });
    state.game.feedback = "点到炸弹了，下一题再来";
  } else if (option.item.id === target.id) {
    state.game.correct += 1;
    state.game.score += 10;
    state.game.feedback = "答对了！";
  } else {
    state.game.wrong += 1;
    state.game.score = Math.max(0, state.game.score - 2);
    state.game.mistakes.push({ expected: target.text, selected: option.item.text, reason: "选错字词" });
    state.game.feedback = `应该选「${target.text}」`;
  }

  render();
  window.setTimeout(nextQuestion, 650);
}

function nextQuestion() {
  if (!state.game || state.game.ended) return;
  const nextIndex = state.game.index + 1;
  if (nextIndex >= state.game.questions.length) {
    finishGame("完成啦！");
    return;
  }

  const library = getLibrary(state.game.libraryId);
  state.game.index = nextIndex;
  state.game.options = buildOptions(library, state.game.questions[nextIndex]);
  state.game.feedback = "听录音，点击正确的地鼠";
  render();
  window.setTimeout(() => playItemAudio(state.game.questions[nextIndex]), 220);
}

function finishGame(message) {
  if (!state.game || state.game.ended) return;
  state.game.ended = true;
  state.game.feedback = message;
  if (state.game.timerId) window.clearInterval(state.game.timerId);
  render();
}

async function startRecording(itemId) {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    setToast("这个浏览器不支持直接录音，可以先使用自动朗读");
    return;
  }

  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const mediaRecorder = new MediaRecorder(stream);
  state.recorder = { mediaRecorder, chunks: [], isRecording: true, itemId };

  mediaRecorder.ondataavailable = (event) => {
    if (event.data.size) state.recorder.chunks.push(event.data);
  };

  mediaRecorder.onstop = async () => {
    const blob = new Blob(state.recorder.chunks, { type: mediaRecorder.mimeType || "audio/webm" });
    const audioDataUrl = await blobToDataUrl(blob);
    const library = getLibrary();
    updateLibrary({
      ...library,
      items: library.items.map((item) => (item.id === itemId ? { ...item, audioDataUrl } : item))
    });
    state.recorder = { mediaRecorder: null, chunks: [], isRecording: false, itemId: "" };
    setToast("录音已保存");
  };

  mediaRecorder.start();
  render();
}

function stopRecording() {
  if (state.recorder.mediaRecorder && state.recorder.isRecording) {
    state.recorder.mediaRecorder.stop();
    state.recorder.mediaRecorder.stream.getTracks().forEach((track) => track.stop());
  }
}

function blobToDataUrl(blob) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(blob);
  });
}

function download(filename, content, type = "application/json") {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function render() {
  $app.innerHTML = `
    <div class="app-shell">
      <header class="topbar">
        <div class="brand">
          <div class="brand-mark">字</div>
          <div>
            <h1>中文听音打地鼠</h1>
            <p>练习版本 · 每轮 15 题 · 不记录后台成绩</p>
          </div>
        </div>
        <nav class="mode-tabs" aria-label="入口选择">
          <button class="tab-button ${state.view === "play" ? "active" : ""}" data-action="view" data-view="play">开始练习</button>
          <button class="tab-button ${state.view === "library" ? "active" : ""}" data-action="view" data-view="library">词库管理</button>
        </nav>
      </header>
      <main class="workspace">
        ${state.toast ? `<div class="notice">${escapeHtml(state.toast)}</div>` : ""}
        ${state.game ? renderGameArea() : state.view === "play" ? renderPlaySetup() : renderLibraryManager()}
      </main>
    </div>
  `;
}

function renderPlaySetup() {
  const library = getLibrary();
  return `
    <section class="student-entry">
      <div class="panel entry-card">
        <div class="section-title">
          <h2>开始练习</h2>
          <span class="badge good">不计入成绩</span>
        </div>
        <div class="form-row">
          <label for="librarySelect">选择词库</label>
          <select id="librarySelect" data-action="selectLibrary">
            ${state.libraries.map((entry) => `<option value="${entry.id}" ${entry.id === state.selectedLibraryId ? "selected" : ""}>${escapeHtml(entry.name)}（${entry.items.length} 个）</option>`).join("")}
          </select>
        </div>
        <label>选择时间方式</label>
        <div class="choice-grid">
          <button class="choice-button ${state.playSetup.timeMode === "timed" ? "active" : ""}" data-action="timeMode" data-value="timed"><strong>90 秒倒计时</strong><br><span class="muted">时间到自动结束</span></button>
          <button class="choice-button ${state.playSetup.timeMode === "untimed" ? "active" : ""}" data-action="timeMode" data-value="untimed"><strong>无倒计时</strong><br><span class="muted">答完 15 题结束</span></button>
        </div>
        <div class="notice">每题会播放一个字词的录音。没有录音的字词会使用浏览器自动朗读。</div>
        <div class="actions">
          <button class="success" data-action="beginGame" ${!library ? "disabled" : ""}>开始 15 题练习</button>
          <button class="ghost" data-action="view" data-view="library">管理词库</button>
        </div>
      </div>
    </section>
  `;
}

function renderGameArea() {
  return state.game.ended ? renderResult() : renderGame();
}

function renderGame() {
  const game = state.game;
  const current = game.questions[game.index];
  return `
    <section>
      <div class="game-hud">
        <div class="stat"><span>题目</span><b>${game.index + 1}/${QUESTION_COUNT}</b></div>
        <div class="stat"><span>分数</span><b>${game.score}</b></div>
        <div class="stat"><span>正确</span><b>${game.correct}</b></div>
        <div class="stat"><span>错误</span><b>${game.wrong}</b></div>
        <div class="stat"><span>${game.timeMode === "timed" ? "剩余" : "模式"}</span><b>${game.timeMode === "timed" ? `${game.secondsLeft}s` : "不限时"}</b></div>
      </div>
      <div class="actions">
        <button class="primary" data-action="replay">重听</button>
        <button class="ghost" data-action="quitGame">退出</button>
        <span class="badge good">练习模式：不会保存成绩</span>
      </div>
      <div class="feedback">${escapeHtml(game.feedback)}</div>
      <div class="game-stage" aria-label="打地鼠游戏区">
        <div class="hill"></div>
        <div class="mole-grid">
          ${game.options.map((option, index) => renderMole(option, index)).join("")}
        </div>
      </div>
      <span class="hidden">${escapeHtml(current.text)}</span>
    </section>
  `;
}

function renderMole(option, index) {
  return `
    <button class="mole ${option.kind === "bomb" ? "bomb" : ""}" data-action="mole" data-index="${index}" aria-label="${option.kind === "bomb" ? "炸弹地鼠" : "字词地鼠"} ${escapeHtml(option.item.text)}">
      <span class="mole-hole"></span>
      <span class="mole-body">
        <span class="mole-ear left"></span>
        <span class="mole-ear right"></span>
        <span class="mole-face"></span>
        <span class="mole-snout"></span>
        <span class="mole-paw left"></span>
        <span class="mole-paw right"></span>
        ${option.kind === "bomb" ? `<span class="held-bomb"><span class="bomb-fuse"></span></span>` : ""}
        <span class="mole-word">${escapeHtml(option.item.text)}</span>
      </span>
    </button>
  `;
}

function renderResult() {
  const game = state.game;
  const durationSec = Math.round((Date.now() - game.startedAt) / 1000);
  return `
    <section class="panel">
      <div class="result-hero">
        <h2>${escapeHtml(game.feedback)}</h2>
        <div class="result-score">${game.score}</div>
        <p class="muted">这是练习结果，不会计入后台成绩。</p>
      </div>
      <div class="grid three">
        <div class="card"><strong>正确</strong><br><span class="result-score" style="font-size:42px">${game.correct}</span></div>
        <div class="card"><strong>错误</strong><br><span class="result-score" style="font-size:42px">${game.wrong}</span></div>
        <div class="card"><strong>炸弹</strong><br><span class="result-score" style="font-size:42px">${game.bomb}</span></div>
      </div>
      <p class="muted">用时 ${durationSec} 秒，完成 ${Math.min(game.index + 1, QUESTION_COUNT)} / ${QUESTION_COUNT} 题。</p>
      ${game.mistakes.length ? `<h3>本次练习错题</h3><div class="list">${game.mistakes.map((item) => `<div class="list-item"><span>应选「${escapeHtml(item.expected)}」，选择「${escapeHtml(item.selected)}」</span><span class="badge warn">${escapeHtml(item.reason)}</span></div>`).join("")}</div>` : ""}
      <div class="actions">
        <button class="primary" data-action="restartGame">再练一次</button>
        <button class="ghost" data-action="backSetup">返回选择</button>
      </div>
    </section>
  `;
}

function renderLibraryManager() {
  const library = getLibrary();
  return `
    <section class="panel">
      <div class="section-title">
        <h2>词库管理</h2>
        <span class="badge">本机自动保存</span>
      </div>
      <div class="grid two">
        <div class="card">
          <h3>词库</h3>
          <div class="form-row">
            <label for="newLibraryName">新词库名称</label>
            <input id="newLibraryName" placeholder="例如 第一单元生字">
          </div>
          <div class="actions">
            <button class="primary" data-action="createLibrary">创建词库</button>
            <button class="ghost" data-action="importLibrary">导入词库</button>
            <input id="importFile" type="file" accept="application/json" class="hidden" data-action="importFile">
          </div>
          <hr>
          <div class="list">
            ${state.libraries.map((entry) => `
              <div class="list-item">
                <button class="ghost" data-action="chooseLibrary" data-id="${entry.id}">${escapeHtml(entry.name)} · ${entry.items.length} 个</button>
                <div class="actions">
                  <button class="secondary" data-action="exportLibrary" data-id="${entry.id}">导出</button>
                  <button class="danger" data-action="deleteLibrary" data-id="${entry.id}">删除</button>
                </div>
              </div>
            `).join("") || `<p class="muted">还没有词库。</p>`}
          </div>
        </div>
        <div class="card">
          ${library ? renderLibraryEditor(library) : `<p class="muted">请选择或创建一个词库。</p>`}
        </div>
      </div>
    </section>
  `;
}

function renderLibraryEditor(library) {
  return `
    <div class="section-title">
      <h3>${escapeHtml(library.name)}</h3>
      <span class="badge">${library.items.length} 个字词</span>
    </div>
    <div class="form-row">
      <label for="bulkWords">添加字词</label>
      <textarea id="bulkWords" placeholder="可以输入多个字词，用空格、逗号或换行分隔"></textarea>
    </div>
    <button class="primary" data-action="addWords">添加到词库</button>
    <hr>
    <div class="list">
      ${library.items.map((item) => `
        <div class="list-item">
          <div>
            <strong>${escapeHtml(item.text)}</strong>
            <span class="muted">${item.audioDataUrl ? "有老师录音" : "无录音，将自动朗读"}</span>
          </div>
          <div class="actions">
            <button class="secondary" data-action="playItem" data-item-id="${item.id}">试听</button>
            ${state.recorder.isRecording && state.recorder.itemId === item.id
              ? `<button class="danger" data-action="stopRecording">停止</button>`
              : `<button class="primary" data-action="recordItem" data-item-id="${item.id}">录音</button>`}
            <button class="danger" data-action="deleteItem" data-item-id="${item.id}">删除</button>
          </div>
        </div>
      `).join("") || `<p class="muted">还没有字词。</p>`}
    </div>
  `;
}

$app.addEventListener("change", async (event) => {
  const action = event.target.dataset.action;
  if (action === "selectLibrary") {
    state.selectedLibraryId = event.target.value;
    render();
  }
  if (action === "importFile") {
    await importLibraryFile(event.target.files[0]);
  }
});

$app.addEventListener("click", async (event) => {
  const target = event.target.closest("[data-action]");
  if (!target) return;
  const action = target.dataset.action;

  if (action === "view") {
    state.view = target.dataset.view;
    state.game = null;
    render();
  }
  if (action === "timeMode") {
    state.playSetup.timeMode = target.dataset.value;
    render();
  }
  if (action === "beginGame") beginGame();
  if (action === "replay") playItemAudio(state.game.questions[state.game.index]);
  if (action === "mole") handleMole(state.game.options[Number(target.dataset.index)]);
  if (action === "quitGame" || action === "backSetup") {
    if (state.game?.timerId) window.clearInterval(state.game.timerId);
    state.game = null;
    render();
  }
  if (action === "restartGame") beginGame();
  if (action === "createLibrary") createLibrary();
  if (action === "chooseLibrary") {
    state.selectedLibraryId = target.dataset.id;
    render();
  }
  if (action === "deleteLibrary") deleteLibrary(target.dataset.id);
  if (action === "addWords") addWords();
  if (action === "deleteItem") deleteItem(target.dataset.itemId);
  if (action === "playItem") {
    const item = getLibrary().items.find((entry) => entry.id === target.dataset.itemId);
    playItemAudio(item);
  }
  if (action === "recordItem") await startRecording(target.dataset.itemId);
  if (action === "stopRecording") stopRecording();
  if (action === "exportLibrary") exportLibrary(target.dataset.id);
  if (action === "importLibrary") document.querySelector("#importFile")?.click();
});

function createLibrary() {
  const input = document.querySelector("#newLibraryName");
  const name = input.value.trim();
  if (!name) {
    setToast("请输入词库名称");
    return;
  }
  const library = { id: uid("lib"), name, items: [], createdAt: nowIso(), updatedAt: nowIso() };
  state.libraries.push(library);
  state.selectedLibraryId = library.id;
  saveData();
  setToast("词库已创建");
}

function deleteLibrary(id) {
  if (!confirm("确定删除这个词库吗？")) return;
  state.libraries = state.libraries.filter((library) => library.id !== id);
  state.selectedLibraryId = state.libraries[0]?.id || "";
  saveData();
  render();
}

function addWords() {
  const textarea = document.querySelector("#bulkWords");
  const words = textarea.value
    .split(/[\s,，、;；]+/)
    .map((item) => item.trim())
    .filter(Boolean);
  if (!words.length) {
    setToast("请输入要添加的字词");
    return;
  }

  const library = getLibrary();
  const existing = new Set(library.items.map((item) => item.text));
  const items = [
    ...library.items,
    ...words.filter((word) => !existing.has(word)).map((text) => ({ id: uid("item"), text, audioDataUrl: "" }))
  ];
  updateLibrary({ ...library, items });
  setToast("字词已添加");
}

function deleteItem(itemId) {
  const library = getLibrary();
  updateLibrary({ ...library, items: library.items.filter((item) => item.id !== itemId) });
  render();
}

function exportLibrary(id) {
  const library = getLibrary(id);
  download(`${library.name}.json`, JSON.stringify(library, null, 2));
}

async function importLibraryFile(file) {
  if (!file) return;
  const text = await file.text();
  const library = JSON.parse(text);
  const imported = {
    id: uid("lib"),
    name: `${library.name || "导入词库"}（导入）`,
    items: (library.items || []).map((item) => ({ id: uid("item"), text: item.text, audioDataUrl: item.audioDataUrl || "" })),
    createdAt: nowIso(),
    updatedAt: nowIso()
  };
  state.libraries.push(imported);
  state.selectedLibraryId = imported.id;
  saveData();
  setToast("词库已导入");
}

loadData();
render();
