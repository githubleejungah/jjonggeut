-- 휴대폰을 이을 때 한 번 쓰는 연결 번호. 번호가 아니라 지문만 둔다. 사람마다 하나만 있다
CREATE TABLE codes (
  hash TEXT PRIMARY KEY,
  person_id INTEGER NOT NULL UNIQUE REFERENCES people(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
