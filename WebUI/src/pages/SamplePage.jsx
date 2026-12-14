import React, { useState, useMemo, useCallback, useEffect, useContext } from 'react';
import {
  PageContainer,
  SubSidebar,
  GridDataCount,
  ThemedKendoChart,
  useSurveyonChartTheme,
  api,
  modalContext,
  loadingSpinnerContext,
} from 'surveyon-common';
import { Grid, GridColumn } from '@progress/kendo-react-grid';
import {
  ChartSeries,
  ChartSeriesItem,
  ChartCategoryAxis,
  ChartCategoryAxisItem,
  ChartValueAxis,
  ChartValueAxisItem,
  ChartLegend,
  ChartTooltip,
} from '@progress/kendo-react-charts';
import { Plus, RefreshCw, Trash2 } from 'lucide-react';

const INITIAL_SETTING_ROWS = [
  {
    id: 1,
    stepKey: 'overview',
    category: '기본 구성',
    itemName: '설문 기본 정보 및 일정 점검',
    owner: '우담당',
    completionRate: 100,
    statusLabel: '완료',
    updatedAt: '2026-12-14 09:30',
  },
  {
    id: 2,
    stepKey: 'method',
    category: '기본 구성',
    itemName: '조사방법 구성 (CAWI / 모바일 병행)',
    owner: '채담당',
    completionRate: 100,
    statusLabel: '완료',
    updatedAt: '2026-12-14 09:45',
  },
  {
    id: 3,
    stepKey: 'notice',
    category: '안내 · 리소스',
    itemName: '시작 안내문 및 개인정보 동의 문구',
    owner: '홍담당',
    completionRate: 85,
    statusLabel: '진행중',
    updatedAt: '2026-12-14 10:00',
  },
  {
    id: 4,
    stepKey: 'quota',
    category: '표본 · 쿼터',
    itemName: '성/연령/지역 교차 쿼터표 설정',
    owner: '장담당',
    completionRate: 70,
    statusLabel: '진행중',
    updatedAt: '2026-12-14 10:10',
  },
  {
    id: 5,
    stepKey: 'link-qr',
    category: '배포 · 연동',
    itemName: '테스트/실사 접속 링크 및 QR 발급',
    owner: '전담당',
    completionRate: 40,
    statusLabel: '대기',
    updatedAt: '2026-12-14 10:15',
  },
  {
    id: 6,
    stepKey: 'field-sync',
    category: '배포 · 연동',
    itemName: '실사관리 모니터링 연동 검증',
    owner: '황담당',
    completionRate: 20,
    statusLabel: '대기',
    updatedAt: '2026-12-14 10:18',
  },
];

const SamplePage = () => {
  const modal = useContext(modalContext);
  const loading = useContext(loadingSpinnerContext);
  const { axisDefaults, legendDefaults } = useSurveyonChartTheme();

  const [rows, setRows] = useState(INITIAL_SETTING_ROWS);
  const [keyword, setKeyword] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [page, setPage] = useState({ skip: 0, take: 10 });

  const projectnum = typeof window !== 'undefined' ? sessionStorage.getItem('projectnum') || '' : '';

  // 2차 세부메뉴(SubSidebar) 단계별 진행 상태 표시 맵
  const subSidebarStatusMap = useMemo(
    () => ({
      overview: 'done',
      method: 'done',
      notice: 'progress',
      quota: 'progress',
    }),
    []
  );

  // 검색 필터 적용 목록
  const filteredRows = useMemo(() => {
    const trimmed = keyword.trim().toLowerCase();
    if (!trimmed) return rows;
    return rows.filter(
      (item) =>
        item.itemName.toLowerCase().includes(trimmed) ||
        item.category.toLowerCase().includes(trimmed) ||
        item.owner.toLowerCase().includes(trimmed)
    );
  }, [rows, keyword]);

  // 차트 시각화 집계 데이터 (카테고리별 평균 준비율)
  const chartSummary = useMemo(() => {
    const grouped = new Map();
    filteredRows.forEach((row) => {
      const prev = grouped.get(row.category) || { sum: 0, count: 0 };
      grouped.set(row.category, {
        sum: prev.sum + Number(row.completionRate || 0),
        count: prev.count + 1,
      });
    });
    const categories = Array.from(grouped.keys());
    const completedRates = categories.map((cat) => {
      const entry = grouped.get(cat);
      return entry.count > 0 ? Math.round(entry.sum / entry.count) : 0;
    });
    const targetRates = categories.map(() => 100);
    return { categories, completedRates, targetRates };
  }, [filteredRows]);

  // [규칙 준수] useCallback / useEffect 의존성 배열에 loading, modal 절대 추가 금지 (무한루프 방지)
  const fetchSettingOverview = useCallback(
    async (isManualSync = false) => {
      if (!isManualSync && !projectnum) {
        return;
      }

      if (!isManualSync) {
        // 초기 진입 시 백엔드 엔드포인트 확정 전까지 기본 샘플 데이터 유지
        return;
      }

      if (!projectnum) {
        modal.showAlert('알림', '좌측 사이드바 상단에서 프로젝트를 먼저 선택하면 서버 데이터와 동기화할 수 있습니다.');
        return;
      }

      try {
        loading.show();
        const res = await api.post({ projectnum }, '/APIs/c/setting/overview');
        if (String(res?.success) === '777') {
          const serverRows = Array.isArray(res?.resultjson) ? res.resultjson : [];
          if (serverRows.length > 0) {
            setRows(serverRows);
          }
          modal.showAlert('알림', '셋팅 현황 데이터를 최신 상태로 불러왔습니다.');
        } else {
          // 첫 번째 인자는 에러코드(status), 두 번째 인자는 에러 메시지
          modal.showErrorAlert(
            String(res?.success || 'ERR_SYNC'),
            res?.message || '셋팅 현황 조회에 실패했습니다.'
          );
        }
      } catch (err) {
        modal.showErrorAlert('ERR_NETWORK', '셋팅 현황 API 연동 전이거나 서버 통신 중 문제가 발생했습니다.');
      } finally {
        loading.hide();
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [projectnum]
  );

  useEffect(() => {
    fetchSettingOverview(false);
  }, [fetchSettingOverview]);

  const handleSearch = (searchValue) => {
    setKeyword(searchValue || '');
    setPage((prev) => ({ ...prev, skip: 0 }));
  };

  const handleAddRow = () => {
    const nextId = rows.length > 0 ? Math.max(...rows.map((r) => r.id)) + 1 : 1;
    const nowText = new Date().toISOString().slice(0, 16).replace('T', ' ');
    const newItem = {
      id: nextId,
      stepKey: 'custom',
      category: '추가 점검',
      itemName: `신규 셋팅 점검 항목 ${nextId}`,
      owner: '우담당',
      completionRate: 0,
      statusLabel: '대기',
      updatedAt: nowText,
    };
    setRows((prev) => [newItem, ...prev]);
    setSelectedId(nextId);
  };

  const handleDeleteRow = () => {
    if (!selectedId) {
      modal.showAlert('알림', '그리드에서 삭제할 점검 항목을 먼저 선택해 주세요.');
      return;
    }

    modal.showConfirm('삭제 확인', '선택한 셋팅 점검 항목을 삭제하시겠습니까?', {
      btns: [
        { title: '취소' },
        {
          title: '삭제',
          click: () => {
            setRows((prev) => prev.filter((item) => item.id !== selectedId));
            setSelectedId(null);
            modal.showAlert('알림', '선택한 항목이 삭제되었습니다.');
          },
        },
      ],
    });
  };

  const handleSave = () => {
    modal.showConfirm('확인', '현재 셋팅 현황 변경 사항을 저장하시겠습니까?', {
      btns: [
        { title: '취소' },
        {
          title: '저장',
          click: async () => {
            try {
              loading.show();
              modal.showAlert('알림', '성공적으로 저장되었습니다.');
            } catch (err) {
              modal.showErrorAlert('ERR_SAVE', '저장 처리 중 문제가 발생했습니다.');
            } finally {
              loading.hide();
            }
          },
        },
      ],
    });
  };

  const pagedData = useMemo(() => {
    return filteredRows
      .slice(page.skip, page.skip + page.take)
      .map((item) => ({
        ...item,
        selected: item.id === selectedId,
      }));
  }, [filteredRows, page, selectedId]);

  const renderStatusCell = (props) => {
    const statusText = props.dataItem?.statusLabel || '';
    const isDone = statusText === '완료';
    return (
      <td id={`setting-grid-status-${props.dataItem?.id}`}>
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            padding: '2px 10px',
            borderRadius: '999px',
            fontSize: '12px',
            fontWeight: 600,
            backgroundColor: isDone ? 'var(--primary-bg-selected)' : 'var(--ds-bg)',
            color: isDone ? 'var(--primary-color)' : 'var(--ds-text-sub)',
            border: `1px solid ${isDone ? 'var(--primary-border)' : 'var(--ds-border)'}`,
          }}
        >
          {statusText}
        </span>
      </td>
    );
  };

  return (
    <PageContainer
      id="survey-setting-overview-container"
      title="셋팅 > 셋팅 현황"
      infoTooltip="설문 프로젝트의 세부 셋팅 진행률 및 담당 영역별 준비 상태를 한눈에 점검하는 화면입니다."
      subSidebar={
        <SubSidebar
          id="survey-setting-subsidebar"
          preset="surveySetting"
          activeKey="overview"
          statusMap={subSidebarStatusMap}
        />
      }
      onSearch={handleSearch}
      searchPlaceholder="항목명·구분·담당자 검색..."
      onSave={handleSave}
      saveLabel="저장"
      contentPadding={true}
      headerActions={
        <>
          <button
            id="btn-setting-add"
            type="button"
            className="cmn-btn cmn-btn-outline"
            onClick={handleAddRow}
          >
            <Plus size={15} />
            <span>항목 추가</span>
          </button>
          <button
            id="btn-setting-sync"
            type="button"
            className="cmn-btn cmn-btn-secondary"
            onClick={() => fetchSettingOverview(true)}
          >
            <RefreshCw size={15} />
            <span>서버 동기화</span>
          </button>
          <button
            id="btn-setting-delete"
            type="button"
            className="cmn-btn cmn-btn-danger"
            onClick={handleDeleteRow}
          >
            <Trash2 size={15} />
            <span>선택 삭제</span>
          </button>
        </>
      }
    >
      <div
        id="survey-setting-overview-body"
        style={{
          height: '100%',
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
          minHeight: 0,
        }}
      >
        {/* 상단 테마 자동 연동 차트 영역 (ThemedKendoChart — 시리즈 Hex 하드코딩 금지) */}
        <div
          id="survey-setting-chart-card"
          className="surveyon-chart-card"
          style={{
            flexShrink: 0,
            backgroundColor: 'var(--ds-surface)',
            border: '1px solid var(--ds-border)',
            borderRadius: '8px',
            padding: '12px 16px',
          }}
        >
          <div className="surveyon-chart-card__header" style={{ marginBottom: '6px' }}>
            <h4
              className="surveyon-chart-card__title"
              style={{ margin: 0, fontSize: '14px', color: 'var(--ds-text-main)' }}
            >
              영역별 셋팅 준비율 (%)
            </h4>
          </div>
          <div className="surveyon-chart-card__body" style={{ height: '180px' }}>
            <ThemedKendoChart style={{ height: '100%' }}>
              <ChartTooltip visible={true} />
              <ChartLegend {...legendDefaults} />
              <ChartCategoryAxis>
                <ChartCategoryAxisItem categories={chartSummary.categories} {...axisDefaults} />
              </ChartCategoryAxis>
              <ChartValueAxis>
                <ChartValueAxisItem min={0} max={100} {...axisDefaults} />
              </ChartValueAxis>
              <ChartSeries>
                <ChartSeriesItem
                  type="column"
                  name="현재 준비율(%)"
                  data={chartSummary.completedRates}
                />
                <ChartSeriesItem
                  type="line"
                  name="목표 기준(%)"
                  data={chartSummary.targetRates}
                />
              </ChartSeries>
            </ThemedKendoChart>
          </div>
        </div>

        {/* 하단 Kendo React Grid 영역 (height: 100% 규격 및 GridDataCount 적용) */}
        <div
          id="survey-setting-grid-section"
          style={{
            flex: 1,
            minHeight: 0,
            height: '100%',
            width: '100%',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
          }}
        >
          <div
            id="survey-setting-grid-toolbar"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <GridDataCount total={filteredRows.length} />
            <span style={{ fontSize: '12px', color: 'var(--ds-text-sub)' }}>
              행을 클릭해 선택한 뒤 [선택 삭제]를 실행할 수 있습니다.
            </span>
          </div>

          <div style={{ flex: 1, minHeight: 0, height: '100%', width: '100%' }}>
            <Grid
              id="survey-setting-kendo-grid"
              data={pagedData}
              style={{ height: '100%' }}
              selectedField="selected"
              onRowClick={(e) => setSelectedId(e.dataItem?.id ?? null)}
              pageable={true}
              sortable={true}
              skip={page.skip}
              take={page.take}
              total={filteredRows.length}
              onPageChange={(e) => setPage(e.page)}
            >
              <GridColumn field="id" title="번호" width="76px" className="text-center" />
              <GridColumn field="category" title="영역 구분" width="130px" />
              <GridColumn field="itemName" title="셋팅 점검 항목" />
              <GridColumn field="owner" title="담당자" width="110px" />
              <GridColumn field="completionRate" title="진행률(%)" width="110px" />
              <GridColumn field="statusLabel" title="상태" width="110px" cell={renderStatusCell} />
              <GridColumn field="updatedAt" title="최종 수정일시" width="160px" />
            </Grid>
          </div>
        </div>
      </div>
    </PageContainer>
  );
};

export default SamplePage;

