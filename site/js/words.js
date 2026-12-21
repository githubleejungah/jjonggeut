/* =========================================================
   쫑긋: 내 단어 넣기 (2026-12-20, docs/requirements.md AC-16~22)
   클로드와 대화하다 모은 단어를 한 줄에 하나씩 붙여 넣는다.
     단어 | 발음 기호 | 뜻 | 예문 | 예문 뜻
   위쪽 Words는 화면 없는 규칙(Node.js로 시험), 아래쪽은 화면이다.
   붙여 넣은 내용은 이 기기의 저장소에만 둔다. 이 파일에는 인터넷으로 보내는 코드를 넣지 않는다 (AC-20).
   ========================================================= */

const Words = ((Review) => {
  const HEADS = new Set(["단어", "표현", "word", "expression"]);
  const tidy = (s) => (s ?? "").replace(/\*\*|`/g, "").replace(/\s+/g, " ").trim();

  // 글을 줄마다 다섯 칸으로 나눈다. 클로드가 표로 답해도 읽는다 (앞뒤의 |, 머리 줄, --- 줄)
  function parse(text) {
    const rows = [];
    text.split(/\r?\n/).forEach((raw, i) => {
      let line = raw.trim();
      if (!line || /^```/.test(line) || /^[\s|:\-–—=]+$/.test(line)) return;
      line = line.replace(/^(?:[-*•]|\d+[.)])\s+/, "");
      if (line.startsWith("|")) line = line.slice(1).replace(/\|\s*$/, "");
      const cells = line.split(line.includes("|") ? "|" : "\t").map(tidy);
      if (HEADS.has(cells[0].toLowerCase())) return;
      const [word, ipa = "", ko = "", en = "", ...rest] = cells;
      const missing = [!/[A-Za-z]/.test(word) && "word", !ko && "meaning"].filter(Boolean);
      rows.push({ line: i + 1, word, ipa, ko, en, en_ko: rest.join(" ").trim(), missing });
    });
    return rows;
  }

  // 줄마다 어떻게 할지 정한다
  //   bad      단어나 뜻이 없다 → 담지 않는다 (AC-18)
  //   have     이미 담았다 → 새 카드를 만들지 않는다 (AC-19)
  //   example  이미 담았지만 개인 예문이 비어 있다 → 예문만 채운다
  //   new      새로 담는다. 콘텐츠의 표현과 같은 글자면 그 표현으로 담는다
  // expressions: [{ id, content_id, expr, text }]  콘텐츠의 표현 전체
  function sort(rows, expressions) {
    const key = Review.normalizeWord;
    const cards = new Map(Review.getCards().map((c) => [key(c.text), c]));
    const exprs = new Map(expressions.map((e) => [key(e.text), e]));
    const inPaste = new Set();
    return rows.map((row) => {
      if (row.missing.length) return { ...row, state: "bad" };
      const k = key(row.word);
      const card = cards.get(k);
      const again = inPaste.has(k);
      inPaste.add(k);
      if (again) return { ...row, state: "have" };
      if (card) return { ...row, id: card.id, state: row.en && !card.mine ? "example" : "have" };
      const expr = exprs.get(k);
      const mine = { mine: row.en || undefined, mine_ko: (row.en && row.en_ko) || undefined };
      return { ...row, state: "new", card: expr
        ? { ...expr, own: true, ...mine }
        : { id: `w:${k}`, text: row.word, ipa: row.ipa || undefined, ko: row.ko, ...mine } };
    });
  }

  function save(sorted) {
    const added = Review.addWords(sorted.filter((r) => r.state === "new").map((r) => r.card));
    const filled = sorted.filter((r) => r.state === "example");
    filled.forEach((r) => Review.setExample(r.id, r.en, r.en_ko || undefined));
    return { added, filled: filled.length };
  }

  const safe = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");     // 정규식에서 뜻이 있는 글자를 그냥 글자로
  // 예문 속에서 단어를 찾는다 (끝이 바뀐 꼴까지: delay → delayed). 못 찾으면 null
  // 똑같은 글자를 먼저 찾는다: art를 찾을 때 article이 앞에 있어도 art를 고르게
  function findIn(sentence, word) {
    const words = Review.normalizeWord(word).split(" ");
    const find = (parts, end) => sentence.match(new RegExp(`\\b${parts.join("\\s+")}${end}`, "i"))?.[0];
    return find(words.map(safe), "(?![A-Za-z'])")
      ?? find(words.map((w) => safe(w.length > 3 ? w.replace(/[ey]$/, "") : w) + "[A-Za-z']*"), "") ?? null;
  }

  // 빈칸 문장. 같은 말이 여러 번 나오면 모두 가린다 (하나라도 남으면 답이 보인다)
  // 다른 단어의 일부(article 속 art)는 건드리지 않는다
  function blank(sentence, match) {
    if (!match) return null;
    const out = sentence.replace(new RegExp(`(^|[^A-Za-z])${safe(match)}(?![A-Za-z])`, "gi"), "$1____");
    return out === sentence ? null : out;
  }

  return { parse, sort, save, findIn, blank };
})(typeof module !== "undefined" ? require("./review.js") : Review);

if (typeof module !== "undefined") module.exports = Words;

/* ---------- 화면 ---------- */

const allExpressions = () => state.contents.flatMap((c) =>
  (c.expressions ?? []).map((e, n) => ({ id: `${c.id}:${n}`, content_id: c.id, expr: n, text: e.text })));

function renderWords() {
  renderTopbar(false);
  const input = h("textarea", { class: "gist-input", id: "words-input", rows: 7, spellcheck: "false", autocomplete: "off",
    placeholder: t("mywords.placeholder") });
  const preview = h("div", { "aria-live": "polite" });
  const show = () => drawPreview(input, preview);
  fill(app,
    h("h2", {}, t("mywords.title")),
    h("p", {}, t("mywords.desc")),
    !Link.isOn() && h("nav", { class: "link-list" }, linkRow("#/link", "both", t("link.title"), t("link.row.off"))),
    h("section", { class: "card" },
      h("label", { for: "words-input" }, h("b", {}, t("mywords.label"))),
      h("p", { class: "muted small words-format" }, t("mywords.format")),
      input,
      h("button", { class: "btn primary wide", type: "button", onclick: show }, ...withIcon("eye", t("mywords.preview"))),
      preview),
    h("details", { class: "card words-help" },
      h("summary", {}, t("mywords.ask.title")),
      h("p", { class: "small" }, t("mywords.ask.desc")),
      h("p", { class: "words-ask" }, t("mywords.ask.text"))),
    h("p", { class: "muted small" }, t("mywords.private")));
}

// 담기 전에 어떻게 읽었는지 먼저 보여 준다 (AC-16)
function drawPreview(input, box) {
  const rows = Words.sort(Words.parse(input.value), allExpressions());
  const todo = rows.filter((r) => r.state === "new" || r.state === "example").length;
  const badge = (r) => (r.state === "bad"
    ? t("mywords.state.bad", { what: r.missing.map((m) => t(`mywords.missing.${m}`)).join(", ") })
    : t(`mywords.state.${r.state}`));
  const item = (r) => h("li", { class: r.state === "new" || r.state === "example" ? "" : "off" },
    h("p", {}, h("b", { lang: "en" }, r.word || "-"), " ", r.ipa && h("span", { class: "muted small" }, r.ipa)),
    r.ko && h("p", {}, r.ko),
    r.en && h("p", { class: "small", lang: "en" }, r.en),
    r.en_ko && h("p", { class: "muted small" }, r.en_ko),
    h("p", { class: "words-state small" }, icon(r.state === "new" || r.state === "example" ? "check" : "info"),
      r.state === "bad" ? t("mywords.line", { n: r.line }) : null, badge(r)));
  if (!rows.length) { box.replaceChildren(h("p", { class: "warn-line" }, t("mywords.none"))); return; }
  box.replaceChildren(
    h("ul", { class: "words-list" }, rows.map(item)),
    todo > 0
      ? h("button", { class: "btn primary wide", type: "button", onclick: () => {
          const { added, filled } = Words.save(rows);
          drawSaved(added, filled);
        } }, ...withIcon("plus", t("mywords.save", { n: todo })))
      : h("p", { class: "warn-line" }, t("mywords.nothing")));
  box.scrollIntoView({ block: "start", behavior: "smooth" });
}

function drawSaved(added, filled) {
  app.replaceChildren(
    h("h2", {}, t("mywords.title")),
    h("section", { class: "card" },
      h("p", { class: "goal-line" }, icon("check"), t("mywords.saved", { n: added + filled })),
      filled > 0 && h("p", { class: "small" }, t("mywords.saved.example", { n: filled })),
      added > 0 && h("p", {}, t("mywords.saved.next")),
      h("button", { class: "btn primary wide", type: "button", onclick: openCommute }, ...withIcon("walk", t("home.commute"))),
      h("a", { class: "btn wide", href: "#/" }, t("back"))));
  window.scrollTo(0, 0);
}

// 내 기록의 '지우기': 한 번 더 묻고 지운다. 되돌릴 수 없다
function removeButton(card, onDone) {
  const box = h("div", { class: "remove-row" });
  const ask = () => box.replaceChildren(
    h("span", { class: "small" }, t("mywords.remove.ask")),
    h("button", { class: "btn small", type: "button", onclick: () => { Slide.forget(card.id); Review.removeCard(card.id); onDone(); } }, t("mywords.remove")),
    h("button", { class: "btn small", type: "button", onclick: idle }, t("mywords.remove.no")));
  const idle = () => box.replaceChildren(
    h("button", { class: "text-btn small", type: "button", "aria-label": `${card.text}: ${t("mywords.remove")}`, onclick: ask }, t("mywords.remove")));
  idle();
  return box;
}
