-- 이름, 이메일, 복습 기록은 받지 않는다. 사람은 번호로만 안다
CREATE TABLE people (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at INTEGER NOT NULL
);

-- 열쇠 자체가 아니라 지문(SHA-256)만 둔다
CREATE TABLE keys (
  hash TEXT PRIMARY KEY,
  person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('claude', 'app')),
  created_at INTEGER NOT NULL
);

-- 쫑긋이 받을 때까지만 두는 단어. AUTOINCREMENT라서 지운 번호를 다시 쓰지 않는다
CREATE TABLE inbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  word_key TEXT NOT NULL,
  word TEXT NOT NULL,
  ipa TEXT NOT NULL DEFAULT '',
  ko TEXT NOT NULL,
  en TEXT NOT NULL DEFAULT '',
  en_ko TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  UNIQUE (person_id, word_key)
);
CREATE INDEX inbox_created_at ON inbox (created_at);
