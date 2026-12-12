'use client';

import { useEffect, useRef } from 'react';

type TrendPoint = { label: string; seconds: number };
type SubjectPoint = [string, number];
type WeekdayPoint = { label: string; average: number; days: number };
type HourPoint = { hour: number; seconds: number };

const formatDuration = (seconds: number) => {
  const total = Math.max(0, Math.floor(seconds || 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total % 3600 / 60);
  return hours > 0 ? hours + '時間' + (minutes ? minutes + '分' : '') : minutes + '分';
};

const formatCompact = (seconds: number) => {
  const minutes = Math.round(Math.max(0, seconds) / 60);
  return minutes >= 60 ? (minutes / 60).toFixed(minutes % 60 ? 1 : 0) + 'h' : minutes + '分';
};

const SUBJECT_COLORS = ['#06b6d4', '#8b5cf6', '#f59e0b', '#10b981', '#ec4899', '#3b82f6', '#f97316', '#14b8a6', '#a855f7', '#84cc16', '#64748b'];

export default function StudentLearningCharts({
  trend,
  subjects,
  weekdays,
  hours,
  dark,
}: {
  trend: TrendPoint[];
  subjects: SubjectPoint[];
  weekdays: WeekdayPoint[];
  hours: HourPoint[];
  dark: boolean;
}) {
  const trendRef = useRef<HTMLDivElement>(null);
  const subjectRef = useRef<HTMLDivElement>(null);
  const weekdayRef = useRef<HTMLDivElement>(null);
  const hourRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    let resizeObserver: ResizeObserver | null = null;
    const instances: Array<{ resize: () => void; dispose: () => void }> = [];

    const createCharts = async () => {
      try {
        const [core, charts, components, renderers] = await Promise.all([
          import('echarts/core'),
          import('echarts/charts'),
          import('echarts/components'),
          import('echarts/renderers'),
        ]);
        if (cancelled) return;

        core.use([
          charts.LineChart,
          charts.BarChart,
          charts.PieChart,
          components.GridComponent,
          components.TooltipComponent,
          components.LegendComponent,
          components.AriaComponent,
          renderers.CanvasRenderer,
        ]);

        const textColor = dark ? '#cbd5e1' : '#475569';
        const splitColor = dark ? 'rgba(148,163,184,.16)' : 'rgba(148,163,184,.22)';
        const tooltipStyle = {
          trigger: 'axis',
          backgroundColor: dark ? '#0f172a' : '#ffffff',
          borderColor: dark ? '#334155' : '#e2e8f0',
          textStyle: { color: dark ? '#f8fafc' : '#0f172a', fontSize: 11 },
          confine: true,
        };

        const bind = (element: HTMLDivElement | null, option: Record<string, unknown>) => {
          if (!element) return;
          const instance = core.init(element, undefined, { renderer: 'canvas' });
          instance.setOption(option as never);
          instances.push(instance);
        };

        if (trend.length) {
          bind(trendRef.current, {
            animationDuration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 320,
            tooltip: {
              ...tooltipStyle,
              trigger: 'axis',
              formatter: (items: Array<{ axisValue: string; value: number }>) => {
                const point = items[0];
                return point ? point.axisValue + '<br/>' + formatDuration(point.value) : '';
              },
            },
            grid: { left: 48, right: 18, top: 18, bottom: 44 },
            xAxis: {
              type: 'category',
              data: trend.map(item => item.label),
              boundaryGap: false,
              axisLabel: { color: textColor, fontSize: 9, hideOverlap: true },
              axisLine: { lineStyle: { color: splitColor } },
              axisTick: { show: false },
            },
            yAxis: {
              type: 'value',
              min: 0,
              axisLabel: { color: textColor, fontSize: 9, formatter: (value: number) => formatCompact(value) },
              splitLine: { lineStyle: { color: splitColor, type: 'dashed' } },
            },
            series: [{
              name: '集中時間',
              type: 'line',
              data: trend.map(item => item.seconds),
              smooth: 0.28,
              symbol: 'circle',
              symbolSize: trend.length > 60 ? 3 : 6,
              lineStyle: { width: 3, color: '#06b6d4' },
              itemStyle: { color: '#06b6d4', borderColor: dark ? '#0f172a' : '#ffffff', borderWidth: 2 },
              areaStyle: { color: 'rgba(6,182,212,.16)' },
            }],
          });
        }

        if (subjects.length) {
          bind(subjectRef.current, {
            animationDuration: 320,
            tooltip: {
              ...tooltipStyle,
              trigger: 'item',
              formatter: (item: { name: string; value: number; percent: number }) =>
                item.name + '<br/>' + formatDuration(item.value) + '（' + item.percent + '%）',
            },
            legend: {
              type: 'scroll',
              orient: 'vertical',
              right: 0,
              top: 'middle',
              width: '43%',
              textStyle: { color: textColor, fontSize: 10 },
            },
            series: [{
              type: 'pie',
              radius: ['48%', '76%'],
              center: ['29%', '50%'],
              avoidLabelOverlap: true,
              itemStyle: { borderColor: dark ? '#1e293b' : '#ffffff', borderWidth: 2 },
              label: { show: false },
              emphasis: { label: { show: true, fontSize: 11, fontWeight: 'bold', color: textColor } },
              data: subjects.map(([name, seconds], index) => ({
                name,
                value: seconds,
                itemStyle: { color: SUBJECT_COLORS[index % SUBJECT_COLORS.length] },
              })),
            }],
          });
        }

        if (weekdays.length) {
          bind(weekdayRef.current, {
            animationDuration: 320,
            tooltip: {
              ...tooltipStyle,
              formatter: (item: { name: string; value: number; dataIndex: number }) => {
                const point = weekdays[item.dataIndex];
                return item.name + '<br/>平均 ' + formatDuration(item.value) + '<br/>' + point.days + '日間で集計';
              },
            },
            grid: { left: 44, right: 12, top: 18, bottom: 34 },
            xAxis: {
              type: 'category',
              data: weekdays.map(item => item.label),
              axisLabel: { color: textColor, fontSize: 10 },
              axisLine: { lineStyle: { color: splitColor } },
              axisTick: { show: false },
            },
            yAxis: {
              type: 'value',
              min: 0,
              axisLabel: { color: textColor, fontSize: 9, formatter: (value: number) => formatCompact(value) },
              splitLine: { lineStyle: { color: splitColor, type: 'dashed' } },
            },
            series: [{
              type: 'bar',
              data: weekdays.map((item, index) => ({
                value: item.average,
                itemStyle: { color: index >= 5 ? '#f97373' : '#10b981', borderRadius: [6, 6, 0, 0] },
              })),
              barMaxWidth: 32,
            }],
          });
        }

        if (hours.length) {
          bind(hourRef.current, {
            animationDuration: 320,
            tooltip: {
              ...tooltipStyle,
              formatter: (item: { dataIndex: number; value: number }) =>
                String(item.dataIndex).padStart(2, '0') + '時台<br/>' + formatDuration(item.value),
            },
            grid: { left: 44, right: 12, top: 18, bottom: 34 },
            xAxis: {
              type: 'category',
              data: hours.map(item => String(item.hour).padStart(2, '0')),
              axisLabel: { color: textColor, fontSize: 9, interval: 2 },
              axisLine: { lineStyle: { color: splitColor } },
              axisTick: { show: false },
            },
            yAxis: {
              type: 'value',
              min: 0,
              axisLabel: { color: textColor, fontSize: 9, formatter: (value: number) => formatCompact(value) },
              splitLine: { lineStyle: { color: splitColor, type: 'dashed' } },
            },
            series: [{
              type: 'bar',
              data: hours.map(item => item.seconds),
              itemStyle: { color: '#8b5cf6', borderRadius: [4, 4, 0, 0] },
              barMaxWidth: 20,
            }],
          });
        }

        resizeObserver = new ResizeObserver(() => instances.forEach(instance => instance.resize()));
        [trendRef.current, subjectRef.current, weekdayRef.current, hourRef.current]
          .forEach(element => { if (element) resizeObserver?.observe(element); });
      } catch (error) {
        console.error('CampusSync ECharts initialization failed:', error);
      }
    };

    void createCharts();
    return () => {
      cancelled = true;
      resizeObserver?.disconnect();
      instances.forEach(instance => instance.dispose());
    };
  }, [trend, subjects, weekdays, hours, dark]);

  const card = 'min-w-0 rounded-2xl border p-3 ' + (dark ? 'border-slate-700 bg-slate-800' : 'border-slate-200 bg-white');
  const muted = dark ? 'text-slate-400' : 'text-slate-500';
  const empty = 'flex h-56 items-center justify-center text-xs ' + muted;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className={card + ' lg:col-span-2'}>
        <div className="mb-2"><p className="text-[10px] font-black tracking-widest text-cyan-600">TIME TREND</p><h3 className="mt-1 text-base font-black">学習時間の推移</h3></div>
        {trend.length ? <div ref={trendRef} aria-label="学習時間の推移グラフ" role="img" className="h-60 w-full min-w-0" /> : <p className={empty}>この期間の記録はありません。</p>}
      </section>
      <section className={card}>
        <div className="mb-2"><p className="text-[10px] font-black tracking-widest text-violet-500">SUBJECT MIX</p><h3 className="mt-1 text-base font-black">教科別の学習時間</h3></div>
        {subjects.length ? <div ref={subjectRef} aria-label="教科別の学習時間グラフ" role="img" className="h-60 w-full min-w-0" /> : <p className={empty}>教科別の記録はありません。</p>}
      </section>
      <section className={card}>
        <div className="mb-2"><p className="text-[10px] font-black tracking-widest text-emerald-500">WEEKDAY PATTERN</p><h3 className="mt-1 text-base font-black">曜日別の平均学習時間</h3></div>
        <div ref={weekdayRef} aria-label="曜日別の平均学習時間グラフ" role="img" className="h-60 w-full min-w-0" />
      </section>
      <section className={card + ' lg:col-span-2'}>
        <div className="mb-2"><p className="text-[10px] font-black tracking-widest text-amber-500">TIME OF DAY</p><h3 className="mt-1 text-base font-black">時間帯別の学習量</h3></div>
        <div ref={hourRef} aria-label="時間帯別の学習量グラフ" role="img" className="h-56 w-full min-w-0" />
        <p className={'mt-1 text-right text-[9px] ' + muted}>時刻は日本時間の端末設定に基づきます。</p>
      </section>
    </div>
  );
}
