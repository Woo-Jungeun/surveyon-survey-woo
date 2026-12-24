import React from 'react';
import { Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { AppLayout } from 'surveyon-common';
import I18nPage from './pages/I18nPage';
import SamplePage from './pages/SamplePage';

const CUSTOMER_GROUP_PREFIX = '99999999';

/**
 * 사내 전용 서비스(설문관리) 프론트엔드 라우트 권한 가드
 * - 백엔드 AuthCheckFilter의 403 차단과 2중 방어를 구성하여,
 *   외부 고객 계정(H-SRT고객 / groupcode '99999999%')이 URL을 직접 입력해 진입하는 것을 차단합니다.
 */
function InternalOnlyRouteGuard() {
  const auth = useSelector((state) => state?.auth);
  const groupCode =
    (typeof window !== 'undefined' && sessionStorage.getItem('groupcode')) || '';
  const userGroup = auth?.user?.userGroup || '';
  const userName = auth?.user?.userName || '';
  const userId = auth?.user?.userId || '';

  const isMaster = userId === 'onmaster' || groupCode === '12345678';
  const isExternalCustomer =
    !isMaster &&
    (groupCode.startsWith(CUSTOMER_GROUP_PREFIX) ||
      userGroup === 'H-SRT고객' ||
      userName === 'H-SRT고객');

  if (isExternalCustomer) {
    return (
      <div
        id="internal-only-access-denied"
        style={{
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '12px',
          padding: '32px',
          backgroundColor: 'var(--ds-bg)',
          color: 'var(--ds-text-main)',
        }}
      >
        <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700 }}>
          접근 권한이 없습니다 (403)
        </h3>
        <p style={{ margin: 0, fontSize: '13.5px', color: 'var(--ds-text-sub)' }}>
          고객 계정은 사내 전용 설문관리 메뉴에 접근할 수 없습니다.
        </p>
        <button
          id="btn-return-customer-home"
          type="button"
          className="cmn-btn cmn-btn-primary"
          onClick={() => {
            window.location.href = '/data_status';
          }}
        >
          <span>H-SRT 화면으로 이동</span>
        </button>
      </div>
    );
  }

  return <Outlet />;
}

function App() {
  return (
    <Routes>
      {/* 설문관리(surveyManagement) 공통 레이아웃 — ① 제작 > 다국어(SM-ED-08) 기본 연결 */}
      <Route element={<AppLayout service="surveyManagement" />}>
        <Route element={<InternalOnlyRouteGuard />}>
          <Route path="/" element={<Navigate to="/survey_management/create/languages" replace />} />
          <Route
            path="/survey_management"
            element={<Navigate to="/survey_management/create/languages" replace />}
          />
          <Route
            path="/survey_management/create"
            element={<Navigate to="/survey_management/create/languages" replace />}
          />
          <Route path="/survey_management/create/languages" element={<I18nPage />} />

          {/* IA 메뉴 등록표 표준 경로 호환 (/survey/s/{설문ID}/build/languages) */}
          <Route path="/survey/s/:surveyId/build/languages" element={<I18nPage />} />
          <Route path="/survey/s/:surveyId/build/lang" element={<I18nPage />} />

          {/* 1차 사이드바 '② 셋팅' 전환 시 빈 화면 방지를 위한 샘플 화면 유지 */}
          <Route path="/survey_management/setting" element={<SamplePage />} />

          {/* 기타 하위 진입 시 기본 다국어 화면으로 안전하게 연결 */}
          <Route
            path="/survey_management/*"
            element={<Navigate to="/survey_management/create/languages" replace />}
          />
        </Route>
      </Route>
    </Routes>
  );
}

export default App;
