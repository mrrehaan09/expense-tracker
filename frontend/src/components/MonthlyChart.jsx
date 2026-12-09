import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts';
import { BarChart3, TrendingUp, Calendar } from 'lucide-react';
import { formatINR, formatCompactINR } from '../utils/formatters';

const CHART_MARGIN = { top: 10, right: 10, left: -10, bottom: 0 };
const X_AXIS_LINE = { stroke: 'rgba(38,50,56,0.12)' };
const X_AXIS_TICK = { fill: '#7B8490', fontSize: 12, fontWeight: 500 };
const Y_AXIS_TICK = { fill: '#7B8490', fontSize: 11, fontWeight: 500 };
const LEGEND_WRAPPER_STYLE = { paddingBottom: '16px', fontSize: '12px', fontWeight: 600, color: '#5C6672' };
const BAR_RADIUS = [5, 5, 0, 0];

const getMinBarPointSize = (value) => (Number(value) > 0 ? 3 : 0);

function CustomTooltip({ active, payload, label }) {
  if (active && payload && payload.length) {
    const displayLabel = payload[0]?.payload?.fullLabel || label;
    return (
      <div className="glass-elevated text-[#263238] p-3 rounded-xl text-xs space-y-1.5 min-w-[155px]">
        <div className="flex items-center gap-1.5 text-[#5C6672] font-semibold border-b border-[#263238]/10 pb-1">
          <Calendar className="w-3 h-3 text-[#E87935]" />
          <span>{displayLabel}</span>
        </div>
        {payload.map((item, index) => (
          <div key={index} className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-1.5">
              <span
                className="w-2 h-2 rounded-full"
                style={{ backgroundColor: item.color }}
              />
              <span className="capitalize text-[#7B8490] text-[11px]">{item.name}:</span>
            </span>
            <span className="font-bold text-[#263238] tracking-tight">
              {formatINR(item.value)}
            </span>
          </div>
        ))}
      </div>
    );
  }
  return null;
}

export default function MonthlyChart({ data = [], xAxisKey = 'month', onMonthSelect = null }) {
  const hasData = Array.isArray(data) && data.length > 0;

  const handleBarClick = (barData) => {
    const payload = barData?.payload || barData;
    if (onMonthSelect && payload?.startDate && payload?.endDate) {
      onMonthSelect(payload);
    }
  };

  return (
    <div className="glass-surface rounded-2xl p-5 sm:p-6 minimal-card flex flex-col justify-between h-full min-w-0">
      <div className="min-w-0">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-6">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#FFF4EA] text-[#E87935] flex items-center justify-center border border-[#F2A65A]/40">
                <BarChart3 className="w-4 h-4" />
              </div>
              <h2 className="text-base font-bold text-[#263238]">
                Cash Flow Analytics
              </h2>
            </div>
            <p className="text-xs text-[#7B8490] mt-0.5">
              Monthly income vs expense performance in Indian Rupees (₹)
            </p>
          </div>

          {hasData && (
            <div className="flex items-center gap-2 self-start sm:self-auto">
              <span className="text-xs font-semibold px-2.5 py-1 bg-[#F7F5F1] text-[#5C6672] border border-[#263238]/10 rounded-lg flex items-center gap-1.5">
                <TrendingUp className="w-3.5 h-3.5 text-[#E87935]" />
                {data.length} period{data.length > 1 ? 's' : ''} tracked
              </span>
            </div>
          )}
        </div>

        <div className="h-72 w-full min-w-0">
          {!hasData ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-6 rounded-2xl glass-secondary">
              <div className="w-10 h-10 rounded-xl glass-elevated text-[#E87935] flex items-center justify-center mb-3">
                <BarChart3 className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-bold text-[#263238]">No chart data yet</h3>
              <p className="text-xs text-[#7B8490] max-w-xs mt-1 leading-relaxed">
                Record your transactions using &quot;Add Transaction&quot; to generate an interactive comparison chart.
              </p>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={288} minWidth={0}>
              <BarChart
                data={data}
                margin={CHART_MARGIN}
                barGap={8}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(38,50,56,0.08)" />
                <XAxis
                  dataKey={xAxisKey}
                  tickLine={false}
                  axisLine={X_AXIS_LINE}
                  tick={X_AXIS_TICK}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  tick={Y_AXIS_TICK}
                  tickFormatter={(val) => formatCompactINR(val)}
                />
                <Tooltip content={<CustomTooltip />} />
                <Legend
                  verticalAlign="top"
                  align="right"
                  iconType="circle"
                  wrapperStyle={LEGEND_WRAPPER_STYLE}
                />
                <Bar
                  name="Income"
                  dataKey="income"
                  fill="#1E8E5A"
                  radius={BAR_RADIUS}
                  maxBarSize={30}
                  minPointSize={getMinBarPointSize}
                  isAnimationActive={false}
                  className={onMonthSelect ? 'cursor-pointer' : ''}
                  onClick={handleBarClick}
                />
                <Bar
                  name="Expenses"
                  dataKey="expense"
                  fill="#D94E5A"
                  radius={BAR_RADIUS}
                  maxBarSize={30}
                  minPointSize={getMinBarPointSize}
                  isAnimationActive={false}
                  className={onMonthSelect ? 'cursor-pointer' : ''}
                  onClick={handleBarClick}
                />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
    </div>
  );
}
