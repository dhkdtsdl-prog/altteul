# 알뜰살뜰

아이폰 두 대에서 같은 가계부와 달력을 쓰는 웹 앱입니다. GitHub는 소스 코드, Cloudflare Workers는 앱 배포, Supabase는 로그인과 공유 기록을 담당합니다.

## 처음 한 번만 설정하기

1. [Supabase](https://supabase.com/dashboard)에서 무료 프로젝트를 만드세요. 이름은 알뜰 또는 알뜰살뜰로 지정해도 됩니다. 프로젝트 URL은 대시보드에서 복사하세요.
2. Authentication → Users → Add user → Create new user에서 이메일과 비밀번호가 다른 두 사용자를 만들고 Auto Confirm User를 선택하세요. Authentication 설정에서 신규 가입을 끄세요.
3. 두 사용자의 UID를 복사합니다. setup.sql을 복사해 Supabase SQL Editor의 새 쿼리에 붙이고 USER_A, USER_B를 각 UID로 모두 바꾼 뒤 Run을 누르세요. 작은따옴표는 유지하세요. 실제 UID를 저장소에 커밋하지 마세요. 전용 프로젝트에서 사용하세요.
4. [Cloudflare](https://dash.cloudflare.com/)의 Workers & Pages에서 이 저장소에 연결된 Worker를 엽니다. 기존 서비스에 연결한 경우 새로 만들지 마세요.
5. Settings → Build에서 브랜치는 main, 루트는 저장소 최상위, 빌드 명령은 `node build.mjs`, 배포 명령은 `npx wrangler deploy`입니다. wrangler.jsonc가 dist 폴더를 지정합니다. Settings → Variables and Secrets에서 다음 두 변수를 추가하고 배포하세요. 빌드 환경 변수로도 두 값을 함께 지정할 수 있습니다.

| 변수 | Supabase에서 복사할 값 |
|---|---|
| SUPABASE_URL | Connect의 Project URL |
| SUPABASE_PUBLISHABLE_KEY | Settings → API Keys의 sb_publishable_ 로 시작하는 공개 키 |

이 두 값은 브라우저에 공개됩니다. 비밀번호, 서비스 역할 키, 비밀 키를 넣지 마세요. 로그인 화면과 앱 코드는 공개되며 데이터는 두 UID에 한해 Supabase 행 수준 보안으로 보호합니다. 미리보기 브랜치 배포는 사용하지 않으면 끄세요.

6. Save and Deploy를 누르세요. 두 아이폰의 Safari에서 같은 workers.dev 주소를 열어 공유 → 홈 화면에 추가를 선택합니다. 각자 로그인한 후 한 기기에서 추가한 일정이 다른 기기에서 보이는지 확인하세요. 기존 기록은 JSON 백업 후 비어 있는 새 가계부에 한 번만 복원합니다.

## 이후 업데이트

수정한 코드가 main에 반영되면 Workers가 자동으로 빌드하고 배포합니다. 앱을 다시 열어 최신 버전을 확인하세요. 배포 실패 시 Deployments에서 빌드 로그를 확인하세요. 같은 Supabase 프로젝트를 유지하면 일반 화면 업데이트 시 기존 데이터가 유지됩니다. 데이터 구조 변경은 사전 백업과 별도 SQL 적용이 필요할 수 있습니다. 코드 롤백으로 데이터가 복구되지는 않습니다.

저장소의 원본 index.html은 로컬 개발 모드입니다. 반드시 위 설정으로 빌드한 dist만 서비스하세요. GitHub에 엑셀 원본, DB 파일, 백업, 비밀번호를 올리지 마세요.
