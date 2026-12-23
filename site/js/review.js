/* =========================================================
   쫑긋 — 학습 기록과 복습 규칙 (화면 없음)
   필드워드(field-words)의 review.js를 가져와 쫑긋에 맞게 바꿨다 (2026-11-12).
     바꾼 것: 저장 이름 앞머리, 복습 간격(1·3·7·14·30·60일 + 장기 기억 120일),
              하루가 바뀌는 시각(새벽 4시), 백업 파일 이름표
   화면(app.js)과 나눠 둔 이유: 규칙만 따로 시험할 수 있게 (관심사 분리)
   브라우저에서는 전역 Review로, Node.js 시험에서는 require()로 쓴다.

   저장 이름 규칙
     jg:v1:review:<카드 id>  복습 기록
     jg:v1:today             오늘 기록
     jg:v1:log               날짜별 일지 (지우지 않는다)
     jg:v1:settings          하루 목표 등 설정
     jg:v1:slide             이동 중 슬라이드 (규칙은 slide.js)
   ========================================================= */

const Review = (() => {
  const PREFIX = "jg:v1:";          // 필드워드(fw:v1:)와 같은 도메인에 있어도 기록이 섞이지 않게

  // 라이트너 상자 6개의 복습 간격(일). 학습법 문서의 1·3·7·14·30일에 60일을 더했다.
  // 상자 7 = 장기 기억 유지(120일마다 확인)
  const INTERVALS = [1, 3, 7, 14, 30, 60];
  const MAINTAIN_BOX = 7;
  const MAINTAIN_DAYS = 120;
  const LONG_TERM_FROM_BOX = 5;     // 상자 5(30일 간격)에서 맞히면 = 30일 넘게 기억한 것 → 장기 기억
  const DAY_STARTS_AT_HOUR = 4;     // 하루는 새벽 4시에 바뀐다 (밤늦게 공부해도 "오늘"로 친다)
  const DROP_TWO_FROM_BOX = 4;      // 상자 4 이상에서 틀리면 1번으로 가지 않고 두 칸만 내린다
  const HISTORY_KEEP = 20;

  // interests: 처음 시작할 때 고른 관심사(최대 3개), onboarded: 처음 시작 화면을 마쳤는지
  const DEFAULT_SETTINGS = { daily_goal: 10, min_goal: 3, interests: [], onboarded: false, theme: "peach",
    slide_size: 8, slide_sound: true, mine_only: false };      // 이동 중: 한 묶음의 단어 수(5~10), 소리, 새 단어는 내 단어만
  const SECONDS_PER_CARD = 30;      // 남은 시간 계산용 (한 장에 약 30초)
  const MIN_NEW_RATIO = 0.3;        // 하루 목표 중 새 카드에 남겨 둘 비율

  // ----- 저장소 -----
  // 브라우저 localStorage를 쓰되, 못 쓰는 환경(사생활 보호 창, 시험)에서는 메모리에 둔다.
  const memory = new Map();
  let store = {
    get: (k) => { try { return localStorage.getItem(k); } catch { return memory.get(k) ?? null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch { memory.set(k, v); } },
    remove: (k) => { try { localStorage.removeItem(k); } catch { memory.delete(k); } },
    keys: () => { try { return Object.keys(localStorage); } catch { return [...memory.keys()]; } },
  };
  function useStore(custom) { store = custom; }          // 시험에서 가짜 저장소를 끼울 때

  const read = (key, fallback) => {
    const raw = store.get(PREFIX + key);
    if (raw == null) return fallback;
    try { return JSON.parse(raw); } catch { return fallback; }
  };
  const write = (key, value) => store.set(PREFIX + key, JSON.stringify(value));

  // ----- 날짜 (기기 시간대 기준 "YYYY-MM-DD") -----
  // 하루 경계는 새벽 4시: 11월 13일 새벽 1시에 공부하면 11월 12일 기록이 된다.
  // 화면 값이 아니라 이 함수로만 날짜를 정해야 앱을 다시 열어도 같은 날로 계산된다.
  let clock = () => new Date();
  function useClock(fn) { clock = fn; }                    // 시험에서 날짜를 정할 때
  const pad = (n) => String(n).padStart(2, "0");
  function dateOf(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
  function today() {
    const now = clock();
    return dateOf(new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() - DAY_STARTS_AT_HOUR));
  }
  function addDays(date, n) {
    const [y, m, d] = date.split("-").map(Number);
    return dateOf(new Date(y, m - 1, d + n));
  }

  // ----- 5단계 상태: 확신도 × 정답 여부 -----
  // confidence: "sure"(확실해요) / "unsure"(헷갈려요) / "dontknow"(몰라요)
  function classify(confidence, correct) {
    if (confidence === "dontknow") return "unknown";        // 모름
    if (confidence === "sure") return correct ? "known" : "misconception"; // 앎 / 착각
    return correct ? "shaky" : "confused";                  // 불안한 앎 / 헷갈림
  }

  // ----- 상자 이동 규칙 -----
  function nextBox(box, status) {
    if (status === "known") return Math.min(Math.max(box, 0) + 1, MAINTAIN_BOX);
    if (status === "shaky") return Math.max(box, 1);        // 같은 간격으로 한 번 더
    return box >= DROP_TWO_FROM_BOX ? box - 2 : 1;          // 헷갈림·착각·모름
  }
  function intervalFor(box) {
    return box >= MAINTAIN_BOX ? MAINTAIN_DAYS : INTERVALS[Math.max(box, 1) - 1];
  }

  function get(id) { return read(`review:${id}`, null); }

  // 한 번 체크한 결과를 기록한다. 돌려주는 값: { status, record, firstToday }
  // pick: 맞춰 보기에서 고른 뜻이 맞았는지 (AC-75). 맞춰 보지 않았으면 적지 않는다
  function record(id, { confidence, correct, quiz = "def", confusedWith = null, pick }) {
    const now = today();
    const prev = get(id) ?? { box: 0, lapses: 0, history: [] };
    const status = classify(confidence, correct);
    const box = nextBox(prev.box, status);

    const rec = {
      ...prev,
      box,
      status,
      last_at: now,
      next_review_at: addDays(now, intervalFor(box)),
      lapses: prev.lapses + (status !== "known" && status !== "shaky" && prev.box >= DROP_TWO_FROM_BOX ? 1 : 0),
      history: [...prev.history, { at: now, confidence, correct, quiz, confused_with: confusedWith, ...(pick !== undefined && { pick }) }].slice(-HISTORY_KEEP),
    };
    rec.first_at = prev.first_at ?? prev.history[0]?.at ?? now;   // 처음 본 날 (이력이 20개를 넘어 잘려도 남게)
    const becameLongTerm = status === "known" && prev.box >= LONG_TERM_FROM_BOX && !prev.long_term_at;
    if (becameLongTerm) rec.long_term_at = now;
    write(`review:${id}`, rec);

    const firstToday = markToday(id, status);
    markLog(now, id, status, { isNew: prev.history.length === 0, becameLongTerm });
    return { status, record: rec, firstToday };
  }

  // ----- 오늘의 마무리 (Must #15) -----
  // 하루 학습 끝에 2~3분, 오늘 본 카드를 "다시 읽기"가 아니라 "다시 떠올리기"로 한 번 더 푼다.
  // 순서: 착각 → 틀림·헷갈림 → 혼동 쌍이 있는 오늘 용어 → 맞힌 것 2개 (섞어서) → 마지막은 맞힌 카드로 끝내기
  // 마무리 답은 복습 상자(다음 복습 날짜)를 바꾸지 않는다. 같은 날 두 번 올리면 간격 반복이 무너지기 때문이다.
  const WRAP_MAX_HARD = 3;   // 착각·틀림은 최대 3장
  const WRAP_GOOD = 2;       // 맞힌 것 2장

  function planWrap(pairs = [], rnd = Math.random) {
    const t = getToday();
    const done = new Set(t.wrapped ?? []);
    const fresh = (ids) => ids.filter((id) => !done.has(id));
    const seen = fresh(t.seen);
    if (seen.length === 0) return [];

    const hard = [...new Set([...fresh(t.misconceptions), ...fresh(t.wrong)])].slice(0, WRAP_MAX_HARD);
    const goodAll = shuffle(seen.filter((id) => !t.wrong.includes(id)), rnd);
    const hasPair = (id) => pairs.some((p) => p.a === id || p.b === id);
    const pairPick = shuffle(seen.filter((id) => hasPair(id) && !hard.includes(id)), rnd)[0];
    const good = goodAll.filter((id) => id !== pairPick).slice(0, WRAP_GOOD);

    // 틀린 것이 없고 본 카드도 3장보다 적으면 마무리할 것이 거의 없으니 건너뛴다
    if (hard.length === 0 && seen.length < 3) return [];

    const body = shuffle([...hard, ...(pairPick ? [pairPick] : []), ...good.slice(0, -1)], rnd);
    const last = good.at(-1);   // 확실히 맞힐 카드로 끝낸다 (끝이 좋아야 다음 날 다시 온다: 피크엔드 법칙)
    return [...new Set([...body, ...(last ? [last] : [])])];
  }

  // 마무리에서 푼 결과: 오늘 기록과 일지에만 남긴다 (복습 상자는 그대로)
  function practice(id, correct) {
    const status = correct ? "known" : "confused";
    markToday(id, status);
    markLog(today(), id, status, {});
    return status;
  }
  function markWrapped(ids) {
    const t = getToday();
    t.wrapped = [...new Set([...(t.wrapped ?? []), ...ids])];
    write("today", t);
  }

  // ----- 날짜별 학습 일지 (성장 기록용, 지우지 않고 계속 쌓는다) -----
  // jg:v1:log = { "2026-11-11": { seen:[id], new:[id], wrong:[id], misconceptions:[id], corrected:[id], long_term:[id] } }
  // "오늘 기록(today)"은 날짜가 바뀌면 새로 시작하지만, 일지는 날짜마다 남는다. 하루 약 1KB, 1년 약 0.3MB.
  const LOG_FIELDS = ["seen", "new", "wrong", "misconceptions", "corrected", "long_term"];
  const emptyDay = () => Object.fromEntries(LOG_FIELDS.map((f) => [f, []]));
  const BAD = new Set(["confused", "unknown", "misconception"]);

  function getLog() { return read("log", {}); }

  function addToDay(day, id, status, { isNew = false, becameLongTerm = false } = {}) {
    const push = (f) => { if (!day[f].includes(id)) day[f].push(id); };
    push("seen");
    if (isNew) push("new");
    if (BAD.has(status)) push("wrong");
    if (status === "misconception") push("misconceptions");
    if (!BAD.has(status) && day.wrong.includes(id)) push("corrected");
    if (becameLongTerm) push("long_term");
  }

  function markLog(date, id, status, flags) {
    const log = getLog();
    const day = { ...emptyDay(), ...log[date] };
    addToDay(day, id, status, flags);
    log[date] = day;
    write("log", log);
  }

  // 일지가 생기기 전(2026-11-11 이전)에 공부한 날짜를 용어별 이력에서 되살린다. 한 번만 한다.
  function ensureLog(ids) {
    if (read("log_built", false)) return false;
    const log = getLog();
    for (const id of ids) {
      const rec = get(id);
      if (!rec) continue;
      rec.history.forEach((hx, k) => {
        const status = classify(hx.confidence, hx.correct);
        const day = (log[hx.at] = { ...emptyDay(), ...log[hx.at] });
        addToDay(day, id, status, { isNew: k === 0 && !rec.first_at, becameLongTerm: rec.long_term_at === hx.at });
      });
    }
    write("log", log);
    write("log_built", true);
    return true;
  }

  // ----- 성장 통계 (내 기록 화면) -----
  function stats(terms) {
    const log = getLog();
    const dates = Object.keys(log).filter((d) => log[d].seen.length > 0).sort();
    const recs = new Map(terms.map((term) => [term.id, get(term.id)]));

    // 연속 공부일: 오늘(또는 어제)부터 거꾸로 하루도 빠지지 않은 날 수
    let streak = 0;
    let d = log[today()]?.seen.length ? today() : addDays(today(), -1);
    while (log[d]?.seen.length) { streak += 1; d = addDays(d, -1); }

    // 날짜별 누적: 그날까지 본 용어 수, 장기 기억 수
    const firstSeen = new Map();
    const longAt = new Map();
    for (const date of dates) {
      for (const id of log[date].seen) if (!firstSeen.has(id)) firstSeen.set(id, date);
      for (const id of log[date].long_term) if (!longAt.has(id)) longAt.set(id, date);
    }
    for (const [id, rec] of recs) if (rec?.long_term_at && !longAt.has(id)) longAt.set(id, rec.long_term_at);
    const cumulative = dates.map((date) => ({
      date,
      seen: [...firstSeen.values()].filter((x) => x <= date).length,
      longTerm: [...longAt.values()].filter((x) => x <= date).length,
    }));

    const byStage = {};
    for (const term of terms) {
      const s = (byStage[term.stage] ??= { total: 0, seen: 0, known: 0, longTerm: 0 });
      const rec = recs.get(term.id);
      s.total += 1;
      if (rec) s.seen += 1;
      if (rec && (rec.status === "known" || rec.status === "shaky")) s.known += 1;
      if (rec?.long_term_at) s.longTerm += 1;
    }

    const sum = (f) => dates.reduce((n, date) => n + log[date][f].length, 0);
    return {
      log, dates, streak,
      studyDays: dates.length,
      firstDate: dates[0] ?? null,
      seenTerms: [...recs.values()].filter(Boolean).length,
      longTerm: [...recs.values()].filter((r) => r?.long_term_at).length,
      totalChecks: sum("seen"),
      totalCorrected: sum("corrected"),
      totalMisconceptions: sum("misconceptions"),
      cumulative, byStage,
    };
  }

  // ----- 백업: 기록 전체를 파일로 내보내고 다시 가져오기 -----
  // 브라우저 데이터를 지우거나 휴대폰을 바꾸면 기록이 사라지므로, 사용자가 직접 파일로 보관할 수 있게 한다.
  function exportAll() {
    const data = {};
    for (const key of store.keys?.() ?? []) if (key.startsWith(PREFIX)) data[key] = store.get(key);
    return { app: "jjonggeut", format: 1, exported_at: today(), data };
  }
  function importAll(backup) {
    if (backup?.app !== "jjonggeut" || backup.format !== 1 || typeof backup.data !== "object") {
      throw new Error("쫑긋 백업 파일이 아닙니다");
    }
    const entries = Object.entries(backup.data).filter(([k, v]) => k.startsWith(PREFIX) && typeof v === "string");
    for (const [, v] of entries) JSON.parse(v);           // 깨진 값이 있으면 아무것도 바꾸지 않는다
    for (const [k, v] of entries) store.set(k, v);
    return entries.length;
  }

  // ----- 오늘 기록 (날짜가 바뀌면 새로 시작) -----
  function getToday() {
    const t = read("today", null);
    if (t && t.date === today()) return t;
    return { date: today(), seen: [], wrong: [], misconceptions: [], corrected: [] };
  }
  function markToday(id, status) {
    const t = getToday();
    const firstToday = !t.seen.includes(id);
    if (firstToday) t.seen.push(id);
    const bad = status === "confused" || status === "unknown" || status === "misconception";
    if (bad && !t.wrong.includes(id)) t.wrong.push(id);
    if (status === "misconception" && !t.misconceptions.includes(id)) t.misconceptions.push(id);
    // 오늘 틀렸던 것을 오늘 다시 맞히면 "바로잡은 것"
    if (!bad && t.wrong.includes(id) && !t.corrected.includes(id)) t.corrected.push(id);
    write("today", t);
    return firstToday;
  }

  function getSettings() { return { ...DEFAULT_SETTINGS, ...read("settings", {}) }; }
  function setSettings(patch) { write("settings", { ...getSettings(), ...patch }); }

  // ----- 오늘의 루프 기록 (F-06) -----
  // 루프 단계: 대본 없이 듣기 → 요지 적기 → 대본 보며 듣기 → 청크 뽑기 → 섀도잉 → 다시 말하기
  // jg:v1:loop:<콘텐츠 id> = { done: [단계], gist: "요지", gist_score: "yes|part|no", updated_at }
  // jg:v1:looplog = { "2026-11-12": { "<콘텐츠 id>": [단계] } }  ← 날짜별, 지우지 않는다
  const LOOP_STEPS = ["listen", "gist", "read", "chunk", "shadow", "retell"];

  function getLoop(id) { return { done: [], gist: "", gist_score: null, ...read(`loop:${id}`, {}) }; }

  function saveLoop(id, patch) {
    const rec = { ...getLoop(id), ...patch, updated_at: today() };
    write(`loop:${id}`, rec);
    return rec;
  }

  // 한 단계를 마쳤다. 콘텐츠 기록과 날짜별 기록에 함께 남긴다 (저장된 기록으로 계산: 필드워드 교훈 12)
  function markLoopStep(id, step) {
    if (!LOOP_STEPS.includes(step)) throw new Error(`모르는 루프 단계: ${step}`);
    const rec = getLoop(id);
    if (!rec.done.includes(step)) rec.done.push(step);
    saveLoop(id, { done: rec.done });
    const log = read("looplog", {});
    const day = (log[today()] ??= {});
    const steps = (day[id] ??= []);
    if (!steps.includes(step)) steps.push(step);
    write("looplog", log);
    return rec;
  }

  function loopToday() { return read("looplog", {})[today()] ?? {}; }
  function getLoopLog() { return read("looplog", {}); }

  // ----- 단어 묶음 기록 (2026-12-20) -----
  // jg:v1:slidelog = { "2026-12-20": 2 }  그날 결과를 모두 누른 묶음 수. 틀어 놓기만 한 묶음은 세지 않는다
  function markBundle() {
    const log = read("slidelog", {});
    write("slidelog", { ...log, [today()]: (log[today()] ?? 0) + 1 });
  }
  function bundlesToday() { return read("slidelog", {})[today()] ?? 0; }

  // 공부한 날 (AC-31): 대화를 한 단계 이상 한 날 + 단어 결과를 하나 이상 누른 날
  function studyDays() {
    const loops = getLoopLog(), words = getLog();
    return [...new Set([
      ...Object.keys(loops).filter((d) => Object.values(loops[d]).some((steps) => steps.length > 0)),
      ...Object.keys(words).filter((d) => words[d].seen?.length > 0),
    ])].sort();
  }

  // 연속 공부일: 오늘(아직 안 했으면 어제)부터 거꾸로, 공부한 날이 끊기지 않은 수
  function studyStreak() {
    const days = new Set(studyDays());
    let n = 0;
    let d = days.has(today()) ? today() : addDays(today(), -1);
    while (days.has(d)) { n += 1; d = addDays(d, -1); }
    return n;
  }

  // ----- 표현 카드 (F-09, 2026-11-12) -----
  // jg:v1:cards = [{ id, content_id, expr, text, added_at, mine?, mine_ko? }]  내가 모은 표현 카드 목록
  //   붙여 넣은 단어는 콘텐츠가 없으므로 글자를 카드에 담는다: { id: "w:단어", text, ipa?, ko, added_at, mine?, mine_ko? }
  // 카드를 담을 때 '먼저 떠올려 본 결과'(확신도 × 맞음)를 첫 기록으로 남겨 간격 반복을 시작한다.
  //   알았음 → sure/맞음(상자 1, 내일), 비슷했음 → unsure/맞음, 몰랐음 → dontknow (내일 다시)
  //   이동 중에서 안 나왔음(missed) → unsure/틀림
  const GUESS = { knew: ["sure", true], close: ["unsure", true], no: ["dontknow", false], missed: ["unsure", false] };
  function getCards() { return read("cards", []); }
  function hasCard(id) { return getCards().some((c) => c.id === id); }
  function addCard(card, guess = "no", pick) {
    const cards = getCards();
    if (cards.some((c) => c.id === card.id)) return false;
    cards.push({ ...card, added_at: today() });
    write("cards", cards);
    const [confidence, correct] = GUESS[guess] ?? GUESS.no;
    record(card.id, { confidence, correct, quiz: "guess", pick });
    return true;
  }

  // ----- 붙여 넣은 단어 (2026-12-20) -----
  // 같은 단어인지 볼 때 쓰는 글자: 앞뒤 빈칸·이어진 빈칸·대소문자·둥근 따옴표 차이를 없앤다
  const normalizeWord = (s) => s.normalize("NFC").replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim().toLowerCase();

  // 담기만 하고 공부한 것으로 세지 않는다: 오늘 기록·일지에 쓰면 하루 목표가 차서 그날 복습이 안 나온다.
  // history가 비어 있으면 아직 한 번도 떠올려 보지 않은 단어다. 첫 복습은 1일 뒤.
  function addWords(list) {
    const cards = getCards();
    const have = new Set(cards.map((c) => c.id));
    const fresh = list.filter((c) => !have.has(c.id) && have.add(c.id));
    const now = today();
    // 복습 기록을 먼저 쓴다: 저장 공간이 모자라 중간에 멈춰도, 복습 날짜 없는 카드가 생기지 않는다
    for (const c of fresh) {
      write(`review:${c.id}`, { box: 1, status: "unknown", last_at: now, next_review_at: addDays(now, intervalFor(1)), lapses: 0, history: [] });
    }
    write("cards", [...cards, ...fresh.map((c) => ({ ...c, added_at: now }))]);
    return fresh.length;
  }
  // 섞어 복습에서 안 나온 단어 (AC-68): 다음 복습을 내일로 당긴다. 상자는 그대로, 더 이르면 그대로
  function soon(id) {
    const rec = get(id);
    const tomorrow = addDays(today(), 1);
    if (rec && rec.next_review_at > tomorrow) write(`review:${id}`, { ...rec, next_review_at: tomorrow });
    return get(id);
  }
  const isUntried = (id) => get(id)?.history.length === 0;

  function setExample(id, mine, mine_ko) {
    write("cards", getCards().map((c) => (c.id === id ? { ...c, mine, mine_ko } : c)));
  }

  // 카드와 복습 기록을 지운다. 붙여 넣은 단어는 id에 글자가 들어 있어 일지에서도 글자를 지운다
  // ('공부한 날'과 그날의 개수는 남게 글자 없는 자리 표시 "w:"로 바꾼다)
  function removeCard(id) {
    write("cards", getCards().filter((c) => c.id !== id));
    if (store.remove) store.remove(`${PREFIX}review:${id}`);
    else write(`review:${id}`, null);
    for (const k of ["mix", "speak"]) {                 // 섞어 복습과 말하기에 나온 날
      const { [id]: gone, ...rest } = read(k, {});
      if (gone) write(k, rest);
    }
    const heard = read("listen", {});                   // 틀어 놓기의 순서. 듣던 자리가 밀리지 않게 한다
    const at = heard.order?.indexOf(id) ?? -1;
    if (at >= 0) write("listen", { order: heard.order.filter((x) => x !== id), pos: at < heard.pos ? heard.pos - 1 : heard.pos });
    if (!id.startsWith("w:")) return;
    const strip = (day) => Object.fromEntries(Object.entries(day).map(([k, v]) => [k, Array.isArray(v) ? v.map((x) => (x === id ? "w:" : x)) : v]));
    write("today", strip(getToday()));
    write("log", Object.fromEntries(Object.entries(getLog()).map(([d, day]) => [d, strip(day)])));
  }

  // 하루 목표 달성 (2026-12-20 결정, AC-32): 오늘 차례인 복습을 끝내고, 단어 한 묶음을 마쳤거나 대화를 한 단계 이상 했다
  // 담기만 하고 아직 떠올려 보지 않은 단어는 복습이 아니라 새 단어라서 세지 않는다
  // terms: 복습 카드 목록 (4단계 전에는 빈 목록)
  function goalMet(terms = []) {
    const now = today();
    const t = getToday();
    const reviewsLeft = terms.some((term) => {
      const rec = get(term.id);
      return rec && rec.history.length > 0 && rec.next_review_at <= now && !t.seen.includes(term.id);
    });
    const loopSteps = Object.values(loopToday()).reduce((n, steps) => n + steps.length, 0);
    return !reviewsLeft && (bundlesToday() >= 1 || loopSteps >= 1);
  }

  // ----- 오늘 할 카드 목록 만들기 -----
  // 복습 예정 카드를 먼저(급한 상태 순), 남는 자리만큼 새 카드. 오늘 이미 본 카드는 다시 넣지 않는다.
  const URGENCY = { misconception: 0, confused: 1, unknown: 2, shaky: 3, known: 4 };
  // 차례가 된 카드 모두 (급한 순, 하루 목표로 자르지 않는다). 이동 중 슬라이드도 쓴다
  function due(terms) {
    const seen = getToday().seen;
    const now = today();
    return terms.filter((term) => !seen.includes(term.id))
      .map((term) => ({ term, rec: get(term.id) }))
      .filter(({ rec }) => rec && rec.next_review_at <= now)
      .sort((a, b) =>
        URGENCY[a.rec.status] - URGENCY[b.rec.status] || a.rec.next_review_at.localeCompare(b.rec.next_review_at))
      .map(({ term }) => term);
  }
  // extra: 목표를 채운 뒤 "더 하기"를 눌렀을 때 오늘만 늘리는 장 수
  function plan(terms, { extra = 0 } = {}) {
    const daily_goal = getSettings().daily_goal + extra;
    const t = getToday();
    const now = today();
    const fresh = terms.filter((term) => !t.seen.includes(term.id) && !get(term.id));
    const left = Math.max(daily_goal - t.seen.length, 0);
    const dueIds = due(terms).map((term) => term.id);

    // 새 카드 최소 자리 (2026-11-12 사용자 의견: "어제 본 만큼 복습을 끝내야 새 단어가 나와서 지루하다")
    //   하루 목표의 30%(10장이면 3장)는 새 카드에 남겨 둔다. 새로움이 동기를 지켜 준다.
    //   복습이 밀리면(목표의 2배 넘게 쌓이면) 복습 빚을 막으려고 새 카드는 1장만.
    //   밀려난 복습은 가장 안정된 카드(앎, 상자가 높은 것)라서 하루 늦어져도 손해가 작다.
    const newToday = t.seen.filter((id) => (get(id)?.first_at ?? today()) === now).length;
    const minNew = dueIds.length > daily_goal * 2 ? 1 : Math.max(1, Math.round(daily_goal * MIN_NEW_RATIO));
    const reserve = Math.min(Math.max(minNew - newToday, 0), fresh.length, left);
    const reviewPart = dueIds.slice(0, left - reserve);
    const newPart = fresh.slice(0, Math.max(left - reviewPart.length, 0)).map((x) => x.id);
    return {
      goal: daily_goal,
      done: t.seen.length,
      queue: interleave(reviewPart, newPart),
      reviewCount: reviewPart.length,
      newCount: newPart.length,
      dueTotal: dueIds.length,
      minutesLeft: Math.ceil(((reviewPart.length + newPart.length) * SECONDS_PER_CARD) / 60),
    };
  }

  // 복습과 새 카드를 섞는다: 복습 2장마다 새 카드 1장 (예: 복 복 새 복 복 새 …)
  // 한쪽을 몰아서 내지 않으면 지루함이 덜하고, 섞어 풀기(교차 학습)가 구별하는 힘을 키운다.
  function interleave(reviews, fresh) {
    const out = [];
    let r = 0, f = 0;
    while (r < reviews.length || f < fresh.length) {
      for (let k = 0; k < 2 && r < reviews.length; k++) out.push(reviews[r++]);
      if (f < fresh.length) out.push(fresh[f++]);
    }
    return out;
  }

  // ----- 현황: 상태별 개수 -----
  function counts(terms) {
    const c = { known: 0, shaky: 0, confused: 0, misconception: 0, unknown: 0, longTerm: 0, unseen: 0 };
    for (const term of terms) {
      const rec = get(term.id);
      if (!rec) { c.unseen += 1; continue; }
      c[rec.status] += 1;
      if (rec.long_term_at) c.longTerm += 1;
    }
    return c;
  }

  // ----- 확인 문제 만들기 (퀴즈 사다리) -----
  // 상자 0~2: 용어 → 뜻 고르기 / 상자 3 이상: 뜻 → 용어 고르기
  // 오답 보기(그럴듯한 틀린 보기): 혼동 쌍 → 같은 단계·같은 등급 → 같은 단계 → 나머지
  // force: 문제 종류를 정해서 낼 때 (오늘의 마무리는 한 칸 쉬운 "def"로 낸다)
  function makeQuiz(term, terms, pairs, rnd = Math.random, force = null) {
    const rec = get(term.id);
    const kind = force ?? ((rec?.box ?? 0) >= 3 ? "term" : "def");
    const others = terms.filter((x) => x.id !== term.id);
    const pairIds = pairs.filter((p) => p.a === term.id || p.b === term.id).map((p) => (p.a === term.id ? p.b : p.a));

    const pick = [];
    const add = (list) => { for (const x of shuffle(list, rnd)) if (pick.length < 3 && !pick.includes(x)) pick.push(x); };
    add(others.filter((x) => pairIds.includes(x.id)));
    add(others.filter((x) => x.stage === term.stage && x.level === term.level));
    add(others.filter((x) => x.stage === term.stage));
    add(others);

    const options = shuffle([term, ...pick], rnd).map((x) => ({ id: x.id, correct: x.id === term.id }));
    return { kind, options, pairIds };
  }

  function shuffle(list, rnd) {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  return {
    classify, nextBox, intervalFor, record, get, getToday, getSettings, setSettings,
    load: read, save: write,          // slide.js가 같은 저장소와 앞머리를 쓰게
    plan, due, counts, makeQuiz, today, addDays, useStore, useClock,
    getLog, ensureLog, stats, exportAll, importAll, planWrap, practice, markWrapped,
    getLoop, saveLoop, markLoopStep, loopToday, getLoopLog, studyDays, studyStreak, markBundle, bundlesToday, goalMet, LOOP_STEPS,
    getCards, hasCard, addCard, addWords, setExample, removeCard, isUntried, soon, normalizeWord, shuffle,
    INTERVALS, MAINTAIN_BOX,
  };
})();

if (typeof module !== "undefined") module.exports = Review;
