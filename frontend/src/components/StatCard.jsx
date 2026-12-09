import { Link } from 'react-router-dom';
import { Wallet, TrendingUp, TrendingDown, ArrowUpRight, ArrowDownRight } from 'lucide-react';
import { formatINR } from '../utils/formatters';

export default function StatCard({ type, title, amount, subtitle, count, to, ariaLabel }) {
  const formattedAmount = formatINR(amount || 0);

  const config = {
    balance: {
      badgeBg:
        (amount || 0) >= 0
          ? 'bg-[#ECFDF5] text-[#1E8E5A] border-[#A7F3D0]'
          : 'bg-[#FEF2F2] text-[#D94E5A] border-[#FECACA]',
      badgeText: (amount || 0) >= 0 ? 'Net Positive' : 'Net Negative',
      iconContainer: 'bg-[#FFF4EA] text-[#E87935] border border-[#F2A65A]/40',
      icon: Wallet,
      indicatorIcon: (amount || 0) >= 0 ? ArrowUpRight : ArrowDownRight,
      amountColor: 'text-[#263238]',
    },
    income: {
      badgeBg: 'bg-[#ECFDF5] text-[#1E8E5A] border-[#A7F3D0]',
      badgeText: 'Total Inflow',
      iconContainer: 'bg-[#ECFDF5] text-[#1E8E5A] border border-[#A7F3D0]',
      icon: TrendingUp,
      indicatorIcon: ArrowUpRight,
      amountColor: 'text-[#1E8E5A]',
    },
    expense: {
      badgeBg: 'bg-[#FEF2F2] text-[#D94E5A] border-[#FECACA]',
      badgeText: 'Total Outflow',
      iconContainer: 'bg-[#FEF2F2] text-[#D94E5A] border border-[#FECACA]',
      icon: TrendingDown,
      indicatorIcon: ArrowDownRight,
      amountColor: 'text-[#D94E5A]',
    },
  }[type] || {
    badgeBg: 'bg-[#F1EEE8] text-[#5C6672] border-[#263238]/10',
    badgeText: 'Summary',
    iconContainer: 'bg-[#FFF4EA] text-[#E87935] border border-[#F2A65A]/40',
    icon: Wallet,
    indicatorIcon: ArrowUpRight,
    amountColor: 'text-[#263238]',
  };

  const MainIcon = config.icon;
  const Indicator = config.indicatorIcon;

  const content = (
    <>
      {/* Top Header Row */}
      <div className="flex items-center justify-between mb-4">
        <span className="text-[11px] font-bold text-[#7B8490] uppercase tracking-wider">
          {title}
        </span>
        <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${config.iconContainer}`}>
          <MainIcon className="w-4 h-4" />
        </div>
      </div>

      {/* Amount Display */}
      <div className="space-y-2">
        <div className={`text-2xl sm:text-3xl font-black ${config.amountColor} tracking-tight font-sans`}>
          {formattedAmount}
        </div>

        {/* Subtitle & Badge */}
        <div className="flex items-center gap-2 pt-0.5">
          <span
            className={`inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full border ${config.badgeBg}`}
          >
            <Indicator className="w-3 h-3" />
            {config.badgeText}
          </span>
          <span className="text-xs text-[#7B8490] font-medium truncate">
            {subtitle || `${count || 0} transaction${count === 1 ? '' : 's'}`}
          </span>
        </div>
      </div>
    </>
  );

  if (to) {
    return (
      <Link
        to={to}
        aria-label={ariaLabel || title}
        className="glass-surface rounded-2xl p-5 sm:p-6 minimal-card flex flex-col justify-between transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E87935] cursor-pointer"
      >
        {content}
      </Link>
    );
  }

  return (
    <div className="glass-surface rounded-2xl p-5 sm:p-6 minimal-card flex flex-col justify-between">
      {content}
    </div>
  );
}
