import { PieChart, Sparkles } from 'lucide-react';
import { formatINR } from '../utils/formatters';

const CATEGORY_COLORS = [
  '#E87935', // Strong Warm Orange
  '#1E8E5A', // Muted Emerald
  '#D94E5A', // Muted Coral
  '#3B82F6', // Soft Blue
  '#F2A65A', // Primary Orange
  '#8B5CF6', // Soft Violet
  '#0D9488', // Muted Teal
  '#6366F1', // Soft Indigo
  '#D9822B', // Warm Amber
  '#7B8490', // Slate
];

export default function CategoryBreakdown({ categories = [] }) {
  const hasCategories = Array.isArray(categories) && categories.length > 0;

  return (
    <div className="glass-surface rounded-2xl p-5 sm:p-6 minimal-card flex flex-col justify-between h-full">
      <div>
        {/* Header */}
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#FFF4EA] text-[#E87935] flex items-center justify-center border border-[#F2A65A]/40">
              <PieChart className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#263238]">
                Expense Categories
              </h2>
              <p className="text-xs text-[#7B8490]">Distribution breakdown in ₹</p>
            </div>
          </div>
          {hasCategories && (
            <span className="text-xs font-semibold px-2 py-0.5 bg-[#F7F5F1] text-[#5C6672] border border-[#263238]/10 rounded-md">
              {categories.length} categories
            </span>
          )}
        </div>

        {/* Empty State */}
        {!hasCategories ? (
          <div className="h-60 flex flex-col items-center justify-center text-center p-6 rounded-2xl glass-secondary">
            <div className="w-10 h-10 rounded-xl glass-elevated text-[#E87935] flex items-center justify-center mb-3">
              <PieChart className="w-5 h-5" />
            </div>
            <h3 className="text-sm font-bold text-[#263238]">No expenses recorded</h3>
            <p className="text-xs text-[#7B8490] max-w-xs mt-1 leading-relaxed">
              When you record expense entries, an automated category distribution will appear here.
            </p>
          </div>
        ) : (
          <div className="space-y-3.5 pt-1">
            {categories.map((cat, index) => {
              const color = CATEGORY_COLORS[index % CATEGORY_COLORS.length];
              return (
                <div key={cat.name} className="space-y-1.5 group">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#263238] flex items-center gap-2 truncate max-w-[150px]">
                      <span
                        className="w-2 h-2 rounded-full flex-shrink-0"
                        style={{ backgroundColor: color }}
                      />
                      <span className="truncate">{cat.name}</span>
                    </span>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <span className="font-bold text-[#263238] font-sans">
                        {formatINR(cat.amount)}
                      </span>
                      <span className="text-[11px] font-semibold text-[#5C6672] bg-[#F7F5F1] border border-[#263238]/10 px-1.5 py-0.5 rounded min-w-[34px] text-center">
                        {cat.percentage}%
                      </span>
                    </div>
                  </div>

                  {/* Sleek Light Progress Track */}
                  <div className="w-full bg-[#EFECE6] h-1.5 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-400"
                      style={{
                        width: `${Math.max(cat.percentage, 2)}%`,
                        backgroundColor: color,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {hasCategories && (
        <div className="pt-4 mt-5 border-t border-[#263238]/[0.09] text-[11px] text-[#7B8490] flex items-center justify-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-[#E87935]" />
          <span>Ranked by highest total spending</span>
        </div>
      )}
    </div>
  );
}
