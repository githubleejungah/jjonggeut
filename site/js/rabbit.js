/* =========================================================
   쫑긋 — 토끼 그리기 · 간식 흐름 · 계절과 기념일 (2026-11-12)
   그림 파일(img/rabbit.svg) 대신 코드로 그린다. 그래야
     - 살이 옆으로 붙고(키는 그대로, 몸·볼살·발만 넓어진다)
     - 계절·기념일 소품을 씌우고
     - 표정(웃음·오물오물·운동·묵념)을 바꿀 수 있다.
   그림 문자열은 이 파일의 고정된 도형만으로 만든다(사용자 글을 넣지 않는다).
   ========================================================= */

const Rabbit = (() => {
  // 화풍 (2026-11-12 사용자 의견): 선이 약하다 → 진한 밤색 두꺼운 선, 세로로 긴 타원 눈.
  // 다른 작가의 캐릭터를 따라 그리지 않고 '두꺼운 선·단순한 눈' 같은 일반적인 화풍만 참고했다
  const LINE = "#3B2E2A", SW = 3.2, FUR = "#FFFDF7", INK = "#2E2422", EAR = "#F6C3CC", BLUSH = "#F7B3BF", NOSE = "#C98B86";
  const MAX_CHUB = 3;

  /* ---------- 몸 ---------- */
  // 구조 (2026-11-12 사용자 의견으로 다시 그림): 둥근 머리 + 머리의 1.5배인 몸통.
  //   귀는 정면이 아니라 바깥으로 살짝 틀어(분홍 속살이 바깥쪽으로 치우쳐 가늘게 보인다),
  //   머리 아래 양옆에 말랑한 볼살 한 덩이, 미간을 넓게 둔 콩 같은 눈, 짧고 뭉툭한 앞발.
  // chub 0~3: 몸통 가로 반지름 50→68 (옆살), 볼살·발이 조금씩 벌어진다. 머리 크기와 키는 그대로
  const HEAD_Y = -20, HX = 33, HY = 28, BODY_Y = 15;
  function geom(chub) {
    const c = Math.max(0, Math.min(MAX_CHUB, chub | 0));
    const bx = 50 + 6 * c;
    return { c, hx: HX, hy: HY, bx, by: 33 + 0.5 * c, cheekX: 25 + 0.6 * c, cheekR: 10 + 0.5 * c,
      footX: 22 + 3 * c, pawX: 13 + c, side: bx };
  }

  function body(g) {
    const { hx, hy, bx, by, cheekX, cheekR, footX, pawX } = g;
    const ear = (sx, rot) => `<ellipse cx="${sx * 15}" cy="-60" rx="8" ry="13" transform="rotate(${rot} ${sx * 15} -60)"/>`;
    const earIn = (sx, rot) => `<ellipse cx="${sx * 17.3}" cy="-59" rx="3" ry="8.5" transform="rotate(${rot} ${sx * 15} -60)" fill="${EAR}"/>`;
    return `<g stroke="${LINE}" stroke-width="${SW}" stroke-linejoin="round" fill="${FUR}">
      ${ear(-1, -18)}${ear(1, 22)}
      <ellipse cx="${-footX}" cy="45" rx="10" ry="4.6"/><ellipse cx="${footX}" cy="45" rx="10" ry="4.6"/>
      <ellipse cx="0" cy="${BODY_Y}" rx="${bx}" ry="${by}"/></g>
    ${earIn(-1, -18)}${earIn(1, 22)}
    <g stroke="${LINE}" stroke-width="${SW}" fill="${FUR}">
      <ellipse cx="0" cy="${HEAD_Y}" rx="${hx}" ry="${hy}"/>
      <circle cx="${-cheekX}" cy="-6" r="${cheekR}"/><circle cx="${cheekX}" cy="-6" r="${cheekR}"/></g>
    <g fill="${FUR}"><ellipse cx="0" cy="${HEAD_Y}" rx="${hx - SW / 2}" ry="${hy - SW / 2}"/>
      <circle cx="${-cheekX}" cy="-6" r="${cheekR - SW / 2}"/><circle cx="${cheekX}" cy="-6" r="${cheekR - SW / 2}"/></g>
    <g stroke="${LINE}" stroke-width="${SW}" fill="${FUR}">
      <ellipse cx="${-pawX}" cy="12" rx="6.5" ry="7.5" transform="rotate(12 ${-pawX} 12)"/>
      <ellipse cx="${pawX}" cy="12" rx="6.5" ry="7.5" transform="rotate(-12 ${pawX} 12)"/></g>`;
  }

  function face(g, kind) {
    const blush = kind === "calm" ? "" :
      `<ellipse cx="-22" cy="-11" rx="5.5" ry="3" fill="${BLUSH}"/><ellipse cx="22" cy="-11" rx="5.5" ry="3" fill="${BLUSH}"/>`;
    const eyes = kind === "sick"
      ? `<path d="M-19 -24 L-12 -21 M-19 -18 L-12 -21 M19 -24 L12 -21 M19 -18 L12 -21" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>`
      : kind === "calm"
      ? `<path d="M-19 -21 Q-15 -18 -11 -21 M11 -21 Q15 -18 19 -21" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>`
      : `<ellipse cx="-15" cy="-22" rx="3.2" ry="4.3" fill="${INK}"/><ellipse cx="15" cy="-22" rx="3.2" ry="4.3" fill="${INK}"/>`;
    const mouth = kind === "sick"
      ? `<path d="M-4 6 Q-2 4 0 6 Q2 8 4 6" fill="none" stroke="${INK}" stroke-width="1.6" stroke-linecap="round"/>`
      : kind === "chew"
      ? `<path d="M0 2.4 L0 3.8" stroke="${INK}" stroke-width="1.6" stroke-linecap="round"/><ellipse cx="0" cy="6" rx="2.6" ry="2" fill="${INK}"/>`
      : `<path d="M0 2.6 L0 4.4 M-4.4 5.8 Q-2.2 8.6 0 4.4 Q2.2 8.6 4.4 5.8" fill="none" stroke="${INK}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`;
    const nose = `<path d="M-3 0 Q0 -1.4 3 0 Q1.4 2.4 0 2.6 Q-1.4 2.4 -3 0 Z" fill="${NOSE}" stroke="${LINE}" stroke-width="0.8" stroke-linejoin="round"/>`;
    return `${eyes}${blush}<g transform="translate(0 -15)">${nose}${mouth}</g>`;
  }

  /* ---------- 간식 · 운동 ---------- */
  const carrot = (x, y, r = 35) => `<g transform="translate(${x} ${y}) rotate(${r})">
      <path d="M-4.5 0 L4.5 0 L0 17 Z" fill="#F0A15A" stroke="#D98A45" stroke-width="0.8" stroke-linejoin="round"/>
      <path d="M-2.5 3.5 L0.5 4 M-1.5 8 L1.5 8.5" stroke="#D98A45" stroke-width="0.8"/>
      <ellipse cx="-2" cy="-3" rx="1.6" ry="3.6" fill="#7FB77E" transform="rotate(-20 -2 -3)"/>
      <ellipse cx="2" cy="-3" rx="1.6" ry="3.6" fill="#7FB77E" transform="rotate(20 2 -3)"/></g>`;
  const strawberry = (x, y) => `<g transform="translate(${x} ${y})">
      <path d="M0 13 C-9 6 -8 -2 0 -1 C8 -2 9 6 0 13 Z" fill="#E2675F" stroke="#C9534C" stroke-width="0.8"/>
      <path d="M-4 -1 L0 -4 L4 -1 L0 0 Z" fill="#7FB77E"/>
      <g fill="#F7E3A3"><circle cx="-3" cy="3" r="0.7"/><circle cx="2" cy="2.5" r="0.7"/><circle cx="0" cy="7" r="0.7"/><circle cx="3.5" cy="6" r="0.7"/></g></g>`;
  const snack = (g, n) => (n % 2 ? strawberry(7, -8) : carrot(8, -11));
  const workout = (g) => `
    <path d="M${-g.hx * 0.86} -34 Q0 -52 ${g.hx * 0.86} -34" fill="none" stroke="#6AA8A0" stroke-width="6" stroke-linecap="round"/>
    <path d="M${g.hx * 0.82} -36 l7 -6 m-7 6 l8 1" stroke="#6AA8A0" stroke-width="3" stroke-linecap="round"/>
    <path d="M${-g.hx - 4} -34 q-3 5 0 7 q3 -2 0 -7 Z" fill="#BFE0F2" stroke="#9CC0E6" stroke-width="0.6"/>`;

  /* ---------- 소품 ---------- */
  // back: 몸 뒤에 그리는 것, front: 몸 앞(얼굴 위)에 그리는 것
  const flower = (x, y, s, petal, center) => {
    let p = "";
    for (let i = 0; i < 5; i++) p += `<ellipse cx="0" cy="${-3.2 * s}" rx="${2.3 * s}" ry="${3.4 * s}" fill="${petal}" transform="rotate(${i * 72})"/>`;
    return `<g transform="translate(${x} ${y})">${p}<circle r="${1.6 * s}" fill="${center}"/></g>`;
  };
  const stick = (x, y1, y2) => `<path d="M${x} ${y1} L${x} ${y2}" stroke="#9C8467" stroke-width="2" stroke-linecap="round"/>`;

  // 태극기 (가로 24 × 세로 16). 태극: 위 빨강·아래 파랑, 건·곤 대각선(33.69도)으로 기울임.
  // 괘: 왼쪽 위 건(이어진 막대 셋), 오른쪽 아래 곤(끊긴 막대 셋), 오른쪽 위 감(끊김·이어짐·끊김), 왼쪽 아래 리(이어짐·끊김·이어짐)
  function taegeukgi(x, y, k = 1) {
    const r = 4, cx = 12, cy = 8;
    const red = `M${-r} 0 A${r} ${r} 0 0 1 ${r} 0 A${r / 2} ${r / 2} 0 0 0 0 0 A${r / 2} ${r / 2} 0 0 1 ${-r} 0 Z`;
    const bars = (pattern, ang) => {         // pattern: 안쪽부터 바깥쪽 막대, 1=이어진 막대 0=끊긴 막대
      const d = 7.4;
      let s = "";
      pattern.forEach((solid, i) => {
        const off = d - 1.4 + i * 1.4;
        s += solid
          ? `<rect x="${off - 0.45}" y="-2.2" width="0.9" height="4.4"/>`
          : `<rect x="${off - 0.45}" y="-2.2" width="0.9" height="1.9"/><rect x="${off - 0.45}" y="0.3" width="0.9" height="1.9"/>`;
      });
      return `<g transform="translate(${cx} ${cy}) rotate(${ang})">${s}</g>`;
    };
    return `<g transform="translate(${x} ${y}) scale(${k})">
      <rect width="24" height="16" fill="#FFF" stroke="#D6D0C6" stroke-width="0.6"/>
      <g transform="translate(${cx} ${cy}) rotate(33.69)"><circle r="${r}" fill="#0047A0"/><path d="${red}" fill="#CD2E3A"/></g>
      <g fill="#222">${bars([1, 1, 1], 213.69)}${bars([0, 0, 0], 33.69)}${bars([0, 1, 0], 326.31)}${bars([1, 0, 1], 146.31)}</g></g>`;
  }
  const flagHeld = (g) => `${stick(g.side - 2, 44, -34)}${taegeukgi(g.side - 2, -34, 1.4)}`;

  const WEAR = {
    spring: { front: () => flower(21, -45, 1.1, "#F6C1CC", "#F2D16B") + flower(29, -39, 0.7, "#FBE0E6", "#F2D16B") },
    summer: { front: () => `<ellipse cx="0" cy="-44" rx="35" ry="7" fill="#E8CF97" stroke="#CDB27A" stroke-width="0.8"/>
      <path d="M-19 -45 Q-18 -65 0 -65 Q18 -65 19 -45 Z" fill="#EFD9A6" stroke="#CDB27A" stroke-width="0.8"/>
      <rect x="-19" y="-50" width="38" height="4.5" fill="#9CC0E6"/>` },
    autumn: { front: () => `<path d="M-27 3 Q0 17 27 3" fill="none" stroke="#C9774F" stroke-width="8" stroke-linecap="round"/>
      <path d="M15 10 l5 15" stroke="#C9774F" stroke-width="7" stroke-linecap="round"/>
      <path d="M17 23 l5 2" stroke="#F0D9B5" stroke-width="2"/>` },
    winter: { front: () => `<path d="M-17 -54 Q0 -86 17 -54" fill="none" stroke="#8FA7BF" stroke-width="3"/>
      <circle cx="-17" cy="-53" r="9.5" fill="#E9EEF3" stroke="#C9D3DD"/><circle cx="17" cy="-53" r="9.5" fill="#E9EEF3" stroke="#C9D3DD"/>
      <circle cx="-17" cy="-53" r="5" fill="#F5F7FA"/><circle cx="17" cy="-53" r="5" fill="#F5F7FA"/>` },
    newyear: { back: () => {   // 해돋이
      let rays = "";
      for (let i = -3; i <= 3; i++) rays += `<path d="M0 -46 L${Math.sin(i * 0.38) * 66} ${-46 - Math.cos(i * 0.38) * 32}" stroke="#F6D7A8" stroke-width="3" stroke-linecap="round"/>`;
      return `${rays}<circle cx="0" cy="-46" r="26" fill="#F8DDB0"/>`;
    } },
    seollal: { front: (g) => {   // 색동 목도리 + 복주머니
      const cols = ["#C65B5B", "#E7B65C", "#7FB77E", "#6E8FC9", "#B98BC0"];
      let stripes = "";
      cols.forEach((col, i) => {
        const x0 = -27 + (i * 54) / cols.length, x1 = -27 + ((i + 1) * 54) / cols.length;
        const y = (x) => 3 + 13 * (1 - (x / 28) ** 2);
        stripes += `<path d="M${x0} ${y(x0)} L${x1} ${y(x1)}" stroke="${col}" stroke-width="7"/>`;
      });
      const px = g.side - 8;
      return `${stripes}<g transform="translate(${px} 26) scale(1.3)">
        <path d="M-7 0 Q-10 12 0 12 Q10 12 7 0 Q0 -3 -7 0 Z" fill="#C65B5B" stroke="#A84848" stroke-width="0.8"/>
        <path d="M-5 0 Q0 -6 5 0" fill="none" stroke="#D9B45A" stroke-width="1.6"/><circle cx="0" cy="6" r="2" fill="#D9B45A"/></g>`;
    } },
    flag: { front: flagHeld },
    gaecheon: { back: () => `<g fill="#E3EDF7"><circle cx="-40" cy="-42" r="9"/><circle cx="-31" cy="-46" r="11"/><circle cx="-22" cy="-41" r="8"/>
      <circle cx="44" cy="-50" r="7"/><circle cx="52" cy="-53" r="9"/><circle cx="60" cy="-49" r="6"/></g>`, front: flagHeld },
    labor: { front: (g) => `<g transform="translate(${g.side - 6} 22) scale(1.4)">
      <path d="M-1 -12 q2 -3 0 -6 M4 -12 q2 -3 0 -6" fill="none" stroke="#CDBFAF" stroke-width="1.2" stroke-linecap="round"/>
      <rect x="-5" y="-8" width="13" height="15" rx="2.5" fill="#FFF" stroke="#CDBFAF"/>
      <path d="M8 -4 q5 0 5 4 q0 4 -5 4" fill="none" stroke="#CDBFAF" stroke-width="1.6"/>
      <rect x="-3.5" y="-6.5" width="10" height="2.5" rx="1" fill="#A57C5B"/></g>` },
    children: { front: (g) => {   // 바람개비
      const x = g.side + 6, y = -24;
      const blades = ["#F4A7B6", "#8DB6E2", "#EFC75A", "#8DBE9F"].map((col, i) =>
        `<path d="M0 0 L0 -17 Q11 -14 0 0 Z" fill="${col}" stroke="#FFF" stroke-width="0.5" transform="rotate(${i * 90 + 20})"/>`).join("");
      return `${stick(x, 34, y)}<g transform="translate(${x} ${y})">${blades}<circle r="2.4" fill="#D9B45A"/></g>`;
    } },
    buddha: { front: (g) => {   // 연등 (연꽃 모양 등)
      const x = g.side + 6, y = -8;
      let petals = "";
      for (let i = -2; i <= 2; i++) petals += `<ellipse cx="${i * 3.2}" cy="0" rx="3" ry="7" fill="${i % 2 ? "#F4B6C2" : "#F8CDD6"}" stroke="#E79AAB" stroke-width="0.5" transform="rotate(${i * 16} ${i * 3.2} 5)"/>`;
      return `<path d="M${x - 12} -36 Q${x - 4} -36 ${x} -12" fill="none" stroke="#9C8467" stroke-width="1.6"/>
        <g transform="translate(${x} ${y}) scale(1.5)"><ellipse cx="0" cy="6" rx="9" ry="3" fill="#9CC3AE"/>${petals}
        <path d="M-2 13 L2 13 L0 18 Z" fill="#E7B65C"/></g>`;
    } },
    memorial: { face: "calm", front: (g) => {   // 흰 국화 한 송이 (현충일: 꽃가루·뛰기 없음)
      let p = "";
      for (let i = 0; i < 14; i++) p += `<ellipse cx="0" cy="-4.6" rx="1.3" ry="4" fill="#FBFBF8" stroke="#D9D9D0" stroke-width="0.4" transform="rotate(${i * 25.7})"/>`;
      const x = g.side - 6;
      return `<path d="M${x - 8} 40 Q${x - 4} 24 ${x} 8" fill="none" stroke="#7FA37E" stroke-width="1.8"/>
        <ellipse cx="${x - 4}" cy="26" rx="2.2" ry="4.5" fill="#9CC3AE" transform="rotate(-40 ${x - 4} 26)"/>
        <g transform="translate(${x} 6) scale(1.5)">${p}<circle r="2.2" fill="#F1E3B0"/></g>`;
    } },
    hangeul: { front: (g) => `<g transform="translate(${g.side - 22} 14) scale(1.3)">
      <rect width="20" height="20" rx="4" fill="#FFF8E6" stroke="#D8C69A"/>
      <text x="10" y="14.6" text-anchor="middle" font-size="13" font-weight="700" fill="#5A4A3A" font-family="sans-serif">한</text></g>` },
    chuseok: {
      back: () => `<circle cx="40" cy="-50" r="21" fill="#F7E3A3"/><circle cx="33" cy="-56" r="4" fill="#F1D88E"/><circle cx="46" cy="-44" r="2.6" fill="#F1D88E"/>`,
      front: (g) => [["#F8CDD6", -g.footX - 14], ["#CFE3C8", g.footX + 14], ["#FBF6EA", g.footX + 26]].map(([col, x]) =>
        `<path d="M${x - 7} 47 Q${x} 36 ${x + 7} 47 Z" fill="${col}" stroke="#D8CDB8" stroke-width="0.6"/>`).join(""),
    },
    christmas: { front: () => `<path d="M-23 -42 Q-4 -84 37 -70 Q11 -62 23 -42 Z" fill="#B5484F" stroke="#9C3B42" stroke-width="0.8"/>
      <rect x="-26" y="-46" width="52" height="9" rx="4.5" fill="#FBFAF7" stroke="#E2DDD3"/>
      <circle cx="38" cy="-70" r="5.5" fill="#FBFAF7" stroke="#E2DDD3"/>` },
  };

  const inked = (str) => str.replace(/stroke="#[0-9A-Fa-f]{3,6}" stroke-width="0\.[4-9]"/g, `stroke="${LINE}" stroke-width="1.6"`)
    .replace(/stroke="#(?:CDB27A|C9D3DD|CDBFAF|D8C69A|E2DDD3|E3D6C3|A9C3DA|D6D0C6)"(?! stroke-width)/g, `stroke="${LINE}" stroke-width="1.6"`);

  // 토끼 SVG 문자열. opts: { chub, wear, face: "smile"|"chew"|"calm", snack: 번호|null, workout: bool, label }
  function svg({ chub = 0, wear = null, face: kind = null, snack: snackNo = null, workout: work = false, sick = false, label = "토끼" } = {}) {
    const g = geom(chub);
    if (sick) return sickSvg(g, label);
    const w = WEAR[wear] ?? {};
    const faceKind = kind ?? w.face ?? (snackNo !== null ? "chew" : "smile");
    const W = g.side + 34;
    return `<svg
 xmlns="http://www.w3.org/2000/svg" viewBox="${-W} -80 ${2 * W} 130" role="img" aria-label="${label}">`
      + inked(w.back?.(g) ?? "") + body(g) + face(g, faceKind) + inked(w.front?.(g) ?? "")
      + inked((work ? workout(g) : "") + (snackNo !== null ? snack(g, snackNo) : "")) + "</svg>";
  }

  // 배탈 나서 누운 토끼 (정면에서 본 모습): 베개를 베고, 이마에 얼음주머니, 이불은 몸통을 덮는다
  function sickSvg(g, label) {
    const W = g.side + 34;
    const bw = g.bx + 6;
    let stripes = "";
    for (let x = -bw + 14; x < bw - 6; x += 16) stripes += `<path d="M${x} 14 L${x} 50" stroke="#E6EFF7" stroke-width="3"/>`;
    return inked(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-W} -80 ${2 * W} 130" role="img" aria-label="${label}">`
      + `<rect x="${-g.hx - 18}" y="-70" width="${2 * g.hx + 36}" height="46" rx="20" fill="#F3EEE6" stroke="#E3D6C3"/>`
      + body(g) + face(g, "sick")
      + `<ellipse cx="0" cy="-42" rx="14" ry="6" fill="#BFE0F2" stroke="#9CC0E6" stroke-width="0.8"/>`
      + `<path d="M-6 -45 q6 -3 12 0" stroke="#E6F3FA" stroke-width="1.6" fill="none" stroke-linecap="round"/>`
      + `<path d="M${-bw} 10 Q0 0 ${bw} 10 L${bw} 50 L${-bw} 50 Z" fill="#CFE0EE" stroke="#A9C3DA" stroke-width="0.8"/>`
      + stripes
      + `<path d="M${-bw} 10 Q0 0 ${bw} 10" fill="none" stroke="#FBFAF7" stroke-width="5" stroke-linecap="round"/></svg>`);
  }

  // 화면에 넣을 요소. 그림 높이를 정하면 살찐 만큼 가로가 넓어진다
  function el(opts = {}, cls = "rabbit-art") {
    const span = document.createElement("span");
    span.className = cls;
    span.innerHTML = svg(opts);
    return span;
  }

  /* ---------- 간식 흐름 (2026-11-12 사용자 제안) ----------
     하나 완료(장면 마침 화면)할 때마다 토끼가 총총 뛰고:
       1번째 완료: 간식을 먹는다
       2번째 완료: 간식을 먹고 몸이 옆으로 통통해진다
       3번째 완료: '운동시키기 / 간식 더 주기'를 고른다
       4번째 완료: 운동 → 원래 몸으로(처음부터 다시), 간식 더 → 더 통통(그다음 완료에 다시 고르기)
     가장 통통(3단계)에서 또 간식을 고르면 배탈이 나서 눕는다(sick). 다음 완료는 고르기 없이 운동만 하고 원래 몸으로.
     (2026-11-12 사용자 제안: 단계마다 토끼 모습이 바뀌지 않는 날을 줄인다)
     state = { chub: 0~3, stage: "snack"|"grow"|"choose"|"sick", pending: null|"exercise"|"food", snacks: 먹은 수 } */
  const START = { chub: 0, stage: "snack", pending: null, snacks: 0 };
  function step(prev) {
    const s = { ...START, ...prev };
    if (s.pending === "exercise") return { state: { ...s, chub: 0, stage: "snack", pending: null }, event: "exercise", from: s.chub };
    if (s.pending === "food") {
      if (s.chub >= MAX_CHUB) return { state: { ...s, stage: "sick", pending: null, snacks: s.snacks + 1 }, event: "sick", from: s.chub };
      const chub = s.chub + 1;
      return { state: { ...s, chub, stage: "choose", pending: null, snacks: s.snacks + 1 },
        event: chub >= MAX_CHUB ? "full" : "feast", from: s.chub };
    }
    if (s.stage === "sick") return { state: { ...s, chub: 0, stage: "snack", pending: null }, event: "recover", from: s.chub };
    if (s.stage === "snack") return { state: { ...s, stage: "grow", snacks: s.snacks + 1 }, event: "snack", from: s.chub };
    if (s.stage === "grow") return { state: { ...s, chub: Math.min(MAX_CHUB, s.chub + 1), stage: "choose", snacks: s.snacks + 1 }, event: "grow", from: s.chub };
    return { state: s, event: "choose", from: s.chub };     // 고르지 않고 지나갔으면 다시 고르게 한다
  }
  const choose = (state, pick) => (state?.stage === "sick" ? { ...START, ...state }     // 아플 때는 고를 수 없다
    : { ...START, ...state, pending: pick === "food" ? "food" : "exercise" });

  /* ---------- 계절과 기념일 ----------
     양력 고정 공휴일 + 음력 공휴일(설·부처님오신날·추석) 날짜표. 음력 날짜는 한국천문연구원 월력요항 기준.
     2026년부터 근로자의 날(5/1, 법 이름은 노동절)·제헌절(7/17)도 공휴일 (공휴일에 관한 법률 개정, 2026).
     날짜표가 끝나는 해(2030) 전에 다음 해를 더한다. 대체공휴일은 꾸미지 않는다(그날의 의미가 없어서). */
  const LUNAR = {
    2026: { seollal: ["02-16", "02-17", "02-18"], buddha: ["05-24"], chuseok: ["09-24", "09-25", "09-26"] },
    2027: { seollal: ["02-06", "02-07", "02-08"], buddha: ["05-13"], chuseok: ["09-14", "09-15", "09-16"] },
    2028: { seollal: ["01-26", "01-27", "01-28"], buddha: ["05-02"], chuseok: ["10-02", "10-03", "10-04"] },
    2029: { seollal: ["02-12", "02-13", "02-14"], buddha: ["05-20"], chuseok: ["09-21", "09-22", "09-23"] },
    2030: { seollal: ["02-02", "02-03", "02-04"], buddha: ["05-09"], chuseok: ["09-11", "09-12", "09-13"] },
  };
  const FIXED = { "01-01": "newyear", "03-01": "samil", "05-01": "labor", "05-05": "children", "06-06": "memorial",
    "07-17": "jeheon", "08-15": "gwangbok", "10-03": "gaecheon", "10-09": "hangeul", "12-25": "christmas" };
  const WEAR_OF = { samil: "flag", jeheon: "flag", gwangbok: "flag" };
  // 꽃가루 색·모양. 현충일은 꽃가루를 띄우지 않는다
  const CONFETTI = {
    spring: { colors: ["#F6C1CC", "#FBE0E6", "#F2D16B", "#FFFFFF"], shapes: ["petal"] },
    summer: { colors: ["#9CC0E6", "#F2D16B", "#9CC3AE", "#FFFFFF"], shapes: ["dot", "ribbon"] },
    autumn: { colors: ["#C9774F", "#D99A4E", "#B5484F", "#E7B65C"], shapes: ["leaf"] },
    winter: { colors: ["#BCD0E2", "#DFE8F1", "#9CC0E6", "#FFFFFF"], shapes: ["dot", "star"] },
    newyear: { colors: ["#D9B45A", "#F6D7A8", "#B5484F", "#FFFFFF"], shapes: ["star", "ribbon"] },
    seollal: { colors: ["#C65B5B", "#E7B65C", "#7FB77E", "#6E8FC9", "#B98BC0"], shapes: ["ribbon", "dot"] },
    flag: { colors: ["#CD2E3A", "#0047A0", "#F4F1EA"], shapes: ["dot", "ribbon"] },
    gaecheon: { colors: ["#CD2E3A", "#0047A0", "#BCD0E2", "#F4F1EA"], shapes: ["dot", "ribbon"] },
    labor: { colors: ["#A57C5B", "#E8CF97", "#9CC3AE"], shapes: ["dot"] },
    children: { colors: ["#F6C1CC", "#9CC0E6", "#F2D16B", "#9CC3AE"], shapes: ["dot", "star", "ribbon"] },
    buddha: { colors: ["#F4B6C2", "#E7B65C", "#9CC3AE", "#F8CDD6"], shapes: ["petal"] },
    hangeul: { colors: ["#5A4A3A", "#D8C69A", "#9CC0E6"], shapes: ["ribbon", "dot"] },
    chuseok: { colors: ["#F7E3A3", "#F8CDD6", "#CFE3C8", "#D9B45A"], shapes: ["dot", "leaf"] },
    christmas: { colors: ["#B5484F", "#7FA37E", "#D9B45A", "#FFFFFF"], shapes: ["star", "dot"] },
  };
  const SEASON_OF_MONTH = ["winter", "winter", "spring", "spring", "spring", "summer", "summer", "summer", "autumn", "autumn", "autumn", "winter"];

  // 그날의 계절·기념일. date: "YYYY-MM-DD" (앱의 하루 경계 새벽 4시를 쓴 날짜)
  function occasion(date) {
    const [y, m] = date.split("-").map(Number);
    const md = date.slice(5);
    const lunar = LUNAR[y] ?? {};
    const id = Object.keys(lunar).find((k) => lunar[k].includes(md)) ?? FIXED[md] ?? null;
    if (id) {
      const wear = WEAR_OF[id] ?? id;
      return { id, holiday: true, wear, solemn: id === "memorial", confetti: CONFETTI[wear] ?? null };
    }
    const season = SEASON_OF_MONTH[m - 1];
    return { id: season, holiday: false, wear: season, solemn: false, confetti: CONFETTI[season] };
  }
  const lunarYears = () => Object.keys(LUNAR).map(Number);

  const ALL_OCCASIONS = ["spring", "summer", "autumn", "winter", "newyear", "seollal", "samil", "labor", "children", "buddha",
    "memorial", "jeheon", "gwangbok", "chuseok", "gaecheon", "hangeul", "christmas"];
  const wearOf = (id) => WEAR_OF[id] ?? id;

  return { svg, el, step, choose, occasion, lunarYears, geom, wearOf, ALL_OCCASIONS, CONFETTI, MAX_CHUB, START };
})();

if (typeof module !== "undefined") module.exports = Rabbit;
