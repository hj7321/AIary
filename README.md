# AIary — AI 영어 일기 첨삭 저널

영어로 일기를 쓰면 AI가 **문법 교정**과 **자연스러운 표현 다듬기**를 구분해 첨삭하고, 마음에 드는 표현을 단어장에 모아 **`ts-fsrs` 간격 반복(FSRS)**으로 복습할 수 있는 풀스택 영어 학습 웹앱입니다.

---

## 주요 기능

- **내 일기장**
  - 문장별 교정 포인트에서 `문법 교정`과 `표현 다듬기`를 배지·스타일로 구분해 표시
  - **Free / Pro** 모드 지원 (`Pro`: 일상 구어체 · 비즈니스 · 고급 이디엄 3톤 리라이팅)
  - 교정 문장 개별 적용(`이 문장 적용`) 및 버전 전체 적용(`이 버전으로 일기 변경`), 되돌리기(`↩ 되돌리기`) 지원
  - 첨삭 히스토리 누적 보관(재첨삭해도 이전 기록 유지)
  - AI Coach’s Note 한국어 해석 토글, US/UK 원어민 발음 듣기(Web Speech API), 일기 삭제 확인 모달(연결된 단어장 표현 보존 안내)
- **모두의 일기**
  - MongoDB에 공개(`isPublic: true`)로 저장된 일기 실시간 피드
  - 키워드·표현 검색, 좋아요, 마음에 드는 표현 `+ 담기` / 해제 토글
- **내 단어장 & FSRS 복습**
  - 단어 상세 모달에서 **한국어 뜻 보기**(최초 1회 번역 후 DB·캐시 저장) 및 **출처 일기(히스토리 번호 포함) 바로가기**
  - **`ts-fsrs` 기반 오늘의 복습 탭**: `다시` / `어려움` / `알맞음` / `쉬움` 4단계 평가에 따른 다음 복습 간격 자동 계산
- **주간 영어 DNA 리포트**
  - 최근 7일 작성 일기 수·단어 수·교정 건수·복습 완료 수 요약 KPI
  - `문법 교정` vs `표현 다듬기` 비율 바, 자주 잡힌 패턴, 핵심 문법 오답노트
  - 오늘 복습할 표현 바로가기 배너
- **Google 로그인 & 계정 분리**
  - Google ID 토큰 검증(`google-auth-library`) + JWT(`jsonwebtoken`) 인증
  - 로그인/로그아웃 시 페이지 새로고침 깜빡임 없이 계정별 일기·단어장 전환
- **디자인 & 반응형**
  - 파스텔 세이지/민트 저널 테마 + **SUIT Variable** 폰트 자체 탑재(`next/font/local`)
  - 900px 이하 모바일·반화면에서 달력 접기/펼치기 토글 지원

---

## 기술 스택

| 영역 | 기술 |
| --- | --- |
| **Frontend** | Next.js 16 (App Router, JavaScript, Turbopack), Plain CSS, `next/font/local` (SUIT Variable), `@react-oauth/google` |
| **Backend** | Node.js, Express, Mongoose, Zod v4, `ts-fsrs` v5, `google-auth-library`, `jsonwebtoken`, `dotenv`, `cors` |
| **Database** | MongoDB Atlas |
| **AI** | Anthropic SDK (`claude-sonnet-5-5`), OpenAI SDK (선택) |

---

## 폴더 구조

```text
aiary/
├── .gitignore
├── README.md
├── backend/
│   ├── .env                 # (Git 제외) 백엔드 환경변수
│   ├── app.js               # Express 서버 진입점 (/api/health, /api/diary/analyze, /api/vocab/translate)
│   ├── middleware/
│   │   └── auth.js          # JWT optionalAuth / requireAuth 미들웨어
│   ├── models/
│   │   ├── Diary.js         # 일기 및 첨삭 히스토리 스키마
│   │   ├── User.js          # Google 사용자 스키마
│   │   └── Vocab.js         # 단어장 및 ts-fsrs 복습 상태 스키마
│   ├── routes/
│   │   ├── auth.js          # Google 로그인 · 내 정보 API
│   │   └── data.js          # 일기 · 공개 피드 · 단어장 · FSRS 복습 · 주간 리포트 API
│   └── services/
│       └── llmRouter.js     # LLM 호출 및 Zod 응답 검증 라우터
└── frontend/
    ├── .env.local           # (Git 제외) 프론트 환경변수
    └── src/
        ├── app/
        │   ├── fonts/
        │   │   └── SUIT-Variable.woff2
        │   ├── globals.css  # 전체 테마 · 반응형 스타일
        │   ├── layout.js    # SUIT Variable 폰트 설정 · 메타데이터
        │   └── page.js      # 메인 셸 (일기장 · 단어장 · 탭 전환 · 모달)
        └── components/
            ├── AuthButton.js      # 커스텀 Google 로그인 버튼 및 프로필
            ├── CommunityFeed.js   # 모두의 일기 공개 피드
            ├── DiaryCalendar.js   # 사이드바/모바일 달력
            ├── VocabReview.js     # ts-fsrs 플래시카드 복습 탭
            └── WeeklyReport.js    # 주간 영어 DNA 리포트
```

---

## 환경변수 설정

### `backend/.env`

```env
ANTHROPIC_API_KEY=your_anthropic_api_key
OPENAI_API_KEY=
MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/aiary?retryWrites=true&w=majority
GOOGLE_CLIENT_ID=your_google_client_id.apps.googleusercontent.com
JWT_SECRET=your_random_64_char_secret
```

### `frontend/.env.local`

```env
NEXT_PUBLIC_API_URL=http://localhost:5000
NEXT_PUBLIC_GOOGLE_CLIENT_ID=your_google_client_id.apps.googleusercontent.com
```

> `JWT_SECRET`은 아래 명령으로 안전하게 생성할 수 있습니다.
> ```bash
> node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
> ```

---

## 로컬 실행 방법

### 1. 백엔드 실행

```bash
cd backend
npm install
npm run dev
```

- 서버 주소: `http://localhost:5000`
- 상태 확인: `http://localhost:5000/api/health` → `{"status":"ok","dbConnected":true}`

### 2. 프론트엔드 실행

```bash
cd frontend
npm install
npm run dev
```

- 접속 주소: `http://localhost:3000`

---

## 주요 API 엔드포인트

| Method | Endpoint | 설명 |
| --- | --- | --- |
| `GET` | `/api/health` | 서버 및 MongoDB 연결 상태 확인 |
| `POST` | `/api/diary/analyze` | 영어 일기 첨삭 (문법/표현 구분, 3톤 리라이팅, AI 코멘트) |
| `POST` | `/api/vocab/translate` | 단어장 표현 한국어 뜻 번역 |
| `POST` | `/api/auth/google` | Google ID 토큰 검증 및 JWT 발급 |
| `GET` | `/api/auth/me` | 현재 로그인 사용자 정보 조회 |
| `GET` | `/api/diaries` | 내 일기 전체 조회 |
| `PUT` | `/api/diaries/:dateKey` | 날짜별 일기 및 첨삭 히스토리 저장 |
| `DELETE` | `/api/diaries/:dateKey` | 일기 삭제 (단어장 표현은 보존) |
| `GET` | `/api/community` | 공개 일기(`isPublic: true`) 피드 조회 |
| `GET` | `/api/vocab` | 내 단어장 목록 조회 |
| `POST` | `/api/vocab` | 단어장 표현 저장 |
| `PATCH` | `/api/vocab/meaning` | 단어장 한국어 뜻 저장 |
| `DELETE` | `/api/vocab` | 단어장 표현 삭제 |
| `GET` | `/api/vocab/due` | 오늘 복습 대상 표현 및 FSRS 간격 미리보기 |
| `POST` | `/api/vocab/review` | 복습 평가(1~4) 반영 및 다음 복습일 갱신 |
| `POST` | `/api/sync/migrate` | 기존 `localStorage` 데이터 1회 DB 이관 |
| `GET` | `/api/report/weekly` | 최근 7일 영어 DNA 리포트 집계 |

---

## 배포 메모

- **Backend**: Render (Root Directory: `backend`, Build: `npm install`, Start: `node app.js`)
- **Frontend**: Vercel (Root Directory: `frontend`)
- 배포 후 **Google Cloud Console → 승인된 JavaScript 원본**에 Vercel 배포 주소(`https://<your-app>.vercel.app`) 추가
- 배포 환경에서 MongoDB Atlas 연결이 안 될 경우 **Database & Network Access → IP Access List** 확인
