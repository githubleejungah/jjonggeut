/* =========================================================
   쫑긋: 이동 중 슬라이드 규칙 (화면 없음, 2026-12-20)
   단어 5~10개를 한 묶음으로, 여러 바퀴를 저절로 넘긴다. 화면은 commute.js가 그린다.
   설계: docs/flows.md, 요구: docs/requirements.md AC-01~15, 28, 29, 54~58, 65~71

   바퀴
     1~2  단어·발음·뜻을 함께 (새 단어 묶음만)
     3~4  단어 → 3초 → 뜻
     5~7  뜻 → 4초 → 단어 (복습은 마지막 바퀴에서 예문까지 읽는다)
     간격이 7일 이상인 복습은 따로 묶어 3바퀴: 예문 뜻과 빈칸 문장 → 6초 → 문장 전체
     섞어 복습(mix)도 같은 3바퀴. 배운 날이 다른 단어끼리 묶는다
     문장 시간은 영어 문장 길이에 맞춘다 (sentenceMs, AC-73, 74)
   저장
     jg:v1:slide = { session: { kind, ids, orders, lap, pos, started_at } | null,
                     pending: [{ id, kind, at, b }], seq }   ← 묶음은 끝났지만 결과를 안 누른 단어 (b: 묶음 번호)
   지킬 것: 결과를 누르기 전에는 복습 기록을 하나도 바꾸지 않는다 (AC-14).
   브라우저에서는 전역 Slide로, Node.js 시험에서는 require()로 쓴다.
   ========================================================= */

const Slide = ((Review) => {
  const KEY = "slide";
  const MIN_SIZE = 5, MAX_SIZE = 10;

  // 바퀴별 앞면과 시간(밀리초). 시간은 앞면이 화면에 나온 때부터 잰다.
  const BOTH = { front: "both", back: null, frontMs: 5000, backMs: 0 };
  const TO_MEANING = { front: "word", back: "meaning", frontMs: 3000, backMs: 3000 };
  const TO_WORD = { front: "meaning", back: "word", frontMs: 4000, backMs: 3000 };
  const RECALL = [TO_MEANING, TO_MEANING, TO_WORD, TO_WORD, TO_WORD];
  const TO_WORD_THEN_EXAMPLE = { ...TO_WORD, backMs: 5000, readExample: true };
  const TO_SENTENCE = { front: "cloze", back: "sentence", frontMs: 6000, backMs: 4000 };
  const LAPS = {
    new: [BOTH, BOTH, ...RECALL],
    review: [TO_MEANING, TO_WORD, TO_WORD_THEN_EXAMPLE],         // 다시 배우는 날은 짧게 (AC-114)
    sentence: [TO_SENTENCE, TO_SENTENCE, TO_SENTENCE],
    mix: [TO_SENTENCE, TO_SENTENCE, TO_SENTENCE],
  };
  const MIX_KEY = "mix";            // jg:v1:mix = { id: { at, ex } }  섞어 복습에 마지막으로 나온 날과 예문 번호
  const SENTENCE_FROM_DAYS = 7;     // 처음에는 단어 모양부터 익힌다 (Barcroft 2004)

  const read = () => ({ session: null, pending: [], ...Review.load(KEY, {}) });
  const write = (patch) => Review.save(KEY, { ...read(), ...patch });

  function shuffle(list, rnd) {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // 바퀴마다 순서를 섞는다. 앞 바퀴의 마지막 단어가 바로 또 나오지 않게 한다 (간격: Nakata & Webb 2016)
  function makeOrders(n, laps, rnd = Math.random) {
    const orders = [];
    for (let k = 0; k < laps; k++) {
      const order = shuffle([...Array(n).keys()], rnd);
      if (n > 1 && order[0] === orders[k - 1]?.at(-1)) order.push(order.shift());
      orders.push(order);
    }
    return orders;
  }

  // 문장 문제 시간 (AC-73, AC-74): 문제 5초 + 단어마다 0.4초(7~11초), 답 3초 + 0.2초(5~7초)
  const between = (lo, x, hi) => Math.min(Math.max(x, lo), hi);
  function sentenceMs(en = "") {
    const n = en.split(/\s+/).filter((w) => /[A-Za-z]/.test(w)).length;
    return { frontMs: between(7000, 5000 + 400 * n, 11000), backMs: between(5000, 3000 + 200 * n, 7000) };
  }

  const clampSize = (n) => Math.min(Math.max(Math.round(Number(n)) || 8, MIN_SIZE), MAX_SIZE);

  // 어떤 묶음을 낼까: 차례가 된 복습 먼저, 없으면 새 단어. 남은 것이 적으면 있는 만큼만 (AC-28)
  // 아직 결과를 안 누른 단어는 다시 내지 않는다
  // 복습은 가장 급한 단어와 묻는 방식이 같은 것끼리만 묶는다 (AC-58). hasSentence(id): 문장으로 물을 예문이 있는지
  function choose(dueIds, newIds, size = Review.getSettings().slide_size, hasSentence = () => false) {
    const waiting = new Set(pending().map((p) => p.id));
    const rest = (ids) => ids.filter((id) => !waiting.has(id));
    const reviewKind = (id) => (Review.intervalFor(Review.get(id)?.box ?? 0) >= SENTENCE_FROM_DAYS && hasSentence(id) ? "sentence" : "review");
    const due = rest(dueIds);
    if (due.length) {
      const kind = reviewKind(due[0]);
      return { kind, ids: due.filter((id) => reviewKind(id) === kind).slice(0, clampSize(size)) };
    }
    const fresh = rest(newIds).slice(0, clampSize(size));
    return fresh.length ? { kind: "new", ids: fresh } : null;
  }

  // 섞어 복습 묶음 (AC-65, AC-70, AC-71, AS-31)
  // learned: [{ id, day, n }]  배운 날(day)과 예문 수(n). 오늘 차례인 복습은 부르는 쪽이 미리 뺀다 (AC-66)
  //   배운 날마다 섞어 복습에 가장 오래 안 나온 단어를 앞에 두고, 그런 날부터 하루에 1개씩 차례로 뽑는다
  function chooseMix(learned, size = Review.getSettings().slide_size) {
    const waiting = new Set(pending().map((p) => p.id));
    const log = Review.load(MIX_KEY, {});
    const lastAt = (w) => log[w.id]?.at ?? "";
    const days = new Map();
    learned.filter((w) => w.n > 0 && !waiting.has(w.id))
      .sort((a, b) => lastAt(a).localeCompare(lastAt(b)))           // 같은 날 안에서는 넘겨받은 순서를 지킨다
      .forEach((w) => days.set(w.day, [...(days.get(w.day) ?? []), w]));
    const lines = [...days.values()].sort((a, b) => lastAt(a[0]).localeCompare(lastAt(b[0])) || a[0].day.localeCompare(b[0].day));
    const picks = [];
    for (let k = 0; picks.length < clampSize(size) && lines.some((l) => l[k]); k++) {
      for (const l of lines) if (l[k] && picks.length < clampSize(size)) picks.push(l[k]);
    }
    if (!picks.length) return null;
    const ex = Object.fromEntries(picks.map((w) => [w.id, w.n > 1 && log[w.id] ? (log[w.id].ex + 1) % w.n : 0]));
    return { kind: "mix", ids: picks.map((w) => w.id), ex };
  }

  function start({ kind, ids, ex }, rnd = Math.random) {
    const session = { kind, ids, orders: makeOrders(ids.length, LAPS[kind].length, rnd), lap: 0, pos: 0, started_at: Review.today(), ...(ex && { ex }) };
    write({ session });
    if (ex) {                                                       // 다음 섞어 복습이 다른 단어와 예문을 고르게
      const at = Review.today();
      Review.save(MIX_KEY, { ...Review.load(MIX_KEY, {}), ...Object.fromEntries(ids.map((id) => [id, { at, ex: ex[id] ?? 0 }])) });
    }
    return session;
  }

  // 바퀴 수를 줄이기 전에(2026-12-26) 멈춰 둔 묶음은 지금 바퀴 수에 맞춘다
  function session() {
    const s = read().session;
    const laps = s && LAPS[s.kind].length;
    return s && s.orders.length > laps ? { ...s, orders: s.orders.slice(0, laps), lap: Math.min(s.lap, laps - 1) } : s;
  }
  function abandon() { write({ session: null }); }        // '새로 시작': 기록은 남기지 않는다

  // 지금 보여 줄 것
  function step(s = session()) {
    if (!s) return null;
    const id = s.ids[s.orders[s.lap][s.pos]];
    return { ...LAPS[s.kind][s.lap], id, kind: s.kind, ex: s.ex?.[id] ?? 0,
      lap: s.lap + 1, laps: s.orders.length, n: s.pos + 1, total: s.ids.length };
  }

  // 다음 단어로. 마지막 바퀴가 끝나면 단어 모두를 '남은 결과'로 옮기고 null을 준다
  function advance() {
    const s = session();
    if (!s) return null;
    s.pos += 1;
    if (s.pos >= s.ids.length) { s.pos = 0; s.lap += 1; }
    if (s.lap < s.orders.length) { write({ session: s }); return s; }
    const left = read().pending.filter((p) => !s.ids.includes(p.id));
    const b = (read().seq ?? 0) + 1;
    write({ session: null, seq: b, pending: [...left, ...s.ids.map((id) => ({ id, kind: s.kind, at: s.started_at, b }))] });
    return null;
  }

  // 결과를 안 누른 단어. 그사이 다른 화면에서 기록이 생긴 단어는 뺀다 (같은 단어를 두 번 기록하지 않게)
  function pending() {
    return read().pending.filter((p) => {
      const rec = Review.get(p.id);
      if (p.kind === "mix") return Boolean(rec);                    // 섞어 복습은 기록을 바꾸지 않으므로 누를 때까지 남는다
      return p.kind === "new" ? !rec || rec.history.length === 0 : rec && rec.last_at < p.at;
    });
  }

  // '나왔다 / 안 나왔다'를 눌렀다. 여기서만 복습 기록을 쓴다.
  //   새 단어: 어느 쪽이든 1일 뒤. 방금 여러 번 봐서 쉽게 떠오른 것으로 간격을 늘리지 않는다
  //   복습: 나왔으면 다음 간격, 안 나왔으면 review.js의 틀림 규칙
  // card: 새 단어가 아직 카드가 아닐 때 담을 카드 { id, content_id, expr, text }
  // pick: 맞춰 보기를 했으면 고른 뜻이 맞았는지. 틀렸으면 부르는 쪽이 ok를 false로 넘긴다 (AC-76)
  function answer(id, ok, card, pick) {
    const p = pending().find((x) => x.id === id);
    if (!p) return null;
    if (p.kind === "mix") {                                         // 날짜는 그대로, 안 나왔으면 내일로 (AC-67, AC-68)
      Review.practice(id, ok);                                      // 공부한 날과 오늘 떠올린 단어에는 들어간다
      if (!ok) Review.soon(id);
      write({ pending: read().pending.filter((x) => x.id !== id) });
      return Review.get(id);                                        // 하루 목표의 '한 묶음'으로는 세지 않는다
    }
    if (p.kind === "new" && !Review.hasCard(id)) Review.addCard(card, ok ? "close" : "missed", pick);
    else Review.record(id, { confidence: ok && p.kind !== "new" ? "sure" : "unsure", correct: ok, quiz: p.kind === "sentence" ? "sentence" : "slide", pick });
    write({ pending: read().pending.filter((x) => x.id !== id) });
    if (!pending().some((x) => x.b === p.b)) Review.markBundle();     // 이 묶음의 마지막 결과를 눌렀다
    return Review.get(id);
  }

  // 단어를 지웠을 때: 남은 결과에서 빼고, 멈춘 묶음에 들어 있으면 그 묶음은 버린다
  function forget(id) {
    const { session: s, pending: p } = read();
    write({ session: s?.ids.includes(id) ? null : s, pending: p.filter((x) => x.id !== id) });
  }

  /* ---------- 읽을 글자 다듬기 ---------- */
  // 표현에는 자리 표시(~)와 설명이 섞여 있다: "be good at + ~ing" → "be good at doing"
  function sayEn(text) {
    return text
      .replace(/\([^)]*[가-힣][^)]*\)/g, " ").replace(/[가-힣]+/g, " ")
      .replace(/\+?\s*~ing/g, " doing").replace(/[~+]/g, " ")
      .replace(/\s+([?.!,])/g, "$1").replace(/\s{2,}/g, " ").replace(/^[\s.,]+/, "").trim();
  }
  // 뜻은 괄호 속 풀이를 빼고 읽는다. 괄호뿐이면 그대로 읽는다
  function sayKo(text) {
    const tidy = (s) => s.replace(/~/g, " ").replace(/\s{2,}/g, " ").trim();
    return tidy(text.replace(/\([^)]*\)/g, " ")) || tidy(text);
  }

  return { LAPS, MIN_SIZE, MAX_SIZE, makeOrders, clampSize, sentenceMs, choose, chooseMix, start, session, abandon, step, advance,
    pending, answer, forget, sayEn, sayKo };
})(typeof module !== "undefined" ? require("./review.js") : Review);

if (typeof module !== "undefined") module.exports = Slide;
