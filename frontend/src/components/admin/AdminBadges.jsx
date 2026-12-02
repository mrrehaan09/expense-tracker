export function RoleBadge({ role = 'user' }) {
  const styles = {
    superadmin: 'bg-[#FFF4EA] text-[#C85D1A] border-[#F2A65A]/45',
    admin: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]',
    user: 'bg-[#F1EEE8] text-[#5C6672] border-[#263238]/10',
  };

  const labels = {
    superadmin: 'Super Admin',
    admin: 'Admin',
    user: 'User',
  };

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider border ${
        styles[role] || styles.user
      }`}
    >
      {labels[role] || role}
    </span>
  );
}

export function StatusBadge({ status = 'active' }) {
  const styles = {
    active: 'bg-[#ECFDF5] text-[#1E8E5A] border-[#A7F3D0]',
    suspended: 'bg-[#FFFBEB] text-[#D9822B] border-[#FDE68A]',
    disabled: 'bg-[#FEF2F2] text-[#D94E5A] border-[#FECACA]',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider border ${
        styles[status] || styles.active
      }`}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full ${
          status === 'active'
            ? 'bg-[#1E8E5A]'
            : status === 'suspended'
              ? 'bg-[#D9822B]'
              : 'bg-[#D94E5A]'
        }`}
      />
      <span>{status}</span>
    </span>
  );
}
