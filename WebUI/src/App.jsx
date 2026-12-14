import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { AppLayout } from 'surveyon-common';
import SamplePage from './pages/SamplePage';

function App() {
  return (
    <Routes>
      {/* 설문관리(surveyManagement) 공통 레이아웃 — 내장 로그인 게이트, 프로젝트 선택 모달, AI 챗봇 자동 포함 */}
      <Route element={<AppLayout service="surveyManagement" />}>
        <Route path="/" element={<Navigate to="/survey_management/setting" replace />} />
        <Route path="/survey_management" element={<Navigate to="/survey_management/setting" replace />} />
        <Route path="/survey_management/setting" element={<SamplePage />} />
        {/* 메인 홈이나 공통 사이드바(☰) 진입 시 기본 화면으로 안전하게 연결 */}
        <Route path="/survey_management/*" element={<Navigate to="/survey_management/setting" replace />} />
      </Route>
    </Routes>
  );
}

export default App;

