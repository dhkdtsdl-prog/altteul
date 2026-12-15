# 알뜰살뜰

아이폰 두 대에서 같은 가계부와 달력을 쓰는 웹 앱입니다. GitHub는 소스 코드, Cloudflare Workers는 앱 배포, Supabase는 로그인과 공유 기록을 담당합니다.

## 커플별 가계부로 전환하기

기존 서비스는 아래 절차를 한 번만 진행합니다. 기존 사용자는 setup.sql을 다시 실행하지 마세요.

1. 두 사람 모두 편집을 마친 뒤 설정에서 JSON 백업을 안전한 곳에 보관합니다. 새 빌드의 로그인 화면에 '회원가입'이 보이는지 확인합니다.
2. Supabase Auth의 비밀번호 제공자를 유지합니다. 가입 시 실제 이메일 또는 메일 발송이 필요하지 않습니다. 관리자 키는 Edge Function 내부에서만 사용합니다.
3. 기존 프로젝트 SQL Editor에 **upgrade.sql** 전체를 붙여 넣어 한 번 실행합니다. 기존 family_read 정책에 등록된 두 명을 자동 확인합니다. 식별에 실패하면 전체 작업이 취소됩니다. 기존 원본은 일반 계정의 접근이 차단된 스냅샷으로 남습니다. 기존 일정은 공유로 이전합니다.
4. income-names.sql 적용 후 기존 회원의 이메일 앞부분이 4~24자 영문, 숫자, 밑줄로 구성되고 대소문자 구분 없이 고유한지 확인합니다. 충돌은 운영자가 사전에 각 회원과 확인해 처리하세요. accounts.sql을 한 번 적용한 뒤 모든 기존 회원의 아이디 연결을 확인합니다. Supabase CLI에서 `supabase functions deploy alt-account --no-verify-jwt`로 가입 전용 공개 진입점을 배포합니다. 이 함수가 비밀번호와 복구 코드를 확인합니다. 다른 도메인에 배포할 경우 함수의 허용 출처를 바꿉니다. 두 기기에서 기존 아이디, 비밀번호, 내역과 저축 총액을 확인합니다.
5. 한 사람이 가계부를 만들고 설정에서 24시간짜리 일회용 링크를 전달합니다. 상대방은 가입한 뒤 초대를 수락합니다. 초대자는 설정에서 요청한 아이디를 직접 확인하고 승인합니다. 거절하거나 새로 발급하면 이전 링크와 대기 요청은 만료됩니다.

신규 가입 시 복구 코드를 안전하게 보관하세요. 기존 회원도 설정에서 계정 복구 코드를 발급받으세요. 로그인 화면에서 이 코드를 이용해 아이디를 확인하고 비밀번호를 재설정합니다. 코드는 한 번만 사용할 수 있고 재발급하면 기존 계정 복구 코드는 무효화됩니다. 예전 아이디 찾기 코드는 비밀번호 변경에 쓸 수 없습니다. 앱은 이메일 입력을 받지 않습니다. Supabase Auth 내부의 기존 이메일과 계정 식별자는 유지합니다. 개인 일정은 소유자에게만 표시됩니다.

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

## 회원 관리

설정 → 운영 현황 → 회원 관리에서 가입 계정을 조회합니다. 전체 회원에는 가계부를 만들지 않은 사람도 포함됩니다. 아이디, 닉네임, UID로 검색하고 연결 상태로 필터링할 수 있습니다. 목록에서 회원을 누르면 상대방, 가입일과 최근 로그인 시각(한국 시간)이 표시됩니다. 가계부 금액과 일정은 조회하지 않습니다.

탈퇴 처리 전 UID와 상대방을 확인하세요. 미연결 상태만으로 테스트 계정을 식별할 수 없습니다. 본인 계정은 삭제할 수 없습니다. 화면에 표시된 닉네임이나 로그인 아이디(둘 다 없으면 UID)를 입력한 뒤 영구 삭제하면 되돌릴 수 없습니다. 연결된 회원의 개인 일정은 지워지고 공유 내역은 상대방에게 남습니다. 마지막 회원이 탈퇴하면 그 가계부의 운영 데이터도 삭제됩니다. 과거 별도 백업 및 이전 전환용 스냅샷은 별도 보관 정책을 따릅니다.

새 프로젝트에서는 accounts.sql 뒤에 members.sql을 한 번 적용하세요. 함수의 허용 출처를 확인한 뒤 supabase functions deploy alt-remove-member --no-verify-jwt 로 배포합니다. 함수 내부에서 Supabase Auth로 세션을 검증하고 호출자 토큰으로 운영자 전용 RPC를 실행합니다. 관리자 키는 브라우저나 저장소에 넣지 않습니다. 로컬 검증은 Node 24와 @electric-sql/pglite 환경에서 node tests/members.mjs 및 node tests/member-removal.mjs로 실행합니다.
