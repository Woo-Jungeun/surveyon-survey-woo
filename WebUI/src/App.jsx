import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { AppLayout } from 'surveyon-common';
import I18nPage from './pages/I18nPage';
import SamplePage from './pages/SamplePage';

function App() {
  return (
    <Routes>
      {/* 설문관리(surveyManagement) 공통 레이아웃 — ① 제작 > 다국어(SM-ED-08) 기본 연결 */}
      <Route element={<AppLayout service="surveyManagement" />}>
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
    </Routes>
  );
}

export default App;
