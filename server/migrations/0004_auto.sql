-- 매주 자동 채우기로 온 단어인지. 쫑긋이 글자만 같아도 거르게 한다 (AC-85)
ALTER TABLE inbox ADD COLUMN auto INTEGER NOT NULL DEFAULT 0;
