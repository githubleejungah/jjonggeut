-- 클로드가 물으면 알려 줄 오늘 단어. 사람마다 한 줄이고, 쫑긋이 보낼 때마다 통째로 바뀐다
-- words는 단어 글자만 든 JSON 목록이다. 뜻, 예문, 복습 기록은 받지 않는다
CREATE TABLE today (
  person_id INTEGER PRIMARY KEY REFERENCES people(id) ON DELETE CASCADE,
  words TEXT NOT NULL,
  sent_at INTEGER NOT NULL
);
