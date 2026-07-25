import React, { useMemo } from 'react';
import { Line, Bar, Doughnut } from 'react-chartjs-2';
import type { ChartOptions } from 'chart.js';
import { useApp } from '../context/AppContext';

/**
 * Chart.js wrappers that follow the application theme. Colours come from a
 * fixed, colour-blind-safe palette so the same series keeps the same colour
 * across the dashboard and printed reports.
 */

export const PALETTE = ['#2563eb', '#16a34a', '#d97706', '#dc2626', '#0891b2', '#7c3aed', '#db2777', '#65a30d'];

function useChartTheme(): { text: string; grid: string } {
  const { theme } = useApp();
  return theme === 'dark'
    ? { text: '#a9bad2', grid: 'rgba(148, 163, 184, 0.18)' }
    : { text: '#64748b', grid: 'rgba(100, 116, 139, 0.16)' };
}

function baseOptions(text: string, grid: string, currency = false): ChartOptions<'line' | 'bar'> {
  return {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { display: false, labels: { color: text } },
      tooltip: {
        callbacks: currency
          ? {
              label: (context) =>
                ` ${context.dataset.label ?? ''} ${Number(context.parsed.y ?? 0).toLocaleString('en-IN')}`
            }
          : undefined
      }
    },
    scales: {
      x: { ticks: { color: text, font: { size: 10 } }, grid: { color: grid } },
      y: {
        ticks: {
          color: text,
          font: { size: 10 },
          callback: (value) =>
            currency
              ? Number(value) >= 100000
                ? `${(Number(value) / 100000).toFixed(1)}L`
                : Number(value).toLocaleString('en-IN')
              : String(value)
        },
        grid: { color: grid },
        beginAtZero: true
      }
    }
  };
}

export function LineChart({
  labels,
  values,
  label,
  currency,
  height = 240
}: {
  labels: string[];
  values: number[];
  label: string;
  currency?: boolean;
  height?: number;
}): React.ReactElement {
  const { text, grid } = useChartTheme();
  const data = useMemo(
    () => ({
      labels,
      datasets: [
        {
          label,
          data: values,
          borderColor: PALETTE[0],
          backgroundColor: 'rgba(37, 99, 235, 0.16)',
          fill: true,
          tension: 0.34,
          pointRadius: 3,
          pointHoverRadius: 5,
          borderWidth: 2
        }
      ]
    }),
    [labels, values, label]
  );

  return (
    <div style={{ height }}>
      <Line data={data} options={baseOptions(text, grid, currency) as ChartOptions<'line'>} />
    </div>
  );
}

export function BarChart({
  labels,
  datasets,
  height = 240,
  currency,
  stacked = false,
  horizontal = false
}: {
  labels: string[];
  datasets: { label: string; values: number[]; color?: string }[];
  height?: number;
  currency?: boolean;
  stacked?: boolean;
  horizontal?: boolean;
}): React.ReactElement {
  const { text, grid } = useChartTheme();
  const data = useMemo(
    () => ({
      labels,
      datasets: datasets.map((set, index) => ({
        label: set.label,
        data: set.values,
        backgroundColor: set.color ?? PALETTE[index % PALETTE.length],
        borderRadius: 4,
        maxBarThickness: 42
      }))
    }),
    [labels, datasets]
  );

  const options = {
    ...baseOptions(text, grid, currency),
    indexAxis: horizontal ? ('y' as const) : ('x' as const),
    plugins: {
      legend: { display: datasets.length > 1, labels: { color: text, boxWidth: 12, font: { size: 11 } } }
    },
    scales: {
      x: { stacked, ticks: { color: text, font: { size: 10 } }, grid: { color: grid } },
      y: { stacked, beginAtZero: true, ticks: { color: text, font: { size: 10 } }, grid: { color: grid } }
    }
  } as ChartOptions<'bar'>;

  return (
    <div style={{ height }}>
      <Bar data={data} options={options} />
    </div>
  );
}

export function DoughnutChart({
  labels,
  values,
  height = 240
}: {
  labels: string[];
  values: number[];
  height?: number;
}): React.ReactElement {
  const { text } = useChartTheme();
  const data = useMemo(
    () => ({
      labels,
      datasets: [
        {
          data: values,
          backgroundColor: labels.map((_, index) => PALETTE[index % PALETTE.length]),
          borderWidth: 0,
          hoverOffset: 6
        }
      ]
    }),
    [labels, values]
  );

  const options: ChartOptions<'doughnut'> = {
    responsive: true,
    maintainAspectRatio: false,
    cutout: '62%',
    plugins: {
      legend: { position: 'bottom', labels: { color: text, boxWidth: 12, font: { size: 11 }, padding: 12 } }
    }
  };

  return (
    <div style={{ height }}>
      <Doughnut data={data} options={options} />
    </div>
  );
}
