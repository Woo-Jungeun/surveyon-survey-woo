import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  // 통합 도메인 하위 IIS 배포 경로 (설문관리 표준 베이스 경로)
  base: '/survey_management/',
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
    dedupe: ['react', 'react-dom', 'react-router-dom', 'react-redux'],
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
      // 설문온 백엔드 API 프록시 (CORS 방지)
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
      // 프로젝트 신규 등록(POF 조회)용 H-PRO API 프록시
      '/api': {
        target: 'https://hpropublic.hrcglobal.com',
        changeOrigin: true,
        secure: true,
      },
    },
  },
});

