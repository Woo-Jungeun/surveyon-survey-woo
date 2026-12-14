import '@progress/kendo-licensing';
import React, { Fragment } from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { Provider } from 'react-redux';
import { PersistGate } from 'redux-persist/integration/react';
import { QueryClient, QueryClientProvider } from 'react-query';

// Kendo React 한글 로케일 및 CLDR 데이터 관련
import { IntlProvider, LocalizationProvider, loadMessages, load } from '@progress/kendo-react-intl';
import likelySubtags from 'cldr-core/supplemental/likelySubtags.json';
import currencyData from 'cldr-core/supplemental/currencyData.json';
import weekData from 'cldr-core/supplemental/weekData.json';
import bgNumbers from 'cldr-numbers-full/main/ko/numbers.json';
import bgLocalCurrency from 'cldr-numbers-full/main/ko/currencies.json';
import bgCaGregorian from 'cldr-dates-full/main/ko/ca-gregorian.json';
import bgDateFields from 'cldr-dates-full/main/ko/dateFields.json';
import deNumbers from 'cldr-numbers-full/main/de/numbers.json';
import deLocalCurrency from 'cldr-numbers-full/main/de/currencies.json';
import deCaGregorian from 'cldr-dates-full/main/de/ca-gregorian.json';
import deDateFields from 'cldr-dates-full/main/de/dateFields.json';

// 설문온 공통 코어 모듈
import { store, persistor, ModalProvider, LoadingProvider } from 'surveyon-common';
import kendoLanguage from 'surveyon-common/config/kendo/language.json';
import App from './App';

// [중요] 반드시 Kendo 기본 스타일(all.css)을 먼저 import하고, 그 아래에 surveyon-theme.css를 import합니다.
// 순서가 바뀌면 Kendo 기본 선택색(다홍색)이 설문온 대메뉴 테마 선택색을 덮어씁니다.
import '@progress/kendo-theme-default/dist/all.css';
import 'surveyon-common/assets/css/surveyon-theme.css';

// Kendo CLDR 데이터 및 한글 언어팩 적용
load(
  likelySubtags,
  currencyData,
  weekData,
  bgLocalCurrency,
  bgNumbers,
  bgCaGregorian,
  bgDateFields,
  deLocalCurrency,
  deNumbers,
  deCaGregorian,
  deDateFields
);
loadMessages(kendoLanguage, 'ko');

const queryClient = new QueryClient();

ReactDOM.createRoot(document.getElementById('root')).render(
  <Fragment>
    <Provider store={store}>
      <PersistGate persistor={persistor}>
        <LocalizationProvider language="ko">
          <IntlProvider locale="ko-KR">
            <LoadingProvider>
              <QueryClientProvider client={queryClient}>
                <BrowserRouter>
                  <ModalProvider>
                    <App />
                  </ModalProvider>
                </BrowserRouter>
              </QueryClientProvider>
            </LoadingProvider>
          </IntlProvider>
        </LocalizationProvider>
      </PersistGate>
    </Provider>
  </Fragment>
);

