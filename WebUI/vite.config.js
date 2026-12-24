import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  // 통합 도메인 하위 IIS 배포 경로 (설문관리 표준 베이스 경로)
  base: '/survey_management/',
  plugins: [react()],
  build: {
    // 운영 배포 시 원본 소스코드 유출 방지를 위해 소스맵(*.map) 생성 명시 차단
    sourcemap: false,
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
    dedupe: ['react', 'react-dom', 'react-router-dom', 'react-redux', 'lucide-react'],
  },
  optimizeDeps: {
    exclude: ['surveyon-common'],
    include: [
      'prop-types',
      'crypto-js',
      'moment',
      'html2canvas',
      'axios',
      'react-cookie',
      'redux',
      'redux-persist',
      '@reduxjs/toolkit',
    ],
  },
  server: {
    port: 5173,
    proxy: {
      // 1. 프로젝트 신규 등록(POF 조회)용 H-PRO 외부 API 프록시 (/api 전체보다 먼저 매칭되도록 상단 배치)
      '/api/pofInfo': {
        target: 'https://hpropublic.hrcglobal.com',
        changeOrigin: true,
        secure: true,
      },
      // 2. 본인 담당 로컬 백엔드(CoreApi - http://localhost:5000) 프록시
      '^/APIs/q(/|$)': {
        target: 'http://localhost:5000',
        changeOrigin: true,
        secure: false,
        rewrite: (path) =>
          path.startsWith('/APIs/q/api/')
            ? path.replace(/^\/APIs\/q/, '')
            : path.replace(/^\/APIs\/q/, '/api'),
      },
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true,
        secure: false,
      },
      // 3. 설문온 공통 백엔드 API 프록시 (로그인 /APIs/p, 테마 /APIs/t 등)
      '^/APIs': {
        target: 'https://stest.hrc.kr',
        changeOrigin: true,
        secure: false,
      },
      '^/o': {
        target: 'https://stest.hrc.kr',
        changeOrigin: true,
        secure: false,
      },
    },
  },
});
