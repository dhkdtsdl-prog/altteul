# 알뜰살뜰

아이폰 두 대에서 같은 가계부와 달력을 쓰는 웹 앱입니다. GitHub는 소스 코드, Cloudflare Workers는 앱 배포, Supabase는 로그인과 공유 기록을 담당합니다.

## 커플별 가계부로 전환하기

기존 서비스는 아래 절차를 한 번만 진행합니다. 기존 사용자는 setup.sql을 다시 실행하지 마세요.

1. 두 사람 모두 편집을 마친 뒤 설정에서 JSON 백업을 안전한 곳에 보관합니다. 새 빌드의 로그인 화면에 '회원가입'이 보이는지 확인합니다.
2. Supabase의 Authentication → URL Configuration에서 Site URL을 실제 앱의 HTTPS 주소(루트 경로)로 설정합니다. Redirect URLs에 그 주소와 그 주소 뒤에 `?join=*`가 붙은 형태를 허용합니다. 프로젝트에 인증 메일을 발송할 SMTP를 설정합니다. 기본 메일 발송은 팀 외부 주소로 제한될 수 있습니다. 이메일 인증과 이메일 가입을 켜 둡니다.
3. 기존 프로젝트 SQL Editor에 **upgrade.sql** 전체를 붙여 넣어 한 번 실행합니다. 기존 family_read 정책에 등록된 두 명을 자동 확인합니다. 식별에 실패하면 전체 작업이 취소됩니다. 기존 원본은 일반 계정의 접근이 차단된 스냅샷으로 남습니다. 기존 일정은 공유로 이전합니다.
4. 두 기기에서 앱을 닫고 다시 열어 기존 내역과 저축 총액을 확인합니다. 백업 복원은 이전에 필요하지 않습니다. 이전 버전으로 코드만 되돌리면 새 데이터가 보이지 않습니다.
5. 각 신규 커플에서 한 사람만 새 가계부를 만듭니다. 상대방 이메일로 초대 링크를 발급해 직접 전달합니다. 상대방은 링크로 가입하고 같은 이메일을 인증합니다. 다른 브라우저에서 인증한 경우 원래 링크를 다시 열면 됩니다. 하나의 계정은 한 가계부에만 참여합니다. 초대 링크는 48시간 내 1회만 사용합니다. 링크를 재발급하거나 취소할 수 있습니다.

계정 설정에서 아이디 복구 코드를 발급하고 안전한 곳에 보관하세요. 재발급 시 기존 코드는 무효화됩니다. 비밀번호는 가입 이메일로 재설정합니다. 개인 일정은 소유자의 조회 및 백업에만 포함됩니다. 공유했던 일정을 개인으로 바꾸어도 상대가 이미 본 내용과 다운로드한 자료까지 회수할 수는 없습니다. 관리자 권한은 별도입니다.

전환 후에는 로그인 사용자별 변경 알림만 public.alt_ticks로 전달합니다. alt_private 스키마를 API에 공개하지 마세요. 데이터는 계정을 확인하는 alt_api 함수를 통해서만 처리합니다. 항목별 저장은 전송량과 갱신 범위를 줄입니다. 실제 저장 공간에는 인덱스와 행별 부가 데이터, 원본 스냅샷도 포함됩니다.

## 최초 설치용 기본 구성

아래는 최초 두 계정을 준비하는 방법입니다. 다중 가구 모드 전환은 위의 절차를 이어서 진행하세요.


1. [Supabase](https://supabase.com/dashboard)에서 무료 프로젝트를 만드세요. 이름은 알뜰 또는 알뜰살뜰로 지정해도 됩니다. 프로젝트 URL은 대시보드에서 복사하세요.
2. Authentication → Users → Add user → Create new user에서 이메일과 비밀번호가 다른 두 사용자를 만들고 Auto Confirm User를 선택하세요. 초기 구성 중에는 신규 가입을 꺼 두세요.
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

## 격리 테스트

Node.js와 @electric-sql/pglite를 설치한 개발 폴더에서 `node tests/isolation.mjs`를 실행합니다. 가상의 로컬 데이터만 사용합니다.

## 운영자 지정과 범위

upgrade.sql은 앱 운영자를 비워 둡니다. Supabase 프로젝트 관리자가 Authentication → Users에서 본인의 인증된 UID를 확인한 뒤 SQL Editor에서 아래 예시의 YOUR_UID를 바꿔 실행하세요. 결과가 1행인지 확인하세요. 0행이면 권한이 부여되지 않은 상태입니다. 다른 사람의 UID를 사용하지 마세요. 아이디와 UID를 공개 저장소에 올리지 마세요.

```sql
update alt_private.control c set operator_id=u.id from auth.users u
where c.operator_id is null and u.id='YOUR_UID'::uuid
and u.email_confirmed_at is not null and exists(select 1 from public.alt_ticks t where t.member=u.id)
returning c.operator_id is not null as assigned;
```

다시 로그인하면 오른쪽 위 설정 → 운영 현황이 보입니다. 서버에서 지정된 한 계정만 전체 연결 수와 공간 수를 확인하고 새 가계부 생성을 중단하거나 재개할 수 있습니다. 가입 자체와 기존 초대는 계속 동작합니다. 일반 사용자의 기록에 대한 일괄 열람 권한은 부여하지 않습니다. GitHub, Cloudflare, Supabase의 서비스 관리 권한과는 별개입니다.

## 수입 이름 표시

새로 설치할 때는 upgrade.sql 적용 후 운영자를 지정하고 income-names.sql을 한 번 적용합니다. 기존 기록의 수입 구분 값은 그대로 두고 같은 가계부에 연결된 두 계정의 표시 이름을 불러옵니다.
