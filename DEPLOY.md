# TripVerify 배포 가이드

처음 하는 사람도 위에서부터 순서대로 따라 하면 되도록 쓴 안내입니다.
**1단계(내 컴퓨터에서 확인) → 2단계(Vercel에 배포) → 3단계(배포 확인)** 순서로 진행하세요.

> **이 저장소는 이미 Vercel에 연결되어 있습니다.** `main`에 병합하면 운영 사이트에 자동으로 배포됩니다.
> 새로 연결할 필요 없이 [2단계의 자동 배포](#이미-연결된-저장소에서-배포하기)를 보세요.

- 저장소: https://github.com/taehyun108/kth_02
- 앱 위치: **저장소 최상위 폴더**. `package.json`, `vercel.json`, `src/`가 모두 최상위에 있으므로
  하위 폴더로 이동하거나 Root Directory를 따로 지정할 필요가 없습니다.
- 필요한 API 키: 없음. 키 없이 쓸 수 있는 공개 데이터(Open-Meteo, OpenStreetMap, OSRM 등)를 사용합니다.

> ⚠️ **미확인** 표시는 이 문서를 고칠 때(2026-12-28) 직접 실행해 보지 못한 부분입니다.
> 전체 목록은 맨 아래 [확인한 것과 확인하지 못한 것](#확인한-것과-확인하지-못한-것)에 있습니다.

---

## 1단계. 내 컴퓨터에서 확인하기

### 준비물

| 도구 | 버전 | 확인 명령 |
|---|---|---|
| [Git](https://git-scm.com/downloads) | 아무 버전 | `git --version` |
| [Node.js](https://nodejs.org) | **22.19 이상** | `node -v` |
| pnpm | 10.33.0 | `pnpm -v` |

pnpm이 없으면 Node.js를 설치한 뒤 다음 명령으로 설치합니다.

```bash
npm install -g pnpm@10.33.0
```

### 내려받아 실행하기

```bash
git clone https://github.com/taehyun108/kth_02.git
cd kth_02
pnpm install --frozen-lockfile
pnpm dev
```

브라우저에서 http://localhost:3000 을 열어 화면이 나오면 성공입니다. 끝낼 때는 터미널에서 `Ctrl+C`를 누릅니다.

설치 중 `Ignored build scripts` 경고가 나와도 그대로 진행하면 됩니다.

### 배포 전 빌드 확인하기

`kth_02` 폴더에서 차례로 실행합니다. 모두 오류 없이 끝나면 배포할 준비가 된 것입니다.

```bash
pnpm typecheck
pnpm test
pnpm build
```

빌드한 결과를 실행해 보려면 다음 명령을 쓰고 http://localhost:3000 을 엽니다.

```bash
pnpm start
```

`"next start" does not work with "output: standalone"` 경고가 나오지만, 화면과 `/api/health`는 정상으로 열립니다.

---

## 2단계. Vercel에 배포하기 (권장)

### 이미 연결된 저장소에서 배포하기

`taehyun108/kth_02`는 Vercel 프로젝트 `kth-02`에 연결되어 있어, GitHub에 올리는 것만으로 배포됩니다.

| 하는 일 | 자동으로 일어나는 일 |
|---|---|
| 다른 브랜치를 GitHub에 push | **미리보기 배포**. 운영 사이트는 바뀌지 않습니다. |
| `main`에 병합하거나 직접 push | **운영 배포**. 실제 사이트가 바뀝니다. 문서만 고쳐도 다시 배포됩니다. |

1. 브랜치를 올리고 PR을 만듭니다.
2. PR에 달린 Vercel 댓글이 **Ready**가 되면 **Preview** 링크를 열어 확인합니다.
3. 문제가 없으면 PR을 `main`에 병합합니다. 바로 운영 배포가 시작됩니다.
4. [3단계](#3단계-배포-확인하기)에 따라 운영 사이트를 확인합니다.

아직 공개하고 싶지 않은 변경은 `main`에 병합하지 마세요.

### 새 Vercel 프로젝트로 처음 연결하기

다른 Vercel 계정에 새로 배포할 때만 필요합니다.

> ⚠️ **미확인**: 새로 연결하는 과정은 직접 해 보지 않았습니다. 화면 순서는 [Vercel 공식 문서](https://vercel.com/docs/projects/managing-projects)를 따랐고, 버튼 이름은 바뀔 수 있습니다.

1. https://vercel.com 에 GitHub 계정으로 로그인합니다. 무료인 Hobby 요금제로 충분히 시작할 수 있습니다.
2. **Create New → Project**를 누릅니다.
3. GitHub 저장소 목록에서 **`taehyun108/kth_02`** 를 선택해 가져옵니다.
   목록에 없으면 Vercel의 GitHub 앱에 이 저장소 접근 권한을 줍니다.
4. 설정 화면에서 다음을 확인합니다.

   | 항목 | 값 |
   |---|---|
   | Framework Preset | Next.js |
   | Root Directory | **바꾸지 않음** (저장소 최상위) |
   | Install Command | `pnpm install --frozen-lockfile` (`vercel.json`이 지정) |
   | Build Command | `pnpm build` (`vercel.json`이 지정) |
   | Environment Variables | **비워 둠** |

5. **Deploy**를 누르고 끝날 때까지 기다리면 `https://<프로젝트 이름>.vercel.app` 형태의 주소가 나옵니다.

빌드가 Node.js 버전 때문에 실패하면 프로젝트 설정에서 Node.js 버전이 22.x 이상인지 확인하세요.

### 환경변수에 대해

- `.env.example`을 통째로 Vercel에 붙여 넣지 마세요. 그 안의 `DATABASE_URL=./tripverify.dev.sqlite`는
  로컬용입니다. Vercel에서는 비워 두어야 앱이 쓰기 가능한 `/tmp`를 사용합니다.
- 앱 안에서 최저가 항공권을 보려면 `SERPAPI_KEY`를 넣고 다시 배포하세요. serpapi.com 무료 요금제에서 받는 키입니다.
- 현재 코드가 실제로 읽는 선택 키는 `SERPAPI_KEY`와 항공편 조회용 `AMADEUS_CLIENT_ID`, `AMADEUS_CLIENT_SECRET`뿐입니다.
  `.env.example`에 있는 다른 API 키는 넣어도 동작이 달라지지 않습니다.
- 키는 저장소에 커밋하지 말고 Vercel의 환경변수 설정에만 넣으세요.

### 알아 둘 점

- 일정 생성(`/api/plan`)은 코드에서 최대 60초로 제한되며, 52초가 지나면 시간 초과 안내를 돌려줍니다.
- `/tmp`의 캐시와 기록은 언제든 지워질 수 있습니다. 지워져도 앱은 동작합니다.
- 진단용 주소 `/api/debug`도 로그인 없이 공개됩니다. 주소를 널리 공유할 계획이라면 먼저 막는 것이 좋습니다.

### 명령줄로 배포하기 (선택)

⚠️ **미확인**. 위의 브라우저 방식 대신 `kth_02` 폴더에서 실행할 수도 있습니다.

```bash
npm install -g vercel
vercel login
vercel link
vercel deploy
```

새 프로젝트의 첫 배포는 `--prod`가 없어도 **운영 배포**가 됩니다. 이후 운영에 반영할 때는 `vercel deploy --prod`를 씁니다.

---

## 3단계. 배포 확인하기

1. 배포된 주소를 열어 화면이 나오는지 봅니다.
2. 주소 뒤에 `/api/health`를 붙여 열고 `"ok":true`가 있는지 봅니다.
   `db_connected`가 `false`여도 캐시만 꺼진 것이므로 앱은 동작합니다.
3. 화면에서 짧은 여행 일정을 하나 만들어 봅니다. 외부 데이터 조회까지 되는지는 이 단계에서 확인됩니다.

---

## 다른 배포 방법

⚠️ **모두 미확인**. 처음이라면 Vercel을 권장합니다. 어느 서비스든 저장소는 `taehyun108/kth_02`,
Root/Base directory는 비워 둡니다.

| 서비스 | 설정 | 참고 |
|---|---|---|
| [Netlify](https://docs.netlify.com/build/frameworks/framework-setup-guides/nextjs/overview/) | Build `pnpm build` | Next.js 어댑터가 자동 적용됩니다. |
| [Render](https://render.com/docs/your-first-deploy) | Web Service, Build `pnpm install --frozen-lockfile && pnpm build`, Start `pnpm start` | 무료 서비스는 15분간 요청이 없으면 잠들어 다음 첫 접속이 느립니다. |
| [Railway](https://docs.railway.com/pricing/free-plan) | Build `pnpm build`, Start `pnpm start` | 무료 요금제는 월 $5 사용량까지입니다. 저장소의 `Dockerfile`이 자동으로 선택되면 아래 문제로 실패할 수 있습니다. |

Cloudflare는 이 앱에 맞춘 추가 설정이 필요하고 호환 여부를 확인하지 못해 안내에서 뺐습니다.

### Docker는 현재 사용할 수 없음

지금의 `Dockerfile`로는 `docker build`가 실패합니다. 다음 줄의 `2>/dev/null || true`는 Docker의
`COPY`에서 쓸 수 없는 문법이고, 복사하려는 `public` 폴더도 저장소에 없습니다.

```dockerfile
COPY --from=build /app/public ./public 2>/dev/null || true
```

`Dockerfile`을 고치기 전까지는 다른 방법을 사용하세요.

---

## 확인한 것과 확인하지 못한 것

2026-12-28에 Linux, Node.js 22.24.0, pnpm 10.33.0에서 확인했습니다.

**확인함**
- 문서에 나온 파일과 폴더가 저장소에 있음
- `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm test`, `pnpm build` 성공
- `pnpm dev`와 `pnpm start`로 첫 화면과 `/api/health`가 정상 응답
- `Dockerfile`의 위 `COPY` 줄이 실제로 오류를 냄
- 브랜치 push는 미리보기 배포로, `main` 병합은 운영 배포로 이어짐 (GitHub의 배포 기록)

**확인하지 못함**
- 새 Vercel 프로젝트를 만드는 과정, Vercel 명령줄 배포
- Netlify, Render, Railway의 실제 배포
- 외부 데이터를 사용한 전체 일정 생성 (확인한 환경에서 외부 데이터 서버 접속이 막혀 있었음)
- Windows와 macOS에서의 실행
- Amadeus 키를 넣었을 때의 항공편 조회
