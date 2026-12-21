# 쫑긋 우편함 서버

클로드와 대화하다 저장한 단어를 쫑긋이 받을 때까지 맡아 두는 작은 서버다. Cloudflare의 무료 요금제에서 돈다. 설계와 보안 검증은 [architecture.md](../docs/architecture.md) 8절과 9절에 있다.

클로드가 저장하면 쫑긋이 받아 간다. 쫑긋이 오늘 볼 단어를 보내 두면 클로드가 그 단어로 대화한다.

## 처음 한 번

1. [Cloudflare](https://dash.cloudflare.com/sign-up)에서 무료 계정을 만든다.
2. 이 폴더에서 차례로 돌린다.

   ```powershell
   npm ci
   npx wrangler login
   npm run setup
   npm run key
   ```

   `npm run setup`이 끝나면 `https://jjonggeut-inbox.….workers.dev` 주소가 나온다. `npm run key`는 열쇠를 화면에 찍지 않고 복사해 둔다.
3. [클로드의 커넥터 화면](https://claude.ai/customize/connectors)에서 커넥터를 더한다.
   - 주소: 위 주소 뒤에 `/mcp`를 붙인다.
   - 로그인 방법: API key. 복사한 열쇠를 붙여 넣는다.
   - 보낼 머리글: `authorization` 또는 `x-api-key`. 둘 다 된다.
4. 커넥터의 도구 권한에서 '쫑긋에 단어 저장'과 '쫑긋의 오늘 단어 보기'를 '항상 허용'으로 둔다.
5. 휴대폰을 잇는다. `npm run pair`를 돌리면 8자리 번호가 나온다. 10분 안에 쫑긋의 정보 화면, '클로드 연결'에 넣는다.

서버 코드를 고친 뒤에는 `npm run setup`을 다시 돌린다. 있는 데이터베이스와 열쇠는 그대로 둔다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `npm test` | 시험. 틀린 열쇠, 너무 큰 요청, 이상한 글까지 본다 |
| `npm run inbox` | 우편함에 온 단어 20개 보기 |
| `npm run pair` | 휴대폰을 이을 번호 만들기. 새로 이으면 예전 기기는 끊긴다 |
| `npm run rekey` | 열쇠 바꾸기. 예전 열쇠는 바로 안 된다 |
| `npm run forget` | 서버의 단어와 열쇠 모두 지우기 |

열쇠는 채팅, 문서, 저장소 어디에도 적지 않는다.
