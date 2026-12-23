/* =========================================================
   쫑긋: 토끼의 당근밭 (2026-12-24, docs/requirements.md AC-96~98)
   모은 표현이 얼마나 오래 기억에 남았는지를 밭으로 보여 준다. 많이 담은 것보다 오래 간 것이 눈에 띄게 한다.
     씨앗 담았지만 안 외움 / 새싹 1~3일 / 잎 7~14일 / 당근 30일 이상 (다음 복습까지의 간격)
   저장하는 것은 없다. 복습 기록(jg:v1:review)의 상자를 읽어 그때그때 센다.
   위쪽 Garden은 화면 없는 규칙(Node.js로 시험), 아래쪽은 화면이다.
   ========================================================= */

const Garden = ((Review) => {
  const STAGES = ["seed", "sprout", "leaf", "carrot"];
  const LEAF_FROM = 7, CARROT_FROM = 30;      // 일

  function stageOf(id) {
    const rec = Review.get(id);
    if (!rec?.history?.length) return "seed";
    const days = Review.intervalFor(rec.box);
    return days >= CARROT_FROM ? "carrot" : days >= LEAF_FROM ? "leaf" : "sprout";
  }

  // 단계마다 표현이 몇 개인지. 네 수를 더하면 모은 표현의 수와 같다 (AC-97, AC-98)
  function count(cards) {
    const n = Object.fromEntries(STAGES.map((s) => [s, 0]));
    for (const c of cards) n[stageOf(c.id)] += 1;
    return n;
  }

  return { STAGES, stageOf, count };
})(typeof module !== "undefined" ? require("./review.js") : Review);

if (typeof module !== "undefined") module.exports = Garden;

/* ---------- 화면 ---------- */

// 식물 그림 (24 x 30). 아래 y=24가 땅이다. 색뿐 아니라 모양과 키도 단계마다 다르게 그린다
const PLANTS = {
  seed: '<ellipse cx="12" cy="24" rx="4" ry="3" fill="#e8c98f" stroke="#8a6238" stroke-width="1"/>',
  sprout: '<path d="M12 25V17" stroke="#6fae5c" stroke-width="2" stroke-linecap="round"/>'
    + '<path d="M12 18C8 18 6 15 6 13C10 13 12 15 12 18ZM12 18C16 18 18 15 18 13C14 13 12 15 12 18Z" fill="#8cc873"/>',
  leaf: '<path d="M12 25V8M12 25C10 19 7 16 5 13M12 25C14 19 17 16 19 13" stroke="#4f9a4a" stroke-width="2" fill="none" stroke-linecap="round"/>'
    + '<ellipse cx="12" cy="7" rx="3" ry="5" fill="#6fb95f"/><ellipse cx="5" cy="12" rx="2.6" ry="4.4" transform="rotate(-28 5 12)" fill="#6fb95f"/>'
    + '<ellipse cx="19" cy="12" rx="2.6" ry="4.4" transform="rotate(28 19 12)" fill="#6fb95f"/>',
  carrot: '<path d="M12 11V3M12 11C10 8 8 6 7 4M12 11C14 8 16 6 17 4" stroke="#5aa84f" stroke-width="2.4" fill="none" stroke-linecap="round"/>'
    + '<path d="M6.5 13C6.5 10.5 9 10 12 10S17.5 10.5 17.5 13C17.5 19 14 28 12 28S6.5 19 6.5 13Z" fill="#f28c38"/>'
    + '<path d="M8 15H11M13.5 18.5H16M9.5 21.5H12" stroke="#cf6a1c" stroke-width="1.2" stroke-linecap="round"/>',
};
const PLANTS_SHOWN = 20;         // 한 단계에 그리는 그림 수. 더 있으면 "+n"으로 적는다

function plantArt(stage, n) {
  const row = h("span", { class: "garden-bed", "aria-hidden": "true" });
  row.innerHTML = `<svg viewBox="0 0 24 30">${PLANTS[stage]}</svg>`.repeat(Math.min(n, PLANTS_SHOWN));
  if (n > PLANTS_SHOWN) row.append(h("span", { class: "garden-more" }, `+${n - PLANTS_SHOWN}`));
  return row;
}

// 내 기록 맨 위 (AC-96): 지금의 토끼 1마리와 밭 1개
function gardenCard(cards) {
  const n = Garden.count(cards);
  const st = rabbitState();
  return h("section", { class: "card garden" },
    h("div", { class: "garden-head" },
      Rabbit.el({ chub: st.chub, wear: todayOccasion()?.wear, sick: st.stage === "sick", label: t("rabbit.alt") }, "rabbit-art"),
      h("div", {},
        h("h3", {}, t("garden.title")),
        h("p", { class: "small" }, n.carrot ? t("garden.carrots", { n: n.carrot }) : t(cards.length ? "garden.first" : "garden.empty")))),
    h("ul", { class: "garden-rows" }, Garden.STAGES.map((s) => h("li", { class: `garden-row${n[s] ? "" : " none"}` },
      h("p", {}, h("b", {}, t(`garden.${s}`)), " ", h("span", { class: "muted small" }, t(`garden.${s}.desc`)),
        h("b", { class: "garden-num" }, t("progress.unit.card", { n: n[s] }))),
      plantArt(s, n[s])))),
    h("p", { class: "muted small" }, t("garden.rule")));
}
