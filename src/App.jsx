import { useState } from 'react';
import WithdrawalModal from './components/WithdrawalModal';

const MOCK_WALLET_BALANCE = 1240.5;
const MOCK_ARTIST_SHARE = 8680;

function Header({ mode, onWithdraw }) {
  return (
    <header style={s.header}>
      <span style={s.logo}>🎵 SoundDAO</span>
      <div style={s.headerRight}>
        <span style={s.modeTag}>{mode === 'artist' ? 'Artist Mode' : 'Community Mode'}</span>
        <button style={s.withdrawBtn} onClick={onWithdraw}>💸 Withdraw</button>
      </div>
    </header>
  );
}

function TabBar({ activeTab, setActiveTab, mode }) {
  const tabs =
    mode === 'artist'
      ? ['Dashboard', '💸 Withdraw Earnings', 'Events', 'DAO']
      : ['Dashboard', '💸 Withdraw', 'Community', 'DAO'];

  return (
    <div style={s.tabBar}>
      {tabs.map((tab) => (
        <button
          key={tab}
          style={{ ...s.tab, ...(activeTab === tab ? s.tabActive : {}) }}
          onClick={() => setActiveTab(tab)}
        >
          {tab}
        </button>
      ))}
    </div>
  );
}

function ArtistEarningsPanel({ onWithdraw }) {
  const events = [
    { name: 'Coachella Stage B', date: 'May 12', earnings: 3200 },
    { name: 'Brooklyn Warehouse', date: 'Apr 28', earnings: 2480 },
    { name: 'Digital Release #14', date: 'Apr 1', earnings: 3000 },
  ];

  return (
    <div style={s.panel}>
      <div style={s.earningsHeader}>
        <div>
          <p style={s.smallLabel}>Artist Share Available</p>
          <h2 style={s.bigBalance}>${MOCK_ARTIST_SHARE.toLocaleString()} USDC</h2>
        </div>
        <div style={s.quickActions}>
          <button style={s.primaryBtn} onClick={onWithdraw}>Withdraw All</button>
          <button style={s.secondaryBtn} onClick={onWithdraw}>Withdraw 50%</button>
        </div>
      </div>

      <h3 style={s.sectionTitle}>Recent Event Earnings</h3>
      {events.map((ev) => (
        <div key={ev.name} style={s.eventRow}>
          <div>
            <p style={s.eventName}>{ev.name}</p>
            <p style={s.eventDate}>{ev.date}</p>
          </div>
          <span style={s.eventEarnings}>+${ev.earnings.toLocaleString()}</span>
        </div>
      ))}

      <p style={s.proTip}>
        Pro tip: Keep USDC in your wallet to retain DAO voting power.
      </p>
    </div>
  );
}

function CommunityWithdrawPanel({ onWithdraw }) {
  return (
    <div style={s.panel}>
      <p style={s.smallLabel}>Wallet Balance</p>
      <h2 style={s.bigBalance}>${MOCK_WALLET_BALANCE.toLocaleString()} USDC</h2>
      <p style={{ color: '#94a3b8', marginTop: 8 }}>
        Withdraw USDC to any Solana wallet — Phantom, Ledger, or exchange.
      </p>
      <button style={{ ...s.primaryBtn, marginTop: 16, maxWidth: 200 }} onClick={onWithdraw}>
        💸 Withdraw
      </button>
    </div>
  );
}

export default function App() {
  const [mode, setMode] = useState('community');
  const [showModal, setShowModal] = useState(false);
  const [activeTab, setActiveTab] = useState('Dashboard');

  const withdrawTab = mode === 'artist' ? '💸 Withdraw Earnings' : '💸 Withdraw';

  const handleWithdraw = () => {
    setActiveTab(withdrawTab);
    setShowModal(true);
  };

  const isWithdrawTab = activeTab === withdrawTab;

  return (
    <div style={s.root}>
      <Header mode={mode} onWithdraw={handleWithdraw} />

      <div style={s.modeToggle}>
        {['community', 'artist'].map((m) => (
          <button
            key={m}
            style={{ ...s.modeBtn, ...(mode === m ? s.modeBtnActive : {}) }}
            onClick={() => { setMode(m); setActiveTab('Dashboard'); }}
          >
            {m === 'community' ? '🌐 Community' : '🎤 Artist'}
          </button>
        ))}
      </div>

      <TabBar activeTab={activeTab} setActiveTab={setActiveTab} mode={mode} />

      <main style={s.main}>
        {isWithdrawTab ? (
          mode === 'artist' ? (
            <ArtistEarningsPanel onWithdraw={handleWithdraw} />
          ) : (
            <CommunityWithdrawPanel onWithdraw={handleWithdraw} />
          )
        ) : (
          <div style={s.placeholder}>
            <p style={{ color: '#64748b' }}>{activeTab} — content goes here</p>
          </div>
        )}
      </main>

      <WithdrawalModal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        mode={mode}
        walletBalance={MOCK_WALLET_BALANCE}
        artistShare={MOCK_ARTIST_SHARE}
      />
    </div>
  );
}

const s = {
  root: { minHeight: '100vh', background: '#0f172a', color: '#e2e8f0', fontFamily: 'system-ui, sans-serif' },
  header: {
    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
    padding: '16px 24px', borderBottom: '1px solid #1e293b',
  },
  logo: { fontSize: 20, fontWeight: 700 },
  headerRight: { display: 'flex', alignItems: 'center', gap: 12 },
  modeTag: { fontSize: 13, color: '#94a3b8', background: '#1e293b', padding: '4px 10px', borderRadius: 20 },
  withdrawBtn: {
    padding: '8px 16px', borderRadius: 8, border: 'none',
    background: '#06b6d4', color: '#0f172a', fontWeight: 700, cursor: 'pointer', fontSize: 14,
  },
  modeToggle: { display: 'flex', gap: 8, padding: '16px 24px 0' },
  modeBtn: {
    padding: '8px 18px', borderRadius: 20, border: '1px solid #334155',
    background: 'none', color: '#94a3b8', cursor: 'pointer', fontSize: 13,
  },
  modeBtnActive: { background: '#1e293b', color: '#e2e8f0', borderColor: '#06b6d4' },
  tabBar: { display: 'flex', gap: 0, padding: '12px 24px 0', borderBottom: '1px solid #1e293b' },
  tab: {
    padding: '10px 18px', background: 'none', border: 'none',
    color: '#64748b', cursor: 'pointer', fontSize: 14, borderBottom: '2px solid transparent',
  },
  tabActive: { color: '#06b6d4', borderBottom: '2px solid #06b6d4' },
  main: { padding: 24, maxWidth: 700, margin: '0 auto' },
  panel: { background: '#1e293b', borderRadius: 16, padding: 24 },
  earningsHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 16, marginBottom: 24 },
  smallLabel: { color: '#94a3b8', fontSize: 13, margin: '0 0 4px' },
  bigBalance: { color: '#06b6d4', fontSize: 32, fontWeight: 800, margin: 0 },
  quickActions: { display: 'flex', gap: 10, flexWrap: 'wrap' },
  primaryBtn: {
    padding: '10px 18px', borderRadius: 10, border: 'none',
    background: '#06b6d4', color: '#0f172a', fontWeight: 700, cursor: 'pointer', fontSize: 14,
  },
  secondaryBtn: {
    padding: '10px 18px', borderRadius: 10, border: '1px solid #334155',
    background: 'none', color: '#e2e8f0', cursor: 'pointer', fontSize: 14,
  },
  sectionTitle: { fontSize: 15, color: '#94a3b8', margin: '0 0 12px', fontWeight: 500 },
  eventRow: {
    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
    padding: '12px 0', borderBottom: '1px solid #0f172a',
  },
  eventName: { margin: 0, fontSize: 14, fontWeight: 600 },
  eventDate: { margin: 0, fontSize: 12, color: '#64748b' },
  eventEarnings: { color: '#22c55e', fontWeight: 700 },
  proTip: { fontSize: 12, color: '#64748b', marginTop: 16, fontStyle: 'italic' },
  placeholder: {
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    height: 200, background: '#1e293b', borderRadius: 16,
  },
};
